use super::{Archive, State, chart_file};
use serde::{Deserialize, Serialize};
use std::{
    collections::{BTreeMap, BTreeSet},
    fs,
    io::Write,
};

#[derive(Default, Serialize, Deserialize, PartialEq, Debug, Clone)]
pub struct Groups {
    revision: String,
    paths: BTreeSet<String>,
    cards: BTreeMap<String, String>,
}

impl Groups {
    fn load(folder: &Archive) -> Result<Self, &'static str> {
        let mut data: Self = match fs::read(folder.0.join("groups.json")) {
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Self::default()),
            Ok(bytes) => {
                serde_json::from_slice(&bytes).map_err(|_| "Повреждён файл groups.json.")?
            }
            Err(_) => return Err("Не удалось прочитать группы."),
        };
        data.validate()?;
        data.cards.retain(|name, _| folder.0.join(name).is_file());
        Ok(data)
    }

    pub(super) fn validate(&self) -> Result<(), &'static str> {
        for path in &self.paths {
            let (parent, name) = path.rsplit_once('/').unwrap_or(("", path));
            if name.trim().is_empty()
                || path.starts_with('/')
                || (!parent.is_empty() && !self.paths.contains(parent))
                || path.matches('/').count() >= 32
            {
                return Err("Проверьте название и вложенность группы (до 32 уровней).");
            }
        }
        if self
            .cards
            .iter()
            .any(|(name, path)| !chart_file(name) || !self.paths.contains(path))
        {
            return Err("Неизвестная карта или группа.");
        }
        Ok(())
    }

    fn save(mut self, folder: &Archive) -> Result<Self, &'static str> {
        self.validate()?;
        if Self::load(folder)?.revision != self.revision {
            return Err("Группы изменились. Откройте «Мои карты» заново.");
        }
        self.revision = uuid::Uuid::new_v4().to_string();
        let temp = folder.0.join(format!("groups-{}.tmp", self.revision));
        let write = || -> std::io::Result<()> {
            fs::create_dir_all(&folder.0)?;
            let mut f = fs::File::create_new(&temp)?;
            f.write_all(&serde_json::to_vec_pretty(&self)?)?;
            f.sync_all()?;
            drop(f);
            fs::rename(&temp, folder.0.join("groups.json"))
        };
        if write().is_err() {
            let _ = fs::remove_file(temp);
            return Err("Не удалось записать группы.");
        }
        Ok(self)
    }
}

#[tauri::command]
pub fn chart_groups(folder: State<Archive>) -> Result<Groups, &'static str> {
    Groups::load(&folder)
}
#[tauri::command]
pub fn save_groups(folder: State<Archive>, data: Groups) -> Result<Groups, &'static str> {
    data.save(&folder)
}

#[test]
fn nested_groups() {
    let a = Archive(std::env::temp_dir().join(uuid::Uuid::new_v4().to_string()));
    let file = a.save("test").unwrap();
    let mut groups = Groups::load(&a).unwrap();
    groups.paths.insert("A/B".into());
    assert!(groups.clone().save(&a).is_err());
    groups.paths.insert("A".into());
    groups.cards.insert(file.clone(), "A/B".into());
    let saved = groups.clone().save(&a).unwrap();
    assert!(groups.save(&a).is_err());
    assert_eq!(Groups::load(&a).unwrap(), saved);
    assert_eq!(a.read(&file).as_deref(), Some("test"));
    fs::remove_file(a.0.join(file)).unwrap();
    assert!(Groups::load(&a).unwrap().cards.is_empty());
    fs::remove_dir_all(a.0).unwrap();
}
