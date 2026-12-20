use std::{fs, io::Write};
fn main() {
    let mut files = fs::read_dir("raw")
        .unwrap()
        .map(|f| f.unwrap().path())
        .collect::<Vec<_>>();
    files.sort();
    let mut eph = Vec::new();
    let mut cities = vec![];
    let mut offsets = vec![];
    let mut excluded = 0;
    for file in files {
        let s = fs::read_to_string(&file).unwrap();
        match file.file_name().unwrap().to_str().unwrap().as_bytes()[0] {
            b'e' => {
                for row in s.lines() {
                    let mut it = row.split_whitespace().map(|x| x.parse::<i32>().unwrap());
                    assert_eq!(it.next().unwrap(), (eph.len() / 8 % 12) as i32);
                    let lon = it.next().unwrap();
                    assert!((0..=360000000).contains(&lon));
                    eph.extend(lon.to_le_bytes());
                    eph.extend(it.next().unwrap().to_le_bytes());
                }
            }
            b'a' => {
                for row in s.lines() {
                    let f: Vec<_> = row.split('|').collect();
                    assert_eq!(f.len(), 6, "{row}");
                    if f[4].parse::<f64>().unwrap().abs() > 90.
                        || f[5].parse::<f64>().unwrap().abs() > 180.
                        || f[0].trim().is_empty()
                    {
                        excluded += 1;
                        continue;
                    }
                    cities.push((f[0].to_lowercase().replace('ё', "е"), row.to_string()));
                }
            }
            b'z' => {
                for row in s.lines() {
                    let (zone, entry) = row.rsplit_once(' ').unwrap();
                    let (zone, stamp) = zone.rsplit_once(' ').unwrap();
                    offsets.push((
                        zone.to_string(),
                        stamp.parse::<u64>().unwrap(),
                        entry.parse::<i32>().unwrap(),
                    ));
                }
            }
            _ => panic!(),
        }
    }
    assert_eq!(eph.len(), 88024 * 96);
    // Поддерживаем исходную выгрузку и повторный импорт после чистки в 1С.
    let aliases: std::collections::HashMap<_, _> = include_str!("data/city-aliases.txt")
        .lines()
        .map(|line| line.split_once('~').unwrap())
        .collect();
    for (_, row) in &mut cities {
        if let Some(new) = aliases.get(row.as_str()) {
            *row = (*new).to_owned()
        }
    }
    cities.sort();
    cities.dedup();
    assert_eq!(cities.len() + excluded, 179387);
    for (stamp, sec) in [(19630428020000, -18000), (19631027020000, -21600)] {
        if !offsets
            .iter()
            .any(|(z, t, _)| z == "US-KY05" && *t == stamp)
        {
            offsets.push(("US-KY05".to_owned(), stamp, sec));
        }
    }
    assert_eq!(offsets.len(), 346149);
    offsets.sort();
    fs::write("data/eph.bin", eph).unwrap();
    let mut atlas = std::io::BufWriter::new(fs::File::create("data/cities.txt").unwrap());
    for (_, row) in &cities {
        writeln!(atlas, "{row}").unwrap();
    }
    let mut zones = std::io::BufWriter::new(fs::File::create("data/zones.bin").unwrap());
    let mut last = String::new();
    for (zone, stamp, sec) in offsets {
        if last != zone {
            zones.write_all(&[zone.len().try_into().unwrap()]).unwrap();
            zones.write_all(zone.as_bytes()).unwrap();
            last = zone;
        }
        zones.write_all(&[0]).unwrap();
        zones.write_all(&stamp.to_le_bytes()).unwrap();
        zones.write_all(&sec.to_le_bytes()).unwrap();
    }
    println!("{} cities, {} invalid", cities.len(), excluded)
}
