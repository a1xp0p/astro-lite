import test from 'node:test';
import assert from 'node:assert/strict';
import {loadCatalog,emptyCatalog,validateCatalog} from '../ui/tool-catalog.js';
import {chartJSON,toolkit} from '../ui/chat-tools.js';
import {references} from '../ui/method-symbols.js';
import {answer} from '../ui/chat-agent.js';

const flags=Array(16).fill(true);
const rules={visible:flags,enabled:flags,receptions:true};
const ring=offset=>({asc:offset,houses:Array.from({length:12},(_,i)=>(i*30+offset)%360),
 planets:Array.from({length:16},(_,i)=>[(i*20+offset)%360,1])});
const m={...ring(0),outer:ring(30),natal_aspects:[[0,1,90,1,true],[0,10,60,2,false]],
 synastry:{partner_aspects:[[0,1,120,0.5,false]],first_receptions:[[1,2]],second_receptions:[[3,5]]},
 aspects:[[0,4,90,0.1,true],[1,4,180,0.1,true],[10,4,60,0.2,true],[1,11,90,0.1,true],[0,11,180,0.1,true]]};
const house=(d,h)=>1+Math.floor(((d-h[0]+360)%360)/30);
const x={mode:'synastry',input:{}},data={x,m,house,rules};
const catalog=loadCatalog();
test('Синастрия устанавливается независимо от натала, с сохранением правок и удалений',()=>{
 const old=emptyCatalog();old.natal.courseVersion=1;
 old.synastry.items.push({...catalog.synastry.items[0],id:'mine',algorithm:'Мой текст'});
 const upgraded=loadCatalog(old);validateCatalog(upgraded);
 assert.equal(upgraded.natal.items.length,0);
 assert.equal(upgraded.synastry.items.length,15);
 assert.equal(upgraded.synastry.items[0].algorithm,'Мой текст');
 upgraded.synastry.items[1].algorithm='Изменено';
 upgraded.synastry.items.pop();
 assert.deepEqual(loadCatalog(structuredClone(upgraded)),upgraded)
});
test('Раздельные наталы, подобие, проекции и достройка планетой второго человека',()=>{
 const chart=chartJSON(x,m,house,rules),s=chart.synastry;
 assert.deepEqual(s.sharedPairs,[['Солнце','Луна',90,120]]);
 assert.deepEqual(s.triangles,[[1,'Солнце','Луна',90,'Марс',90,180]]);
 assert.deepEqual(s.first.receptions,[['Луна','Меркурий']]);
 assert.deepEqual(s.second.receptions,[['Венера','Юпитер']]);
 assert.equal(chart.natal.bodies[0].outerHouse,12);
 assert.equal(chart.outer.bodies[0].natalHouse,2);
 assert.equal(chartJSON({...x,mode:'transit'},m,house,rules).synastry,undefined);
 assert.equal(chartJSON(x,m,house,{...rules,receptions:false}).synastry.second.receptions,undefined)
});
test('Все методики читаются, коды корректны и не превышают лимит вызова',async()=>{
 const kit=toolkit({catalog,mode:'synastry',data,question:'совместимость',ai:{depth:0},check(){}});
 const list=await kit.run('search_methods',{section:'synastry',query:'',offset:0});
 assert.equal(list.items.length,14);
 for(const item of catalog.synastry.items){
   assert.ok(references(item.algorithm).every(r=>r.entry),item.title);
   const result=await kit.run('read_method',{id:item.id});
   assert.ok(JSON.stringify(result).length<80000);
   assert.doesNotMatch(result.instructions,/неизвестное обозначение|нет второго круга/)
 }
});
for(const key of ['marriage','business'])test('Запрос пары · '+key,async()=>{
 await answer({mode:'synastry',catalog,manual:'inna-syn-'+key,data,ai:{url:'https://test.invalid/chat',tokens:2500,depth:0},question:'Разбор',status(){},
 send:async({messages})=>{
   const prompt=messages[0].content;
   assert.match(prompt,/У7 → Дом 7 · куспид Весы/);
   assert.match(prompt,/У7\*С → Дом 7 · куспид Скорпион/);
   assert.match(prompt,key==='marriage'?/Брачные аспекты/:/распределение ролей/);
   assert.match(prompt,/"sharedPairs":\[\["Солнце","Луна",90,120\]\]/);
   return {content:'OK'}
 }})
})
