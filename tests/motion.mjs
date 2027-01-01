import test from 'node:test'
import assert from 'node:assert/strict'
import { aspectView, unwrap } from '../ui/motion.js'

test('Долгота без разрыва на границе Рыб и Овна, с петлёй', () => {
  assert.deepEqual(unwrap([358, 359, 1, 2, 1, 359, 358]), [358, 359, 361, 362, 361, 359, 358])
})
test('При смене направления меняются роли и схождение, исходная карта не изменяется', () => {
  const map = {
    planets: [
      [20, 1],
      [81, 2],
    ],
    outer: {
      planets: [
        [8, 0.1],
        [81, 0.5],
      ],
    },
    aspects: [[0, 1, 60, 1, false]],
    natal_aspects: [[0, 1, 60, 1, false]],
    sky_aspects: [[0, 1, 60, 13, true]],
  }
  const orig = structuredClone(map)
  assert.deepEqual(aspectView(map, '21', 'transit').aspects, [[1, 0, 60, 1, false, 1, 0]])
  assert.deepEqual(aspectView(map, '12', 'transit').aspects, [[0, 1, 60, 1, true, 0, 1]])
  assert.equal(aspectView(map, 'all', 'transit').aspects.length, 3)
  assert.deepEqual(aspectView(map, '22', 'direction').aspects[0].slice(4), [null, 1, 1])
  assert.deepEqual(aspectView(map, '11', 'transit').aspects[0].slice(5), [0, 0])
  assert.deepEqual(map, orig)
})
import {graphRange,zoomRange} from '../ui/graph-nav.js'
test('Масштабирование сохраняет момент под указателем',()=>{
 for(const f of [0,.25,.5,.75,1]){
  const [a,b]=zoomRange([30,60],f,.5,0,100,90)
  assert.equal(a+(b-a)*f,30+30*f)
 }
})
test('Перемещение сохраняет период у границ эфемерид',()=>{
 assert.deepEqual(graphRange(-12,10,0,100),[0,10])
 assert.deepEqual(graphRange(99,10,0,100),[90,100])
 assert.deepEqual(zoomRange([0,5],0,100,0,100,30),[0,30])
})

import {movingOrb} from '../ui/sky.js'
test('Орбис дирекционного тела и резервный допуск независимы от натальной планеты',()=>{
 const r={orbs:[[],[[7],[3]],[],[[8],[1]]],common:[[],[2],[],[4]]}
 assert.equal(movingOrb(r,1,0,3),1)
 assert.equal(movingOrb(r,1,0,1),3)
 r.orbs[3][1][0]=0
 assert.equal(movingOrb(r,1,0,3),4)
})
