import { graphNavigation } from './graph-nav.js'
import { names, signs } from './descriptions.js'
import { nativeId } from './ai-engine.js'
import { unpack } from './library.js'
import { paint } from './wheel.js'
import { DAY, timeOf, dateOf, norm, delta, fetchSky, major, contacts, lunar, transitOrb, skyPairOrb, windows } from './sky.js'
import { strength, lords, lots, isDay, annual, firdaria, hour, primary, csv, ics } from './tradition.js'
import { SearchGlobalSolarEclipse, SearchLunarEclipse } from './astronomy.js'
const { invoke } = window.__TAURI__.core
const node = (tag, text = '') => {
  const n = document.createElement(tag)
  n.textContent = text
  return n
}
const button = (text, action) => {
  const b = node('button', text)
  b.type = 'button'
  b.onclick = action
  return b
}
const range = (n) => Array.from({ length: n }, (_, i) => i)
const choices = (items) => Object.fromEntries(items.map((x, i) => [i, x]))
const planet = choices(names.slice(0, 10)),
  targets = { ...choices(names), ...Object.fromEntries(range(12).map((i) => [16 + i, 'Дом ' + (i + 1)])) }
const angles = Object.fromEntries(major.map((a) => [a, a + '°']))
const z = (x) => signs[Math.floor(norm(x) / 30)] + ' ' + (norm(x) % 30).toFixed(3) + '°'
const deg = (x) => x.toFixed(3) + '°',
  iso = (t) => dateOf(t).slice(0, 10)
const pages = {
  calendar: [
    'Календарь',
    'Выберите период включительно. Нажмите время для карты или название аспекта для графика. Время расчётное.',
  ],
  loops:['Ретроградные петли',''],
  plot: [
    'График аспекта',
    'Линия показывает расстояние до точного аспекта, полоса — орбис. Колесо меняет масштаб, левая кнопка сдвигает время. Двойной щелчок открывает транзит на выбранный момент.',
  ],
  moon: [
    'Луна без курса',
    'От последнего мажорного аспекта до выхода из знака. Если аспектов нет, учитывается весь знак.',
  ],
  returns: [
    'Возвращения',
    'Все совпадения с натальной долготой за период, включая повторные. Для лунара выберите Луну.',
  ],
  year: [
    'Профекции и соляр',
    'На каждый день рождения активируется следующий целый знак от Asc. Управитель определяется по классической обители.',
  ],
  progress: [
    'Прогрессии',
    'Вторичная прогрессия. Одни сутки после рождения соответствуют 365,2425 суткам жизни. Дома на фактическое прогрессивное время.',
  ],
  joint: [
    'Прогноз пары',
    'Откройте синастрию. Выберите общий транзит и сравните интервалы орбиса для двух наталов.',
  ],
  strength: [
    'Достоинства и жребии',
    'Египетские термы, триплицитет по дневному или ночному управителю, халдейские фасы. Баллы 5, 4, 3, 2, 1.',
  ],
  clocks: [
    'Фирдары и дирекции',
    'Фирдары по 365,2425 суток. Первичные дирекции к углам в зодиаке без широты, с наклоном эклиптики J2000.',
  ],
  horary: [
    'Хорар',
    'Постройте исходную карту на момент и место вопроса. Здесь дома пересчитываются по Региомонтану.',
  ],
  election: [
    'Выбор времени',
    'Проверка условий с выбранным шагом. Границы интервалов приблизительны. События короче шага могут быть пропущены.',
  ],
  find: [
    'Поиск по картам',
    'Фильтры применяются к наталу первой персоны. Пустые условия пропускаются. Для большой базы можно сузить поиск по имени.',
  ],
  unknown: [
    'Неточное время',
    'Варианты в пределах даты рождения. Показываются положения без домов и углов. Для неизвестного времени оставьте полные сутки.',
  ],
  rect: [
    'Проверка времени',
    'Сравнение вариантов по транзитам на даты сохранённых событий в 12:00 UTC. Отложите часть событий для независимой проверки.',
  ],
  stars: [
    'Затмения и звёзды',
    'Мировые максимумы затмений. Для звёзд приведены приближённые эклиптические долготы J2000 с общей прецессией 50,29″ в год без собственного движения.',
  ],
}
export async function workbench({ x, m, prefs, houseOf, svg, openFile, missing, jump }) {
  const input = x.input,
    r = prefs.rules,
    birth = timeOf(input.date) - m.offset / 86400
  const dialog = node('dialog')
  dialog.id = 'skyLab'
  document.body.append(dialog)
  const top = node('div'),
    menu = node('div'),
    body = node('section'),
    panel = node('div'),
    title = node('h2'),
    hint = node('p'),
    out = node('div'),
    status = node('p'),
    bar = node('div')
  top.className = 'skyTop'
  menu.className = 'skyMenu'
  panel.className = 'skyFields'
  out.className = 'skyOut'
  bar.className = 'skyBar'
  const box = node('div')
  box.className = 'skyBox'
  box.append(menu, body)
  body.append(title, hint, panel, bar, status, out)
  status.setAttribute('role', 'status')
  const today = new Date(),
    first = Date.UTC(today.getFullYear(), today.getMonth(), 1) / DAY
  const values = {
    from: iso(first),
    to: iso(Date.UTC(today.getFullYear(), today.getMonth() + 1, 0) / DAY),
    ...prefs.skyOptions,
  }
  let page,
    rows = [],
    entries = [],
    token = 0,
    active = []
  const notify = (e) => {
    status.textContent = e.message || String(e)
  }
  const labelTime = (t) => {
    const seconds = offset(t),
      abs = Math.abs(seconds),
      hours = String(Math.floor(abs / 3600)).padStart(2, '0'),
      minutes = String(Math.floor(abs / 60) % 60).padStart(2, '0')
    return (
      dateOf(t + seconds / 86400).replace('T', ' ') +
      ' · UTC' +
      (seconds >= 0 ? '+' : '−') +
      hours +
      ':' +
      minutes
    )
  }
  let shifts = []
  const offset = (t) => (values.clock === 'utc' ? 0 : (shifts.findLast(([at]) => at <= t)?.[1] ?? m.offset))
  const table = (headers, data) => {
    rows.push(headers, ...data.map((row) => row.map((v) => v?.textContent ?? v)))
    const el = node('table'),
      thead = el.createTHead().insertRow(),
      tbody = el.createTBody()
    headers.forEach((h) => thead.append(node('th', h)))
    const show = (start) => {
      for (const row of data.slice(start, start + 150)) {
        const tr = tbody.insertRow()
        for (const v of row) tr.insertCell().append(v ?? '—')
      }
      more.hidden = start + 150 >= data.length
    }
    const more = button('Ещё строки', () => show(tbody.rows.length))
    more.className = 'skyMore'
    show(0)
    out.append(el, more)
  }
  const note = (t) => out.append(node('p', t))
  const save = (file, text, type) => {
    const a = node('a')
    a.download = file
    a.href = URL.createObjectURL(new Blob([text], { type }))
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 30000)
  }
  const print = button('Печать / PDF', () => {
    for (const b of out.querySelectorAll('.skyMore')) while (!b.hidden) b.click()
    window.print()
  })
  top.append(
    node('strong', 'Практика · ' + (input.name || input.place) + ' · ' + input.date.slice(0, 10)),
    button('CSV', () => save('AstroLite.csv', csv(rows), 'text/csv')),
    button('ICS', () =>
      entries.length
        ? save('AstroLite.ics', ics(entries), 'text/calendar')
        : notify('Нет календарных событий для экспорта.'),
    ),
    print,
    button('Закрыть ×', () => dialog.close()),
  )
  dialog.append(top, box)
  dialog.onclose = () => {
    token++
    dialog.remove()
  }
  const batch = async (inputs) => {
    const list = []
    for (let i = 0; i < inputs.length; i += 256) {
      const part = inputs.slice(i, i + 256)
      list.push(...(await invoke('map_batch', { inputs: part })))
    }
    return list
  }
  const calc = async (a) => invoke('calculate', { input: a, mode: 'natal', second: null, rules: r })
  const atInput = (t, place = input) => ({ ...place, date: dateOf(t), offset: 0, system: input.system })
  const native = nativeId(input),
    stored = async (key) => invoke('native_profile', { native: key, data: null })
  const journal = async () => (await stored(native))[0]?.events || []
  const renderMap = (map, parent) => {
    const w = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    w.classList.add('skyWheel')
    paint(w, svg, map, prefs)
    parent.append(w)
  }
  const inspect = async (t, place = input) => {
    try {
      const second = atInput(t, place),
        map =
          place === input
            ? await invoke('calculate', { mode: 'transit', input, second, rules: r })
            : await invoke('calculate', {
                mode: 'synastry',
                input,
                second,
                rules: {
                  ...r,
                  orbs: [r.orbs[0], r.orbs[1], r.orbs[1], r.orbs[3]],
                  common: [r.common[0], r.common[1], r.common[1], r.common[3]],
                },
              })
      // Для места возвращения нужны отдельные координаты второго круга.
      if (place !== input)
        map.aspects = map.aspects.filter(([, j, angle, error]) => error <= transitOrb(r, j, angle) + 1e-10)
      const sub = node('dialog')
      sub.className = 'skyPreview'
      sub.append(
        button('← Вернуться', () => sub.close()),
        node('h2', 'Натал и карта момента'),
        node('p', labelTime(t) + ' · ' + dateOf(t) + ' UTC · ' + place.place),
      )
      renderMap(map, sub)
      sub.append(button('Печать / PDF', () => window.print()))
      dialog.append(sub)
      sub.onclose = () => sub.remove()
      sub.showModal()
    } catch (e) {
      notify(e)
    }
  }
  const moment = (t, label, end, place) => {
    if (label) entries.push({ t, label, end })
    return button(labelTime(t), () => inspect(t, place))
  }
  function field(key, label, initial, options, help) {
    const wrap = node('label', label),
      el = node(typeof options === 'object' ? 'select' : 'input')
    el.name = key
    if (el.tagName === 'SELECT') for (const [v, t] of Object.entries(options)) el.add(new Option(t, v))
    else {
      el.type = options || 'text'
      if (el.type === 'number') el.step = 'any'
    }
    el.value = values[key] ?? initial
    if (el.selectedIndex === -1) el.value = initial
    values[key] = el.value
    el.oninput = () => {
      values[key] = el.value
      token++
      status.textContent = 'Изменены условия. Нажмите «Рассчитать».'
    }
    wrap.append(el)
    if (help) {
      wrap.title = help
      wrap.append(node('small', help))
    }
    active.push(key)
    panel.append(wrap)
    return el
  }
  const pick = (key, label, initial, options, help) => field(key, label, initial, options, help)
  function conditions() {
    pick('logic', 'Условия', 'all', { all: 'Все', any: 'Любое', none: 'Исключить все совпадения' })
    pick('object', 'Планета', 3, planet)
    pick('sign', 'Знак', 'any', { any: 'Любой', ...choices(signs) })
    pick('house', 'Дом', 'any', {
      any: 'Любой',
      angular: 'Угловой',
      ...Object.fromEntries(range(12).map((i) => [i + 1, i + 1])),
    })
    pick('motion', 'Движение', 'any', { any: 'Любое', direct: 'Директное', retro: 'Ретроградное' })
    pick('other', 'Аспект с', 'any', { any: 'Без условия', ...planet })
    pick('angle', 'Аспект', 0, angles)
    field('limit', 'Орбис, °', 2, 'number', 'От 0 до 15')
  }
  function select(id, autorun = false) {
    token++
    page = id
    active = []
    rows = []
    entries = []
    for (const b of menu.children) b.classList.toggle('on', b.dataset.id === id)
    title.textContent = pages[id][0]
    hint.textContent = pages[id][1]
    panel.replaceChildren()
    out.replaceChildren()
    status.textContent = ''
    body.scrollTop = 0
    if (
      ['calendar', 'plot', 'moon', 'returns', 'joint', 'election', 'stars', 'year', 'progress'].includes(id)
    ) {
      field('from', id === 'year' || id === 'progress' ? 'Дата' : 'С', values.from, 'date')
      if (!['year', 'progress'].includes(id)) field('to', 'По', values.to, 'date')
      pick(
        'clock',
        'Время',
        'local',
        { local: 'По месту карты', utc: 'UTC' },
        'Атлас или фиксированная поправка карты',
      )
    }
    if (['calendar', 'plot', 'joint'].includes(id)) {
      const all = id === 'calendar' ? { all: 'Все включённые' } : {}
      pick('moving', 'Транзит', id === 'calendar' ? 'all' : 6, { ...all, ...planet })
      pick('target', 'Натальная точка', id === 'calendar' ? 'all' : 0, { ...all, ...targets })
      pick('aspect', 'Аспект', id === 'calendar' ? 'all' : 90, { ...all, ...angles })
      field('orb', 'Орбис, °', 0, 'number', '0 — из настроек карты')
      if (id === 'calendar') {
        pick('layer', 'События', 'all', {
          all: 'Все',
          natal: 'К наталу',
          sky: 'Между планетами',
          cycle: 'Фазы, знаки и станции',
        })
        pick(
          'details',
          'Прохождения',
          'full',
          { full: 'Все этапы', exact: 'Только точные' },
          'Все этапы — вход, точность, выход и минимумы.',
        )
      }
    }
    if (id === 'strength' || id === 'horary') {
      pick(
        'sect',
        'Секта',
        'auto',
        { auto: 'По горизонту', day: 'Дневная', night: 'Ночная' },
        'Влияет на триплицитеты и формулы жребиев',
      )
      pick(
        'libra',
        'Термы Весов',
        'valens',
        { valens: '6 · 11 · 19 · 26 · 30', alt: '6 · 14 · 21 · 28 · 30' },
        'Верхние границы египетских термов в градусах',
      )
    }
    if (id === 'moon' || id === 'election')
      pick('moonSet', 'Аспекты Луны', 7, { 7: 'Семь планет', 10: 'С высшими планетами' })
    if (id === 'returns') {
      pick(
        'reach',
        'Интервал',
        'period',
        { period: 'Указанные даты', around: 'До и после даты «С»' },
        'Для соседних возвращений поиск до 5 лет в каждую сторону.',
      )
      pick('body', 'Возвращение', 1, planet)
      pick(
        'location',
        'Место',
        'birth',
        { birth: 'Рождение', solar: 'Место текущего соляра' },
        'Для другого места откройте соляр и выберите город',
      )
    }
    if (id === 'clocks') {
      pick('key', 'Ключ, ° в год', '0.985647', { 1: 'Птолемей · 1', 0.985647: 'Найбод · 0,985647' })
      pick('arc', 'Направление', 'direct', { direct: 'Прямое', reverse: 'Обратное' })
      pick('nodes', 'Ночная последовательность', 'end', { end: 'Узлы в конце', middle: 'Узлы после Марса' })
    }
    if (id === 'horary') {
      field('question', 'Вопрос', '', 'text', 'Хранится на устройстве при сохранении')
      for (const [k, l, v] of [
        ['root', 'Исходный дом', 1],
        ['derived', 'Производный дом', 7],
      ])
        pick(k, l, v, Object.fromEntries(range(12).map((i) => [i + 1, i + 1])))
    }
    if (id === 'find' || id === 'election') conditions()
    if (id === 'find') {
      pick('source', 'База', 'mine', { mine: 'Мои карты', bank: 'AstroDatabank' })
      field('query', 'Имя или город', '')
    }
    if (id === 'election') {
      pick('void', 'Луна', 'exclude', {
        any: 'Без условия',
        exclude: 'Исключить без курса',
        only: 'Только без курса',
      })
      pick('step', 'Шаг, минут', 30, { 5: 5, 15: 15, 30: 30, 60: 60 })
    }
    if (id === 'unknown') {
      field('earliest', 'От', '00:00', 'time')
      field('latest', 'До', '23:59', 'time')
    }
    if (id === 'rect') {
      field(
        'variant',
        'Проверяемый сдвиг, мин',
        0,
        'number',
        'Выделяется в таблице и сохраняется вместе с шагом.',
      )
      field('radius', '± минут', 15, 'number', 'До 180 минут')
      pick('spacing', 'Шаг, минут', 5, { 1: 1, 5: 5, 10: 10, 15: 15 })
      field('hold', 'Отложить последних событий', 1, 'number', 'Проверяются отдельно')
    }
    if (id === 'stars') field('starOrb', 'Орбис соединения, °', 1, 'number')
    const keep = button('Сохранить настройки', async () => {
      try {
        const opts = { ...prefs.skyOptions }
        for (const k of active)
          if (!['question', 'query', 'from', 'to', 'earliest', 'latest', 'variant'].includes(k))
            opts[k] = values[k]
        await invoke('save_preferences', { data: { ...prefs, skyOptions: opts } })
        prefs.skyOptions = opts
        status.textContent = 'Варианты расчёта сохранены без дат и личных данных.'
      } catch (e) {
        notify(e)
      }
    })
    bar.replaceChildren(button('Рассчитать', run), keep)
    keep.title = 'Применить варианты при следующем запуске. Даты и текст вопроса не сохраняются.'
    if (autorun) run()
  }
  for (const [id, [name]] of Object.entries(pages)) {
    const b = button(name, async () => {
 if(id!=='loops')return select(id)
 const {showLoops}=await import('./loops.js')
 dialog.close()
 showLoops({date:values.from,svg,invoke,jump})
})
    b.dataset.id = id
    b.disabled = missing && id !== 'unknown'
    menu.append(b)
  }
  dialog.showModal()
  select(missing ? 'unknown' : 'calendar', true)

  async function run() {
    const id = ++token,
      v = { ...values },
      p = page
    rows = []
    entries = []
    out.replaceChildren()
    status.textContent = 'Расчёт…'
    const check = () => {
      if (token !== id) throw Error('Отменено')
    }
    const num = (key, min, max) => {
      const a = Number(v[key])
      if (!v[key] || !Number.isFinite(a) || a < min || a > max)
        throw Error('Проверьте значение. Допустимо от ' + min + ' до ' + max)
      return a
    }
    try {
      const place = p === 'returns' && v.location === 'solar' ? x.meeting || x.second : input
      if (!place || (p === 'returns' && v.location === 'solar' && x.mode !== 'solar'))
        throw Error('Сначала постройте соляр с местом встречи.')
      shifts = []
      if (place.zone && place.offset == null) {
        const changes = await invoke('zone_changes', { zone: place.zone })
        check()
        shifts = changes.map(([s, o], i) => {
          const t = timeOf(s.replace(/(....)(..)(..)(..)(..)(..)/, '$1-$2-$3T$4:$5:$6'))
          return [i ? t - changes[i - 1][1] / 86400 : -Infinity, o]
        })
      } else if (place.offset != null) shifts = [[-Infinity, place.offset]]
      const midnight = (t) => {
        let u = t
        for (let i = 0; i < 3; i++) u = t - offset(u) / 86400
        return u
      }
      const a = midnight(timeOf(v.from)),
        b = midnight(timeOf(v.to) + 1)
      if (active.includes('from') && !Number.isFinite(a)) throw Error('Укажите дату.')
      if (active.includes('to') && !(p === 'returns' && v.reach === 'around') && (!(b > a) || b - a > 367.1))
        throw Error('Выберите от 1 до 367 суток.')
      const getSky = async (start = a, end = b) => {
        const s = await fetchSky(invoke, start, end)
        check()
        return s
      }
      const i = +v.moving,
        j = +v.target,
        angle = +v.aspect
      const ids = range(10).filter((i) => r.enabled[i]),
        points = range(16).filter((i) => r.enabled[i])
      const selected = v.moving === 'all' ? ids : [i],
        to = v.target === 'all' ? [...points, ...range(12).map((k) => 16 + k)] : [j],
        as = v.aspect === 'all' ? major : [angle]
      const orb = active.includes('orb') ? num('orb', 0, 15) : 0
      const target = (m, j) => (j >= 16 ? m.houses[j - 16] : m.planets[j][0])
      const aspectName = (i, j, a) => names[i] + ' ' + a + '° ' + targets[j]
      if (p === 'calendar' || p === 'plot') {
        if (p === 'calendar' && v.layer === 'sky' && (j > 9 || i === j))
          throw Error('Для аспектов на небе выберите две разные планеты или все включённые.')
        const s = await getSky()
        const list =
          ['all', 'natal'].includes(v.layer) || p === 'plot'
            ? contacts(s, m, r, selected, to, as, a, b, orb)
            : []
        if (p === 'calendar' && ['all', 'sky'].includes(v.layer)) {
          const seen = new Set()
          for (const u of selected)
            for (const w of v.target === 'all' ? ids : [j]) {
              if (w > 9 || u === w || seen.has(w + '-' + u)) continue
              seen.add(u + '-' + w)
              for (const e of s.events(u, w, as, (k) => orb || skyPairOrb(r, u, w, k), a, b))
                list.push({ ...e, i: u, j: w, sky: true })
            }
        }
        if (p === 'calendar' && ['all', 'cycle'].includes(v.layer)) {
          for (const u of selected) {
            for (const e of s.ingress(u))
              list.push({
                ...e,
                label: names[u] + ' → ' + signs[Math.floor(norm(s.at(e.t, u)[0] + e.dir * 1e-6) / 30)],
                kind: 'Ингрессия',
              })
            for (const e of s.stations(u)) list.push({ ...e, label: names[u] })
          }
          if (v.moving === 'all' || i === 1 || i === 0)
            for (const e of s.events(1, 0, [0, 180]))
              list.push({ ...e, label: e.angle ? 'Полнолуние' : 'Новолуние', kind: 'Фаза' })
        }

        function report(list, s, a, b) {
          const data = list
            .filter(
              (e) =>
                e.t >= a &&
                e.t < b &&
                (p === 'plot' || e.label || v.details === 'full' || e.kind === 'Точно'),
            )
            .sort((u, w) => u.t - w.t)
          note('Событий за период · ' + data.length)
          table(
            ['Время', 'Событие', 'Этап', 'Движение'],
            data.map((e) => {
              const text = e.label || aspectName(e.i, e.j, e.angle) + (e.sky ? ' · небо' : ' · натал')
              const link =
                e.label || e.sky || p === 'plot'
                  ? text
                  : button(text, () => {
                      Object.assign(values, { moving: e.i, target: e.j, aspect: e.angle })
                      select('plot', true)
                    })
              return [
                moment(e.t, text + ' · ' + e.kind),
                link,
                e.kind + (e.error ? ' ' + deg(e.error) : ''),
                e.i == null ? '' : s.at(e.t, e.i)[1] < 0 ? 'R' : 'D',
              ]
            }),
          )
        }
        if (p !== 'plot') report(list, s, a, b)
        else {
          const events = await journal()
          check()
          const limit = orb || (j >= 16 ? 2 : transitOrb(r, i, angle))
          const graph = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
          graph.setAttribute('viewBox', '0 0 920 244')
          graph.classList.add('skyPlot')
          const readout = node('output'),
            windowText = node('small')
          out.append(graph, readout, windowText)
          let revision = 0,
            cache = s
          function draw(s, list, a, b) {
            graph.replaceChildren()
            while (windowText.nextSibling) windowText.nextSibling.remove()
            rows = []
            entries = []
            const error = (t) => Math.abs(Math.abs(delta(s.at(t, i)[0] - target(m, j))) - angle)
            const xx = (t) => 45 + (845 * (t - a)) / (b - a),
              cap = Math.max(2, limit * 2),
              yy = (y) => 206 - (182 * Math.min(y, cap)) / cap
            svg(graph, 'rect', { x: 45, y: yy(limit), width: 845, height: 206 - yy(limit), fill: '#d4eee5' })
            for (const y of [0, limit, cap]) svg(graph, 'text', { x: 22, y: yy(y) }, y + '°')
            svg(graph, 'polyline', {
              fill: 'none',
              stroke: '#185978',
              'stroke-width': 2,
              points: range(1401)
                .map((k) => {
                  const t = a + ((b - a) * k) / 1400
                  return xx(t) + ',' + yy(error(t))
                })
                .join(' '),
            })
            for (const e of list)
              svg(graph, 'circle', { cx: xx(e.t), cy: yy(error(e.t)), r: 4, fill: '#b87325' })
            for (const e of events) {
              const t = timeOf(e.start) + 0.5
              if (t >= a && t < b) {
                const line = svg(graph, 'line', {
                  x1: xx(t),
                  x2: xx(t),
                  y1: 15,
                  y2: 210,
                  stroke: '#984654',
                  'stroke-width': 3,
                })
                svg(line, 'title', {}, e.title)
                note(e.start + ' · ' + e.title)
              }
            }

            for (const k of range(5)) {
              const t = a + ((b - a) * k) / 4
              const label = dateOf(t + offset(t) / 86400)
              svg(
                graph,
                'text',
                {
                  x: xx(t),
                  y: 231,
                  style: 'text-anchor:' + (k === 0 ? 'start' : k === 4 ? 'end' : 'middle'),
                },
                b - a <= 3 ? label.slice(5, 16).replace('T', ' ') : label.slice(0, 10),
              )
            }
            windowText.textContent =
              labelTime(a) +
              ' — ' +
              labelTime(b) +
              ' · Зелёная полоса — орбис. Верхняя граница шкалы ' +
              deg(cap) +
              '. Вертикальные линии — события.'
            const line = svg(graph, 'line', { stroke: '#6f847e', y1: 16, y2: 210 })
            const point = (f) => {
              const t = Math.max(a, Math.min(b, a + (b - a) * f))
              line.setAttribute('x1', xx(t))
              line.setAttribute('x2', xx(t))
              readout.textContent = labelTime(t) + ' · отклонение ' + deg(error(t))
            }
            point(0.5)
            graph.onpointermove = (e) => {
              if (!e.buttons)
                point(
                  (new DOMPoint(e.clientX, e.clientY).matrixTransform(graph.getScreenCTM().inverse()).x -
                    45) /
                    845,
                )
            }
            report(list, s, a, b)
          }
          draw(s, list, a, b)
          graphNavigation(graph, {
            left: 45,
            width: 845,
            min: timeOf('1800-01-01'),
            max: timeOf('2040-12-31'),
            limit: 367,
            initial: [a, b],
            async render(lo, hi) {
              const n = ++revision
              try {
                if (id !== token) return
                if (cache.start > lo || cache.end < hi) {
                  const fresh = await getSky(
                    Math.max(timeOf('1800-01-01'), lo - 10),
                    Math.min(timeOf('2040-12-31'), hi + 10),
                  )
                  if (n !== revision) return
                  cache = fresh
                }
                draw(cache, contacts(cache, m, r, selected, to, as, lo, hi, orb), lo, hi)
              } catch (e) {
                if (id === token && n === revision) notify(e)
              }
            },
            async choose(t) {
              if (id !== token) return
              try {
                await jump(t, 1, offset(t), 'transit', dialog)
              } catch (e) {
                notify(e)
              }
            },
          })
        }
      } else if (p === 'moon') {
        const s = await getSky(a - 4, b + 4),
          l = lunar(s, +v.moonSet)
        const prev = l.hits.findLast((e) => e.t < a),
          next = l.hits.find((e) => e.t >= a)
        for (const [text, e] of [
          ['Последний до начала', prev],
          ['Следующий', next],
        ])
          if (e) note(text + ' · ' + aspectName(1, e.i, e.angle) + ' · ' + labelTime(e.t))
        table(
          ['Без курса с', 'Смена знака', 'Последний аспект', 'Следующий аспект'],
          l.voids
            .filter((o) => o.end > a && o.start < b)
            .map((o) => {
              const next = l.hits.find((e) => e.t >= o.end)
              return [
                moment(o.start, 'Луна без курса', o.end),
                moment(o.end),
                o.last ? aspectName(1, o.last.i, o.last.angle) : 'Весь знак',
                next ? aspectName(1, next.i, next.angle) + ' · ' + labelTime(next.t) : '—',
              ]
            }),
        )
      } else if (p === 'returns') {
        const k = +v.body,
          around = v.reach === 'around',
          lo = around ? Math.max(timeOf('1800-01-01'), a - 1827) : a,
          hi = around ? Math.min(timeOf('2040-12-31'), a + 1827) : b
        const s = await getSky(lo, hi),
          all = s.events(k, { fixed: m.planets[k][0] }, [0], () => 0, lo, hi)
        const list = around ? [all.findLast((e) => e.t < a), all.find((e) => e.t >= a)].filter(Boolean) : all
        if (around && list.length < 2) note('Один или оба момента за пределами поиска или эфемерид.')
        note(place.place + ' · ' + names[k] + ' · ' + z(m.planets[k][0]) + ' · найдено ' + list.length)
        table(
          ['Возвращение', 'Ход', 'До / после даты карты'],
          list.map((e) => [
            moment(e.t, 'Возвращение · ' + names[k], null, place),
            e.dir > 0 ? 'D' : 'R',
            e.t < birth ? 'До' : 'После',
          ]),
        )
      } else if (p === 'joint') {
        if (x.mode !== 'synastry') throw Error('Сначала откройте синастрию.')
        const s = await getSky(),
          limit = orb || (j >= 16 ? 2 : transitOrb(r, i, angle))
        const spans = [m, m.outer].map((map, index) => {
          const hits = contacts(s, map, r, [i], [j], [angle], a, b, orb),
            start = Math.abs(Math.abs(delta(s.at(a, i)[0] - target(map, j))) - angle) <= limit
          table(
            ['Карта ' + (index + 1), 'Событие'],
            hits.map((e) => [moment(e.t, aspectName(i, j, angle) + ' · ' + (index + 1)), e.kind]),
          )
          return windows(hits, a, b, start)
        })
        const overlap = []
        for (const [u, w] of spans[0])
          for (const [f, g] of spans[1])
            if (Math.max(u, f) < Math.min(w, g))
              overlap.push([moment(Math.max(u, f), 'Общий период', Math.min(w, g)), moment(Math.min(w, g))])
        note('Общих периодов · ' + overlap.length)
        table(['Начало', 'Конец'], overlap)
      } else if (p === 'year') {
        const y = annual(input.date, v.from, m.asc)
        const [solar, second] = await invoke('solar', {
          input,
          year: +input.date.slice(0, 4) + y.age,
          meeting: x.meeting ?? null,
          rules: r,
        })
        check()
        note(
          'Возраст ' +
            y.age +
            ' · дом ' +
            y.house +
            ' · ' +
            signs[y.sign] +
            ' · управитель года — ' +
            names[y.lord],
        )
        table(
          ['Карта', 'Управитель', 'Положение', 'Дом'],
          [m, solar.outer].map((map, k) => [
            k ? 'Соляр ' + second.date : 'Натал',
            names[y.lord],
            z(map.planets[y.lord][0]),
            houseOf(map.planets[y.lord][0], map.houses),
          ]),
        )
        renderMap(solar, out)
      } else if (p === 'progress') {
        const t = birth + (a - birth) / 365.2425
        if (t < birth) throw Error('Выберите дату после рождения.')
        const prog = await calc(atInput(t))
        check()
        note('Прогрессивный момент · ' + dateOf(t) + ' UTC')
        table(
          ['Планета', 'Положение', 'Дом', 'Аспекты к наталу ±1°'],
          ids.map((k) => {
            const lon = prog.planets[k][0]
            return [
              names[k],
              z(lon),
              houseOf(lon, prog.houses),
              points
                .flatMap((w) =>
                  major
                    .filter((ang) => Math.abs(Math.abs(delta(lon - m.planets[w][0])) - ang) <= 1)
                    .map((ang) => ang + '° ' + names[w]),
                )
                .join(', '),
            ]
          }),
        )
        const s = await getSky(t - 3, t + 3)
        for (const e of s.ingress(1))
          note(
            'Ингрессия Луны · ' + iso(birth + (e.t - birth) * 365.2425) + ' · ' + z(s.at(e.t + 1e-5, 1)[0]),
          )
        renderMap(prog, out)
      } else if (p === 'strength' || p === 'horary') {
        const map = p === 'horary' ? await calc({ ...input, system: 'regio' }) : m
        check()
        const day = v.sect === 'auto' ? isDay(map) : v.sect === 'day',
          sun = map.planets[0][0],
          seven = range(7)
        const owner = (lon) => lords[Math.floor(lon / 30)]
        note((day ? 'Дневная' : 'Ночная') + ' карта · ' + (p === 'horary' ? 'Региомонтан' : input.system))
        if (p === 'horary') {
          const first = +v.root - 1,
            last = (first + Number(v.derived) - 1) % 12
          const u = owner(map.houses[first]),
            w = owner(map.houses[last]),
            hr = hour(birth, input)
          note('Дом ' + (first + 1) + ' · ' + names[u] + ' ↔ дом ' + (last + 1) + ' · ' + names[w])
          note(
            hr
              ? 'Управитель дня — ' +
                  names[hr.lord] +
                  '. ' +
                  hr.n +
                  '-й ' +
                  (hr.night ? 'ночной' : 'дневной') +
                  ' час · ' +
                  names[hr.planet]
              : 'Планетарный час недоступен на этой широте.',
          )
          const s = await getSky(
            Math.max(timeOf('1800-01-01'), birth - 5),
            Math.min(timeOf('2040-12-31'), birth + 35),
          )
          const future = (planet) => s.ingress(planet).find((e) => e.t > birth)?.t ?? s.end
          const cutoff = Math.min(future(u), future(w)),
            stop = Math.min(
              cutoff,
              ...[u, w].flatMap((k) =>
                s
                  .stations(k)
                  .filter((e) => e.t > birth)
                  .map((e) => e.t),
              ),
            )
          const hit = (k, l) => s.events(k, l, major)
          if (v.question) note('Вопрос · ' + v.question)
          const exact = u === w ? null : hit(u, w).find((e) => e.t >= birth && e.t < stop)
          note(
            u === w
              ? 'Общий сигнификатор.'
              : exact
                ? 'Аспект до смены знака или разворота · ' + exact.angle + '° · ' + labelTime(exact.t)
                : 'Нет точности до ближайшей границы проверки · ' + labelTime(stop),
          )
          const moon = lunar(s)
          table(
            ['Луна до выхода из знака', 'Аспект'],
            moon.hits
              .filter((e) => e.t > birth && e.t < future(1))
              .map((e) => [moment(e.t, 'Луна · ' + names[e.i]), aspectName(1, e.i, e.angle)]),
          )
          if (u !== w)
            for (const k of seven.filter((q) => q !== u && q !== w)) {
              const speed = (q) => Math.abs(map.planets[q][1]),
                until = Math.min(cutoff, future(k)),
                past = s.ingress(k).findLast((e) => e.t < birth)?.t ?? s.start
              const pair = [u, w]
                .flatMap((q) =>
                  hit(k, q)
                    .filter((e) => e.t > past && e.t < until)
                    .map((e) => ({ ...e, q })),
                )
                .sort((a, b) => a.t - b.t)
              const prev = pair.findLast((e) => e.t < birth),
                next = pair.find((e) => e.t >= birth)
              if (prev && next && prev.q !== next.q && speed(k) > Math.max(speed(u), speed(w)))
                note(
                  'Возможная передача света · ' +
                    names[prev.q] +
                    ' → ' +
                    names[k] +
                    ' → ' +
                    names[next.q] +
                    ' · ' +
                    labelTime(next.t),
                )
              if (
                next &&
                pair.some((e) => e.t >= birth && e.q !== next.q) &&
                speed(k) < Math.min(speed(u), speed(w))
              )
                note('Возможное собирание света · ' + names[k] + ' · проверьте рецепции и препятствия.')
            }
          renderMap(map, out)
        }
        const strengths = seven.map((k) => strength(map.planets[k][0], day, v.libra))
        table(
          [
            'Планета',
            'Дом',
            'Секта',
            'Солнце',
            'Баллы',
            'Обитель / экзальтация / триплицитет / терм / фас',
            'Альмутен',
          ],
          seven.map((k) => {
            const x = map.planets[k][0],
              gap = Math.abs(delta(x - sun)),
              h = houseOf(x, map.houses),
              st = strengths[k]
            const sect = k === 2 ? delta(x - sun) < 0 : [0, 5, 6].includes(k)
            return [
              names[k],
              h + ([1, 4, 7, 10].includes(h) ? ' · угловой' : ''),
              sect === day ? 'В секте' : 'Вне секты',
              !k
                ? '—'
                : gap <= 17 / 60
                  ? 'Казими'
                  : gap <= 8.5
                    ? 'Сожжение'
                    : gap <= 17
                      ? 'Под лучами'
                      : 'Свободна',
              st.scores[k],
              st.owners.map((q) => names[q] || '—').join(' / '),
              st.winners.map((q) => names[q]).join(', '),
            ]
          }),
        )
        const rec = []
        for (const k of seven)
          for (const q of seven)
            if (k !== q && strengths[k].owners.slice(0, 2).includes(q)) {
              const mutual = strengths[q].owners.slice(0, 2).includes(k)
              if (!mutual || k < q) rec.push([names[q], names[k], mutual ? 'Взаимная' : 'Односторонняя'])
            }
        table(['Принимает', 'Планета', 'Рецепция по обители или экзальтации'], rec)
        table(
          ['Жребий', 'Расчёт', 'Долгота', 'Альмутен'],
          lots(map, day).map((lon, k) => {
            const [a, b] = day !== Boolean(k) ? [1, 0] : [0, 1]
            return [
              k ? 'Дух' : 'Фортуна',
              'Asc ' + deg(map.asc) + ' + ' + deg(map.planets[a][0]) + ' − ' + deg(map.planets[b][0]),
              z(lon),
              strength(lon, day, v.libra)
                .winners.map((q) => names[q])
                .join(', '),
            ]
          }),
        )
      } else if (p === 'clocks') {
        const frame = await calc({ ...input, system: 'regio' })
        check()
        table(
          ['Первичная дирекция', 'Угол', 'Дуга', 'Возраст', 'Дата'],
          primary(frame, input.lat, +v.key, v.arc === 'reverse').map((e) => [
            names[e.i],
            e.h,
            deg(e.arc),
            e.age.toFixed(3),
            iso(birth + 365.2425 * e.age),
          ]),
        )
        table(
          ['Фирдар', 'Подпериод', 'Начало UTC', 'Конец UTC'],
          firdaria(birth, isDay(m), v.nodes === 'end').map(([k, q, t, end]) => [
            names[k],
            names[q] || '—',
            iso(t),
            iso(end),
          ]),
        )
      } else if (p === 'election' || p === 'find') {
        const k = +v.object,
          lim = num('limit', 0, 15)
        if (k === Number(v.other)) throw Error('Для аспекта выберите другую планету.')
        const match = (map, explain = false) => {
          const [lon, speed] = map.planets[k],
            h = houseOf(lon, map.houses),
            tests = []
          if (explain)
            return (
              names[k] +
              ' · ' +
              z(lon) +
              ' · дом ' +
              h +
              ' · ' +
              (speed < 0 ? 'R' : 'D') +
              (v.other === 'any'
                ? ''
                : ' · расстояние до ' +
                  names[+v.other] +
                  ' ' +
                  deg(Math.abs(delta(lon - map.planets[+v.other][0]))))
            )
          if (v.sign !== 'any') tests.push(Math.floor(lon / 30) === +v.sign)
          if (v.house !== 'any')
            tests.push(v.house === 'angular' ? [1, 4, 7, 10].includes(h) : h === +v.house)
          if (v.motion !== 'any') tests.push(speed < 0 === (v.motion === 'retro'))
          if (v.other !== 'any')
            tests.push(Math.abs(Math.abs(delta(lon - map.planets[+v.other][0])) - Number(v.angle)) <= lim)
          return (
            !tests.length ||
            (v.logic === 'all'
              ? tests.every(Boolean)
              : v.logic === 'any'
                ? tests.some(Boolean)
                : !tests.some(Boolean))
          )
        }
        if (p === 'election') {
          const step = Number(v.step) / 1440,
            n = Math.ceil((b - a) / step - 1e-8)
          if (n > 20000) throw Error('Сократите период или увеличьте шаг. Максимум 20 000 проверок.')
          const voids = v.void === 'any' ? [] : lunar(await getSky(a - 4, b + 4), +v.moonSet).voids
          let start = null,
            reason = ''
          const data = []
          for (let q = 0; q < n; q += 256) {
            const times = range(Math.min(n - q, 256)).map((j) => a + (j + q) * step)
            const maps = await batch(times.map((t) => atInput(t)))
            check()
            for (const [j, t] of times.entries()) {
              if (!maps[j]) throw Error('Не удалось рассчитать дома для выбранного места и времени.')
              const free = voids.some((o) => t >= o.start && t < o.end)
              if (match(maps[j]) && (v.void === 'any' || free === (v.void === 'only'))) {
                if (start === null) {
                  start = t
                  reason =
                    match(maps[j], true) +
                    (v.void === 'any' ? '' : free ? ' · Луна без курса' : ' · Луна в курсе')
                }
              } else if (start !== null) {
                data.push([
                  start,
                  t,
                  reason,
                  match(maps[j], true) +
                    (v.void === 'any' ? '' : free ? ' · Луна без курса' : ' · Луна в курсе'),
                ])
                start = null
              }
            }
          }
          if (start !== null) data.push([start, b, reason, 'Конец периода'])
          note(input.place + ' · интервалов ' + data.length + ' · по условиям выше, шаг ' + v.step + ' мин.')
          table(
            ['Первое совпадение', 'Первая неподходящая точка или конец периода', 'На входе', 'На выходе'],
            data.map(([t, end, why, stop]) => [
              moment(t, 'Выбор времени · ' + names[k], end),
              moment(end),
              why,
              stop,
            ]),
          )
        } else {
          let skipped = 0,
            total = 0
          const matches = []
          const scan = async (files) => {
            const valid = files.filter(
              (f) =>
                f.input?.date?.includes('T') &&
                !f.input.unknownTime &&
                Number.isFinite(f.input.lat) &&
                Number.isFinite(f.input.lon),
            )
            skipped += files.length - valid.length
            const maps = await batch(valid.map((f) => ({ ...f.input, system: input.system })))
            check()
            maps.forEach((map, j) => {
              if (!map) skipped++
              else if (match(map))
                matches.push([
                  button(valid[j].input.name || 'Открыть', () => {
                    dialog.close()
                    openFile(valid[j])
                  }),
                  valid[j].input.date,
                  z(map.planets[k][0]),
                  houseOf(map.planets[k][0], map.houses),
                ])
            })
            total += files.length
            status.textContent = 'Проверено ' + total
          }
          if (v.source === 'mine')
            await scan(
              (await invoke('my_charts')).filter((f) =>
                [f.input?.name, f.input?.place].join(' ').toLowerCase().includes(v.query.toLowerCase()),
              ),
            )
          else {
            let start = 0
            do {
              const data = await invoke('databank', { q: v.query, start })
              check()
              await scan(data.items.map(unpack))
              start += data.items.length
              if (start >= data.total || !data.items.length) break
            } while (true)
          }
          note(
            'Проверено ' +
              total +
              ' · совпало ' +
              matches.length +
              ' · пропущено без времени или с ошибками ' +
              skipped,
          )
          table(['Карта', 'Рождение', names[k], 'Дом'], matches)
        }
      } else if (p === 'unknown') {
        const day = input.date.slice(0, 10),
          start = timeOf(day + 'T' + v.earliest),
          end = timeOf(day + 'T' + v.latest)
        if (!(end >= start)) throw Error('Проверьте границы времени.')
        const ends = await batch([start, end].map((t) => ({ ...input, system: 'whole', date: dateOf(t) })))
        check()
        if (ends.some((x) => !x)) throw Error('Проверьте место и время.')
        const lo = start - ends[0].offset / 86400,
          hi = end - ends[1].offset / 86400
        const s = await getSky(lo, hi + 1 / 86400)
        table(
          ['Планета', 'Начало', 'Конец', 'Знак', 'Диапазон относительно начала'],
          ids.map((k) => {
            const x = s.at(lo, k)[0],
              y = s.at(hi, k)[0],
              d = [
                0,
                delta(y - x),
                ...s
                  .stations(k)
                  .filter((e) => e.t > lo && e.t < hi)
                  .map((e) => delta(s.at(e.t, k)[0] - x)),
              ]
            return [
              names[k],
              z(x),
              z(y),
              s.ingress(k).some((e) => e.t > lo && e.t <= hi) ? 'Меняется' : 'Устойчив',
              deg(Math.min(...d)) + ' … ' + deg(Math.max(...d)),
            ]
          }),
        )
        const aspects = []
        for (const i of ids)
          for (const j of ids.filter((q) => q < i)) {
            const gap = Math.abs(delta(s.at(lo, i)[0] - s.at(lo, j)[0]))
            const limit = (a) => {
              const k = major.indexOf(a)
              return Math.max(r.orbs[0][i][k], r.orbs[0][j][k]) || r.common[0][k] || [8, 6, 7, 8, 8][k]
            }
            const hits = s.events(i, j, major, limit, lo, hi)
            for (const a of major) {
              const on = Math.abs(gap - a) <= limit(a),
                change = hits.some((e) => e.angle === a && ['Вход', 'Выход'].includes(e.kind))
              if (on || change)
                aspects.push([aspectName(i, j, a), change ? 'Зависит от времени' : 'Устойчив'])
            }
          }
        table(['Аспект', 'В течение интервала'], aspects)
        note('Время не подтверждено. Дома, Asc и MC исключены. Диапазон не передаётся в ИИ.')
      } else if (p === 'rect') {
        const events = await journal()
        check()
        if (!events.length) throw Error('Сначала сохраните даты во вкладке «События».')
        const radius = num('radius', 1, 180),
          step = +v.spacing,
          hold = Math.floor(num('hold', 0, events.length))
        const variants = range(2 * Math.floor(radius / step) + 1).map(
          (j) => (j - Math.floor(radius / step)) * step,
        )
        const chosen = num('variant', -radius, radius)
        if (!variants.includes(chosen)) variants.push(chosen)
        variants.sort((a, b) => a - b)
        const dates = variants.map((d) => ({ ...input, date: dateOf(timeOf(input.date) + d / 1440) }))
        const maps = await batch(dates),
          transits = await batch(events.map((e) => atInput(timeOf(e.start) + 0.5)))
        check()
        table(
          [
            'Вариант',
            'Asc',
            'MC / X',
            ...events.map((e, k) => (k >= events.length - hold ? 'Проверка · ' : '') + e.start),
          ],
          maps.map((map, k) => {
            if (!map) return [dates[k].date, 'Ошибка расчёта']
            return [
              button((variants[k] === chosen ? '★ ' : '') + dates[k].date.slice(11), () => {
                values.variant = variants[k]
                select('rect', true)
              }),
              z(map.asc),
              z(map.houses[9]),
              ...transits.map((t) =>
                !t
                  ? 'Нет данных'
                  : ids
                      .flatMap((i) =>
                        [map.asc, map.houses[9]].flatMap((lon, u) =>
                          major
                            .filter((ang) => Math.abs(Math.abs(delta(t.planets[i][0] - lon)) - ang) <= 1)
                            .map((ang) => names[i] + ' ' + ang + '° ' + (u ? 'X' : 'Asc')),
                        ),
                      )
                      .join(', ') || '—',
              ),
            ]
          }),
        )
        note('Орбис 1°. В равнодомной системе и целых знаках X обозначает куспид десятого дома.')
      } else if (p === 'stars') {
        const limit = num('starOrb', 0, 15),
          s = await getSky(),
          events = []
        for (const [fn, label] of [
          [SearchGlobalSolarEclipse, 'Солнечное'],
          [SearchLunarEclipse, 'Лунное'],
        ]) {
          let start = a
          while (start < b) {
            const e = fn(new Date(start * DAY)),
              t = e.peak.date.getTime() / DAY
            if (t >= b) break
            const lon = s.at(t, label === 'Солнечное' ? 0 : 1)[0]
            events.push([
              moment(t, label + ' затмение'),
              label,
              z(lon),
              points
                .filter((q) => Math.abs(delta(lon - m.planets[q][0])) <= limit)
                .map((q) => names[q])
                .join(', '),
            ])
            start = t + 5
          }
        }
        table(['Максимум', 'Затмение', 'Долгота', 'Соединения'], events)
        const stars = [
          ['Альдебаран', 69.79],
          ['Регул', 149.83],
          ['Антарес', 249.76],
          ['Фомальгаут', 333.87],
          ['Спика', 203.84],
          ['Сириус', 104.08],
          ['Алголь', 56.17],
        ]
        table(
          ['Звезда', 'J2000', 'На рождение', 'Соединения в натале'],
          stars.map(([name, lon]) => {
            const x = norm(lon + (((birth - 10957.5) / 365.25) * 50.29) / 3600)
            return [
              name,
              z(lon),
              z(x),
              points
                .filter((q) => Math.abs(delta(x - m.planets[q][0])) <= limit)
                .map((q) => names[q])
                .join(', '),
            ]
          }),
        )
      }
      if (['horary', 'rect'].includes(p)) {
        const key = 'practice:' + p + ':' + native,
          prev = (await stored(key))[0]?.variants || []
        check()
        const saved = button('Сохранить вариант', async () => {
          try {
            const item = {}
            for (const k of active) item[k] = values[k]
            await invoke('native_profile', {
              native: key,
              data: [{ events: [], results: [], forecasts: [], variants: [item, ...prev] }],
            })
            select(p, true)
          } catch (e) {
            notify(e)
          }
        })
        out.prepend(saved)
        for (const item of prev)
          out.prepend(
            button(
              item.question ||
                (p === 'rect' ? 'Сдвиг ' + item.variant + ' мин · шаг ' + item.spacing : 'Без текста'),
              () => {
                Object.assign(values, item)
                select(p, true)
              },
            ),
          )
      }
      if (id === token) status.textContent = ''
    } catch (e) {
      if (id === token) notify(e)
    }
  }
}
