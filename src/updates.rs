use serde::Deserialize;
use sha2::{Digest, Sha256};
use std::{io::Write, time::Duration};
use tauri::Manager;

const API: &str = "https://api.github.com/repos/a1xp0p/astro-lite/releases/latest";
const ROOT: &str = "https://github.com/a1xp0p/astro-lite/releases";
#[derive(Deserialize)]
struct Release {
    tag_name: String,
    draft: bool,
    prerelease: bool,
    assets: Vec<Asset>,
}
#[derive(Deserialize)]
struct Asset {
    name: String,
    size: u64,
    digest: Option<String>,
}
fn version(s: &str) -> Option<[u32; 3]> {
    let mut parts = s.split('.');
    let mut v = [0; 3];
    for n in &mut v {
        let p = parts.next()?;
        *n = p.parse().ok()?;
        if n.to_string() != p {
            return None;
        }
    }
    parts.next().is_none().then_some(v)
}
fn package() -> Option<&'static str> {
    if cfg!(target_os = "macos") {
        Some("macOS-Universal.zip")
    } else if cfg!(all(windows, target_arch = "x86_64")) {
        Some(
            if std::env::current_exe()
                .ok()?
                .parent()?
                .join("portable.flag")
                .is_file()
            {
                "Windows-x64-Portable.zip"
            } else {
                "Windows-x64-Setup.msi"
            },
        )
    } else {
        None
    }
}
fn client(seconds: u64) -> Result<reqwest::Client, ()> {
    reqwest::Client::builder()
        .user_agent(concat!("Astro-Lite/", env!("CARGO_PKG_VERSION")))
        .https_only(true)
        .connect_timeout(Duration::from_secs(3))
        .timeout(Duration::from_secs(seconds))
        .build()
        .map_err(|_| ())
}
const CHECK_ERROR: &str =
    "Не удалось проверить обновления. Проверьте подключение или повторите позже.";
async fn latest() -> Result<Option<(String, Option<Asset>)>, &'static str> {
    let r: Release = client(6)
        .map_err(|_| CHECK_ERROR)?
        .get(API)
        .send()
        .await
        .and_then(|response| response.error_for_status())
        .map_err(|_| CHECK_ERROR)?
        .json()
        .await
        .map_err(|_| CHECK_ERROR)?;
    if r.tag_name.strip_prefix('v').and_then(version).is_none() || r.draft || r.prerelease {
        return Err(CHECK_ERROR);
    }
    Ok(select_release(r, package(), env!("CARGO_PKG_VERSION")))
}
fn select_release(
    r: Release,
    platform: Option<&str>,
    installed: &str,
) -> Option<(String, Option<Asset>)> {
    let v = r.tag_name.strip_prefix('v')?;
    if r.draft || r.prerelease || version(v)? <= version(installed)? {
        return None;
    }
    let asset = platform.and_then(|kind| {
        r.assets.into_iter().find(|a| {
            a.name == format!("Astro-Lite-{v}-{kind}")
                && (1..=200_000_000).contains(&a.size)
                && a.digest
                    .as_ref()
                    .is_some_and(|s| s.starts_with("sha256:") && s.len() == 71)
        })
    });
    Some((v.into(), asset))
}
#[tauri::command]
pub async fn latest_release() -> Result<Option<(String, String)>, &'static str> {
    Ok(latest()
        .await?
        .map(|(v, a)| (v, a.map(|x| x.name).unwrap_or_default())))
}
#[tauri::command]
pub async fn get_update(app: tauri::AppHandle, version: String) -> Result<String, &'static str> {
    let err = "Не удалось загрузить обновление. Проверьте подключение и повторите попытку.";
    let (v, asset) = latest().await?.ok_or(err)?;
    if version != v {
        return Err("Релиз изменился. Перезапустите программу.");
    }
    let Some(asset) = asset else {
        let url = format!("{ROOT}/tag/v{v}");
        #[cfg(windows)]
        let mut cmd = std::process::Command::new("explorer.exe");
        #[cfg(target_os = "macos")]
        let mut cmd = std::process::Command::new("open");
        #[cfg(not(any(windows, target_os = "macos")))]
        let mut cmd = std::process::Command::new("xdg-open");
        cmd.arg(url).spawn().map_err(|_| err)?;
        return Ok("Открыта страница релиза на GitHub.".into());
    };
    let name = asset.name;
    let mut response = client(300)
        .map_err(|_| err)?
        .get(format!("{ROOT}/download/v{v}/{name}"))
        .send()
        .await
        .map_err(|_| err)?
        .error_for_status()
        .map_err(|_| err)?;
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| err)? {
        if bytes.len() + chunk.len() > asset.size as usize {
            return Err(err);
        }
        bytes.extend_from_slice(&chunk)
    }
    if bytes.len() != asset.size as usize
        || Some(format!(
            "sha256:{}",
            Sha256::digest(&bytes)
                .iter()
                .map(|b| format!("{b:02x}"))
                .collect::<String>()
        )) != asset.digest
    {
        return Err("Контрольная сумма или размер не совпали. Файл отклонён.");
    }
    #[cfg(all(windows, target_arch = "x86_64"))]
    if name.ends_with("Portable.zip") {
        tauri::async_runtime::spawn_blocking(move || crate::portable::prepare(bytes, v))
            .await
            .map_err(|_| "Не удалось подготовить обновление.")??;
        app.exit(0);
        return Ok("Устанавливаем обновление и перезапускаем Astro Lite…".into());
    }
    let io = "Не удалось сохранить файл в Загрузки.";
    let folder = app.path().download_dir().map_err(|_| io)?;
    let dir = folder.join(format!("Astro-Lite-{v}-{}", uuid::Uuid::new_v4().simple()));
    std::fs::create_dir(&dir).map_err(|_| io)?;
    let path = dir.join(&name);
    let mut file = std::fs::File::create_new(&path).map_err(|_| io)?;
    file.write_all(&bytes).map_err(|_| io)?;
    drop(file);
    #[cfg(windows)]
    if name.ends_with(".msi") {
        if std::process::Command::new("msiexec.exe")
            .arg("/i")
            .arg(&path)
            .spawn()
            .is_ok()
        {
            return Ok("Установщик запущен. Сохраните изменения и закройте Astro Lite для завершения обновления.".into());
        }
    } else {
        let _ = std::process::Command::new("explorer.exe").arg(&dir).spawn();
    }
    #[cfg(target_os = "macos")]
    let _ = std::process::Command::new("open").arg(&dir).spawn();

    Ok(format!(
        "SHA-256 проверен. Закройте Astro Lite и обновите приложение из файла {}.",
        path.display()
    ))
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn release_selection() {
        let release = |draft, prerelease| Release {
            tag_name: "v1.10.0".into(),
            draft,
            prerelease,
            assets: vec![Asset {
                name: "Astro-Lite-1.10.0-Windows-x64-Portable.zip".into(),
                size: 123,
                digest: Some(format!("sha256:{}", "b".repeat(64))),
            }],
        };
        let target = Some("Windows-x64-Portable.zip");
        assert!(select_release(release(true, false), target, "1.0.0").is_none());
        assert!(select_release(release(false, true), target, "1.0.0").is_none());
        assert!(select_release(release(false, false), target, "1.10.0").is_none());
        assert!(
            select_release(release(false, false), target, "1.9.0")
                .unwrap()
                .1
                .is_some()
        );
        assert!(
            select_release(release(false, false), Some("macOS-Universal.zip"), "1.0.0")
                .unwrap()
                .1
                .is_none()
        );
    }
    #[test]
    fn stable_versions() {
        assert!(version("0.10.0") > version("0.9.9"));
        for v in ["1.0.0-beta", "1.2", "../file", "2.1.0.1", "+1.2.3"] {
            assert_eq!(version(v), None)
        }
    }
}
