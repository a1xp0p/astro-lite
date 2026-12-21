import {test} from 'node:test';
import assert from 'node:assert/strict';
import {memory,toolkit,figures,chartJSON} from '../ui/chat-tools.js';
import {emptyCatalog} from '../ui/tool-catalog.js';
import {usageLabel} from '../ui/chat-agent.js';

test('Only topical fragments from all native chats, no automatic tail or repeated matches',()=>{
 const one=[{question:'Вопрос о работе',answer:'Карьера меняется. Личное о семье.'}];
 const two=[{question:'Моя семья',answer:'PRIVATE'},{question:'Ипотека',answer:'Обсудим переезд. Квартира в городе.'}];
 const search=memory([two,one],two,'Какие перспективы карьеры?',4);
 assert.deepEqual(search('семья').map(m=>m.excerpt),['Карьера меняется.']);
 assert.deepEqual(search('карьера'),[]);
 assert.deepEqual(memory([two,one],two,'Какие перспективы брака?',4)('работа'),[]);
 assert.deepEqual(memory([two,one],two,'Семья',0)('семья'),[]);
 assert.equal(memory([two,one],one,'Подробнее',1)('работа')[0].question,one[0].question);
 assert.deepEqual(memory([two,one],[],'Подробнее',4)('работа'),[]);
 const found=memory([two,one],two,'Переезд',2)('переезд')[0];
 assert.equal(found.question,'');assert.equal(found.excerpt,'Обсудим переезд.')
});
test('Only whitelisted actions, no life data without consent, no foreign identifiers',async()=>{
 const catalog=emptyCatalog();
 catalog.forecast.items.push({id:'private',title:'private',algorithm:'private'});
 const kit=toolkit({catalog,mode:'natal',question:'Брак',check(){},ai:{depth:0},data:{},life:()=>assert.fail(),call:()=>assert.fail()});
 for(const [name,args] of [['read_method',{id:'private'}],['life_data',{kind:'events',offset:0}],['search_dialogs',{query:'x'}],['native_profile',{}],
  ['calculate_chart',{kind:'transit',date:'2030-02-31T12:00'}],['calculate_chart',{kind:'solar',date:'2030',native:'other'}],
  ['period_contacts',{kind:'transit',from:'2025-01-01',to:'2027-01-01',body:''}]]){
   await assert.rejects(kit.run(name,args))
 }
});
test('Configurations and chart JSON omit private identifiers',()=>{
 assert.ok(figures([[0,1,90],[1,2,90],[2,3,90],[3,0,90],[0,2,180],[1,3,180]]).some(f=>f[0]==='Большой крест'));
 assert.deepEqual(figures([[0,1,120],[1,2,120],[2,0,120]])[0],['Большой трин','Солнце','Луна','Меркурий']);
 const chart=chartJSON({mode:'natal',input:{system:'equal',place:'PRIVATE',name:'PRIVATE',date:'PRIVATE'}},
 {planets:[[12,1],[90,0]],asc:12,houses:[12],aspects:[]},()=>1,{visible:[true,false],enabled:[true,false]});
 assert.equal(chart.natal.bodies.length,1);assert.doesNotMatch(JSON.stringify(chart),/PRIVATE/);
 assert.match(usageLabel({requests:1,missing:1}),/не сообщил/)
})
