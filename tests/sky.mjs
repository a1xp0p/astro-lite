import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { sky, dateOf, timeOf, norm, delta, DAY, contacts, lunar, windows } from '../ui/sky.js'
import { annual, firdaria, strength, lots, primary, csv, ics, hour } from '../ui/tradition.js'
import { Ecliptic, GeoVector, SearchGlobalSolarEclipse, SearchMoonPhase } from '../ui/astronomy.js'
const file = readFileSync(new URL('../data/eph.bin', import.meta.url))
function load(date, n) {
  const d = timeOf(date)
  return sky(
    d,
    Array.from({ length: n + 1 }, (_, k) =>
      Array.from({ length: 12 }, (_, i) =>
        [0, 4].map((y) => file.readInt32LE((d + k - timeOf('1800-01-01')) * 96 + i * 8 + y) / 1e6),
      ),
    ),
  )
}
test('Переход 360°, короткий контакт и отсутствие дубликатов на границе', () => {
  const s = sky(0, [[[354, 12]], [[6, 12]], [[18, 12]]])
  const hits = s.events(0, { fixed: 0 }, [0], () => 1)
  assert.deepEqual(
    hits.map((e) => e.kind),
    ['Вход', 'Точно', 'Выход'],
  )
  assert.ok(Math.abs(hits[1].t - 0.5) < 1e-8)
  assert.equal(s.events(0, { fixed: 6 }, [0]).length, 1)
  assert.equal(s.events(0, { fixed: 6 }, [0], () => 0, 0, 1).length, 0)
})
test('Три экзакта за одни сутки и разворот без точности', () => {
  const s = sky(0, [[[9.92, 0.66]], [[10.08, 0.66]]])
  const hit = s.events(0, { fixed: 10 }, [0])
  assert.equal(hit.length, 3)
  assert.equal(s.stations(0).length, 2)
  for (const [k, e] of hit.entries()) assert.ok(Math.abs(e.t - [0.2, 0.5, 0.8][k]) < 1e-8)
  const other = sky(0, [[[11, -2]], [[11, 2]]])
  assert.deepEqual(
    other.events(0, { fixed: 10 }, [0], () => 0.8).map((e) => e.kind),
    ['Вход', 'Минимум', 'Выход'],
  )
})
test('Луна и Солнце относительно Astronomy Engine, 150 дат', () => {
  for (let k = 0; k < 150; k++) {
    const t = timeOf('1900-01-01') + k * 329 + 13 / 24 + 16 / 1440,
      s = load(dateOf(t).slice(0, 10), 1)
    for (const [i, name] of ['Sun', 'Moon'].entries()) {
      const ref = Ecliptic(GeoVector(name, new Date(t * DAY), true)).elon
      assert.ok(Math.abs(delta(s.at(t, i)[0] - ref)) < [0.002, 0.015][i])
    }
  }
})
test('Фазы, затмение и стоянки Меркурия относительно внешней модели', () => {
  const s = load('2024-04-01', 31),
    t = s.events(1, 0, [0])[0].t
  assert.ok(Math.abs(t - SearchMoonPhase(0, new Date(s.start * DAY), 30).date.getTime() / DAY) < 0.002)
  assert.equal(
    SearchGlobalSolarEclipse(new Date(s.start * DAY))
      .peak.date.toISOString()
      .slice(0, 10),
    '2024-04-08',
  )
  const stations = s.stations(2)
  assert.equal(stations.length, 2)
  for (const e of stations) {
    const pos = (t) => Ecliptic(GeoVector('Mercury', new Date(t * DAY), true)).elon
    const speed = (t) => delta(pos(t + 0.01) - pos(t - 0.01))
    assert.ok(speed(e.t - 0.05) * speed(e.t + 0.05) < 0)
  }
  for (const o of lunar(s).voids) assert.ok(o.start < o.end)
})
test('Профекции на границе года, жребии, термы и фирдары', () => {
  for (const age of [0, 11, 12])
    assert.equal(annual('2000-04-01', '' + (2000 + age) + '-04-01', 359).house, 1 + (age % 12))
  assert.equal(annual('2000-04-01', '2012-03-31', 359).house, 12)
  assert.equal(strength(6, true).owners[3], 3)
  assert.deepEqual(lots({ asc: 30, planets: [[20], [50]] }), [60, 0])
  for (const day of [true, false]) {
    const list = firdaria(0, day)
    assert.equal(list.length, 51)
    assert.equal(list[0][0], day ? 0 : 1)
    assert.equal(list.at(-1)[3], 75 * 365.2425)
  }
  assert.equal(hour(timeOf('2024-04-07T12:00'), { lat: 51, lon: 0 }).lord, 0)
})
test('Экспорт UTC, защита CSV и перенос строк ICS', () => {
  assert.ok(csv([['=123']]).includes("'=123"))
  const data = ics([{ t: 0, label: 'Луна, Солнце; '.repeat(16) }])
  assert.ok(data.includes('DTSTART:19700101T000000Z'))
  assert.ok(data.split('\r\n').every((l) => Buffer.byteLength(l) <= 75))
  assert.deepEqual(
    windows(
      [
        { t: 1, kind: 'Выход' },
        { t: 2, kind: 'Вход' },
      ],
      0,
      3,
      true,
    ),
    [
      [0, 1],
      [2, 3],
    ],
  )
})

test('Профиль, дирекции, варианты термов и попадание в натальный куспид', async () => {
 const {rulers,classical}=await import('../ui/dignities.js')
 const original=rulers(340)
 try {
  classical(true)
  assert.deepEqual(rulers(340),[5])
  assert.deepEqual(rulers(310),[6])
 } finally {classical(false)}
 assert.deepEqual(rulers(340),original)
 assert.equal(strength(192,true,'valens').owners[3],5)
 assert.equal(strength(192,true,'alt').owners[3],2)
 const map={asc:0,houses:Array(12).fill(0),planets:[[90,0]]}
 assert.ok(primary(map,0,1,false).every(e=>Math.abs(e.arc-90)<1e-8))
 const s=sky(0,[[[359,2]],[[1,2]]])
 const hits=contacts(s,map,{},[0],[16],[0])
 assert.equal(hits.length,1)
 assert.equal(hits[0].kind,'Точно')
 assert.ok(Math.abs(hits[0].t-.5)<1e-8)
})
import {findLoops,trajectory} from '../ui/loops.js'
test('Петли восьми планет, границы тени, направление и широта',()=>{
 const s=load('2024-01-01',2200)
 for(let i=2;i<=9;i++){
 const times=findLoops(s,i)[0]
 assert.ok(times.every((t,k)=>!k||t>times[k-1]))
 const path=trajectory(s,i,times)
 assert.ok(path.every(p=>Number.isFinite(p.lat)))
 assert.ok(path[100].speed>0&&path[300].speed<0&&path[500].speed>0)
 for(const k of [0,200])assert.ok(Math.abs(path[k].lon-path[k+400].lon)<1e-6)
 }
})

import {transitOrb,skyPairOrb} from '../ui/sky.js'
test('Транзит к наталу использует только движущееся тело, пара на небе симметрична',()=>{
 const r={orbs:[[],[[1],[9],[0]]],common:[[],[3]]}
 assert.equal(transitOrb(r,0,0),1)
 assert.equal(transitOrb(r,1,0),9)
 assert.equal(transitOrb(r,2,0),3)
 assert.equal(skyPairOrb(r,0,1,0),9)
 const seen=[]
 contacts({events:(i,j,a,limit)=>{seen.push(limit(0));return []}},{planets:[[0],[0]]},r,[0],[1],[0])
 assert.deepEqual(seen,[1])
})
