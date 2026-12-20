use super::{Archive, State};
use serde::Serialize;
use serde_json::Value;

pub struct Bank(Vec<(String, &'static str)>);
fn key(s: &str) -> String {
    s.to_lowercase().replace('ё', "е")
}
impl Bank {
    pub fn load() -> Self {
        Self(
            include_str!("../data/databank.txt")
                .lines()
                .map(|line| {
                    let f: Vec<_> = line.split('|').collect();
                    let d = f[1];
                    (
                        key(&format!(
                            "{} {} {}.{}.{}",
                            f[0],
                            f[5],
                            &d[6..8],
                            &d[4..6],
                            &d[0..4]
                        )),
                        line,
                    )
                })
                .collect(),
        )
    }
    fn find(&self, q: &str, start: usize) -> Page {
        let q = key(q);
        let words = q.split_whitespace().collect::<Vec<_>>();
        let mut total = 0;
        let mut items = vec![];
        for (index, line) in &self.0 {
            if words.iter().all(|w| index.contains(w)) {
                if total >= start && items.len() < 60 {
                    items.push(*line)
                }
                total += 1;
            }
        }
        Page { items, total }
    }
}
#[derive(Serialize)]
pub struct Page {
    items: Vec<&'static str>,
    total: usize,
}
#[tauri::command]
pub fn databank(bank: State<Bank>, q: String, start: usize) -> Page {
    bank.find(&q, start)
}

#[tauri::command]
pub async fn my_charts(folder: State<'_, Archive>) -> Result<Vec<Value>, String> {
    let dir = folder.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let folder = Archive(dir);
        let names = super::archive(&folder)?;
        let mut rows = Vec::new();
        for name in names {
            let row = folder
                .read(&name)
                .and_then(|s| {
                    let mut row = serde_json::from_str::<Value>(&s).ok()?;
                    row.as_object_mut()?.insert(
                        "source".into(),
                        serde_json::to_value(super::ChartSource::new(name.clone(), &s)).ok()?,
                    );
                    Some(row)
                })
                .map(super::atlas_update::chart);
            rows.push(row.unwrap_or_else(|| serde_json::json!({"error":name})));
        }
        Ok::<_, String>(rows)
    })
    .await
    .map_err(|_| "Не удалось открыть библиотеку.".to_string())?
}
#[test]
fn bank_search() {
    let b = Bank::load();
    assert_eq!(b.find("", 0).total, 51446);
    assert_eq!(b.find("", 60).items.len(), 60);
    assert!(
        b.find("tori AMOS 1963", 0)
            .items
            .iter()
            .any(|r| r.starts_with("Amos, Tori|"))
    );
    assert!(b.find("азъневероятно", 0).items.is_empty());
}
