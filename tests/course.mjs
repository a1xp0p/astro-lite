import test from 'node:test';
import assert from 'node:assert/strict';
import {titles,sections,descriptions,upgradeDescriptions} from '../ui/descriptions.js';
import {chartDescription} from '../ui/chart-descriptions.js';
import {loadCatalog,emptyCatalog,validateCatalog} from '../ui/tool-catalog.js';
import {references} from '../ui/method-symbols.js';

test('Справочники курса полны, названия и тексты соответствуют друг другу',()=>{
 assert.equal(titles.length,sections.length);
 assert.deepEqual(titles.map(t=>t.length),[16,5,12,12,4,3,120,120,144,42,12,12,6,8,6]);
 for(const [i,t] of titles.entries()){
   assert.equal(descriptions[i].length,t.length);
   assert.equal(new Set(t).size,t.length);
   assert.ok(descriptions[i].every(s=>s.trim()&&s.length<12000))
 }
 assert.match(descriptions[6][1],/стабил|практи|материаль/i);
 assert.match(descriptions[6][87],/семейные ценности/);
 assert.match(descriptions[6][95],/медицин/);
 assert.match(descriptions[7][0],/харизматичный/);
 assert.match(descriptions[8][143],/уединении/)
});
test('Обновление профиля сохраняет авторские правки, включая пустую строку',()=>{
 const data={descriptions:[['Солнце связывают с личной волей, самоопределением и стремлением проявить себя. Дом Солнца указывает на сферу, где человеку важно действовать от своего имени.','Моя Луна'],[''],[],[]]};
 upgradeDescriptions(data);
 assert.match(data.descriptions[0][0],/Гелиос/);
 assert.equal(data.descriptions[0][1],'Моя Луна');
 assert.equal(data.descriptions[1][0],'');
 data.descriptions[8][0]='Моя запись';upgradeDescriptions(data);
 assert.equal(data.descriptions[8][0],'Моя запись');
 assert.notEqual(descriptions[8][0],'Моя запись')
});
test('Методики устанавливаются один раз и допускают переименование, удаление и перемещение',()=>{
 const catalog=loadCatalog();
 validateCatalog(catalog);
 assert.equal(catalog.natal.items.length,18);
 for(const m of catalog.natal.items){
   assert.ok(references(m.algorithm).every(r=>r.entry));
   assert.ok(!m.disabled&&!m.always)
 }
 const old=emptyCatalog();
 old.natal.items.push({...catalog.natal.items[0],id:'mine',algorithm:'Мой текст'});
 const upgraded=loadCatalog(old);
 validateCatalog(upgraded);
 assert.equal(upgraded.natal.items.length,19);
 upgraded.natal.items.splice(1,1);
 upgraded.transit.items.push(upgraded.natal.items.pop());
 upgraded.natal.items[1].algorithm='Изменено';
 const saved=loadCatalog(JSON.parse(JSON.stringify(upgraded)));
 assert.deepEqual(saved,upgraded);
 assert.equal(saved.natal.items[0].algorithm,'Мой текст');
 assert.equal(saved.natal.items[1].algorithm,'Изменено')
});
test('Клик по карте учитывает выбранный круг, обоих управителей и тип аспекта',()=>{
 const houses=Array.from({length:12},(_,i)=>i*30);
 const planets=Array.from({length:16},(_,i)=>[i*20,1]);
 const map={houses,planets,aspects:[[1,0,90,1,true]],receptions:[[1,2]]};
 const house=(lon,cusps)=>Math.floor(((lon-cusps[0]+360)%360)/30)+1;
 const read=(k,i)=>chartDescription(k,i,map,descriptions,house);
 assert.equal(read(0,0)[1].label,'Солнце в Овне');
 assert.equal(read(1,7).filter(b=>/· (Марс|Плутон)/.test(b.label)).length,2);
 assert.match(read(2,0)[1].value,/НАПРЯЖ/);
 assert.doesNotMatch(read(2,0)[1].value,/ГАРМОНИЧНЫЕ/);
 assert.match(read(3,0)[0].value,/рецепци/);
 assert.equal(read(6,1)[1].label,'Земля');
 assert.equal(read(7,3)[0].label,'Вода');
 assert.equal(read(8,2)[0].label,'Мутабельный');
 map.outer={houses:houses.map(n=>(n+30)%360),planets:planets.map(([n,v])=>[n+30,v])};
 assert.equal(read(4,0)[1].label,'Солнце в Тельце');
 assert.equal(read(5,0)[1].label,'Куспид в Тельце');
 assert.match(read(5,0)[2].label,/Венера/);
 assert.equal(read(2,0).length,2)
})

import {conjunctions} from '../ui/wheel.js';
test('Соединения объединяются по цепочке, через 0° и с учётом номера круга',()=>{
 const p=[[359],[1],[5],[90],[90]],outer={planets:[[4],[7]]};
 assert.deepEqual(conjunctions([[0,1,0],[3,4,0],[1,2,0],[2,3,90]],p),[
   {start:90,span:0,indices:[1]},{start:359,span:6,indices:[0,2]}]);
 assert.equal(conjunctions([[0,1,0],[1,0,0]],p,outer).length,2);
 assert.equal(conjunctions([[0,1,0],[1,0,0],[0,0,0]],p,outer).length,1);
 for(const ring of [null,outer]){
   const blocks=chartDescription(2,0,{planets:p,outer:ring,aspects:[[1,0,0]]},descriptions);
   assert.match(blocks[0].value,/СОЕДИНЕНИЕ/);
   assert.doesNotMatch(blocks[0].value,/НАПРЯЖ[ЕЁ]ННЫЕ АСПЕКТЫ/)
 }
})
