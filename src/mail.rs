use std::time::Duration;

fn https_client() -> reqwest::ClientBuilder {
    reqwest::Client::builder()
        .https_only(true)
        .redirect(reqwest::redirect::Policy::none())
        .retry(reqwest::retry::never())
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(60))
}

async fn post_feedback(
    client: reqwest::Client,
    url: &str,
    subject: &str,
    body: &str,
    reply: &str,
) -> Result<(), &'static str> {
    let response = client
        .post(url)
        .json(&serde_json::json!({
            "version":env!("CARGO_PKG_VERSION"),"subject":subject,"body":body,"reply":reply
        }))
        .send()
        .await
        .map_err(|_| "Нет подтверждения от сервера обратной связи. Проверьте подключение.")?;
    match response.status().as_u16() {
        200 => {
            let result: serde_json::Value = response
                .json()
                .await
                .map_err(|_| "Не удалось подтвердить отправку.")?;
            if result["sent"] == true {
                Ok(())
            } else {
                Err("Сервер не подтвердил отправку.")
            }
        }
        400 | 413 => Err("Проверьте тему, адрес для ответа и текст сообщения."),
        429 => Err("Лимит сообщений исчерпан. Повторите через 10 минут."),
        _ => Err("Сервис обратной связи временно недоступен."),
    }
}

#[tauri::command]
pub async fn feedback(subject: String, body: String, reply: String) -> Result<(), &'static str> {
    let client = https_client()
        .build()
        .map_err(|_| "Не удалось подготовить HTTPS-соединение.")?;
    post_feedback(
        client,
        "https://betaver.ru/api/feedback/index.php",
        &subject,
        &body,
        &reply,
    )
    .await
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    #[ignore = "Checks the deployed endpoint with an empty message that cannot send mail"]
    fn https_validation() {
        let result =
            tauri::async_runtime::block_on(feedback(String::new(), String::new(), String::new()));
        assert_eq!(
            result,
            Err("Проверьте тему, адрес для ответа и текст сообщения.")
        );
    }
}
