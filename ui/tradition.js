import { norm, delta, timeOf, dateOf, DAY } from './sky.js'
import { Observer, SearchRiseSet } from './astronomy.js'
export const lords = [4, 3, 2, 1, 0, 2, 3, 4, 5, 6, 6, 5],
  exalt = [0, 1, null, 5, null, 2, 6, null, null, 4, null, 3]
const trip = [
    [0, 5],
    [3, 1],
    [6, 2],
    [3, 4],
  ],
  order = [6, 5, 4, 0, 3, 2, 1]
// Egyptian terms. Each pair is the upper (exclusive) bound and its ruler.
const terms = [
  [
    [6, 5],
    [12, 3],
    [20, 2],
    [25, 4],
    [30, 6],
  ],
  [
    [8, 3],
    [14, 2],
    [22, 5],
    [27, 6],
    [30, 4],
  ],
  [
    [6, 2],
    [12, 5],
    [17, 3],
    [24, 4],
    [30, 6],
  ],
  [
    [7, 4],
    [13, 3],
    [19, 2],
    [26, 5],
    [30, 6],
  ],
  [
    [6, 5],
    [11, 3],
    [18, 6],
    [24, 2],
    [30, 4],
  ],
  [
    [7, 2],
    [17, 3],
    [21, 5],
    [28, 4],
    [30, 6],
  ],
  [
    [6, 6],
    [14, 2],
    [21, 5],
    [28, 3],
    [30, 4],
  ],
  [
    [7, 4],
    [11, 3],
    [19, 2],
    [24, 5],
    [30, 6],
  ],
  [
    [12, 5],
    [17, 3],
    [21, 2],
    [26, 6],
    [30, 4],
  ],
  [
    [7, 2],
    [14, 5],
    [22, 3],
    [26, 6],
    [30, 4],
  ],
  [
    [7, 2],
    [13, 3],
    [20, 5],
    [25, 4],
    [30, 6],
  ],
  [
    [12, 3],
    [16, 5],
    [19, 2],
    [28, 4],
    [30, 6],
  ],
]
export function strength(lon, day, libra = 'valens') {
  const z = Math.floor(norm(lon) / 30)
  const owners = [
    lords[z],
    exalt[z],
    trip[z % 4][day ? 0 : 1],
    (z === 6 && libra === 'valens'
      ? [
          [6, 6],
          [11, 2],
          [19, 5],
          [26, 3],
          [30, 4],
        ]
      : terms[z]
    ).find(([b]) => norm(lon) % 30 < b)[1],
    order[(Math.floor(norm(lon) / 10) + 2) % 7],
  ]
  const scores = Array(7).fill(0)
  owners.forEach((v, k) => {
    if (v !== null) scores[v] += 5 - k
  })
  return { owners, scores, winners: scores.flatMap((v, i) => (v === Math.max(...scores) ? [i] : [])) }
}
export const isDay = (m) => norm(m.asc - m.planets[0][0]) < 180
export function lots(m, day = isDay(m)) {
  const [sun, moon] = m.planets,
    arc = (moon[0] - sun[0]) * (day ? 1 : -1)
  return [norm(m.asc + arc), norm(m.asc - arc)]
}
export function annual(date, target, asc) {
  let age =
    Number(target.slice(0, 4)) - Number(date.slice(0, 4)) - (target.slice(5, 10) < date.slice(5, 10) ? 1 : 0)
  if (age < 0) throw Error('Выберите дату не раньше рождения.')
  const sign = (Math.floor(asc / 30) + age) % 12
  return { age, house: (age % 12) + 1, sign, lord: lords[sign] }
}
export function firdaria(birth, day, nodesLast = true) {
  const seq = day ? [0, 3, 2, 1, 6, 5, 4] : [1, 6, 5, 4, 0, 3, 2]
  seq.splice(day || nodesLast ? 7 : 4, 0, 10, 12)
  const years = [10, 9, 13, 8, 7, 12, 11, 0, 0, 0, 3, 0, 2],
    rows = []
  let age = 0
  for (const i of seq) {
    const n = i < 7 ? 7 : 1
    for (let k = 0; k < n; k++) {
      const at = (j) => birth + (age + (years[i] * j) / n) * 365.2425
      rows.push([i, n === 1 ? null : order[(order.indexOf(i) + k) % 7], at(k), at(k + 1)])
    }
    age += years[i]
  }
  return rows
}
export function hour(t, input) {
  const o = new Observer(input.lat, input.lon, 0)
  const rise = (sign, d, days) => SearchRiseSet('Sun', o, sign, new Date(d * DAY), days)?.date.getTime() / DAY
  const dawn = rise(1, t, -1.2),
    dusk = rise(-1, dawn, 1.2),
    night = t >= dusk
  const a = night ? dusk : dawn,
    b = night ? rise(1, dusk, 1.2) : dusk
  if (!Number.isFinite(a + b) || t < a || t >= b) return null
  const n = Math.floor((12 * (t - a)) / (b - a)),
    weekday = new Date((dawn + input.lon / 360) * DAY).getUTCDay()
  const lord = [0, 1, 4, 2, 5, 3, 6][weekday]
  return { lord, planet: order[(order.indexOf(lord) + n + (night ? 12 : 0)) % 7], n: n + 1, night }
}
// Zodiacal primary directions to angles, zero latitude. RA for MC,
// oblique ascension for Asc. Exclude circumpolar positions.
export function primary(m, lat, key, reverse) {
  const rad = Math.PI / 180,
    eps = 23.4393 * rad
  function coord(x, h) {
    const ra = Math.atan2(Math.sin(x * rad) * Math.cos(eps), Math.cos(x * rad)) / rad
    const dec = Math.asin(Math.sin(eps) * Math.sin(x * rad))
    return h === 'MC' ? ra : ra - Math.asin(Math.tan(lat * rad) * Math.tan(dec)) / rad
  }
  const rows = []
  for (const [h, lon] of [
    ['Asc', m.asc],
    ['MC', m.houses[9]],
  ]) {
    m.planets.slice(0, 7).forEach(([x], i) => {
      const arc = norm((coord(x, h) - coord(lon, h)) * (reverse ? -1 : 1))
      if (arc / key < 120) rows.push({ i, h, arc, age: arc / key })
    })
  }
  return rows.sort((a, b) => a.age - b.age)
}
export function csv(rows) {
  return (
    '\ufeff' +
    rows
      .map((row) =>
        row
          .map(
            (v) =>
              '"' +
              String(v ?? '')
                .replace(/^[\s]*[=+@-]/, "'$&")
                .replaceAll('"', '""') +
              '"',
          )
          .join(';'),
      )
      .join('\r\n')
  )
}
export function ics(items) {
  const stamp = (t) => dateOf(t).replace(/[-:]/g, '') + 'Z'
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Astro Lite//Sky//RU']
  const now = stamp(Date.now() / DAY)
  for (const [k, { t, label, end }] of items.entries()) {
    const escaped = label.replaceAll('\\', '\\\\').replace(/[,;]/g, '\\$&').replace(/\r?\n/g, '\\n')
    lines.push(
      'BEGIN:VEVENT',
      'UID:' + stamp(t) + '-' + k + '@astro-lite',
      'DTSTAMP:' + now,
      'DTSTART:' + stamp(t),
      'DTEND:' + stamp(end ?? t + 1 / 1440),
      'SUMMARY:' + escaped,
      'END:VEVENT',
    )
  }
  lines.push('END:VCALENDAR', '')
  const enc = new TextEncoder()
  return lines
    .map((line) => {
      let len = 0,
        out = ''
      for (const ch of line) {
        const n = enc.encode(ch).length
        if (len + n > 75) {
          out += '\r\n '
          len = 1
        }
        out += ch
        len += n
      }
      return out
    })
    .join('\r\n')
}
