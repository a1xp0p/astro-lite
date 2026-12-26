import test from 'node:test';
import assert from 'node:assert/strict';
import {loadCatalog,emptyCatalog,validateCatalog} from '../ui/tool-catalog.js';
import {references,withChartData} from '../ui/method-symbols.js';
import {chartJSON,toolkit} from '../ui/chat-tools.js';
import {answer} from '../ui/chat-agent.js';

const catalog=loadCatalog();
const flags=Array(16).fill(true),rules={visible:flags,enabled:flags};
const ring=offset=>({asc:offset,houses:Array.from({length:12},(_,i)=>(i*30+offset)%360),
 planets:Array.from({length:16},(_,i)=>[(i*20+offset)%360,1]),offset:0});
const m={...ring(0),outer:ring(359),natal_aspects:[[0,1,90,1,true]],
 sky_aspects:[[2,3,120,0.5,false]],aspects:[[1,6,180,0.1,true]]};
const house=(d,h)=>1+Math.floor(((d-h[0]+360)%360)/30);
const x={mode:'transit',input:{system:'placidus'},second:{date:'2026-03-04T12:00'}};
const data={x,m,house,rules};
const args={catalog,mode:'transit',question:'Транзиты',data,ai:{depth:0,tokens:3000,url:'https://test.invalid/chat'},check(){},status(){}};

test('Методики транзитов добавляются один раз, с сохранением пользовательских инструментов',()=>{
 const old=emptyCatalog();old.natal.courseVersion=old.synastry.courseVersion=1;
 old.transit.items.push({...catalog.transit.items[0],id:'mine',algorithm:'Мой текст'});
 const upgraded=loadCatalog(old);validateCatalog(upgraded);
 assert.equal(upgraded.transit.items.length,29);
 assert.equal(upgraded.natal.items.length+upgraded.synastry.items.length,0);
 assert.equal(upgraded.transit.items[0].algorithm,'Мой текст');
 upgraded.transit.items[2].algorithm='Изменено';
 upgraded.transit.items.pop();
 assert.deepEqual(loadCatalog(structuredClone(upgraded)),upgraded);
 for(const item of catalog.transit.items){
   assert.ok(!item.always&&!item.disabled);
   assert.ok(references(item.algorithm).every(r=>r.entry));
   assert.doesNotMatch(withChartData(item.algorithm,m,house,'transit'),/неизвестное обозначение|нет данных для карты/);
 }
});
test('Раздельные аспекты натала, неба и двух кругов, углы у границы знаков',()=>{
 const chart=chartJSON(x,m,house,rules);
 assert.deepEqual(chart.transit.natalAspects,[['Солнце','Луна',90,1]]);
 assert.deepEqual(chart.transit.skyAspects,[['Меркурий','Венера',120,0.5]]);
 assert.deepEqual(chart.aspects[0].slice(0,4),['Луна','Сатурн','Оппозиция',180]);
 assert.ok(chart.transit.natalRulers[0].includes('Марс'));
 assert.ok(chart.transit.angleConjunctions.some(h=>h.point==='natal'&&h.angle==='ASC'&&h.planet==='Солнце'&&h.orb===1));
 assert.deepEqual(chartJSON({...x,input:{system:'whole'}},m,house,rules).transit.angleConjunctions,[]);
 assert.equal(chartJSON({...x,mode:'direction'},m,house,rules).transit,undefined)
});
test('Повторные минимумы, выход из орбиса, граница пакета и отбор по куспиду',async()=>{
 const days=new Map([['01-31',1],['02-01',0.1],['02-02',1],['02-03',0.2],['02-04',1],['02-06',0.3]]);
 const kit=toolkit({...args,call:async(name,{dates})=>{
   assert.equal(name,'timeline');
   return dates.map(s=>{
     const o=days.get(s.slice(5,10));
     return {transit:o==null?[]:[[16,6,0,o],[1,6,0,o],[16,1,90,o]]}
   })
 }});
 const query={from:'2026-01-01',to:'2026-02-06',moving:'медленные',target:'Дом 1'};
 const result=await kit.run('transit_windows',query);
 assert.equal(result.total,2);
 assert.deepEqual(result.windows[0],{moving:'Сатурн',natal:'Дом 1',angle:0,from:'2026-01-31T12:00',to:'2026-02-04T12:00',
   minima:[['2026-02-01T12:00',0.1],['2026-02-03T12:00',0.2]]});
 assert.deepEqual(result.windows[1].minima,[['2026-02-06T12:00',0.3]]);
 assert.equal((await kit.run('transit_windows',{...query,moving:'Луна'})).windows[0].angle,90);
 await assert.rejects(kit.run('transit_windows',{...query,target:'Дом 13'}));
 await assert.rejects(kit.run('transit_windows',{...query,to:'2027-01-02'}))
});
test('Поиск и ручной выбор передают методику с положением транзитного тела',async()=>{
 const kit=toolkit(args);
 const found=await kit.run('search_methods',{section:'transit',query:'петля разворот',offset:0});
 assert.equal(found.total,28);
 assert.equal(found.items[0].id,'transit-loop');
 const reply=await answer({...args,manual:'transit-body-saturn',send:async b=>{
   assert.match(b.messages[0].content,/\*Сатурн\*Т → Сатурн/);
   assert.ok(b.tools.some(t=>t.function.name==='transit_windows'));
   return {content:'OK'}
 }});
 assert.deepEqual(reply.methodIds,['transit-body-saturn'])
});
