// Time is measured in UTC days since 1970. Each daily segment is a cubic
// Hermite interpolant with endpoint velocities in degrees/day, as in engine.rs.
export const DAY = 86400000,
  norm = (x) => ((x % 360) + 360) % 360,
  delta = (x) => norm(x + 180) - 180
export const dateOf = (t) => new Date(Math.round(t * 86400) * 1000).toISOString().slice(0, 19)
export const timeOf = (s) => Date.parse(s + (s.includes('T') ? 'Z' : 'T00:00Z')) / DAY
export const major = [0, 60, 90, 120, 180]
export function sky(start, data) {
  const end = start + data.length - 1
  function coeff(d, i) {
    if (typeof i !== 'number') return [i.fixed, 0, 0, 0]
    const [x, v] = data[d - start][i],
      [y, w] = data[d - start + 1][i],
      s = delta(y - x)
    return [x, v, 3 * s - 2 * v - w, v + w - 2 * s]
  }
  function at(t, i) {
    if (t < start || t > end) throw Error('Момент вне загруженных эфемерид')
    const d = Math.min(Math.floor(t), end - 1),
      f = t - d,
      [x, v, a, b] = coeff(d, i)
    return [norm(x + f * (v + f * (a + f * b))), v + f * (2 * a + 3 * b * f)]
  }
  // Split at all relative velocity zeros. No skipped crossings even if both
  // endpoints are outside an orb or two passes fall within one day.
  function events(i, j, angles, limit = () => 0, from = start, to = end) {
    const out = [],
      targets = []
    for (const angle of angles) {
      const orb = limit(angle)
      for (const center of angle === 0 || angle === 180 ? [angle] : [angle, -angle]) {
        targets.push({ center, angle, orb })
      }
    }
    for (let d = Math.floor(from); d < to; d++) {
      const ref = coeff(d, j),
        [x, v, a, b] = coeff(d, i).map((n, k) => n - ref[k])
      const pos = (f) => x + f * (v + f * (a + f * b)),
        vel = (f) => v + f * (2 * a + 3 * b * f)
      const disc = a * a - 3 * b * v
      const roots =
        Math.abs(b) < 1e-12
          ? a
            ? [-v / (2 * a)]
            : []
          : disc > 0
            ? [(-a - Math.sqrt(disc)) / (3 * b), (-a + Math.sqrt(disc)) / (3 * b)]
            : []
      const lo = Math.max(0, from - d),
        hi = Math.min(1, to - d)
      const cuts = [lo, ...roots.filter((f) => f > lo && f < hi).sort((a, b) => a - b), hi]
      for (let k = 1; k < cuts.length; k++) {
        const l = cuts[k - 1],
          r = cuts[k],
          u = pos(l),
          w = pos(r),
          dir = Math.sign(w - u)
        if (!dir) continue
        if (!angles.length && roots.some((f) => Math.abs(f - l) < 1e-10))
          out.push({ t: d + l, kind: dir > 0 ? 'Директное движение' : 'Ретроградное движение' })
        for (const { center, angle, orb } of targets) {
          const c = center + 360 * Math.round((u - center) / 360)
          if (Math.abs(u - c) > Math.abs(w - u) + orb + 1e-9) continue
          if (orb && k > 1 && Math.abs(u - c) < orb && (u - c) * dir > 0)
            out.push({ t: d + l, kind: 'Минимум', angle, error: Math.abs(u - c) })
          for (const edge of orb ? [-orb, 0, orb] : [0]) {
            const target = c + edge
            if ((target - u) * dir < 0 || (target - w) * dir >= 0) continue
            let p = l,
              q = r
            for (let n = 0; n < 34; n++) {
              const mid = (p + q) / 2
              if ((pos(mid) - target) * dir < 0) p = mid
              else q = mid
            }
            out.push({
              t: d + (p + q) / 2,
              angle,
              kind: edge === 0 ? 'Точно' : edge * dir < 0 ? 'Вход' : 'Выход',
              dir,
              velocity: vel((p + q) / 2),
            })
          }
        }
      }
    }
    return out.sort((a, b) => a.t - b.t)
  }
  const zero = { fixed: 0 },
    ingress = (i) => events(i, zero, [0, 30, 60, 90, 120, 150, 180])
  const stations = (i) => events(i, zero, [])
  return { at, events, ingress, stations, start, end }
}
export async function fetchSky(call, from, to) {
  const start = Math.floor(from),
    count = Math.ceil(to) - start + 1
  if (count < 2 || count > 4000) throw Error('Выберите период до 3999 суток.')
  return sky(start, await call('sky_days', { start, count }))
}
// Для натальной цели допуск задаёт только движущееся тело.
export function movingOrb(r, moving, angle, mode) {
  const k = major.indexOf(angle)
  return r.orbs[mode][moving][k] || r.common[mode][k] || 2
}
export function transitOrb(r, moving, angle) {
  return movingOrb(r, moving, angle, 1)
}
export function skyPairOrb(r, i, j, a) {
  const k = major.indexOf(a),
    o = r.orbs[1]
  return Math.max(o[i][k], o[j]?.[k] || 0) || r.common[1][k] || 2
}
export function contacts(s, m, r, ids, points, angles = major, from = s.start, to = s.end, override = 0) {
  const out = []
  for (const i of ids)
    for (const j of points) {
      const fixed = j >= 16 ? m.houses[j - 16] : m.planets[j][0]
      for (const e of s.events(
        i,
        { fixed },
        angles,
        (a) => override || (j >= 16 ? 2 : transitOrb(r, i, a)),
        from,
        to,
      ))
        out.push({ ...e, i, j })
    }
  return out.sort((a, b) => a.t - b.t)
}
export function lunar(s, n = 7) {
  const changes = s.ingress(1),
    hits = []
  for (let i = 0; i < n; i++) if (i !== 1) for (const e of s.events(1, i, major)) hits.push({ ...e, i })
  hits.sort((a, b) => a.t - b.t)
  const voids = []
  for (let k = 1; k < changes.length; k++) {
    const start = changes[k - 1].t,
      end = changes[k].t
    const last = hits.findLast((e) => e.t < end && e.t >= start)
    voids.push({ start: last?.t ?? start, end, last })
  }
  return { changes, hits, voids }
}
export function windows(events, from, to, initial) {
  const out = []
  let start = initial ? from : null
  for (const e of events) {
    if (e.kind === 'Вход') start = e.t
    if (e.kind === 'Выход' && start !== null) {
      out.push([start, e.t])
      start = null
    }
  }
  if (start !== null) out.push([start, to])
  return out
}
