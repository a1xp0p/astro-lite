import test from 'node:test';
import assert from 'node:assert/strict';
import {descriptions,names} from '../ui/descriptions.js';
import {resolveSymbols,withChartData} from '../ui/method-symbols.js';
import {emptyCatalog} from '../ui/tool-catalog.js';
import {answer} from '../ui/chat-agent.js';

const houses=Array.from({length:12},(_,i)=>30*i);
const planets=names.map((_,i)=>[i===4?12:i*20,1]);
const m={houses,planets,asc:0,aspects:[[0,1,90,0.12,true]]};
// Контролируем результат определения дома независимо от геометрии тестовых куспидов.
const house=(lon,cusps)=>cusps===houses?5:7;
const directory=structuredClone(descriptions);
directory[6][4*12]='ЗАПИСЬ ЗНАКА';
directory[7][4*12+4]='ЗАПИСЬ ПЛАНЕТЫ';
directory[8][4]='ЗАПИСЬ УПРАВИТЕЛЯ';
const expected={'Марс в Овне':'ЗАПИСЬ ЗНАКА','Марс в 5-м доме':'ЗАПИСЬ ПЛАНЕТЫ','Управитель 1-го дома в 5-м доме':'ЗАПИСЬ УПРАВИТЕЛЯ'};
const read=(text,map=m,mode='natal')=>resolveSymbols(text,map,house,mode,directory);

test('У1 получает три актуальных текста, повторы объединены, пустое значение не подменяется',()=>{
 assert.deepEqual(read('*У1')[0].readings,expected);
 const prompt=withChartData('*У1 *Д1 *Марс *У1',m,house,'natal',directory);
 for(const value of Object.values(expected))assert.equal(prompt.split(value).length,2);
 const edited=structuredClone(directory);
 edited[8][4]='';
 assert.equal(Object.keys(resolveSymbols('*У1',m,house,'natal',edited)[0].readings).length,2);
 assert.deepEqual(read('*У1*Т')[0].readings,{})
});
test('Второй круг, дома дирекции и соуправители',()=>{
 const map={...m,outer:{houses:[...houses],planets}};
 const outer=read('*У1 *С',map,'synastry')[0].readings;
 assert.ok(outer['Марс в 7-м доме']&&outer['Управитель 1-го дома в 7-м доме']);
 assert.ok(!outer['Марс в 5-м доме']);
 assert.deepEqual(read('*У1*Д',{...m,outer:{planets,houses:null}},'direction')[0].readings,expected);
 const owners=read('*У8')[0].readings;
 assert.ok(owners['Марс в Овне']&&owners['Плутон в Весах']);
 assert.match(read('*А90')[0].readings['Солнце — Луна · Квадрат'],/НАПРЯЖ/);
 assert.ok(read('*Овен')[0].readings['Огонь'])
});
for(const path of ['manual','read_method','interpretations','question','no-tools']){
 test('Тексты справочников в запросе · '+path,async()=>{
   const catalog=emptyCatalog();
   catalog.natal.items.push({id:'m',title:'Пример',algorithm:'Разбери *У1',hint:'Разбор'});
   const flags=names.map(()=>true);
   const data={x:{mode:'natal',input:{}},m,house,descriptions:directory,rules:{visible:flags,enabled:flags}};
   let calls=0;
   await answer({manual:path==='manual'?'m':'',catalog,data,mode:'natal',status(){},
     question:path==='question'?'Расскажи о *У1':'Разбор',
     ai:{url:'https://test.invalid/chat',tokens:1000,depth:0,useTools:path!=='no-tools'},
     send:async({messages,tools})=>{
       if(['read_method','interpretations'].includes(path)&&!calls++){
         assert.ok(tools.some(t=>t.function.name===path));
         return {tool_calls:[{id:'one',function:{name:path,arguments:path==='read_method'?{id:'m'}:{codes:'*У1'}}}]}
       }
       if(path==='no-tools')assert.equal(tools,undefined);
       const payload=calls?messages.at(-1).content:messages[0].content;
       for(const entry of Object.values(expected))assert.ok(payload.includes(entry),entry);
       return {content:'OK'}
     }
   })
 })
}
