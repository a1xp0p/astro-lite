import test from 'node:test';
import assert from 'node:assert/strict';
import {forecastData,analyze} from '../ui/periods.js';
import {loadCatalog,forecastTransits} from '../ui/tool-catalog.js';
import {descriptions} from '../ui/descriptions.js';

const task='Прогноз на период по транзитам и дирекциям';
const flags=Array(16).fill(true);
const ring=d=>({houses:Array.from({length:12},(_,i)=>30*i),asc:0,offset:0,
 planets:flags.map((_,i)=>[i===6?d:20*i,1]),aspects:[]});
const source={date:'1991-04-04T09:10:17',links:[{house:4,planet:'Марс'}]};
const custom={title:'Мой порядок',id:'custom',hint:'Всегда',always:true,algorithm:'Проверить *У1 и *Сатурн *Т'};
function context(route){
 const tools=loadCatalog();
 tools.forecast.items.push({...custom,id:'my-forecast',algorithm:'Учитывай дирекции.'});
 tools.transit.items.push(custom,{...custom,id:'off',disabled:true,algorithm:'DO_NOT_SEND'});
 tools.transit.items.find(m=>m.id==='transit-overview').algorithm='Моя редакция прогноза';
 const sent=[],dates=[];
 const directory=structuredClone(descriptions);
 directory[6][6*12]='МОЙ САТУРН В ОВНЕ';
 return {tools,sent,dates,input:{system:'placidus',name:'PRIVATE',date:'1991-04-04T08:25'},
   descriptions:directory,house:lon=>1+Math.floor(lon/30),rules:{visible:flags,enabled:flags},
   ai:{model:'test',role:'test',url:'https://test.invalid/'+route,tokens:3000},status(){},
   async call(name,args){
     if(name==='ai_request'){
       sent.push(args.body);
       return {content:'OK'}
     }
     assert.equal(args.input.date,source.date);
     if(name==='timeline')return args.dates.map(utc=>{
       const day=Number(utc.slice(8,10));
       return {transit:[[1,6,90,[1,.1,.8,.2,1][day-1]],[1,2,60,.13]],direction:[[3,4,0,.4]]}
     });
     assert.equal(name,'calculate');
     if(args.mode==='natal')return ring(90);
     assert.equal(args.mode,'transit');
     assert.equal(args.second.offset,0);
     dates.push(args.second.date);
     return {...ring(90),outer:ring(args.second.date.endsWith('05T12:00')?35:5),
       natal_aspects:[],sky_aspects:[],aspects:[[1,6,90,.1,true]]}
   }
 }
}
test('Прогноз по обоим API получает алгоритмы, реальные срезы и трактовки в одном запросе',async()=>{
 for(const route of ['responses','chat/completions']){
   const ctx=context(route);
   const prepared=await forecastData(ctx,[],source,'2026-03-01','2026-03-05');
   assert.equal(await analyze(ctx,prepared,[]),'OK');
   assert.equal(ctx.sent.length,1);
   assert.deepEqual(ctx.dates,['01','02','04','05'].map(d=>'2026-03-'+d+'T12:00'));
   const body=ctx.sent[0],instructions=body.instructions??body.messages[0].content;
   const input=body.input?.[0].content??body.messages[1].content;
   assert.match(instructions,/Моя редакция прогноза/);
   assert.match(instructions,/Учитывай дирекции/);
   assert.match(instructions,/МОЙ САТУРН В ОВНЕ/);
   assert.match(instructions,/2026-03-01T12:00 UTC · \*Сатурн\*Т → Сатурн · Овен/);
   assert.match(instructions,/2026-03-05T12:00 UTC · \*Сатурн\*Т → Сатурн · Телец/);
   assert.doesNotMatch(JSON.stringify(body),/DO_NOT_SEND|PRIVATE|нет данных для карты/);
   assert.match(input,/Д Марс/);
   assert.match(input,/Т Меркурий/);
   assert.match(input,/"minima":\[\["2026-03-02T12:00",0.1\],\["2026-03-04T12:00",0.2\]\]/);
   assert.ok(ctx.usedTools.some(s=>s.includes('Петли')));
   assert.ok(ctx.usedTools.some(s=>s.includes('Множественный транзит')));
   assert.ok(ctx.usedTools.some(s=>s.includes('Транзиты Сатурна')));
   assert.ok(ctx.usedTools.some(s=>s.includes('Мой порядок')))
 }
});
test('Темы не добавляются сами по себе, удаление и отключение учитываются',async()=>{
 const ctx=context('responses');
 const methods=topic=>forecastTransits(ctx.tools,task,topic,{days:30}).map(m=>m.id);
 assert.deepEqual(methods(''),['transit-overview','custom']);
 assert.ok(methods('Карьера, работа').includes('transit-work'));
 ctx.tools.transit.items=ctx.tools.transit.items.filter(m=>m.id!=='transit-overview');
 assert.deepEqual(methods(''),['custom']);
 for(const m of ctx.tools.transit.items)m.disabled=true;
 ctx.tools.forecast.items=[];
 await analyze(ctx,await forecastData(ctx,[],source,'2026-03-01','2026-03-01'),[]);
 assert.equal(ctx.dates.length,0);
 assert.doesNotMatch(ctx.sent[0].instructions,/Раздел «Транзит»|Моя редакция прогноза/);
 assert.deepEqual(ctx.usedTools,['Данные прогноза'])
});
