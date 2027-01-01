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
const invokeDSML=code=>`<｜｜DSML｜｜ invoke name="interpretations">
<｜｜DSML｜｜ parameter name="codes" string="true">${code}</｜｜DSML｜｜ parameter>
</｜｜DSML｜｜ invoke>`;
const blockDSML=(...codes)=>'<｜｜DSML｜｜ calls>\n'+codes.map(invokeDSML).join('\n')+'\n</｜｜DSML｜｜ calls>';
function conversation(send,ai={}){
 const flags=names.map(()=>true);
 return answer({catalog:emptyCatalog(),mode:'natal',question:'Разбор',status(){},send,
   ai:{url:'https://test.invalid/chat',tokens:4000,depth:0,...ai},
   data:{x:{mode:'natal',input:{}},m,house,descriptions:directory,rules:{visible:flags,enabled:flags}}})
}
test('DSML · дом, затем управитель, затем итог без служебной разметки',async()=>{
 let step=0,id;
 const result=await conversation(({messages})=>{
   if(!step++)return {content:blockDSML('*Д1'),reasoning_content:'reason'};
   const call=messages.at(-2),output=messages.at(-1);
   assert.equal(call.content,null);
   assert.equal(output.tool_call_id,call.tool_calls[0].id);
   assert.notEqual(id,output.tool_call_id);
   id=output.tool_call_id;
   if(step===2){
     assert.equal(call.reasoning_content,'reason');
     assert.deepEqual(JSON.parse(output.content),read('*Д1'));
     return {content:blockDSML('*У1').replaceAll('｜｜','|').replaceAll('calls','function_calls')}
   }
   assert.deepEqual(JSON.parse(output.content),read('*У1'));
   return {content:'Готовая трактовка'}
 });
 assert.equal(step,3);
 assert.equal(result.answer,'Готовая трактовка')
});
test('DSML · два вызова Responses с разными ID и сохранением reasoning',async()=>{
 let step=0;
 await conversation(({input})=>{
   if(!step++)return {content:blockDSML('*Д1','*У1'),replay:[{type:'reasoning'},{type:'message'}]};
   assert.deepEqual(input.slice(-5).map(x=>x.type),['reasoning','function_call','function_call','function_call_output','function_call_output']);
   assert.notEqual(input.at(-1).call_id,input.at(-2).call_id);
   for(const i of [1,2])assert.equal(input.at(-i).call_id,input.at(-i-2).call_id);
   assert.deepEqual(JSON.parse(input.at(-1).output),read('*У1'));
   return {content:'OK'}
 },{url:'https://test.invalid/responses'})
});
test('DSML · приоритет штатного вызова без повторного выполнения',async()=>{
 let step=0;
 await conversation(({messages})=>{
   if(!step++)return {content:blockDSML('*Д1'),tool_calls:[{id:'one',function:{name:'interpretations',arguments:'{"codes":"*У1"}'}}]};
   assert.equal(messages.filter(x=>x.role==='tool').length,1);
   assert.equal(messages.at(-1).tool_call_id,'one');
   assert.deepEqual(JSON.parse(messages.at(-1).content),read('*У1'));
   return {content:'OK'}
 })
});
test('DSML · неизвестные, цитируемые и неполные команды не выполняются',async()=>{
 for(const content of [blockDSML('*Д1').slice(0,-2),'Пример '+blockDSML('*У1'),blockDSML('*Д1','*У1').replaceAll('interpretations','unavailable')]){
   let step=0;
   await conversation(({messages})=>{
     if(!step++)return {content};
     assert.ok(!messages.some(x=>x.role==='tool'));
     assert.match(messages.at(-1).content,/не выполнена/);
     return {content:'OK'}
   });
   assert.equal(step,2)
 }
});
test('DSML · отключение инструментов, последний цикл и обрыв ответа',async()=>{
 const content=blockDSML('*У1');
 for(const ai of [{useTools:false},{rounds:2},{}]){
   let count=0;
   await assert.rejects(conversation(()=>{count++;return {content,truncated:!Object.keys(ai).length}},ai),/команду DSML/);
   assert.equal(count,ai.rounds??1)
 }
});

test('DSML · экранирование звёздочек и строк в Markdown',async()=>{
 let step=0;
 await conversation(({messages})=>{
   if(!step++)return {content:blockDSML('\\*Д1').replaceAll('\n','\\\n').replace('Д1<','Д1\\<')};
   assert.deepEqual(JSON.parse(messages.at(-1).content),read('*Д1'));
   return {content:'OK'}
 });
 assert.equal(step,2)
});
test('DSML · не повторять повреждённую команду до исчерпания бюджета',async()=>{
 let step=0;
 await assert.rejects(conversation(()=>{step++;return {content:blockDSML('*Д1').slice(0,-5)}}),/повторно/);
 assert.equal(step,2)
});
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
