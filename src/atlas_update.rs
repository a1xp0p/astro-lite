use serde_json::Value;
use std::collections::HashMap;
use std::sync::LazyLock;

const ROWS: &str = include_str!("../data/city-aliases.txt");
type Key = (&'static str, &'static str, i64, i64);
fn micro(deg: f64) -> i64 {
    (deg * 1e6).round() as i64
}
static MOVED: LazyLock<HashMap<Key, (f64, f64)>> = LazyLock::new(|| {
    ROWS.lines()
        .filter_map(|line| {
            let (a, b) = line.split_once('~')?;
            let old: Vec<_> = a.split('|').collect();
            let new: Vec<_> = b.split('|').collect();
            if old[3].is_empty() {
                return None;
            }
            Some((
                (
                    old[0],
                    old[3],
                    micro(old[4].parse().ok()?),
                    micro(old[5].parse().ok()?),
                ),
                (new[4].parse().ok()?, new[5].parse().ok()?),
            ))
        })
        .collect()
});

// Снимки карт не содержат ссылок 1С. Сопоставляем только точное старое место.
pub fn chart(mut row: Value) -> Value {
    for k in ["input", "second", "meeting"] {
        let Some(x) = row.get_mut(k) else { continue };
        if let (Some(place), Some(zone), Some(lat), Some(lon)) = (
            x["place"].as_str(),
            x["zone"].as_str(),
            x["lat"].as_f64(),
            x["lon"].as_f64(),
        ) && let Some(&(y, z)) = MOVED.get(&(place, zone, micro(lat), micro(lon)))
        {
            x["lat"] = y.into();
            x["lon"] = z.into();
        }
    }
    row
}

pub fn settings(mut value: Value) -> Value {
    if let Some(edits) = value.get_mut("cities").and_then(Value::as_object_mut) {
        for (old, new) in ROWS.lines().filter_map(|s| s.split_once('~')) {
            if let Some(v) = edits.remove(old) {
                edits.entry(new).or_insert(v);
            }
        }
    }
    value
}
#[test]
fn migrate_both_rings() {
    let x = serde_json::json!({"place":"Воронеж","zone":"USSR11","lat":51.666667,"lon":39.166667,"offset":10800});
    let y = chart(serde_json::json!({"input":x,"second":x}));
    assert_eq!(y["input"]["lat"], 51.666389);
    assert_eq!(y["second"]["lon"], 39.17);
    assert_eq!(y["second"]["offset"], 10800);
    assert_eq!(y, chart(y.clone()));
    let mut original = serde_json::json!({"input":x});
    original["input"]["zone"] = "".into();
    assert_eq!(chart(original.clone()), original);
}
