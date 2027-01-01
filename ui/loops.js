import { names, signs } from './descriptions.js'
import { DAY, timeOf, dateOf, delta, norm, fetchSky } from './sky.js'
import { GeoVector, Ecliptic } from './astronomy.js'
const bodies = ['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto']
const label = (x) => signs[Math.floor(norm(x) / 30)] + ' ' + (norm(x) % 30).toFixed(2) + '°'
export function findLoops(s, i) {
  const turns = s.stations(i),
    loops = []
  for (let k = 0; k + 1 < turns.length; k++) {
    if (turns[k].kind !== 'Ретроградное движение') continue
    const r = turns[k].t,
      d = turns[k + 1].t
    const high = s.at(r, i)[0],
      low = s.at(d, i)[0]
    const before = s
      .events(i, { fixed: low }, [0], () => 0, Math.max(s.start, r - 200), r)
      .findLast((e) => e.dir > 0)
    const after = s
      .events(i, { fixed: high }, [0], () => 0, d, Math.min(s.end, d + 200))
      .find((e) => e.dir > 0)
    if (before && after) loops.push([before.t, r, d, after.t])
  }
  return loops
}
export function trajectory(s, i, times) {
  const points = [],
    base = s.at(times[0], i)[0]
  for (let k = 0; k <= 600; k++) {
    const j = Math.min(2, Math.floor(k / 200)),
      t = times[j] + (times[j + 1] - times[j]) * (k / 200 - j)
    const [lon, speed] = s.at(t, i)
    const lat = Ecliptic(GeoVector(bodies[i], new Date(t * DAY), true)).elat
    points.push({ lon: base + delta(lon - base), lat, t, speed })
  }
  return points
}
export async function showLoops({ index = 4, date, svg, jump, invoke }) {
  const el = (tag, text = '') => {
    const e = document.createElement(tag)
    e.textContent = text
    return e
  }
  const dialog = el('dialog'),
    head = el('div'),
    controls = el('div'),
    pick = el('select'),
    dateField = el('input')
  const close = el('button', 'Закрыть ×'),
    prev = el('button', '← Раньше'),
    next = el('button', 'Позже →'),
    fit = el('button', 'Вся петля')
  const out = el('section'),
    status = el('p')
  dialog.className = 'motionGraph loops'
  head.append(el('h2', 'Ретроградные петли'), close)
  for (let i = 2; i < 10; i++) pick.add(new Option(names[i], i))
  pick.value = index
  pick.setAttribute('aria-label', 'Планета')
  dateField.type = 'date'
  dateField.value = date.slice(0, 10)
  dateField.title = 'Показать ближайшую полную петлю к этой дате'
  controls.append(pick, dateField, prev, next, fit)
  dialog.append(head, controls, status, out)
  document.body.append(dialog)
  close.onclick = () => dialog.close()
  dialog.onclose = () => dialog.remove()
  dialog.showModal()
  let seq = 0,
    anchor
  async function render(dir = 0) {
    const n = ++seq,
      i = +pick.value,
      ref = dir ? anchor : timeOf(dateField.value)
    prev.disabled = next.disabled = fit.disabled = true
    status.textContent = 'Поиск разворотов…'
    out.replaceChildren()
    try {
      if (!Number.isFinite(ref)) throw Error('Выберите дату.')
      const s = await fetchSky(
        invoke,
        Math.max(timeOf('1800-01-01'), ref - 1150),
        Math.min(timeOf('2040-12-31'), ref + 1150),
      )
      if (n !== seq || !dialog.open) return
      const middle = (a) => (a[1] + a[2]) / 2
      const loops = findLoops(s, i)
      const times = loops
        .filter((a) => !dir || dir * (middle(a) - ref) > 1)
        .sort((a, b) => Math.abs(middle(a) - ref) - Math.abs(middle(b) - ref))[0]
      if (!times) throw Error('Нет полной петли в этом направлении в пределах эфемерид.')
      anchor = middle(times)
      if (dir) dateField.value = dateOf(anchor).slice(0, 10)
      const points = trajectory(s, i, times)
      prev.disabled = !loops.some((a) => middle(a) < anchor - 1)
      next.disabled = !loops.some((a) => middle(a) > anchor + 1)
      fit.disabled = false
      const day = (t) => dateOf(t).replace('T', ' ').slice(0, 16)
      status.textContent =
        names[i] +
        ' · ' +
        day(times[1]).slice(0, 10) +
        ' — ' +
        day(times[2]).slice(0, 10) +
        ' · ' +
        (times[2] - times[1]).toFixed(1) +
        ' сут. ретроградного движения'
      const chart = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
      chart.setAttribute('viewBox', '0 0 920 320')
      const read = el('output'),
        timeline = el('input'),
        dates = el('div')
      timeline.type = 'range'
      timeline.min = 0
      timeline.max = 600
      timeline.setAttribute('aria-label', 'Положение на траектории')
      const legend = el('div')
      for (const [color, text] of [
        ['#137471', 'Прямое →'],
        ['#bb4626', '← Ретроградное'],
        ['#425d6c', 'R и D · развороты'],
      ]) {
        const item = el('strong', text)
        item.style.color = color
        legend.append(item)
      }
      out.append(
        legend,
        chart,
        read,
        timeline,
        dates,
        el(
          'small',
          'По горизонтали — долгота, по вертикали — широта. Масштабы осей различаются. Колесо — масштаб, перетаскивание — сдвиг. Двойной щелчок по пути — транзит. Время UTC.',
        ),
      )
      const xs = points.map((p) => p.lon),
        ys = points.map((p) => p.lat)
      const minX = Math.min(...xs),
        maxX = Math.max(...xs),
        minY = Math.min(...ys),
        maxY = Math.max(...ys)
      let scale = 1,
        dx = 0,
        dy = 0,
        selected = 300,
        cursor
      const x = (p) => 104 + dx + (scale * 710 * (p.lon - minX)) / (maxX - minX)
      const y = (p) => 35 + dy + (scale * 223 * (maxY - p.lat)) / (maxY - minY)
      function point(k) {
        selected = k
        timeline.value = k
        const p = points[k]
        cursor.setAttribute('cx', x(p))
        cursor.setAttribute('cy', y(p))
        read.textContent =
          day(p.t) +
          ' UTC · ' +
          label(p.lon) +
          ' · широта ' +
          p.lat.toFixed(3) +
          '° · ' +
          p.speed.toFixed(4) +
          '°/сут.'
      }
      timeline.oninput = () => point(+timeline.value)
      for (const [j, name] of ['Вход в тень', 'R · Разворот', 'D · Разворот', 'Выход из тени'].entries()) {
        const btn = el('button', name + '\n' + day(times[j]))
        btn.onclick = () => {
          reset()
          point(200 * j)
        }
        dates.append(btn)
      }
      function paint() {
        chart.replaceChildren()
        const line = (x1, y1, x2, y2) => svg(chart, 'line', { x1, y1, x2, y2, stroke: '#d7e3e3' })
        const text = (x, y, t) =>
          svg(chart, 'text', { x, y, fill: '#425d6c', 'font-size': 13, 'text-anchor': 'middle' }, t)
        for (let k = 0; k < 6; k++) {
          const xx = 104 + 142 * k,
            yy = 35 + 44.6 * k
          line(xx, 18, xx, 273)
          line(76, yy, 855, yy)
          text(xx, 300, label(minX + ((xx - 104 - dx) * (maxX - minX)) / (710 * scale)))
          text(39, yy + 4, (maxY - ((yy - 35 - dy) * (maxY - minY)) / (223 * scale)).toFixed(3) + '°')
        }
        const group = svg(chart, 'svg', {
          x: 76,
          y: 10,
          width: 779,
          height: 268,
          viewBox: '76 10 779 268',
          overflow: 'hidden',
        })
        for (let j = 0; j < 3; j++) {
          const color = j === 1 ? '#bb4626' : '#137471'
          svg(group, 'polyline', {
            points: points
              .slice(j * 200, j * 200 + 201)
              .map((p) => x(p) + ',' + y(p))
              .join(' '),
            fill: 'none',
            stroke: color,
            'stroke-width': 3,
          })
          for (let k of [65, 140]) {
            const a = points[j * 200 + k],
              b = points[j * 200 + k + 1]
            svg(group, 'path', {
              d: 'M -9 -6 L 4 0 L -9 6 Z',
              fill: color,
              transform:
                'translate(' +
                x(a) +
                ' ' +
                y(a) +
                ') rotate(' +
                (Math.atan2(y(b) - y(a), x(b) - x(a)) * 180) / Math.PI +
                ')',
            })
          }
        }
        for (const k of [200, 400]) {
          const p = points[k]
          svg(group, 'circle', {
            cx: x(p),
            cy: y(p),
            r: 6,
            fill: '#16354b',
            stroke: 'white',
            'stroke-width': 2,
          })
          svg(
            group,
            'text',
            { x: x(p) + (k === 200 ? 10 : -20), y: y(p) + 5, fill: '#16354b', 'font-weight': 700 },
            k === 200 ? 'R' : 'D',
          )
        }
        cursor = svg(group, 'circle', { r: 6, stroke: '#102b40', 'stroke-width': 2, fill: '#ffcd65' })
        point(selected)
      }
      function reset() {
        scale = 1
        dx = dy = 0
        paint()
      }
      fit.onclick = reset
      paint()
      const pos = (e) => new DOMPoint(e.clientX, e.clientY).matrixTransform(chart.getScreenCTM().inverse())
      function nearest(e) {
        const p = pos(e)
        let dist = Infinity,
          index = 0
        points.forEach((v, k) => {
          const d = Math.hypot(p.x - x(v), p.y - y(v))
          if (d < dist) {
            index = k
            dist = d
          }
        })
        return { index, dist }
      }
      let drag
      chart.onpointerdown = (e) => {
        if (e.button === 0) {
          drag = { p: pos(e), dx, dy }
          chart.setPointerCapture(e.pointerId)
        }
      }
      chart.onlostpointercapture =
        chart.onpointerup =
        chart.onpointercancel =
          () => {
            drag = null
          }
      chart.onpointermove = (e) => {
        if (drag) {
          const p = pos(e)
          dx = drag.dx + p.x - drag.p.x
          dy = drag.dy + p.y - drag.p.y
          paint()
        } else {
          const hit = nearest(e)
          if (hit.dist < 35) point(hit.index)
        }
      }
      chart.onwheel = (e) => {
        e.preventDefault()
        const p = pos(e),
          s = Math.max(1, Math.min(10, scale * (e.deltaY < 0 ? 1.25 : 0.8)))
        dx = (p.x - 104) * (1 - s / scale) + (dx * s) / scale
        dy = (p.y - 35) * (1 - s / scale) + (dy * s) / scale
        scale = s
        if (scale === 1) reset()
        else paint()
      }
      chart.ondblclick = async (e) => {
        const hit = nearest(e)
        if (hit.dist > 24) return
        try {
          await jump(points[hit.index].t, 1, 0, 'transit', dialog)
        } catch (e) {
          status.textContent = e.message || String(e)
        }
      }
    } catch (e) {
      if (n === seq) status.textContent = e.message || String(e)
    }
  }
  pick.onchange = dateField.onchange = () => render()
  prev.onclick = () => render(-1)
  next.onclick = () => render(1)
  await render()
}
