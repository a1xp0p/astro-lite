use crate::Archive;
use reqwest::Url;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::{fs, io::Write, sync::Mutex, time::Duration};
use tauri::State;
use tokio::sync::oneshot;
use uuid::Uuid;

pub(super) fn hash(data: &str) -> String {
    Sha256::digest(data.as_bytes())
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

fn endpoint(url: &str) -> Result<Url, String> {
    let u = Url::parse(url).map_err(|_| "Проверьте адрес API")?;
    let local = match u.host_str() {
        Some("localhost") => true,
        Some(h) => h
            .trim_matches(['[', ']'])
            .parse::<std::net::IpAddr>()
            .is_ok_and(|ip| ip.is_loopback()),
        None => false,
    };
    if !(u.scheme() == "https" || u.scheme() == "http" && local)
        || !u.username().is_empty()
        || u.password().is_some()
        || u.query().is_some()
        || u.fragment().is_some()
    {
        return Err(
            "Нужен адрес HTTPS без паролей и параметров. HTTP разрешён только на этом компьютере."
                .into(),
        );
    }
    Ok(u)
}
fn entry(url: &Url) -> Result<keyring::Entry, String> {
    keyring::Entry::new("ru.astroweb.lite", &hash(url.as_str()))
        .map_err(|_| "Системное хранилище ключей недоступно".into())
}
#[tauri::command]
pub async fn ai_key(url: String, action: String, key: Option<String>) -> Result<bool, String> {
    let u = endpoint(&url)?;
    tauri::async_runtime::spawn_blocking(move || {
        let e = entry(&u)?;
        let result = match action.as_str() {
            "check" => e.get_password().map(|s| !s.is_empty()),
            "save" => e
                .set_password(
                    key.as_deref()
                        .filter(|s| !s.is_empty())
                        .ok_or("Введите ключ")?,
                )
                .map(|_| true),
            "forget" => e.delete_credential().map(|_| false),
            _ => return Err(String::from("Неизвестное действие")),
        };
        match result {
            Ok(b) => Ok(b),
            Err(keyring::Error::NoEntry) if action != "save" => Ok(false),
            _ => Err("Ошибка доступа к системному хранилищу ключей".into()),
        }
    })
    .await
    .map_err(|_| "Ошибка хранилища")?
}

#[derive(Default)]
pub struct Job(Mutex<Option<oneshot::Sender<()>>>);
#[tauri::command]
pub fn ai_stop(job: State<Job>) {
    if let Some(tx) = job.0.lock().unwrap().take() {
        let _ = tx.send(());
    }
}

async fn complete(u: Url, auth: bool, timeout: u64, body: Value) -> Result<Value, String> {
    let client = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .no_proxy()
        .timeout(Duration::from_secs(timeout.clamp(5, 7200)))
        .build()
        .map_err(|_| "Не удалось создать клиент HTTP")?;
    let responses = u.path().trim_end_matches('/').ends_with("/responses");
    let mut post = client.post(u.clone()).json(&body);
    if auth {
        let key = tauri::async_runtime::spawn_blocking(move || {
            entry(&u)?
                .get_password()
                .map_err(|_| String::from("Укажите API-ключ для этого адреса в настройках ИИ"))
        })
        .await
        .map_err(|_| "Ошибка чтения ключа")??;
        post = post.bearer_auth(key);
    }
    let mut r = post.send().await.map_err(|e| {
        if e.is_timeout() {
            "Время ожидания ответа истекло"
        } else {
            "Не удалось подключиться. Проверьте адрес API и соединение."
        }
    })?;
    if !r.status().is_success() {
        let code = r.status().as_u16();
        let hint = match code {
            401 | 403 => "Проверьте ключ и права доступа",
            429 => "Проверьте лимиты провайдера",
            400 | 422 => "Проверьте модель, размер контекста и поддержку вызова инструментов",
            404 => "Проверьте адрес и модель",
            _ => "Сервис недоступен",
        };
        return Err(format!("HTTP {code}. {hint}."));
    }
    let mut data = Vec::new();
    while let Some(c) = r.chunk().await.map_err(|e| {
        if e.is_timeout() {
            "Время ожидания ответа истекло"
        } else {
            "Соединение прервано"
        }
    })? {
        if data.len() + c.len() > 4_000_000 {
            return Err("Слишком большой ответ".into());
        }
        data.extend_from_slice(&c)
    }
    let response: Value =
        serde_json::from_slice(&data).map_err(|_| "Ожидался ответ API в формате JSON")?;
    if responses {
        return parse_responses(&response);
    }
    let m = &response["choices"][0]["message"];
    if !m.is_object() {
        return Err("Провайдер не вернул сообщение Chat Completions".into());
    }
    Ok(
        json!({"content":m["content"],"tool_calls":m["tool_calls"],"usage":response["usage"],"reasoning_content":m["reasoning_content"],"finish":response["choices"][0]["finish_reason"],"truncated":response["choices"][0]["finish_reason"]=="length"}),
    )
}

fn parse_responses(response: &Value) -> Result<Value, String> {
    let output = response["output"]
        .as_array()
        .ok_or("Нет поля output в ответе Responses API")?;
    let mut calls = Vec::new();
    let mut texts = Vec::new();
    let mut replay = Vec::new();
    for item in output {
        match item["type"].as_str() {
            Some("function_call") => {
                calls.push(json!({"id":item["call_id"],"function":{"name":item["name"],"arguments":item["arguments"]}}));
                replay.push(item.clone());
            }
            Some("reasoning") => replay.push(item.clone()),
            Some("message") => {
                replay.push(item.clone());
                if let Some(parts) = item["content"].as_array() {
                    for p in parts {
                        if let Some(t) = p["text"].as_str().or_else(|| p["refusal"].as_str()) {
                            texts.push(t)
                        }
                    }
                }
            }
            _ => {}
        }
    }
    Ok(
        json!({"content":texts.join("\n"),"tool_calls":calls,"replay":replay,"usage":response["usage"],"finish":response["incomplete_details"]["reason"],"truncated":response["status"]=="incomplete"}),
    )
}

#[tauri::command]
pub async fn ai_request(
    job: State<'_, Job>,
    url: String,
    auth: bool,
    timeout: u64,
    body: Value,
) -> Result<Value, String> {
    let (tx, rx) = oneshot::channel();
    *job.0.lock().unwrap() = Some(tx);
    tokio::select! { _=rx=>Err("Запрос остановлен".into()), r=complete(endpoint(&url)?,auth,timeout,body)=>r }
}

fn history(folder: &Archive, native: &str, data: Option<Vec<Value>>) -> Result<Vec<Value>, String> {
    records(folder.0.join("Chats"), native, data)
}
fn records(
    dir: std::path::PathBuf,
    native: &str,
    data: Option<Vec<Value>>,
) -> Result<Vec<Value>, String> {
    let path = dir.join(format!("{}.json", hash(native)));
    if let Some(chats) = data {
        let write = || -> std::io::Result<()> {
            fs::create_dir_all(&dir)?;
            let tmp = dir.join(format!("{}.tmp", Uuid::new_v4()));
            let mut f = fs::File::create(&tmp)?;
            serde_json::to_writer(&mut f, &chats)?;
            f.flush()?;
            f.sync_all()?;
            drop(f);
            fs::rename(tmp, path)
        };
        write().map_err(|_| "Не удалось сохранить переписку на диск")?;
        Ok(vec![])
    } else {
        match fs::read(path) {
            Ok(bytes) => {
                serde_json::from_slice(&bytes).map_err(|_| "Повреждён файл диалогов".into())
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(vec![]),
            Err(_) => Err("Ошибка чтения переписки".into()),
        }
    }
}
#[tauri::command]
pub fn native_profile(
    folder: State<Archive>,
    native: String,
    data: Option<Vec<Value>>,
) -> Result<Vec<Value>, String> {
    records(folder.0.join("Natives"), &native, data).map_err(|_| {
        "Не удалось прочитать или записать профиль натива. Проверьте файл и права доступа."
            .to_string()
    })
}

#[tauri::command]
pub fn ai_history(
    folder: State<Archive>,
    native: String,
    data: Option<Vec<Value>>,
) -> Result<Vec<Value>, String> {
    history(&folder, &native, data)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn responses_round_trip() {
        let result=parse_responses(&json!({"output":[{"type":"reasoning","id":"r"},{"type":"function_call","call_id":"c","name":"get_reference","arguments":"{}"}]})).unwrap();
        assert_eq!(result["tool_calls"][0]["id"], "c");
        assert_eq!(result["replay"][0]["id"], "r");
        let answer=parse_responses(&json!({"output":[{"type":"message","content":[{"type":"output_text","text":"Готово"}]}]})).unwrap();
        assert_eq!(answer["content"], "Готово");
    }
    #[test]
    fn isolation() {
        let dir = Archive(std::env::temp_dir().join(Uuid::new_v4().to_string()));
        for n in ["A", "B", "A"] {
            history(&dir, n, Some(vec![json!(n)])).unwrap();
        }
        for n in ["A", "B"] {
            assert_eq!(history(&dir, n, None).unwrap(), vec![json!(n)])
        }
        assert!(history(&dir, "C", None).unwrap().is_empty());
        let profiles = dir.0.join("Natives");
        let life = vec![
            json!({"events":[{"start":"2020-03-07","end":"2020-09-10"}],"results":[{"shift":5}],"forecasts":[]}),
        ];
        records(profiles.clone(), "A", Some(life.clone())).unwrap();
        assert_eq!(records(profiles.clone(), "A", None).unwrap(), life);
        assert!(records(profiles, "B", None).unwrap().is_empty());
        assert_eq!(history(&dir, "A", None).unwrap(), vec![json!("A")]);
        fs::remove_dir_all(dir.0).unwrap();
    }
    #[test]
    fn addresses() {
        for url in [
            "http://localhost:11434/v1",
            "http://[::1]:8080/",
            "https://example.com/v1",
        ] {
            assert!(endpoint(url).is_ok())
        }
        for url in [
            "http://example.org",
            "https://example.org/?key=x",
            "file:///tmp/x",
        ] {
            assert!(endpoint(url).is_err())
        }
    }
    #[test]
    fn local_chat() {
        use std::{io::Read, net::TcpListener};
        let server = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = endpoint(&format!(
            "http://{}/v1/chat/completions",
            server.local_addr().unwrap()
        ))
        .unwrap();
        let handle = std::thread::spawn(move || {
            let (mut conn, _) = server.accept().unwrap();
            let mut buf = [0; 4096];
            let mut bytes = Vec::new();
            loop {
                let n = conn.read(&mut buf).unwrap();
                assert!(n > 0);
                bytes.extend(&buf[..n]);
                if bytes.ends_with(b"}") {
                    break;
                }
            }
            let req = String::from_utf8(bytes).unwrap();
            assert!(
                req.starts_with("POST /v1/chat/completions ")
                    && req.contains("get_reference")
                    && !req.contains("authorization:")
            );
            let body = r#"{"choices":[{"message":{"content":"OK"}}]}"#;
            write!(
                conn,
                "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n{}",
                body.len(),
                body
            )
            .unwrap()
        });
        let answer = tauri::async_runtime::block_on(complete(
            url,
            false,
            5,
            json!({"tools":["get_reference"]}),
        ))
        .unwrap();
        handle.join().unwrap();
        assert_eq!(answer["content"], "OK")
    }
}
