#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod ai;
mod atlas_update;
mod backup;
mod engine;
mod groups;
mod library;
mod mail;
#[cfg(all(windows, target_arch = "x86_64"))]
mod portable;
mod updates;
use engine::{Atlas, Input, Map};
use std::{fs, io::Write, path::PathBuf};
use tauri::{Manager, State};
#[tauri::command]
fn places(
    atlas: State<Atlas>,
    q: String,
    edits: std::collections::HashMap<String, String>,
) -> Vec<String> {
    atlas
        .page(&q, 0, &edits)
        .1
        .into_iter()
        .map(|(_, r)| r)
        .collect()
}
#[tauri::command]
fn atlas_page(
    atlas: State<Atlas>,
    q: String,
    start: usize,
    edits: std::collections::HashMap<String, String>,
) -> (usize, Vec<(String, String)>) {
    atlas.page(&q, start, &edits)
}
#[tauri::command]
fn zones(
    atlas: State<Atlas>,
    stamp: u64,
) -> std::collections::BTreeMap<String, Option<(u64, i32)>> {
    atlas.zones(stamp)
}
#[tauri::command]
fn calculate(
    atlas: State<Atlas>,
    input: Input,
    mode: engine::Mode,
    second: Option<Input>,
    rules: engine::Rules,
) -> Result<Map, &'static str> {
    engine::configured_chart(&atlas, &input, mode, second.as_ref(), &rules)
}
struct Archive(PathBuf);
#[derive(serde::Serialize, serde::Deserialize, Clone)]
struct ChartSource {
    name: String,
    revision: String,
}
impl ChartSource {
    fn new(name: String, data: &str) -> Self {
        Self {
            name,
            revision: ai::hash(data),
        }
    }
}
fn chart_file(name: &str) -> bool {
    name.strip_suffix(".astro")
        .is_some_and(|x| x.len() == 13 && x.bytes().all(|b| b.is_ascii_digit()))
}
const LIMIT: u64 = 16 * 1024 * 1024;
impl Archive {
    fn save(&self, data: &str) -> std::io::Result<String> {
        use std::time::{SystemTime, UNIX_EPOCH};
        if data.len() as u64 > LIMIT {
            return Err(std::io::ErrorKind::InvalidInput.into());
        }
        fs::create_dir_all(&self.0)?;
        let mut stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis();
        while self.0.join(format!("{stamp}.astro")).try_exists()? {
            stamp += 1;
        }
        let name = format!("{stamp}.astro");
        let temp = self.0.join(format!("{stamp}.tmp"));
        let mut f = fs::File::create_new(&temp)?;
        f.write_all(data.as_bytes())?;
        f.sync_all()?;
        drop(f);
        let dest = self.0.join(&name);
        if dest.exists() {
            return Err(std::io::ErrorKind::AlreadyExists.into());
        }
        fs::rename(temp, dest)?;
        Ok(name)
    }
    fn read(&self, name: &str) -> Option<String> {
        if !chart_file(name) {
            return None;
        }
        let path = self.0.join(name);
        let info = path.symlink_metadata().ok()?;
        if !info.is_file() || info.len() > LIMIT {
            return None;
        }
        fs::read_to_string(path).ok()
    }

    fn remove_chart(&self, source: &ChartSource) -> Result<(), &'static str> {
        let current = self.read(&source.name);
        if current.as_deref().map(ai::hash).as_ref() != Some(&source.revision) {
            return Err("Карта изменена или недоступна. Откройте «Мои карты» заново.");
        }
        fs::remove_file(self.0.join(&source.name))
            .map_err(|_| "Не удалось удалить карту. Проверьте права на папку карт.")
    }

    fn write_chart(
        &self,
        data: &str,
        source: Option<ChartSource>,
    ) -> Result<ChartSource, &'static str> {
        const IO_ERROR: &str =
            "Не удалось записать карту. Проверьте права на папку карт и свободное место.";
        const CONFLICT: &str =
            "Карта изменена или удалена. Откройте её заново или используйте «Сохранить как».";
        if data.len() as u64 > LIMIT {
            return Err("Размер карты превышает 16 МиБ.");
        }
        let chart: serde_json::Value =
            serde_json::from_str(data).map_err(|_| "Неверный формат карты.")?;
        if !chart["input"]["date"].is_string() {
            return Err("Нет даты карты.");
        }
        let Some(source) = source else {
            return self
                .save(data)
                .map(|name| ChartSource::new(name, data))
                .map_err(|_| IO_ERROR);
        };
        if !chart_file(&source.name) {
            return Err(CONFLICT);
        }
        let path = self.0.join(&source.name);
        let temp = path.with_extension(format!("{}.tmp", uuid::Uuid::new_v4()));
        let mut f = fs::File::create_new(&temp).map_err(|_| IO_ERROR)?;
        let replace = || {
            f.write_all(data.as_bytes())
                .and_then(|_| f.sync_all())
                .map_err(|_| IO_ERROR)?;
            drop(f);
            let old = self.read(&source.name).ok_or(CONFLICT)?;
            if ChartSource::new(source.name.clone(), &old).revision != source.revision {
                return Err(CONFLICT);
            }
            let before: serde_json::Value = serde_json::from_str(&old).map_err(|_| CONFLICT)?;
            if before["mode"].as_str().unwrap_or("natal")
                != chart["mode"].as_str().unwrap_or("natal")
            {
                return Err("Для другого типа карты используйте «Сохранить как».");
            }
            fs::rename(&temp, path).map_err(|_| IO_ERROR)?;
            Ok(ChartSource::new(source.name, data))
        };
        let result = replace();
        if result.is_err() {
            let _ = fs::remove_file(temp);
        }
        result
    }
}

#[tauri::command]
fn delete_chart(folder: State<Archive>, source: ChartSource) -> Result<(), &'static str> {
    folder.remove_chart(&source)
}

#[tauri::command]
fn save_chart(
    folder: State<Archive>,
    data: String,
    source: Option<ChartSource>,
) -> Result<ChartSource, &'static str> {
    folder.write_chart(&data, source)
}
fn archive(folder: &Archive) -> Result<Vec<String>, &'static str> {
    let entries = match fs::read_dir(&folder.0) {
        Ok(e) => e,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(vec![]),
        Err(_) => return Err("Нет доступа к папке карт."),
    };
    let mut names: Vec<_> = entries
        .flatten()
        .filter_map(|e| e.file_name().into_string().ok())
        .filter(|s| chart_file(s))
        .collect();
    names.sort_unstable_by(|a, b| b.cmp(a));
    Ok(names)
}
#[tauri::command]
fn preferences(folder: State<Archive>) -> Result<Option<serde_json::Value>, &'static str> {
    match fs::read(folder.0.join("settings.json")) {
        Ok(bytes) => serde_json::from_slice(&bytes)
            .map(atlas_update::settings)
            .map(Some)
            .map_err(|_| "Файл настроек повреждён."),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(_) => Err("Не удалось прочитать настройки."),
    }
}
#[tauri::command]
fn save_preferences(folder: State<Archive>, data: serde_json::Value) -> Result<(), &'static str> {
    let save = || -> std::io::Result<()> {
        fs::create_dir_all(&folder.0)?;
        let temp = folder
            .0
            .join(format!("settings-{}.tmp", std::process::id()));
        let mut f = fs::File::create(&temp)?;
        f.write_all(&serde_json::to_vec_pretty(&data)?)?;
        f.sync_all()?;
        drop(f);
        fs::rename(temp, folder.0.join("settings.json"))
    };
    save().map_err(|_| "Не удалось сохранить настройки. Проверьте права на папку карт.")
}

#[tauri::command]
fn update_started() {
    #[cfg(all(windows, target_arch = "x86_64"))]
    portable::started();
}

#[tauri::command]
fn open_news() -> Result<(), &'static str> {
    let launcher = if cfg!(windows) {
        "explorer.exe"
    } else if cfg!(target_os = "macos") {
        "open"
    } else {
        "xdg-open"
    };
    let mut child = std::process::Command::new(launcher)
        .arg("https://t.me/astrolite_news")
        .spawn()
        .map_err(|_| "Не удалось открыть Telegram. Адрес канала — https://t.me/astrolite_news")?;
    std::thread::spawn(move || {
        let _ = child.wait();
    });
    Ok(())
}

#[tauri::command]
fn font_license() -> &'static str {
    include_str!("../ui/OFL-License.txt")
}

#[tauri::command]
fn export_method(
    app: tauri::AppHandle,
    title: String,
    markdown: String,
) -> Result<String, &'static str> {
    let folder = app
        .path()
        .download_dir()
        .map_err(|_| "Нет доступа к папке загрузок.")?;
    write_method(&folder, &title, &markdown)
}

fn write_method(
    folder: &std::path::Path,
    title: &str,
    markdown: &str,
) -> Result<String, &'static str> {
    use std::io::Write;
    let name: String = title
        .chars()
        .filter(|c| c.is_alphanumeric() || " -_".contains(*c))
        .take(48)
        .collect();
    let path = folder.join(format!(
        "Astro-{}-{}.md",
        name.trim(),
        &uuid::Uuid::new_v4().to_string()[..8]
    ));
    let error = "Не удалось записать MD в папку загрузок.";
    if markdown.len() > 1024 * 1024 {
        return Err("Размер файла превышает 1 МБ.");
    }
    std::fs::create_dir_all(folder).map_err(|_| error)?;
    let mut file = std::fs::File::create_new(&path).map_err(|_| error)?;
    file.write_all(markdown.as_bytes()).map_err(|_| error)?;
    Ok(path.display().to_string())
}

#[test]
fn markdown_export() {
    let folder = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
    let text = "## Работа\nСравни *У1 и *У10.";
    let save = || std::path::PathBuf::from(write_method(&folder, "../Работа", text).unwrap());
    let first = save();
    let second = save();
    assert_ne!(first, second);
    for path in [first, second] {
        assert_eq!(path.parent(), Some(folder.as_path()));
        assert_eq!(path.extension().unwrap(), "md");
        assert_eq!(std::fs::read_to_string(&path).unwrap(), text);
        std::fs::remove_file(path).unwrap();
    }
    std::fs::remove_dir(folder).unwrap();
}

fn main() {
    #[cfg(all(windows, target_arch = "x86_64"))]
    if portable::helper() {
        return;
    }
    tauri::Builder::default()
        .manage(ai::Job::default())
        .manage(backup::Pending::default())
        .manage(Atlas::load())
        .manage(library::Bank::load())
        .setup(|app| {
            if let Some(window) = app.get_webview_window("main") {
                window.set_title(concat!(
                    "Astro Lite ",
                    env!("CARGO_PKG_VERSION"),
                    " · ",
                    env!("ASTRO_BUILD_DATE")
                ))?;
            }
            let exe = std::env::current_exe()?;
            let dir = exe.parent().unwrap();
            let root = if dir.join("portable.flag").is_file() {
                dir.join("Profiles")
            } else {
                app.path().app_local_data_dir()?
            };
            app.manage(Archive(root.join("LiteCharts")));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            open_news,
            font_license,
            backup::export_profile,
            export_method,
            backup::inspect_profile,
            backup::apply_profile,
            engine::orb_defaults,
            engine::solar,
            engine::current_planets,
            update_started,
            updates::latest_release,
            updates::get_update,
            ai::native_profile,
            engine::timeline,
            engine::zone_changes,
            engine::sky_days,
            engine::motion_samples,
            engine::map_batch,
            ai::ai_history,
            ai::ai_key,
            ai::ai_request,
            ai::ai_stop,
            places,
            atlas_page,
            zones,
            mail::feedback,
            calculate,
            save_chart,
            delete_chart,
            library::my_charts,
            groups::chart_groups,
            groups::save_groups,
            library::databank,
            preferences,
            save_preferences
        ])
        .run(tauri::generate_context!())
        .expect("Не удалось запустить Astro Lite");
}

#[test]
fn archive_round_trip() {
    let a = Archive(std::env::temp_dir().join(format!("astro-lite-test-{}", std::process::id())));
    let name = a.save("Карта").unwrap();
    assert_eq!(a.read(&name).unwrap(), "Карта");
    assert!(a.read("../123.astro").is_none());
    fs::remove_file(a.0.join(name)).unwrap();
    fs::remove_dir(a.0).unwrap();
}

#[test]
fn update_and_save_as() {
    let a = Archive(std::env::temp_dir().join(uuid::Uuid::new_v4().to_string()));
    let original = r#"{"version":1,"input":{"date":"2001-02-03T10:00"}}"#;
    let edited = r#"{"version":2,"mode":"natal","input":{"date":"2001-02-03T10:01"}}"#;
    let src = a.write_chart(original, None).unwrap();
    let id = src.name.clone();
    let updated = a.write_chart(edited, Some(src.clone())).unwrap();
    assert_eq!(updated.name, id);
    assert_eq!(archive(&a).unwrap(), vec![id.clone()]);
    assert!(a.write_chart(original, Some(src.clone())).is_err());
    assert!(
        a.write_chart(&edited.replace("natal", "transit"), Some(updated.clone()))
            .is_err()
    );
    let copy = a.write_chart(edited, None).unwrap();
    assert_ne!(copy.name, id);
    a.write_chart(original, Some(copy)).unwrap();
    assert_eq!(a.read(&id).as_deref(), Some(edited));
    assert_eq!(archive(&a).unwrap().len(), 2);
    assert!(
        a.write_chart(
            edited,
            Some(ChartSource::new("../1234567890123.astro".into(), original))
        )
        .is_err()
    );
    assert!(a.remove_chart(&src).is_err());
    assert!(
        a.remove_chart(&ChartSource::new(format!("./{id}"), edited))
            .is_err()
    );
    assert_eq!(a.read(&id).as_deref(), Some(edited));
    a.remove_chart(&updated).unwrap();
    assert!(a.remove_chart(&updated).is_err());
    assert!(a.write_chart(original, Some(updated)).is_err());
    assert_eq!(fs::read_dir(&a.0).unwrap().count(), 1);
    fs::remove_dir_all(a.0).unwrap();
}
