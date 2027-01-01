use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use time::{Date, Month};

const BODIES: usize = 16;
const LILITH: usize = 13;
const VERTEX: usize = 14;
const ANTIVERTEX: usize = 15;
type Positions = [(f64, f64); BODIES];
type Aspects = Vec<(usize, usize, i32, f64, bool)>;
type Receptions = Vec<(usize, usize)>;

#[derive(Serialize)]
struct Synastry {
    partner_aspects: Aspects,
    first_receptions: Receptions,
    second_receptions: Receptions,
}

#[derive(Deserialize, Serialize, Clone)]
pub struct Input {
    pub name: String,
    pub date: String,
    pub place: String,
    pub lat: f64,
    pub lon: f64,
    pub zone: String,
    pub offset: Option<i32>,
    pub system: String,
}
#[derive(Serialize)]
pub struct Map {
    pub offset: i32,
    pub houses: [f64; 12],
    pub asc: f64,
    pub planets: Positions,
    pub aspects: Aspects,
    #[serde(skip_serializing_if = "Option::is_none")]
    natal_aspects: Option<Aspects>,
    #[serde(skip_serializing_if = "Option::is_none")]
    sky_aspects: Option<Aspects>,
    #[serde(skip_serializing_if = "Option::is_none")]
    synastry: Option<Synastry>,
    pub receptions: Vec<(usize, usize)>,
    pub outer: Option<Outer>,
}
#[derive(Deserialize, Clone, Copy, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Mode {
    Natal,
    Transit,
    Synastry,
    Direction,
}
#[derive(Serialize)]
pub struct Outer {
    planets: Positions,
    houses: Option<[f64; 12]>,
    offset: i32,
    arc: Option<f64>,
}
type Result<T> = std::result::Result<T, &'static str>;
pub struct Atlas {
    fixed: HashMap<&'static str, String>,
    cities: Vec<(String, &'static str)>,
    offsets: HashMap<&'static str, Vec<(u64, i32)>>,
}
fn key(s: &str) -> String {
    s.to_lowercase().replace('ё', "е")
}
impl Atlas {
    pub fn load() -> Self {
        let cities = include_str!("../data/cities.txt")
            .lines()
            .map(|s| (key(s.split('|').next().unwrap()), s))
            .collect();
        let mut offsets: HashMap<&str, Vec<_>> = HashMap::new();
        let mut bytes = &include_bytes!("../data/zones.bin")[..];
        let mut zone = "";
        while !bytes.is_empty() {
            let len = bytes[0] as usize;
            bytes = &bytes[1..];
            if len > 0 {
                zone = std::str::from_utf8(&bytes[..len]).unwrap();
                bytes = &bytes[len..];
            } else {
                offsets.entry(zone).or_default().push((
                    u64::from_le_bytes(bytes[..8].try_into().unwrap()),
                    i32::from_le_bytes(bytes[8..12].try_into().unwrap()),
                ));
                bytes = &bytes[12..];
            }
        }
        let fixed = include_str!("../data/fixed-zones.txt")
            .lines()
            .map(|line| {
                let (id, hours) = line.rsplit_once('|').unwrap();
                let hour = hours.parse::<i32>().unwrap();
                let z = format!("UTC{hour:+03}:00");
                (id, z)
            })
            .collect();
        Self {
            cities,
            offsets,
            fixed,
        }
    }
    pub fn zones(&self, stamp: u64) -> std::collections::BTreeMap<String, Option<(u64, i32)>> {
        let mut zones = std::collections::BTreeMap::new();
        for (&z, entries) in &self.offsets {
            let end = entries.partition_point(|e| e.0 <= stamp);
            zones.insert(z.into(), entries[..end].last().copied());
        }
        for hour in -12..=14 {
            zones.insert(format!("UTC{hour:+03}:00"), Some((0, hour * 3600)));
        }
        zones
    }
    pub fn page(
        &self,
        name: &str,
        start: usize,
        edits: &HashMap<String, String>,
    ) -> (usize, Vec<(String, String)>) {
        let q = key(name.trim());
        let mut rows = Vec::new();
        let mut count = 0;
        let mut push = |id: &str, row: &str| {
            if count >= start && rows.len() < 60 {
                let mut value = row.to_owned();
                if let Some(zone) = self.fixed.get(id) {
                    let mut fields = row.split('|').collect::<Vec<_>>();
                    if fields.get(3) == Some(&"") {
                        fields[3] = zone;
                        value = fields.join("|");
                    }
                }
                rows.push((id.to_owned(), value))
            }
            count += 1;
        };
        let mut changed = edits
            .iter()
            .filter(|(_, r)| key(r).starts_with(&q))
            .collect::<Vec<_>>();
        changed.sort_by_key(|(_, r)| key(r));
        for (id, row) in changed {
            push(id, row)
        }
        let i = self.cities.partition_point(|(s, _)| s < &q);
        for (_, row) in self.cities[i..]
            .iter()
            .take_while(|(s, _)| s.starts_with(&q))
        {
            if !edits.contains_key(*row) {
                push(row, row)
            }
        }
        (count, rows)
    }
    fn offset(&self, zone: &str, stamp: u64) -> Option<i32> {
        if let Some(h) = zone.strip_prefix("UTC").and_then(|s| s.strip_suffix(":00")) {
            let hours = h.parse::<i32>().ok()?;
            return (-12..=14).contains(&hours).then_some(hours * 3600);
        }
        let entries = self.offsets.get(zone)?;
        let i = entries.partition_point(|e| e.0 <= stamp);
        Some(entries.get(i.checked_sub(1)?)?.1)
    }
}
fn norm(d: f64) -> f64 {
    d.rem_euclid(360.)
}
fn delta(d: f64) -> f64 {
    norm(d + 180.) - 180.
}
fn local_frame(jd: f64, lon: f64) -> (f64, f64) {
    let t = (jd - 2451545.) / 36525.;
    let eps = (23.4392911 - 0.0130042 * t).to_radians();
    let midnight = (jd - 0.5).floor() + 0.5;
    let t0 = (midnight - 2451545.) / 36525.;
    let gmst = (24110.54841 + 8640184.812866 * t0 + 0.093104 * t0 * t0) / 3600.
        + (jd - midnight) * 24. * 1.00273790935;
    let armc = norm(gmst * 15. + lon);
    (armc, eps)
}
fn houses(jd: f64, lat: f64, lon: f64, system: &str) -> Result<([f64; 12], f64)> {
    let (armc, eps) = local_frame(jd, lon);
    let (s, c) = armc.to_radians().sin_cos();
    let tangent = lat.to_radians().tan();
    let asc = norm(c.atan2(-(tangent * eps.sin() + s * eps.cos())).to_degrees());
    if system == "equal" || system == "whole" {
        let first = if system == "whole" {
            (asc / 30.).floor() * 30.
        } else {
            asc
        };
        return Ok((std::array::from_fn(|i| norm(first + 30. * i as f64)), asc));
    }
    if !matches!(system, "placidus" | "koch" | "regio") {
        return Err("Проверьте систему домов.");
    }
    if lat.abs() >= 90. - eps.to_degrees() {
        return Err("На этой широте выберите равнодомную систему или целый знак.");
    }
    let mut h = [0.; 12];
    h[0] = asc;
    h[9] = norm(s.atan2(c * eps.cos()).to_degrees());
    if system == "regio" {
        for (i, k) in [(10, 30.), (11, 60.), (1, 120.), (2, 150.)] {
            let arc = f64::to_radians(k);
            let ra = armc.to_radians() + arc;
            h[i] = norm(
                ra.sin()
                    .atan2(ra.cos() * eps.cos() - tangent * arc.sin() * eps.sin())
                    .to_degrees(),
            );
        }
    } else if system == "koch" {
        // Делим полудугу точки MC на три равные части звёздного времени.
        let dec = (h[9].to_radians().sin() * eps.sin()).asin();
        let step = (-tangent * dec.tan()).clamp(-1., 1.).acos() / 3.;
        for (i, k) in [(10, -2.), (11, -1.), (1, 1.), (2, 2.)] {
            let (sn, cs) = (armc.to_radians() + k * step).sin_cos();
            h[i] = norm(cs.atan2(-tangent * eps.sin() - sn * eps.cos()).to_degrees());
        }
    } else {
        // Повторяем преобразование промежуточных куспидов именно из УправлениеЭфемеридами.
        for (i, f, shift, sign) in [
            (10, 3., 30., -1.),
            (11, 1.5, 60., -1.),
            (1, 1.5, 120., 1.),
            (2, 3., 150., 1.),
        ] {
            let mut ra = norm(armc + shift);
            for _ in 0..50 {
                let arc = (sign * ra.to_radians().sin() * eps.tan() * tangent)
                    .clamp(-1., 1.)
                    .acos()
                    .to_degrees();
                let next = norm(armc + if sign < 0. { arc / f } else { 180. - arc / f });
                let diff = delta(next - ra).abs();
                ra = next;
                if diff < 0.0001 {
                    break;
                }
            }
            let (sr, cr) = ra.to_radians().sin_cos();
            h[i] = norm((sr * eps.cos()).atan2(cr).to_degrees());
        }
    }
    for i in [0, 1, 2, 9, 10, 11] {
        h[(i + 6) % 12] = norm(h[i] + 180.)
    }
    Ok((h, asc))
}
// Short nutation series in longitude and obliquity (degrees).
fn nutation(t: f64) -> (f64, f64) {
    let n = (125.04452 - 1934.136261 * t).to_radians();
    let sun = (560.933 + 72001.5396 * t).to_radians();
    let moon = (436.633 + 962535.7626 * t).to_radians();
    (
        (-17.20 * n.sin() - 1.32 * sun.sin() - 0.23 * moon.sin() + 0.21 * (2. * n).sin()) / 3600.,
        (9.20 * n.cos() + 0.57 * sun.cos() + 0.10 * moon.cos() - 0.09 * (2. * n).cos()) / 3600.,
    )
}

// Mean lunar perigee (L' - M') plus 180 degrees, projected from the inclined
// lunar orbit onto the ecliptic of date relative to its mean ascending node.
fn mean_apogee(jd: f64) -> f64 {
    let t = (jd - 2451545.) / 36525.;
    let perigee =
        83.3532465 + t * (4069.0137287 + t * (-0.01032 + t * (-1. / 80053. + t / 18999000.)));
    let node = 125.04452 + t * (-1934.136261 + t * (0.0020708 + t / 450000.));
    let a = (perigee + 180. - node).to_radians();
    let projected = (a.sin() * 5.145396_f64.to_radians().cos()).atan2(a.cos());
    norm(node + projected.to_degrees() + nutation(t).0)
}

// Intersection of the prime vertical and ecliptic. Select the western
// intersection by the sign of its component along the local east vector.
fn vertex(jd: f64, lat: f64, lon: f64) -> f64 {
    let (armc, eps) = local_frame(jd, lon);
    let (psi, de) = nutation((jd - 2451545.) / 36525.);
    let (s, c) = (armc + psi * eps.cos()).to_radians().sin_cos();
    let (se, ce) = (eps + de.to_radians()).sin_cos();
    let (sl, cl) = lat.to_radians().sin_cos();
    let x = cl * se - sl * s * ce;
    let y = sl * c;
    let angle = y.atan2(x).to_degrees();
    norm(if c * ce * y - s * x > 0. {
        angle + 180.
    } else {
        angle
    })
}

fn positions(utc: i64, lat: f64, lon: f64) -> Result<Positions> {
    let mut p = planets(utc - epoch())?;
    let jd = 2440587.5 + utc as f64 / 86400.;
    let vx = vertex(jd, lat, lon);
    // Axis orientation can reverse in the tropics. Measure motion modulo 180 degrees.
    let dt = 1. / 86400.;
    let motion = vertex(jd + dt, lat, lon) - vertex(jd - dt, lat, lon);
    let speed = delta(2. * motion) / (4. * dt);
    p[LILITH] = (
        mean_apogee(jd),
        delta(mean_apogee(jd + 0.5) - mean_apogee(jd - 0.5)),
    );
    p[VERTEX] = (vx, speed);
    p[ANTIVERTEX] = (norm(vx + 180.), speed);
    Ok(p)
}

fn planets(seconds: i64) -> Result<Positions> {
    static EPH: &[u8] = include_bytes!("../data/eph.bin");
    if !(0..=88023 * 86400).contains(&seconds) {
        return Err("Эфемериды доступны с 01.01.1800 до 31.12.2040 00:00 UTC.");
    }
    let day = seconds as usize / 86400;
    let f = (seconds % 86400) as f64 / 86400.;
    let mut p = [(0., 0.); BODIES];
    for (i, body) in p[..12].iter_mut().enumerate() {
        let get = |d: usize, k: usize| {
            let a = (d * 12 + i) * 8 + k;
            i32::from_le_bytes(EPH[a..a + 4].try_into().unwrap()) as f64 / 1e6
        };
        let next = (day + 1).min(88023);
        let lon = get(day, 0);
        let speed = get(day, 4);
        let d = delta(get(next, 0) - lon);
        let a = 3. * d - 2. * speed - get(next, 4);
        let b = speed + get(next, 4) - 2. * d;
        *body = (
            norm(lon + f * (speed + f * (a + f * b))),
            speed + f * (2. * a + 3. * f * b),
        );
    }
    p[12] = (norm(p[10].0 + 180.), p[10].1);
    Ok(p)
}
fn datetime(input: &str) -> Result<(u64, i64)> {
    let err = "Проверьте дату и время.";
    if !matches!(input.len(), 16 | 19) || !input.is_ascii() {
        return Err(err);
    }
    let seconds = if input.len() == 19 {
        input[17..].parse::<u8>().map_err(|_| err)?
    } else {
        0
    };
    let stamp = input[..16]
        .replace(['-', ':', 'T'], "")
        .parse::<u64>()
        .map_err(|_| err)?;
    let year = (stamp / 100000000) as i32;
    let month = Month::try_from((stamp / 1000000 % 100) as u8).map_err(|_| err)?;
    let dt = Date::from_calendar_date(year, month, (stamp / 10000 % 100) as u8)
        .map_err(|_| err)?
        .with_hms((stamp / 100 % 100) as u8, (stamp % 100) as u8, seconds)
        .map_err(|_| err)?;
    Ok((
        stamp * 100 + u64::from(seconds),
        dt.assume_utc().unix_timestamp(),
    ))
}
#[derive(Deserialize)]
pub struct Rules {
    #[serde(default)]
    traditional: bool,
    visible: [bool; BODIES],
    enabled: [bool; BODIES],
    receptions: bool,
    orbs: [[[f64; 5]; BODIES]; 4],
    common: [[f64; 5]; 4],
}
#[cfg(test)]
impl Default for Rules {
    fn default() -> Self {
        Self {
            visible: std::array::from_fn(|i| i != 11),
            enabled: std::array::from_fn(|i| i < 10),
            traditional: false,
            receptions: true,
            orbs: [[[0.; 5]; BODIES]; 4],
            common: [[0.; 5]; 4],
        }
    }
}
#[cfg(test)]
fn calculate(a: &Atlas, x: &Input) -> Result<Map> {
    natal(a, x, &Rules::default())
}
const COMMON: [f64; 5] = [8., 6., 7., 8., 8.];
const DEFAULTS: [[f64; 5]; 4] = [COMMON, [2.; 5], COMMON, [2.; 5]];
type OrbMatrix = [[f64; 5]; BODIES];
// Order matches names and angles in ui/descriptions.js.
const NATAL_ORBS: OrbMatrix = [
    [11., 6., 8., 7., 8.], // Солнце
    [9., 6., 7., 7., 8.],  // Луна
    [7., 5., 5., 5., 6.],  // Меркурий
    [7., 5., 5., 5., 6.],  // Венера
    [7., 5., 5., 5., 6.],  // Марс
    [7., 4., 4., 5., 5.],  // Юпитер
    [6., 4., 4., 5., 5.],  // Сатурн
    [5., 3., 4., 4., 5.],  // Уран
    [5., 3., 4., 4., 5.],  // Нептун
    [5., 3., 4., 4., 5.],  // Плутон
    [3., 1., 2., 2., 2.],  // Северный узел
    [3., 1., 2., 2., 2.],  // Хирон
    [3., 1., 2., 2., 2.],  // Южный узел
    [3., 1., 2., 2., 2.],  // Средняя Лилит
    [3., 1., 2., 2., 2.],  // Вертекс
    [3., 1., 2., 2., 2.],  // Антивертекс
];
#[tauri::command]
pub fn orb_defaults() -> ([[f64; 5]; 4], [OrbMatrix; 4]) {
    let unset = [[0.; 5]; BODIES];
    (DEFAULTS, [NATAL_ORBS, unset, NATAL_ORBS, unset])
}
// An hourly step can skip an entire orb for the rapidly moving vertex.
// Keep the original step for planets, use an infinitesimal step for the axis.
fn aspect_step(i: usize, j: usize, speed: f64) -> f64 {
    if i >= VERTEX || j >= VERTEX {
        speed.clamp(-1., 1.) * 1e-8
    } else {
        speed / 24.
    }
}
// Настройки.ОрбисАспекта и УправлениеЭфемеридами.НайтиАспект
fn aspect(r: &Rules, mode: usize, i: usize, j: usize, gap: f64) -> Option<(i32, f64)> {
    let mut best = None;
    for (k, angle) in [0, 60, 90, 120, 180].into_iter().enumerate() {
        // combine передаёт натальное тело первым, транзитное или дирекционное — вторым.
        let pair = if matches!(mode, 1 | 3) {
            r.orbs[mode][j][k]
        } else {
            r.orbs[mode][i][k].max(r.orbs[mode][j][k])
        };
        let common = r.common[mode][k];
        let limit = if pair > 0. {
            pair
        } else if common > 0. {
            common
        } else {
            DEFAULTS[mode][k]
        };
        let error = (gap - angle as f64).abs();
        if error <= limit + 1e-10 && best.is_none_or(|(_, old)| error < old) {
            best = Some((angle, error))
        }
    }
    best
}

fn epoch() -> i64 {
    Date::from_calendar_date(1800, Month::January, 1)
        .unwrap()
        .midnight()
        .assume_utc()
        .unix_timestamp()
}
#[tauri::command]
pub fn current_planets(lat: f64, lon: f64) -> Result<Positions> {
    positions(time::OffsetDateTime::now_utc().unix_timestamp(), lat, lon)
}
#[derive(Deserialize)]
pub struct SolarPlace {
    place: String,
    lat: f64,
    lon: f64,
    zone: String,
    offset: Option<i32>,
}

#[tauri::command]
pub fn solar(
    atlas: tauri::State<Atlas>,
    input: Input,
    year: i32,
    meeting: Option<SolarPlace>,
    rules: Rules,
) -> Result<(Map, Input)> {
    solar_return(&atlas, &input, year, meeting.as_ref(), &rules)
}
// Search around the birthday rather than Jan 1 to handle year boundaries.
fn solar_return(
    a: &Atlas,
    x: &Input,
    year: i32,
    meeting: Option<&SolarPlace>,
    rules: &Rules,
) -> Result<(Map, Input)> {
    if !(1800..=2040).contains(&year) {
        return Err("Соляр доступен за 1800–2040 годы.");
    }
    let birth = configured_chart(a, x, Mode::Natal, None, rules)?;
    let born = time::OffsetDateTime::from_unix_timestamp(datetime(&x.date)?.1).unwrap();
    let anniversary = Date::from_calendar_date(year, born.month(), born.day())
        .or_else(|_| Date::from_calendar_date(year, Month::February, 28))
        .unwrap();
    let center = anniversary.midnight().assume_utc().unix_timestamp() - epoch();
    let mut lo = (center - 6 * 86400).max(0);
    let mut hi = (center + 6 * 86400).min(88023 * 86400);
    let error = |s| -> Result<f64> { Ok(delta(planets(s)?[0].0 - birth.planets[0].0)) };
    if error(lo)? > 0. || error(hi)? < 0. {
        return Err("Момент соляра вне диапазона эфемерид.");
    }
    while hi - lo > 1 {
        let mid = (hi + lo) / 2;
        if error(mid)? < 0. { lo = mid } else { hi = mid }
    }
    let utc = epoch()
        + if error(lo)?.abs() < error(hi)?.abs() {
            lo
        } else {
            hi
        };
    let mut target = x.clone();
    // The destination affects only civil time and the local house frame.
    if let Some(place) = meeting {
        target.place.clone_from(&place.place);
        target.lat = place.lat;
        target.lon = place.lon;
        target.zone.clone_from(&place.zone);
    }
    let fixed = meeting.and_then(|p| p.offset);
    if fixed.is_some_and(|s| !(-86400..=86400).contains(&s)) {
        return Err("Проверьте сдвиг UTC места встречи соляра.");
    }
    let mut offset = fixed.unwrap_or(birth.offset);
    for _ in 0..4 {
        let dt = time::OffsetDateTime::from_unix_timestamp(utc + i64::from(offset)).unwrap();
        target.date = format!(
            "{}T{:02}:{:02}:{:02}",
            dt.date(),
            dt.hour(),
            dt.minute(),
            dt.second()
        );
        let stamp = datetime(&target.date)?.0;
        let next = fixed
            .or_else(|| a.offset(&target.zone, stamp))
            .or_else(|| meeting.is_none().then_some(birth.offset))
            .ok_or("Укажите сдвиг UTC для места встречи соляра.")?;
        if next == offset {
            break;
        }
        offset = next;
    }
    target.offset = Some((datetime(&target.date)?.1 - utc) as i32);
    // Solar houses use the meeting place. Compare the return to the fixed natal
    // positions with the same aspect settings as a transit.
    let mut solar_map = natal(a, &target, rules)?;
    let mut birth = birth;
    birth.sky_aspects = Some(std::mem::take(&mut solar_map.aspects));
    let outer = outer_ring(solar_map);
    Ok((combine(birth, outer, Mode::Transit, rules), target))
}
fn natal(a: &Atlas, x: &Input, rules: &Rules) -> Result<Map> {
    if x.lat.abs() >= 90. || x.lon.abs() > 180. {
        return Err("Проверьте координаты.");
    }
    let (stamp, local) = datetime(&x.date)?;
    let offset = x
        .offset
        .or_else(|| a.offset(&x.zone, stamp))
        .ok_or("Нет поправки времени. Укажите UTC вручную.")?;
    if !(-86400..=86400).contains(&offset) {
        return Err("Проверьте сдвиг UTC.");
    }
    let utc = local - offset as i64;
    let planets = positions(utc, x.lat, x.lon)?;
    let (houses, asc) = houses(2440587.5 + utc as f64 / 86400., x.lat, x.lon, &x.system)?;
    let mut aspects = vec![];
    // Для взаимной рецепции учитываются и обитель, и экзальтация.
    let rulers: [&[usize]; 12] = [
        &[4, 0],
        &[3, 1],
        &[2],
        &[1, 5],
        &[9, 0],
        &[2],
        &[3, 6],
        &[4, 9, 7],
        &[5],
        &[4, 6],
        &[8, 6, 7],
        &[3, 8, 5],
    ];
    let classical: [&[usize]; 12] = [
        &[4, 0],
        &[3, 1],
        &[2],
        &[1, 5],
        &[0],
        &[2],
        &[3, 6],
        &[4],
        &[5],
        &[6, 4],
        &[6],
        &[5, 3],
    ];
    let rulers = if rules.traditional { classical } else { rulers };
    let accepts =
        |i: usize, j: usize| rulers[(planets[i].0 / 30.).floor() as usize % 12].contains(&j);
    let mut receptions = vec![];
    for i in 0..BODIES {
        for j in i + 1..BODIES {
            if rules.receptions
                && rules.visible[i]
                && rules.visible[j]
                && accepts(i, j)
                && accepts(j, i)
            {
                receptions.push((i, j));
            }
            if !rules.enabled[i]
                || !rules.enabled[j]
                || matches!((i, j), (10, 12) | (VERTEX, ANTIVERTEX))
            {
                continue;
            }
            let gap = delta(planets[i].0 - planets[j].0).abs();
            if let Some((angle, orb)) = aspect(rules, 0, i, j, gap) {
                let later = delta(
                    planets[i].0 - planets[j].0 + aspect_step(i, j, planets[i].1 - planets[j].1),
                )
                .abs();
                aspects.push((i, j, angle, orb, (later - angle as f64).abs() < orb));
            }
        }
    }
    aspects.sort_by(|a, b| a.3.total_cmp(&b.3));
    Ok(Map {
        offset,
        houses,
        asc,
        planets,
        aspects,
        natal_aspects: None,
        sky_aspects: None,
        synastry: None,
        receptions,
        outer: None,
    })
}

// Сохранённые в табличных частях Astro долготы имеют шесть знаков.
fn stored(x: f64) -> f64 {
    (x * 1e6).round() / 1e6
}
#[cfg(test)]
fn chart(a: &Atlas, x: &Input, mode: Mode, second: Option<&Input>) -> Result<Map> {
    configured_chart(a, x, mode, second, &Rules::default())
}
pub fn configured_chart(
    a: &Atlas,
    x: &Input,
    mode: Mode,
    second: Option<&Input>,
    rules: &Rules,
) -> Result<Map> {
    if rules
        .orbs
        .iter()
        .flatten()
        .flatten()
        .chain(rules.common.iter().flatten())
        .any(|d| !(0.0..=15.0).contains(d))
    {
        return Err("Орбис должен быть от 0 до 15°.");
    }
    let mut m = natal(a, x, rules)?;
    if mode == Mode::Natal {
        return Ok(m);
    }
    let y = second.ok_or("Заполните данные второй карты.")?;
    let outer = if mode == Mode::Direction {
        let (stamp, local) = datetime(&y.date)?;
        let offset = y
            .offset
            .or_else(|| a.offset(&x.zone, stamp))
            .ok_or("Укажите сдвиг UTC для дирекции.")?;
        if !(-86400..=86400).contains(&offset) {
            return Err("Проверьте сдвиг UTC.");
        }
        let elapsed = local - i64::from(offset) - (datetime(&x.date)?.1 - i64::from(m.offset));
        if elapsed < 0 {
            return Err("Дата дирекции не может быть раньше рождения.");
        }
        let arc = elapsed as f64 / (365.2425 * 86400.);
        Outer {
            planets: m
                .planets
                .map(|(d, _)| (stored(norm(stored(d) + arc)), 1. / 365.2425)),
            houses: None,
            offset,
            arc: Some(arc),
        }
    } else {
        let mut target = y.clone();
        if mode == Mode::Transit {
            target = x.clone();
            target.date.clone_from(&y.date);
            target.offset = y.offset;
        } else if x.name == y.name
            && x.date == y.date
            && x.lat == y.lat
            && x.lon == y.lon
            && x.zone == y.zone
            && x.offset == y.offset
            && x.system == y.system
        {
            return Err("Для синастрии укажите двух разных людей.");
        }
        let mut partner = natal(a, &target, rules)?;
        if mode == Mode::Transit {
            m.sky_aspects = Some(std::mem::take(&mut partner.aspects));
        }
        if mode == Mode::Synastry {
            m.synastry = Some(Synastry {
                partner_aspects: std::mem::take(&mut partner.aspects),
                first_receptions: std::mem::take(&mut m.receptions),
                second_receptions: std::mem::take(&mut partner.receptions),
            });
        }
        outer_ring(partner)
    };
    Ok(combine(m, outer, mode, rules))
}

fn outer_ring(other: Map) -> Outer {
    Outer {
        planets: other.planets,
        houses: Some(other.houses),
        offset: other.offset,
        arc: None,
    }
}

fn combine(mut m: Map, outer: Outer, mode: Mode, rules: &Rules) -> Map {
    m.receptions.clear();
    m.natal_aspects = Some(std::mem::take(&mut m.aspects));
    // В транзитах и дирекциях внутреннее кольцо неподвижно.
    let mode_index = match mode {
        Mode::Transit => 1,
        Mode::Synastry => 2,
        Mode::Direction => 3,
        Mode::Natal => 0,
    };
    for (i, &(lon, v)) in m.planets.iter().enumerate() {
        for (j, &(other, w)) in outer.planets.iter().enumerate() {
            if !rules.enabled[i] || !rules.enabled[j] {
                continue;
            }
            let d = stored(lon) - stored(other);
            let speed = if mode == Mode::Synastry { v - w } else { -w };
            if let Some((angle, orb)) = aspect(rules, mode_index, i, j, delta(d).abs()) {
                let next = (delta(d + aspect_step(i, j, speed)).abs() - angle as f64).abs();
                m.aspects.push((i, j, angle, orb, next < orb));
            }
        }
    }
    m.aspects.sort_by(|a, b| a.3.total_cmp(&b.3));
    m.outer = Some(outer);
    m
}

// Первый индекс — натальное тело или куспид (начиная с BODIES).
// Второй индекс — движущееся тело. Время среза задаётся явно в UTC.
type Contact = (usize, usize, i32, f64);
fn contacts(map: Map, rules: &Rules) -> Vec<Contact> {
    let mut hits: Vec<_> = map
        .aspects
        .into_iter()
        .map(|(i, j, k, o, _)| (i, j, k, o))
        .collect();
    if let Some(outer) = map.outer {
        for (h, cusp) in map.houses.iter().enumerate() {
            for (j, (lon, _)) in outer.planets.iter().enumerate() {
                if !rules.enabled[j] {
                    continue;
                }
                let gap = delta(lon - cusp).abs();
                for angle in [0, 60, 90, 120, 180] {
                    let orb = (gap - angle as f64).abs();
                    if orb <= 2.0 {
                        hits.push((BODIES + h, j, angle, orb));
                    }
                }
            }
        }
    }
    hits.sort_by(|a, b| a.3.total_cmp(&b.3));
    hits
}

#[derive(Serialize)]
pub struct Snapshot {
    transit: Vec<Contact>,
    direction: Vec<Contact>,
}

fn series(atlas: &Atlas, input: &Input, dates: &[String], rules: &Rules) -> Result<Vec<Snapshot>> {
    if dates.len() > 128 {
        return Err("Слишком много дат в одном пакете.");
    }
    let mut y = input.clone();
    y.offset = Some(0);
    dates
        .iter()
        .map(|date| {
            y.date.clone_from(date);
            let run = |mode| {
                configured_chart(atlas, input, mode, Some(&y), rules).map(|m| contacts(m, rules))
            };
            Ok(Snapshot {
                transit: run(Mode::Transit)?,
                direction: run(Mode::Direction)?,
            })
        })
        .collect()
}

#[tauri::command]
pub async fn timeline(
    atlas: tauri::State<'_, Atlas>,
    input: Input,
    dates: Vec<String>,
    rules: Rules,
) -> Result<Vec<Snapshot>> {
    series(&atlas, &input, &dates, &rules)
}

#[test]
fn lunar_apogee_and_vertex_reference() {
    // Swiss Ephemeris 2.10.03, MEAN_APOG and houses(...).ascmc[3], UTC.
    for (jd, lat, lon, apogee, vx) in [
        (2378496.5, 51.5, 0., 45.4019647, 17.134388),
        (2415177.25, 40.71, -74., 171.8954048, 1.5125074),
        (2438190.113888889, 37.77, -87.11, 215.6180097, 267.3897556),
        (2449760.2604166665, 55.75, 37.62, 64.4420991, 4.1882818),
        (2451545., 55.75, 37.62, 263.4643327, 220.0922256),
        (2455263.4166666665, -33.87, 151.21, 317.5036844, 225.1666187),
        (2461045.9166666665, 0., -78.47, 241.7497372, 0.),
        (2466518.5416666665, 13.75, 100.5, 131.4109291, 159.013937),
    ] {
        let p = positions(((jd - 2440587.5_f64) * 86400.).round() as i64, lat, lon).unwrap();
        let err = delta(p[LILITH].0 - apogee).abs() * 3600.;
        let verr = delta(p[VERTEX].0 - vx).abs() * 3600.;
        println!("{jd} Lilith {err:.3} Vertex {verr:.3} arcsec");
        assert!(err < 5. && verr < 5.);
        assert!(delta(p[ANTIVERTEX].0 - vx - 180.).abs() < 5. / 3600.);
        assert_eq!(p[VERTEX].1, p[ANTIVERTEX].1);
        assert!((0.10..0.12).contains(&p[LILITH].1));
    }
}

#[test]
fn timeline_matches_charts() {
    let a = Atlas::load();
    let x = Input {
        name: String::new(),
        date: "1990-05-01T10:00".into(),
        place: String::new(),
        lat: 48.,
        lon: 12.,
        zone: String::new(),
        offset: Some(3600),
        system: "placidus".into(),
    };
    let dates = vec![
        "2020-06-02T12:00".to_string(),
        "2020-06-03T12:00".to_string(),
    ];
    let s = series(&a, &x, &dates, &Rules::default()).unwrap();
    assert_eq!(s.len(), 2);
    let mut y = x.clone();
    y.date.clone_from(&dates[0]);
    y.offset = Some(0);
    for (mode, hits) in [
        (Mode::Transit, &s[0].transit),
        (Mode::Direction, &s[0].direction),
    ] {
        let m = chart(&a, &x, mode, Some(&y)).unwrap();
        if mode == Mode::Transit {
            let sky = chart(&a, &y, Mode::Natal, None).unwrap();
            assert_eq!(m.sky_aspects.as_ref(), Some(&sky.aspects));
        } else {
            assert!(m.sky_aspects.is_none());
        }
        assert_eq!(
            hits.iter().filter(|v| v.0 < BODIES).count(),
            m.aspects.len()
        );
        assert!(
            hits.iter()
                .filter(|v| v.0 >= BODIES)
                .all(|v| v.0 < BODIES + 12 && v.3 <= 2.)
        );
        assert!(hits.iter().any(|v| v.0 >= BODIES));
    }
    assert!(series(&a, &x, &["1989-01-01T12:00".into()], &Rules::default()).is_err());
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn solar_accuracy() {
        let a = Atlas::load();
        for date in [
            "2000-02-29T23:59:15",
            "2000-03-20T08:00:00",
            "2000-01-01T00:02:05",
            "2000-12-31T23:59:59",
        ] {
            let x = Input {
                name: String::new(),
                date: date.into(),
                place: String::new(),
                lat: 55.75,
                lon: 37.62,
                zone: "USSR06".into(),
                offset: Some(10800),
                system: "placidus".into(),
            };
            let birth = calculate(&a, &x).unwrap();
            for y in [2000, 2025, 2026, 2027] {
                let (m, t) = solar_return(&a, &x, y, None, &Rules::default()).unwrap();
                assert_eq!(m.planets, birth.planets);
                assert_eq!(m.houses, birth.houses);
                assert_eq!(m.asc, birth.asc);
                let outer = m.outer.as_ref().unwrap();
                assert!(delta(outer.planets[0].0 - birth.planets[0].0).abs() < 0.000007);
                assert_eq!(Some(calculate(&a, &t).unwrap().houses), outer.houses);
                assert_eq!(
                    m.aspects,
                    chart(&a, &x, Mode::Transit, Some(&t)).unwrap().aspects
                );
                assert!(m.aspects.iter().any(|a| a.0 == 0 && a.1 == 0 && a.2 == 0));
                if y == 2000 {
                    assert_eq!(t.date, date)
                }
            }
            assert!(solar_return(&a, &x, 2041, None, &Rules::default()).is_err());
        }
    }
    #[test]
    fn solar_relocation() {
        let a = Atlas::load();
        let rules = Rules::default();
        let x = Input {
            name: "Test".into(),
            date: "1995-02-11T21:15".into(),
            place: "Москва".into(),
            lat: 55.75,
            lon: 37.62,
            zone: "USSR06".into(),
            offset: Some(10800),
            system: "placidus".into(),
        };
        let mut place = SolarPlace {
            place: "Владивосток".into(),
            lat: 43.133333,
            lon: 131.9,
            zone: "USSR54".into(),
            offset: None,
        };
        let (home, b) = solar_return(&a, &x, 2026, None, &rules).unwrap();
        let (away, t) = solar_return(&a, &x, 2026, Some(&place), &rules).unwrap();
        assert_eq!(away.offset, 10800);
        assert_eq!(home.houses, away.houses);
        assert_eq!(home.planets, away.planets);
        let home = home.outer.unwrap();
        let away = away.outer.unwrap();
        assert_eq!(away.offset, 36000);
        assert_eq!(
            datetime(&t.date).unwrap().1 - 36000,
            datetime(&b.date).unwrap().1 - 10800
        );
        assert_eq!(home.planets[..VERTEX], away.planets[..VERTEX]);
        assert_ne!(home.planets[VERTEX], away.planets[VERTEX]);
        assert_ne!(home.houses, away.houses);
        assert_eq!(Some(calculate(&a, &t).unwrap().houses), away.houses);
        assert_eq!(t.place, place.place);
        assert_eq!(x.place, "Москва");
        place.zone.clear();
        assert!(solar_return(&a, &x, 2026, Some(&place), &rules).is_err());
        place.offset = Some(19800);
        let (manual, _) = solar_return(&a, &x, 2026, Some(&place), &rules).unwrap();
        let manual = manual.outer.unwrap();
        assert_eq!(manual.offset, 19800);
        assert_eq!(away.planets, manual.planets);
    }
    #[test]
    fn double_charts() {
        let a = Atlas::load();
        let x = Input {
            name: "A".into(),
            date: "2000-01-01T15:00".into(),
            place: String::new(),
            lat: 55.75,
            lon: 37.62,
            zone: "USSR06".into(),
            offset: Some(10800),
            system: "placidus".into(),
        };
        let mut y = Input {
            name: "B".into(),
            date: "2026-12-17T15:00".into(),
            lat: 59.9,
            lon: 30.25,
            ..x.clone()
        };
        for (mode, label, count) in [
            (Mode::Transit, "transit", 11),
            (Mode::Synastry, "synastry", 11),
            (Mode::Direction, "direction", 10),
        ] {
            // These original reference fixtures use a uniform two-degree synastry orb.
            let mut reference = Rules::default();
            reference.common[2] = [2.; 5];
            let m = configured_chart(&a, &x, mode, Some(&y), &reference).unwrap();
            let birth = configured_chart(&a, &x, Mode::Natal, None, &reference).unwrap();
            assert_eq!(m.natal_aspects.as_ref(), Some(&birth.aspects));
            if mode == Mode::Synastry {
                let partner = configured_chart(&a, &y, Mode::Natal, None, &reference).unwrap();
                let pair = m.synastry.as_ref().unwrap();
                assert_eq!(pair.partner_aspects, partner.aspects);
                assert_eq!(pair.first_receptions, birth.receptions);
                assert_eq!(pair.second_receptions, partner.receptions);
            } else {
                assert!(m.synastry.is_none());
            }
            let outer = m.outer.as_ref().unwrap();
            assert_eq!(m.aspects.len(), count);
            assert!(
                m.aspects
                    .iter()
                    .all(|v| v.3 <= 2.000001 && v.0 < 10 && v.1 < 10)
            );
            assert_eq!(outer.houses.is_none(), mode == Mode::Direction);
            let mut active = Rules::default();
            active.enabled.fill(true);
            active.orbs = orb_defaults().1;
            let expanded = configured_chart(&a, &x, mode, Some(&y), &active).unwrap();
            let natal = calculate(&a, &x).unwrap();
            let points = &expanded.outer.as_ref().unwrap().planets;
            let mut event = y.clone();
            if mode == Mode::Transit {
                event.lat = x.lat;
                event.lon = x.lon;
            }
            let target = calculate(&a, &event).unwrap();
            for point in LILITH..BODIES {
                if let Some(arc) = outer.arc {
                    assert!(delta(points[point].0 - natal.planets[point].0 - arc).abs() < 0.000002);
                } else {
                    assert_eq!(points[point], target.planets[point]);
                }
            }
            assert!(
                expanded
                    .aspects
                    .iter()
                    .any(|a| a.0 >= LILITH || a.1 >= LILITH)
            );
            if mode == Mode::Transit {
                assert!((outer.houses.unwrap()[0] - 72.165462).abs() < 1e-6)
            }
            if mode == Mode::Direction {
                assert!((outer.arc.unwrap() - 9847. / 365.2425).abs() < 1e-10)
            }
            if std::env::var_os("ASTRO_FIXTURES").is_some() {
                println!("{label} {}", serde_json::to_string(&m).unwrap());
            }
        }
        y.offset = None;
        y.date = "2010-07-01T12:00".into();
        let event = chart(&a, &x, Mode::Direction, Some(&y))
            .unwrap()
            .outer
            .unwrap();
        assert_eq!(event.offset, 14400);
        y.offset = Some(14400);
        assert_eq!(
            event.arc,
            chart(&a, &x, Mode::Direction, Some(&y))
                .unwrap()
                .outer
                .unwrap()
                .arc
        );
        y.date = "1999-12-31T23:59".into();
        assert!(chart(&a, &x, Mode::Direction, Some(&y)).is_err());
        assert!(chart(&a, &x, Mode::Synastry, Some(&x)).is_err());
        y.date = "2080-12-31T23:59".into();
        assert!(chart(&a, &x, Mode::Direction, Some(&y)).is_ok());
        assert!(chart(&a, &x, Mode::Transit, Some(&y)).is_err());
    }
    #[test]
    fn astro_reference() {
        let a = Atlas::load();
        assert_eq!(a.cities.len(), 179386);
        assert!(
            a.page("москва", 0, &HashMap::new())
                .1
                .iter()
                .any(|(_, s)| s.contains("55.752222"))
        );
        let mut x = Input {
            name: String::new(),
            date: "2000-01-01T15:00".into(),
            place: String::new(),
            lat: 55.75,
            lon: 37.62,
            zone: "USSR06".into(),
            offset: None,
            system: "placidus".into(),
        };
        let m = calculate(&a, &x).unwrap();
        assert_eq!(m.aspects.len(), 11);
        assert_eq!(m.receptions, vec![(7, 8)]);
        let mut rules = Rules::default();
        rules.orbs[0] = [[0.; 5]; BODIES];
        rules.receptions = false;
        let off = configured_chart(&a, &x, Mode::Natal, None, &rules).unwrap();
        assert_eq!(off.aspects, m.aspects);
        assert!(off.receptions.is_empty());
        rules = Rules::default();
        rules.enabled[0] = false;
        assert!(
            natal(&a, &x, &rules)
                .unwrap()
                .aspects
                .iter()
                .all(|v| v.0 != 0 && v.1 != 0)
        );
        assert_eq!(m.offset, 10800);
        for (v, w) in m.houses.iter().zip([
            87.787969, 104.744351, 121.474430, 135.619304, 166.093155, 208.623502, 267.787969,
            284.744351, 301.474430, 315.619304, 346.093155, 28.623502,
        ]) {
            assert!((v - w).abs() < 0.000001, "{v} expected {w}")
        }
        for (v, w) in m.planets.iter().zip([
            280.36816575,
            223.31488925,
            271.8881275,
            241.5648955,
            327.962729875,
            25.253061,
            40.3956695,
            314.809173875,
            303.19299375,
            251.454759,
            125.040684875,
            251.61757025,
            305.040684875,
        ]) {
            assert!((v.0 - w).abs() < 1e-7, "{v:?} expected {w}")
        }
        x.date = "2026-12-17T15:23".into();
        let other = calculate(&a, &x).unwrap();
        assert!((other.planets[1].0 - 358.82039776881925).abs() < 1e-8);
        assert!((other.planets[0].0 - 265.56955928865614).abs() < 1e-8);
        x.date = "2013-01-01T00:00".into();
        assert_eq!(calculate(&a, &x).unwrap().offset, 14400);
        x.lat = 70.;
        assert!(calculate(&a, &x).is_err());
        x.system = "equal".into();
        assert!(calculate(&a, &x).is_ok());
    }
    #[test]
    fn atlas_edits() {
        let a = Atlas::load();
        for prefix in [
            "Москва|Россия|Московская обл.|",
            "Воронеж|Россия|Воронежская обл.|",
        ] {
            assert_eq!(
                a.cities
                    .iter()
                    .filter(|(_, r)| r.starts_with(prefix))
                    .count(),
                1
            );
        }
        assert_eq!(a.offset("US-KY05", 19630428015959), Some(-21600));
        assert_eq!(a.offset("US-KY05", 19630609084400), Some(-18000));
        assert_eq!(a.offset("US-KY05", 19631027020000), Some(-21600));
        let mut edits = HashMap::new();
        assert_eq!(
            a.page("Trittenheim", 0, &edits).1[0].1.split('|').nth(3),
            Some("UTC+01:00")
        );
        assert_eq!(a.offset("UTC-05:00", 20261218000000), Some(-18000));
        assert_eq!(
            a.zones(20261218000000)["USSR06"],
            Some((20141026020000, 10800))
        );
        let (n, rows) = a.page("москва", 0, &edits);
        let id = rows
            .iter()
            .find(|(_, s)| s.contains("55.752222"))
            .unwrap()
            .0
            .clone();
        let replacement = "Город тестовый|Россия||USSR06|55.751|37.61";
        edits.insert(id.clone(), replacement.to_string());
        assert_eq!(a.page("москва", 0, &edits).0, n - 1);
        assert_eq!(
            a.page("город тестовый", 0, &edits).1[0],
            (id, replacement.to_owned())
        );
        assert_eq!(a.page("", 60, &edits).1.len(), 60);
    }
    #[test]
    fn point_switches_and_opposition() {
        let a = Atlas::load();
        let x = Input {
            name: "A".into(),
            date: "2000-01-01T12:00".into(),
            place: String::new(),
            lat: 55.75,
            lon: 37.62,
            zone: String::new(),
            offset: Some(0),
            system: "placidus".into(),
        };
        let mut r = Rules::default();
        r.enabled.fill(true);
        r.visible.fill(false);
        r.orbs = orb_defaults().1;
        let m = natal(&a, &x, &r).unwrap();
        assert!(!m.aspects.iter().any(|a| a.0 == VERTEX && a.1 == ANTIVERTEX));
        for point in LILITH..BODIES {
            assert!(m.aspects.iter().any(|a| a.0 == point || a.1 == point));
            r.enabled[point] = false;
            assert!(
                natal(&a, &x, &r)
                    .unwrap()
                    .aspects
                    .iter()
                    .all(|a| a.0 != point && a.1 != point)
            );
            r.enabled[point] = true;
        }
    }

    #[test]
    fn natal_and_synastry_orbs() {
        let mut r = Rules::default();
        let (common, matrix) = orb_defaults();
        r.orbs = matrix;
        assert_eq!(common[0], common[2]);
        assert_eq!(matrix[0], matrix[2]);
        for mode in [0, 2] {
            for (i, first) in NATAL_ORBS.iter().enumerate() {
                for (j, second) in NATAL_ORBS.iter().enumerate() {
                    for (k, angle) in [0., 60., 90., 120., 180.].into_iter().enumerate() {
                        let limit = first[k].max(second[k]);
                        let dir = if k == 4 { -1. } else { 1. };
                        assert_eq!(
                            aspect(&r, mode, i, j, angle + dir * limit),
                            Some((angle as i32, limit))
                        );
                        assert!(aspect(&r, mode, i, j, angle + dir * (limit + 0.001)).is_none());
                    }
                }
            }
            r.orbs[mode][0][0] = 0.;
            assert_eq!(aspect(&r, mode, 0, 1, 9.), Some((0, 9.)));
            r.orbs[mode][1][0] = 0.;
            assert_eq!(aspect(&r, mode, 0, 1, 8.), Some((0, 8.)));
            assert!(aspect(&r, mode, 0, 1, 8.1).is_none());
        }
    }
    #[test]
    fn transit_and_direction_orb_uses_outer_body() {
        for mode in [1, 3] {
            let mut r = Rules::default();
            for (k, angle) in [0., 60., 90., 120., 180.].into_iter().enumerate() {
                r.orbs[mode][0][k] = 9.;
                r.orbs[mode][1][k] = 1.;
                let gap = if k == 4 { angle - 3. } else { angle + 3. };
                assert!(aspect(&r, mode, 0, 1, gap).is_none());
                assert!(aspect(&r, mode, 1, 0, gap).is_some());
                r.orbs[mode][1][k] = 0.;
                assert!(aspect(&r, mode, 0, 1, gap).is_none());
                r.common[mode][k] = 3.;
                assert!(aspect(&r, mode, 0, 1, gap).is_some());
            }
        }
    }
    #[test]
    fn koch_and_orbs() {
        let (p, asc) = houses(2451545., 55.75, 37.62, "koch").unwrap();
        assert_eq!(p[0], asc);
        for i in 0..6 {
            assert!((delta(p[i] - p[i + 6]).abs() - 180.).abs() < 1e-8)
        }
        assert!(houses(2451545., 70., 0., "koch").is_err());
        let (equator, _) = houses(2451545., 0., 0., "koch").unwrap();
        for (i, v) in equator.iter().enumerate() {
            let angle = v.to_radians();
            let ra = (angle.sin() * 23.4392911_f64.to_radians().cos())
                .atan2(angle.cos())
                .to_degrees();
            assert!(delta(ra - 280.460618 - 90. - 30. * i as f64).abs() < 0.001)
        }
        let mut r = Rules::default();
        for mode in 0..4 {
            assert_eq!(aspect(&r, mode, 0, 1, 65.).is_some(), matches!(mode, 0 | 2));
            r.common[mode][1] = 4.;
            assert_eq!(aspect(&r, mode, 0, 1, 64.), Some((60, 4.)));
            r.orbs[mode][0][1] = 1.;
            assert_eq!(aspect(&r, mode, 0, 1, 62.).is_some(), matches!(mode, 1 | 3));
            r.orbs[mode][1][1] = 5.;
            assert_eq!(aspect(&r, mode, 0, 1, 65.), Some((60, 5.)));
            assert_eq!(
                aspect(&r, mode, 1, 0, 65.).is_some(),
                !matches!(mode, 1 | 3)
            );
        }
    }
    #[test]
    fn boundaries() {
        assert!(datetime("1900-02-29T13:00").is_err());
        assert!(planets(-1).is_err());
        assert!(planets(88023 * 86400).is_ok());
        assert!(planets(88023 * 86400 + 1).is_err());
        assert_eq!(delta(1. - 359.), 2.);
    }
}

#[tauri::command]
pub fn sky_days(start: i64, count: usize) -> Result<Vec<Positions>> {
    if count > 4000 || !(-63000..=26000).contains(&start) {
        return Err("Период вне эфемерид.");
    }
    (0..count)
        .map(|i| planets((start + i as i64) * 86400 - epoch()))
        .collect()
}
#[tauri::command]
pub async fn map_batch(
    atlas: tauri::State<'_, Atlas>,
    inputs: Vec<Input>,
) -> Result<Vec<Option<Map>>> {
    if inputs.len() > 512 {
        return Err("До 512 карт за один запрос.");
    }
    let rules = Rules {
        visible: [false; BODIES],
        enabled: [false; BODIES],
        traditional: false,
        receptions: false,
        orbs: [[[0.; 5]; BODIES]; 4],
        common: [[0.; 5]; 4],
    };
    Ok(inputs
        .iter()
        .map(|x| natal(&atlas, x, &rules).ok())
        .collect())
}
#[test]
fn regio_geometry() {
    let (h, asc) = houses(2451545., 55.75, 37.62, "regio").unwrap();
    assert_eq!(h[0], asc);
    for i in 0..6 {
        assert!((norm(h[i + 6] - h[i]) - 180.).abs() < 1e-8);
        assert!(norm(h[i + 1] - h[i]) < 90.);
    }
}

#[tauri::command]
pub fn zone_changes(atlas: tauri::State<Atlas>, zone: String) -> Vec<(String, i32)> {
    atlas
        .offsets
        .get(zone.as_str())
        .into_iter()
        .flatten()
        .map(|(stamp, offset)| (format!("{stamp:014}"), *offset))
        .collect()
}

#[tauri::command]
pub fn motion_samples(
    start: i64,
    end: i64,
    lat: f64,
    lon: f64,
    first: usize,
    second: usize,
) -> Result<Vec<[(f64, f64); 2]>> {
    if first >= BODIES
        || second >= BODIES
        || lat.abs() >= 90.
        || lon.abs() > 180.
        || start >= end
        || start < epoch()
        || end > epoch() + 88023 * 86400
    {
        return Err("Проверьте границы графика, координаты и выбранные объекты.");
    }
    (0..=1200)
        .map(|k| {
            let utc = start + (end - start) * k / 1200;
            let sample = positions(utc, lat, lon)?;
            Ok([sample[first], sample[second]])
        })
        .collect()
}
#[test]
fn graph_matches_positions() {
    let middle = 946728000;
    let p = positions(middle, 55., 37.).unwrap();
    for i in [0, 2, 10, 12, 13, 14, 15] {
        let series = motion_samples(middle - 86400, middle + 86400, 55., 37., i, 1).unwrap();
        assert_eq!(series[600], [p[i], p[1]]);
    }
    assert!(motion_samples(0, 1, 0., 0., 16, 0).is_err());
}
