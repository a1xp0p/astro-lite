use crate::{Archive, chart_file, groups::Groups};
use serde::Serialize;
use serde_json::Value;
use std::{
    collections::BTreeSet,
    fs::{self, File},
    io::{Cursor, Read, Write},
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::{Manager, State};
use uuid::Uuid;
use zip::{ZipArchive, ZipWriter, write::SimpleFileOptions};

type Result<T> = std::result::Result<T, &'static str>;
const MAX_ZIP: usize = 128 * 1024 * 1024;
const MAX_TOTAL: u64 = 512 * 1024 * 1024;
const MAX_FILE: u64 = 64 * 1024 * 1024;
const MAX_ENTRIES: usize = 50000;
const BAD: &str = "Неверный или повреждённый архив профиля Astro Lite.";
const IO: &str = "Не удалось записать профиль. Проверьте права доступа и свободное место.";
const LARGE: &str = "Профиль превышает лимит архива (128 МБ ZIP, 512 МБ данных, 50 000 файлов).";
const READ: &str = "Не удалось прочитать данные профиля.";
const HEADER: &str = "AstroLite-profile-v1.json";

#[derive(Serialize, Default)]
pub struct Summary {
    cards: usize,
    chats: usize,
    natives: usize,
    groups: bool,
    settings: Option<Value>,
    token: String,
}
fn allowed(name: &str) -> bool {
    if chart_file(name) || matches!(name, "settings.json" | "groups.json") {
        return true;
    }
    let Some((dir, file)) = name.split_once('/') else {
        return false;
    };
    matches!(dir, "Chats" | "Natives")
        && file.strip_suffix(".json").is_some_and(|s| {
            s.len() == 64
                && s.bytes()
                    .all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase())
        })
}
fn validate(name: &str, bytes: &[u8], summary: &mut Summary) -> Result<()> {
    let v: Value = serde_json::from_slice(bytes).map_err(|_| BAD)?;
    if chart_file(name) {
        if !matches!(v["version"].as_u64(), Some(1 | 2))
            || v["input"]["date"].as_str().is_none_or(str::is_empty)
            || !matches!(
                v["mode"].as_str(),
                None | Some("natal" | "transit" | "synastry" | "direction" | "solar")
            )
        {
            return Err(BAD);
        }
        summary.cards += 1;
    } else if name == "settings.json" {
        if !matches!(v["version"].as_u64(), Some(1..=4)) || !v["rules"].is_object() {
            return Err(BAD);
        }
        summary.settings = Some(crate::atlas_update::settings(v));
    } else if name == "groups.json" {
        serde_json::from_value::<Groups>(v)
            .map_err(|_| BAD)?
            .validate()?;
        summary.groups = true;
    } else if name.starts_with("Chats/") {
        for thread in v.as_array().ok_or(BAD)? {
            let turns = thread.as_array().ok_or(BAD)?;
            if turns.is_empty()
                || turns.iter().any(|t| {
                    !t["question"].is_string()
                        || !t["answer"].is_string()
                        || !t["methods"].is_array()
                })
            {
                return Err(BAD);
            }
            summary.chats += 1
        }
    } else {
        let rows = v.as_array().ok_or(BAD)?;
        if rows.len() != 1
            || ["events", "results", "forecasts"]
                .iter()
                .any(|k| !rows[0][*k].is_array())
        {
            return Err(BAD);
        }
        summary.natives += 1
    }
    Ok(())
}

fn collect(dir: &Path) -> Result<BTreeSet<String>> {
    let mut files = BTreeSet::new();
    for prefix in ["", "Chats/", "Natives/"] {
        let sub = dir.join(prefix.trim_end_matches('/'));
        if !sub.try_exists().map_err(|_| READ)? {
            continue;
        }
        if !sub.symlink_metadata().map_err(|_| READ)?.is_dir() {
            return Err(READ);
        }
        for item in fs::read_dir(sub).map_err(|_| READ)? {
            let item = item.map_err(|_| READ)?;
            let name = format!("{prefix}{}", item.file_name().to_string_lossy());
            if !allowed(&name) {
                continue;
            }
            if !item.file_type().map_err(|_| READ)?.is_file() {
                return Err(READ);
            }
            files.insert(name);
            if files.len() > MAX_ENTRIES {
                return Err(LARGE);
            }
        }
    }
    Ok(files)
}
fn export(dir: &Path, dest: &Path) -> Result<()> {
    let files = collect(dir)?;
    if files.is_empty() {
        return Err("Нет сохранённых данных для экспорта.");
    }
    let file = File::create_new(dest).map_err(|_| IO)?;
    let result = (|| {
        let mut zip = ZipWriter::new(file);
        let opts = SimpleFileOptions::default()
            .compression_method(zip::CompressionMethod::Deflated)
            .unix_permissions(0o600);
        zip.start_file(HEADER, opts).map_err(|_| IO)?;
        zip.write_all(&serde_json::to_vec(&files).map_err(|_| IO)?)
            .map_err(|_| IO)?;
        let mut total = 0;
        let mut summary = Summary::default();
        for name in files {
            let mut bytes = Vec::new();
            File::open(dir.join(&name))
                .map_err(|_| READ)?
                .take(MAX_FILE + 1)
                .read_to_end(&mut bytes)
                .map_err(|_| READ)?;
            total += bytes.len() as u64;
            if total > MAX_TOTAL || bytes.len() as u64 > MAX_FILE {
                return Err(LARGE);
            }
            validate(&name, &bytes, &mut summary)?;
            zip.start_file(format!("LiteCharts/{name}"), opts)
                .map_err(|_| IO)?;
            zip.write_all(&bytes).map_err(|_| IO)?;
        }
        let out = zip.finish().map_err(|_| IO)?;
        out.sync_all().map_err(|_| IO)?;
        if out.metadata().map_err(|_| IO)?.len() > MAX_ZIP as u64 {
            return Err(LARGE);
        }
        Ok(())
    })();
    if result.is_err() {
        let _ = fs::remove_file(dest);
    }
    result
}

struct Stage(PathBuf);
impl Drop for Stage {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}
#[derive(Default)]
pub struct Pending(Mutex<Option<(String, Stage)>>);

fn unpack(bytes: &[u8], root: &Path) -> Result<(Summary, Stage)> {
    if bytes.len() > MAX_ZIP {
        return Err(LARGE);
    }
    let mut zip = ZipArchive::new(Cursor::new(bytes)).map_err(|_| BAD)?;
    if zip.len() < 2 || zip.len() > MAX_ENTRIES + 1 {
        return Err(BAD);
    }
    let mut list = Vec::new();
    zip.by_name(HEADER)
        .map_err(|_| BAD)?
        .take(5_000_001)
        .read_to_end(&mut list)
        .map_err(|_| BAD)?;
    if list.len() > 5_000_000 {
        return Err(BAD);
    }
    let files: BTreeSet<String> = serde_json::from_slice(&list).map_err(|_| BAD)?;
    if files.len() + 1 != zip.len() || !files.iter().all(|n| allowed(n)) {
        return Err(BAD);
    }
    let parent = root.parent().ok_or(IO)?;
    fs::create_dir_all(parent).map_err(|_| IO)?;
    let path = parent.join(format!(".astro-import-{}", Uuid::new_v4()));
    fs::create_dir(&path).map_err(|_| IO)?;
    let stage = Stage(path);
    let mut summary = Summary {
        token: Uuid::new_v4().to_string(),
        ..Default::default()
    };
    let mut total = 0;
    for name in files {
        let mut entry = zip
            .by_name(&format!("LiteCharts/{name}"))
            .map_err(|_| BAD)?;
        if !entry.is_file() || entry.is_symlink() || entry.encrypted() {
            return Err(BAD);
        }
        let size = entry.size();
        if size > MAX_FILE || size + total > MAX_TOTAL || (chart_file(&name) && size > crate::LIMIT)
        {
            return Err(LARGE);
        }
        let mut data = Vec::new();
        entry
            .by_ref()
            .take(size + 1)
            .read_to_end(&mut data)
            .map_err(|_| BAD)?;
        if data.len() as u64 != size {
            return Err(BAD);
        }
        total += size;
        validate(&name, &data, &mut summary)?;
        let file = stage.0.join(name);
        fs::create_dir_all(file.parent().ok_or(IO)?).map_err(|_| IO)?;
        let mut out = File::create_new(file).map_err(|_| IO)?;
        out.write_all(&data)
            .and_then(|_| out.sync_all())
            .map_err(|_| IO)?;
    }
    Ok((summary, stage))
}

fn install(root: &Path, stage: Stage) -> Result<Option<PathBuf>> {
    let old = if root.try_exists().map_err(|_| IO)? {
        if !root.symlink_metadata().map_err(|_| IO)?.is_dir() {
            return Err(IO);
        }
        let backup = root.with_file_name(format!("LiteCharts-backup-{}", Uuid::new_v4()));
        fs::rename(root, &backup).map_err(|_| IO)?;
        Some(backup)
    } else {
        None
    };
    if fs::rename(&stage.0, root).is_err() {
        if let Some(b) = old {
            fs::rename(b,root).map_err(|_|"Не удалось вернуть папку. Исходные данные сохранены в LiteCharts-backup рядом с LiteCharts.")?
        }
        return Err(IO);
    }
    Ok(old)
}
#[tauri::command]
pub async fn export_profile(app: tauri::AppHandle, folder: State<'_, Archive>) -> Result<String> {
    let root = folder.0.clone();
    let downloads = app
        .path()
        .download_dir()
        .map_err(|_| "Нет доступа к папке загрузок.")?;
    tauri::async_runtime::spawn_blocking(move || {
        fs::create_dir_all(&downloads).map_err(|_| IO)?;
        let t = time::OffsetDateTime::now_utc();
        let path = downloads.join(format!(
            "Astro-Lite-Profile-{}-{:02}{:02}{:02}-{}.zip",
            t.date(),
            t.hour(),
            t.minute(),
            t.second(),
            &Uuid::new_v4().to_string()[..8]
        ));
        export(&root, &path)?;
        Ok(path.display().to_string())
    })
    .await
    .map_err(|_| IO)?
}
#[tauri::command]
pub async fn inspect_profile(
    request: tauri::ipc::Request<'_>,
    folder: State<'_, Archive>,
    pending: State<'_, Pending>,
) -> Result<Summary> {
    let tauri::ipc::InvokeBody::Raw(body) = request.body() else {
        return Err(BAD);
    };
    if body.len() > MAX_ZIP {
        return Err(LARGE);
    }
    let root = folder.0.clone();
    let bytes = body.clone();
    let (summary, stage) = tauri::async_runtime::spawn_blocking(move || unpack(&bytes, &root))
        .await
        .map_err(|_| BAD)??;
    *pending.0.lock().map_err(|_| IO)? = Some((summary.token.clone(), stage));
    Ok(summary)
}
#[tauri::command]
pub fn apply_profile(
    folder: State<Archive>,
    pending: State<Pending>,
    token: String,
    confirm: bool,
) -> Result<Option<String>> {
    let mut slot = pending.0.lock().map_err(|_| IO)?;
    if !slot.as_ref().is_some_and(|(key, _)| key == &token) {
        return Err(BAD);
    }
    let (_, stage) = slot.take().ok_or(BAD)?;
    if !confirm {
        return Ok(None);
    }
    Ok(install(&folder.0, stage)?.map(|p| p.display().to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;
    fn scratch() -> Stage {
        let path = std::env::temp_dir().join(Uuid::new_v4().to_string());
        fs::create_dir(&path).unwrap();
        Stage(path)
    }
    #[test]
    fn full_transfer_and_rollback() {
        let dir = scratch();
        let root = dir.0.join("LiteCharts");
        let dest = dir.0.join("export.zip");
        for folder in ["Chats", "Natives"] {
            fs::create_dir_all(root.join(folder)).unwrap()
        }
        fs::write(root.join("settings.json"), r#"{"version":4,"rules":{}}"#).unwrap();
        fs::write(
            root.join("1234567890123.astro"),
            r#"{"version":2,"input":{"date":"2000-01-01T10:00"}}"#,
        )
        .unwrap();
        fs::write(
            root.join("groups.json"),
            r#"{"revision":"a","paths":["A"],"cards":{"1234567890123.astro":"A"}}"#,
        )
        .unwrap();
        let native = crate::ai::hash("sample");
        fs::write(
            root.join(format!("Chats/{native}.json")),
            r#"[[{"question":"Q","answer":"A","methods":[]}]]"#,
        )
        .unwrap();
        fs::write(
            root.join(format!("Natives/{native}.json")),
            r#"[{"events":[],"results":[],"forecasts":[]}]"#,
        )
        .unwrap();
        fs::write(root.join("unrelated.tmp"), b"omit").unwrap();
        export(&root, &dest).unwrap();
        let data = fs::read(dest).unwrap();
        let (info, stage) = unpack(&data, &root).unwrap();
        assert_eq!(
            (info.cards, info.chats, info.natives, info.groups),
            (1, 1, 1, true)
        );
        assert!(!stage.0.join("unrelated.tmp").exists());
        let old = install(&root, stage).unwrap().unwrap();
        for name in collect(&old).unwrap() {
            assert_eq!(
                fs::read(old.join(&name)).unwrap(),
                fs::read(root.join(name)).unwrap()
            )
        }
        assert!(install(&root, Stage(dir.0.join("missing"))).is_err());
        assert!(root.join("groups.json").is_file());
        let (_, staged) = unpack(&data, &root).unwrap();
        let path = staged.0.clone();
        drop(staged);
        assert!(!path.exists())
    }
    #[test]
    fn reject_foreign_and_broken_archives() {
        let dir = scratch();
        for name in [
            "../other",
            "Chats/../../other",
            r"C:\other",
            "unrelated.tmp",
            "settings.json",
            "Natives/unknown.json",
        ] {
            let mut zip = ZipWriter::new(Cursor::new(Vec::new()));
            let options = SimpleFileOptions::default();
            zip.start_file(HEADER, options).unwrap();
            zip.write_all(&serde_json::to_vec(&[name]).unwrap())
                .unwrap();
            zip.start_file(format!("LiteCharts/{name}"), options)
                .unwrap();
            zip.write_all(b"broken").unwrap();
            let bytes = zip.finish().unwrap().into_inner();
            assert!(unpack(&bytes, &dir.0.join("LiteCharts")).is_err());
            assert_eq!(dir.0.read_dir().unwrap().count(), 0);
        }
    }
}
