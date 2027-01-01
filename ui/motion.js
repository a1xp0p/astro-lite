import { graphNavigation, graphRange } from './graph-nav.js'
import { names, signs } from './descriptions.js'
import { norm, delta, timeOf, dateOf, major, movingOrb } from './sky.js'

// Preserve the original chart for saving, reports and AI. Only the screen
// projection carries explicit ring indices in the last two columns.
export function aspectView(map, flow, mode) {
  if (!map.outer) return map
  const within = (list, ring) =>
    list.map(([i, j, k, o, a]) => [i, j, k, o, mode === 'direction' && ring ? null : a, ring, ring])
  const cross = (reverse) =>
    map.aspects.map(([x, y, k, o]) => {
      const [i, j, left, right] = reverse ? [x, y, 0, 1] : [y, x, 1, 0]
      const [d, speed] = (left ? map.outer : map).planets[i]
      const fixed = (right ? map.outer : map).planets[j][0]
      const v = left && mode === 'direction' ? 1 / 365.2425 : speed
      const gap = delta(d - fixed)
      return [i, j, k, o, (Math.abs(gap) - k) * Math.sign(gap) * v < 0, left, right]
    })
  const list = []
  if (flow === '21' || flow === '12' || flow === 'all') list.push(...cross(flow === '12'))
  if (flow === '11' || flow === 'all') list.push(...within(map.natal_aspects || [], 0))
  if (flow === '22' || flow === 'all')
    list.push(...within(map.sky_aspects ?? map.synastry?.partner_aspects ?? map.natal_aspects ?? [], 1))
  if (flow === 'all') list.sort((a, b) => a[3] - b[3])
  return { ...map, aspects: list }
}
export function unwrap(series) {
  const values = [series[0]]
  for (let k = 1; k < series.length; k++) values.push(values[k - 1] + delta(series[k] - series[k - 1]))
  return values
}
const node = (tag, text = '') => {
  const el = document.createElement(tag)
  el.textContent = text
  return el
}
const mark = (ring) => (ring ? '②' : '①')
export async function motionGraph({ record, map, kind, index, svg, invoke, prefs, jump }) {
  const aspect = kind === 2
  const [first, second, angle, , , left = 0, right = 0] = aspect
    ? map.aspects[index]
    : [index, index, 0, 0, false, kind === 4 ? 1 : 0]
  const field = left ? record.second : record.input,
    ring = left ? map.outer : map
  const local = timeOf(field.date),
    offset = ring.offset / 86400,
    center = local - offset
  const directed = left && record.mode === 'direction',
    pair = aspect && left === right
  const fixed = (right ? map.outer : map).planets[second][0]
  const title =
    names[first] +
    (map.outer ? ' ' + mark(left) : '') +
    (aspect ? '  ' + angle + '°  ' + names[second] + (map.outer ? ' ' + mark(right) : '') : '')
  const day = (t) =>
    dateOf(t + offset)
      .replace('T', ' ')
      .slice(0, 16)
  const dlg = node('dialog')
  dlg.className = 'motionGraph'
  const head = node('div'),
    close = node('button', 'Закрыть ×'),
    back = node('button', '←'),
    next = node('button', '→'),
    home = node('button', 'К дате карты')
  close.onclick = () => dlg.close()
  head.append(node('h2', title), close)
  const controls = node('div'),
    period = node('select')
  period.setAttribute('aria-label', 'Период графика')
  const axis = first >= 14 || (pair && second >= 14)
  for (const n of directed ? [365, 1826, 3652, 10957] : axis ? [0.25, 1, 3] : [1, 7, 30, 90, 180, 365, 730]) {
    period.add(new Option(n < 1 ? '6 часов' : n + ' сут.', n))
  }
  period.value = String(
    directed
      ? 3652
      : axis
        ? 1
        : aspect
          ? first === 1 || (pair && second === 1)
            ? 7
            : 30
          : first === 1
            ? 30
            : first === 2
              ? 90
              : 365,
  )
  controls.append(back, period, next, home)
  const text = node(
    'p',
    directed
      ? pair
        ? 'Обе точки движутся по одной дуге. Угол между ними постоянен.'
        : 'Символическая дирекция · 1° за 365,2425 суток.'
      : aspect
        ? pair
          ? 'Обе точки движутся по эфемеридам.'
          : 'Движется ' + mark(left) + ' · ' + mark(right) + ' зафиксирован на своей дате.'
        : 'Долгота без скачка на 0° Овна. Охристые полосы — ретроградные участки.',
  )
  const chart = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  chart.setAttribute('viewBox', '0 0 920 420')
  chart.setAttribute('role', 'img')
  chart.setAttribute('aria-label', title)
  const read = node('output'),
    foot = node(
      'small',
      'Время по поправке карты UTC' +
        (ring.offset >= 0 ? '+' : '') +
        ring.offset / 3600 +
        '. Колесо — масштаб, левая кнопка — сдвиг по времени. Двойной щелчок — перестроить карту.',
    )
  chart.tabIndex = 0
  dlg.append(head, controls, text, chart, read, foot)
  document.body.append(dlg)
  dlg.onclose = () => dlg.remove()
  dlg.showModal()
  let pivot = center,
    run = 0
  const x = (k) => 80 + (820 * k) / 1200
  const line = (x1, y1, x2, y2, stroke, attrs = {}) =>
    svg(chart, 'line', { x1, y1, x2, y2, stroke, ...attrs })
  const label = (x, y, t, attrs = {}) =>
    svg(chart, 'text', { x, y, fill: '#425d6c', 'font-size': 13, ...attrs }, t)
  const min = directed ? timeOf(record.input.date) - map.offset / 86400 : timeOf('1800-01-01')
  const max = directed ? timeOf('2200-01-01') : timeOf('2040-12-31')
  const custom = new Option('Масштаб', '')
  custom.hidden = true
  period.add(custom)
  const nav = graphNavigation(chart, {
    left: 80,
    width: 820,
    min,
    max,
    limit: directed ? 10957 : axis ? 3 : 730,
    initial: graphRange(center - period.value / 2, +period.value, min, max),
    render(a, b) {
      pivot = (a + b) / 2
      const n = b - a
      custom.value = String(n)
      custom.textContent = n < 1 ? (24 * n).toFixed(2) + ' ч' : n.toFixed(2) + ' сут.'
      custom.selected = true
      draw()
    },
    choose: async (t) => {
      try {
        await jump(t, left, ring.offset, record.mode, dlg)
      } catch (e) {
        read.textContent = e.message || String(e)
      }
    },
  })
  async function draw() {
    const id = ++run,
      span = +period.value
    const [a, b] = graphRange(pivot - span / 2, span, min, max)
    nav.reset([a, b])
    pivot = (a + b) / 2
    back.disabled = a <= min
    next.disabled = b >= max
    if (!chart.firstChild) read.textContent = 'Расчёт…'
    try {
      const centerIndex = Math.round(((center - a) * 1200) / (b - a))
      const t = (k) =>
        directed && k === centerIndex && center >= a && center <= b ? center : a + ((b - a) * k) / 1200
      const samples = directed
        ? Array.from({ length: 1201 }, (_, k) =>
            [first, second].map((i) => [norm(ring.planets[i][0] + (t(k) - center) / 365.2425), 1 / 365.2425]),
          )
        : await invoke('motion_samples', {
            start: Math.round(a * 86400),
            end: Math.round(b * 86400),
            lat: field.lat,
            lon: field.lon,
            first,
            second,
          })
      if (id !== run || !dlg.open) return
      chart.replaceChildren()
      const coord = unwrap(samples.map((row) => row[0][0])),
        speed = samples.map((row) => row[0][1])
      const errors = aspect
        ? samples.map(([u, v]) => Math.abs(Math.abs(delta(u[0] - (pair ? v[0] : fixed))) - angle))
        : []
      const mode = pair
        ? 0
        : record.mode === 'synastry'
          ? 2
          : record.mode === 'direction' && !prefs.linkDirections
            ? 3
            : 1
      const col = major.indexOf(angle),
        rules = prefs.rules
      const limit =
        aspect && !pair && (mode === 1 || mode === 3)
          ? movingOrb(rules, left ? first : second, angle, mode)
          : Math.max(rules.orbs[mode][first][col], rules.orbs[mode][second][col]) ||
        rules.common[mode][col] ||
        (mode === 0 || mode === 2 ? [8, 6, 7, 8, 8][col] : 2)
      function panel(values, top, height, caption, color, floor = false) {
        const lo = floor ? Math.min(...values, 0) : Math.min(...values),
          hi = floor ? Math.max(...values, aspect ? limit : 0) : Math.max(...values)
        const pad = Math.max((hi - lo) * 0.07, 0.0001)
        const y = (v) => top + (height * (hi + pad - v)) / (hi - lo + 2 * pad)
        label(80, top - 10, caption, { 'font-weight': 600, fill: color })
        svg(chart, 'rect', { x: 80, y: top, width: 820, height, fill: '#f2f6f7' })
        if (aspect)
          svg(chart, 'rect', { x: 80, y: y(limit), width: 820, height: y(0) - y(limit), fill: '#cfe9df' })
        else {
          let start = -1
          for (let k = 0; k <= speed.length; k++) {
            if (speed[k] < 0) {
              if (start < 0) start = k
            } else if (start >= 0) {
              svg(chart, 'rect', { x: x(start), y: top, width: x(k) - x(start), height, fill: '#f6dfbd' })
              start = -1
            }
          }
        }
        for (let i = 0; i < 5; i++) {
          const v = lo + ((hi - lo) * i) / 4
          if (i && lo === hi) continue
          line(80, y(v), 900, y(v), '#d6e0e3')
          label(72, y(v) + 4, v.toFixed(hi - lo < 0.1 ? 5 : 2), { 'text-anchor': 'end' })
        }
        if (floor) line(80, y(0), 900, y(0), '#869aa2')
        if (center >= a && center <= b) {
          const at = x(((center - a) / (b - a)) * 1200)
          line(at, top, at, top + height, '#8e5e28', { 'stroke-dasharray': '4 4' })
        }
        svg(chart, 'polyline', {
          points: values.map((v, k) => x(k) + ',' + y(v)).join(' '),
          fill: 'none',
          stroke: color,
          'stroke-width': 2,
        })
      }
      if (aspect)
        panel(
          errors,
          34,
          335,
          'Отклонение от точного аспекта, ° · зелёная полоса — орбис ' + limit + '°',
          '#14655e',
          true,
        )
      else {
        panel(coord, 32, 144, 'Эклиптическая долгота, °', '#155d78')
        panel(speed, 219, 150, 'Скорость, °/сутки', '#14655e', true)
      }
      for (let k = 0; k <= 1200; k += 240)
        label(x(k), 399, span <= 3 ? day(t(k)).slice(5) : day(t(k)).slice(0, 10), {
          'text-anchor': k === 0 ? 'start' : k === 1200 ? 'end' : 'middle',
        })
      const cursor = line(0, 32, 0, 369, '#854427')
      let current = 0
      function point(k) {
        current = Math.max(0, Math.min(1200, Math.round(k)))
        for (const attr of ['x1', 'x2']) cursor.setAttribute(attr, x(Math.max(0, Math.min(1200, k))))
        const [lon, v] = samples[current][0]
        read.textContent =
          dateOf(a + ((b - a) * Math.max(0, Math.min(1200, k))) / 1200 + offset).replace('T', ' ') +
          ' · ' +
          names[first] +
          ' · ' +
          signs[Math.floor(lon / 30)] +
          ' ' +
          (lon % 30).toFixed(3) +
          '° · ' +
          v.toFixed(5) +
          '°/сут.' +
          (v < 0 ? ' ℞' : '') +
          (aspect ? ' · отклонение ' + errors[current].toFixed(4) + '°' : '')
      }
      point(center >= a && center <= b ? ((center - a) / (b - a)) * 1200 : 600)
      chart.onpointermove = (e) =>
        !e.buttons &&
        point(
          ((new DOMPoint(e.clientX, e.clientY).matrixTransform(chart.getScreenCTM().inverse()).x - 80) *
            1200) /
            820,
        )
      chart.onkeydown = (e) => {
        if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
          e.preventDefault()
          point(current + (e.key === 'ArrowRight' ? 1 : -1))
        }
      }
    } catch (e) {
      if (id === run) read.textContent = e.message || String(e)
    }
  }
  period.onchange = draw
  back.onclick = () => {
    pivot -= +period.value / 2
    draw()
  }
  next.onclick = () => {
    pivot += +period.value / 2
    draw()
  }
  home.onclick = () => {
    pivot = center
    draw()
  }
  await draw()
}
