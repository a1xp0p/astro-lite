//! Windows Portable update transaction. Only the four shipped files are replaced.
//! The running application and its replacement never share a writable executable.
use std::{
    env,
    fs::{self, File},
    io::{self, Cursor, Read, Write},
    path::{Path, PathBuf},
    process::{Child, Command},
    thread,
    time::Duration,
};
use uuid::Uuid;
use windows_sys::Win32::{
    Foundation::{CloseHandle, WAIT_OBJECT_0},
    System::Threading::{OpenProcess, PROCESS_SYNCHRONIZE, WaitForSingleObject},
    UI::WindowsAndMessaging::{MB_ICONERROR, MessageBoxW},
};
const EXE: &str = "AstroLite.exe";
const HELPER: &str = "AstroUpdate.exe";
const FILES: [&str; 4] = ["README.md", "START.txt", "OFL-License.txt", EXE];
const FLAG: &str = "portable.flag";
const TOKEN: &str = "ASTRO_UPDATE_SESSION";
const FAILED: &str = "ASTRO_UPDATE_ROLLBACK";
const LIMIT: u64 = 160_000_000;
const INVALID: &str =
    "Архив Portable повреждён или имеет неизвестный формат. Программа не изменена.";
const PREPARE: &str = "Не удалось подготовить обновление. Проверьте права на папку, свободное место и закройте другие копии программы.";

fn stage_path(root: &Path, id: Uuid) -> PathBuf {
    root.join(format!(".astro-update-{id}"))
}
fn extract(bytes: &[u8], version: &str, out: &Path) -> Result<(), &'static str> {
    let mut zip = zip::ZipArchive::new(Cursor::new(bytes)).map_err(|_| INVALID)?;
    if zip.len() != FILES.len() + 1 {
        return Err(INVALID);
    }
    for name in FILES.into_iter().chain([FLAG]) {
        let mut entry = zip
            .by_name(&format!("Astro-Lite-{version}-Portable/{name}"))
            .map_err(|_| INVALID)?;
        if !entry.is_file() || entry.is_symlink() || entry.encrypted() {
            return Err(INVALID);
        }
        let size = entry.size();
        if name == FLAG {
            if size != 0 {
                return Err(INVALID);
            }
            continue;
        }
        let max = if name == EXE { LIMIT } else { 2_000_000 };
        if size == 0 || size > max {
            return Err(INVALID);
        }
        let mut file = File::create_new(out.join(name)).map_err(|_| PREPARE)?;
        if name == EXE {
            let mut magic = [0; 2];
            entry.read_exact(&mut magic).map_err(|_| INVALID)?;
            if &magic != b"MZ" {
                return Err(INVALID);
            }
            file.write_all(&magic).map_err(|_| PREPARE)?;
        }
        let remaining = size - if name == EXE { 2 } else { 0 };
        if io::copy(&mut entry.take(remaining + 1), &mut file).map_err(|_| INVALID)? != remaining {
            return Err(INVALID);
        }
        file.sync_all().map_err(|_| PREPARE)?;
    }
    Ok(())
}

// The updater is a temporary copy of this version, started before requesting exit.
// No shell, external archiver or elevated process is involved.
pub fn prepare(bytes: Vec<u8>, version: String) -> Result<(), &'static str> {
    let exe = env::current_exe().map_err(|_| PREPARE)?;
    let root = exe.parent().ok_or(PREPARE)?;
    if !exe.file_name().is_some_and(|s| s.eq_ignore_ascii_case(EXE)) {
        return Err("Для автообновления верните программе имя AstroLite.exe.");
    }
    if !root.join(FLAG).is_file() {
        return Err(PREPARE);
    }
    let stage = stage_path(root, Uuid::new_v4());
    fs::create_dir(&stage).map_err(|_| PREPARE)?;
    let result = (|| {
        let new = stage.join("new");
        let old = stage.join("old");
        fs::create_dir(&new)
            .and_then(|_| fs::create_dir(&old))
            .map_err(|_| PREPARE)?;
        extract(&bytes, &version, &new)?;
        for name in FILES {
            let dest = root.join(name);
            if dest.try_exists().map_err(|_| PREPARE)? {
                let meta = dest.symlink_metadata().map_err(|_| PREPARE)?;
                if !meta.is_file() || meta.permissions().readonly() {
                    return Err(PREPARE);
                }
                fs::copy(dest, old.join(name)).map_err(|_| PREPARE)?;
            }
        }
        let helper = stage.join(HELPER);
        fs::copy(&exe, &helper).map_err(|_| PREPARE)?;
        let mut child = Command::new(helper)
            .arg("--portable-update")
            .arg(std::process::id().to_string())
            .current_dir(root)
            .spawn()
            .map_err(|_| PREPARE)?;
        for _ in 0..200 {
            if stage.join("waiting").is_file() {
                File::create_new(stage.join("install")).map_err(|_| PREPARE)?;
                return Ok(());
            }
            if child.try_wait().map_err(|_| PREPARE)?.is_some() {
                break;
            }
            thread::sleep(Duration::from_millis(50));
        }
        Err(PREPARE)
    })();
    if result.is_err() {
        clean(&stage);
        let _ = fs::remove_file(stage.join(HELPER));
        let _ = fs::remove_dir(stage);
    }
    result
}

fn clean(stage: &Path) {
    for dir in ["old", "new"] {
        for name in FILES {
            let _ = fs::remove_file(stage.join(dir).join(name));
        }
        let _ = fs::remove_dir(stage.join(dir));
    }
    for name in ["waiting", "install", "started"] {
        let _ = fs::remove_file(stage.join(name));
    }
}

fn replace(from: &Path, to: &Path) -> io::Result<()> {
    // Antivirus scanners and WebView2 can keep handles open briefly after exit.
    for _ in 0..40 {
        match fs::rename(from, to) {
            Err(e) if matches!(e.raw_os_error(), Some(5 | 32 | 33)) => {
                thread::sleep(Duration::from_millis(100))
            }
            other => return other,
        }
    }
    fs::rename(from, to)
}
fn launch(root: &Path, id: Uuid, rollback: bool) -> io::Result<Child> {
    Command::new(root.join(EXE))
        .current_dir(root)
        .env(TOKEN, id.to_string())
        .env(FAILED, if rollback { "1" } else { "0" })
        .spawn()
}

fn transaction(
    root: &Path,
    stage: &Path,
    start: impl FnOnce() -> io::Result<()>,
) -> io::Result<bool> {
    let mut changed = Vec::new();
    let result = (|| {
        for name in FILES {
            replace(&stage.join("new").join(name), &root.join(name))?;
            changed.push(name);
        }
        start()
    })();
    if result.is_ok() {
        return Ok(true);
    }
    for name in changed.into_iter().rev() {
        let backup = stage.join("old").join(name);
        if backup.try_exists()? {
            replace(&backup, &root.join(name))?
        } else {
            fs::remove_file(root.join(name))?
        }
    }
    Ok(false)
}

fn install(stage: &Path, id: Uuid, parent: u32) -> io::Result<()> {
    let root = stage.parent().ok_or(io::ErrorKind::InvalidInput)?;
    if stage != stage_path(root, id) || !root.join(FLAG).is_file() || !root.join(EXE).is_file() {
        return Err(io::ErrorKind::InvalidInput.into());
    }
    // SAFETY: this handle has synchronization rights only and is closed once.
    let handle = unsafe { OpenProcess(PROCESS_SYNCHRONIZE, 0, parent) };
    if handle.is_null() {
        return Err(io::Error::last_os_error());
    }
    let ready = File::create_new(stage.join("waiting"));
    let exited = unsafe {
        let r = WaitForSingleObject(handle, 30000);
        CloseHandle(handle);
        r == WAIT_OBJECT_0
    };
    drop(ready?);
    if !exited || !stage.join("install").is_file() || !root.join(FLAG).is_file() {
        return Err(io::ErrorKind::Interrupted.into());
    }
    let installed = transaction(root, stage, || {
        let mut child = launch(root, id, false)?;
        for _ in 0..600 {
            if stage.join("started").is_file() {
                return Ok(());
            }
            if matches!(child.try_wait(), Ok(Some(_))) {
                return Err(io::ErrorKind::ConnectionAborted.into());
            }
            thread::sleep(Duration::from_millis(100));
        }
        // Never replace a live process, even on a very slow computer.
        Ok(())
    })?;
    if !installed {
        launch(root, id, true)?;
    }
    clean(stage);
    Ok(())
}

pub fn helper() -> bool {
    let Ok(exe) = env::current_exe() else {
        return false;
    };
    if exe.file_name().is_none_or(|s| s != HELPER)
        || env::args_os().nth(1).as_deref() != Some("--portable-update".as_ref())
    {
        return false;
    }
    let Some(stage) = exe.parent() else {
        return true;
    };
    let Some(id) = stage
        .file_name()
        .and_then(|n| n.to_str())
        .and_then(|n| n.strip_prefix(".astro-update-"))
        .and_then(|s| Uuid::parse_str(s).ok())
    else {
        return true;
    };
    if let Some(pid) = env::args_os().nth(2).and_then(|s| s.to_str()?.parse().ok()) {
        if install(stage, id, pid).is_err() {
            error(&format!(
                "Обновление не завершено. Карты и настройки сохранены. Папка резервной копии — {}",
                stage.join("old").display()
            ));
        }
    }
    true
}
fn error(text: &str) {
    let wide: Vec<_> = text.encode_utf16().chain([0]).collect();
    let title: Vec<_> = "Astro Lite\0".encode_utf16().collect();
    // SAFETY: both UTF-16 buffers live until MessageBoxW returns.
    unsafe {
        MessageBoxW(
            std::ptr::null_mut(),
            wide.as_ptr(),
            title.as_ptr(),
            MB_ICONERROR,
        );
    }
}

// Called once the replacement has initialized its interface.
pub fn started() {
    let Some(id) = env::var(TOKEN).ok().and_then(|s| Uuid::parse_str(&s).ok()) else {
        return;
    };
    let Ok(exe) = env::current_exe() else { return };
    let Some(root) = exe.parent() else { return };
    let stage = stage_path(root, id);
    if !stage.join(HELPER).is_file() {
        return;
    }
    let _ = File::create_new(stage.join("started"));
    thread::spawn(move || {
        for _ in 0..150 {
            thread::sleep(Duration::from_millis(200));
            if fs::remove_file(stage.join(HELPER)).is_ok() {
                let _ = fs::remove_file(stage.join("started"));
                let _ = fs::remove_dir(&stage);
                break;
            }
        }
        if env::var(FAILED).as_deref() == Ok("1") {
            error("Не удалось установить обновление. Восстановлена предыдущая версия Astro Lite.")
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    fn fixture() -> (PathBuf, PathBuf) {
        let root = env::temp_dir().join(format!("astro-test-{}", Uuid::new_v4()));
        let stage = stage_path(&root, Uuid::new_v4());
        fs::create_dir_all(stage.join("new")).unwrap();
        fs::create_dir(stage.join("old")).unwrap();
        fs::create_dir(root.join("Profiles")).unwrap();
        fs::write(root.join("Profiles/settings.json"), "preserved").unwrap();
        fs::write(root.join(FLAG), "").unwrap();
        for name in FILES {
            fs::write(root.join(name), "original").unwrap();
            fs::write(stage.join("old").join(name), "original").unwrap();
            fs::write(stage.join("new").join(name), "updated").unwrap();
        }
        (root, stage)
    }
    fn check(root: &Path, expected: &str) {
        for name in FILES {
            assert_eq!(fs::read_to_string(root.join(name)).unwrap(), expected)
        }
        assert!(root.join(FLAG).is_file());
        assert_eq!(
            fs::read_to_string(root.join("Profiles/settings.json")).unwrap(),
            "preserved"
        );
        fs::remove_dir_all(root).unwrap()
    }
    #[test]
    fn update_keeps_profile() {
        let (root, stage) = fixture();
        assert!(transaction(&root, &stage, || Ok(())).unwrap());
        check(&root, "updated")
    }
    #[test]
    fn failed_restart_restores_all_files() {
        let (root, stage) = fixture();
        assert!(!transaction(&root, &stage, || Err(io::ErrorKind::InvalidData.into())).unwrap());
        check(&root, "original")
    }
    #[test]
    fn interrupted_replace_restores_previous_files() {
        let (root, stage) = fixture();
        fs::remove_file(stage.join("new").join(EXE)).unwrap();
        assert!(!transaction(&root, &stage, || panic!()).unwrap());
        check(&root, "original")
    }
    #[test]
    fn reject_profile_and_traversal_entries() {
        for unsafe_path in ["Profiles/settings.json", "../AstroLite.exe"] {
            let (root, stage) = fixture();
            let mut writer = zip::ZipWriter::new(Cursor::new(Vec::new()));
            for name in [unsafe_path, FLAG, FILES[1], FILES[2], EXE] {
                writer
                    .start_file(
                        format!("Astro-Lite-1.0.0-Portable/{name}"),
                        zip::write::SimpleFileOptions::default(),
                    )
                    .unwrap();
                if name != FLAG {
                    writer.write_all(b"MZpayload").unwrap()
                }
            }
            let zip = writer.finish().unwrap().into_inner();
            assert_eq!(extract(&zip, "1.0.0", &stage), Err(INVALID));
            check(&root, "original")
        }
    }
}
