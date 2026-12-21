import {test} from 'node:test';
import assert from 'node:assert/strict';
import {forecastSource,forecastData} from '../ui/periods.js';

const chart={date:'1991-04-04T09:10:17',originalDate:'1991-04-04T09:05',rectified:true};
const previous={date:'1991-04-04T08:25:00',links:[{house:5,planet:'Марс'}],reason:'old hypothesis'};

test('The mark selects the exact time on the card, not the original or suggested time',()=>{
 const source=forecastSource(chart,previous);
 assert.equal(source.date,chart.date);
 assert.equal(source.fromChart,true);
 assert.deepEqual(source.links,[]);
 assert.equal(forecastSource({...chart,rectified:false},previous),previous);
 assert.equal(forecastSource({date:chart.date},null),null);
 assert.equal(forecastSource(chart,null).date,chart.date);
 assert.deepEqual(forecastSource({...chart,date:'1991-04-04T08:25'},previous).links,previous.links)
});

test('Forecast without an in-app rectification or events still includes both kinds of contacts',async()=>{
 const calls=[];
 const ctx={input:{...chart,date:chart.originalDate},rules:{visible:[true],enabled:[true]},status(){},house:()=>1,
  async call(name,{input,dates}){
   assert.equal(input.date,chart.date);
   calls.push(name);
   if(name==='calculate')return {houses:[0],planets:[[12,1]],aspects:[],asc:12};
   return dates.map(()=>({direction:[[0,1,0,0.12]],transit:[[13,0,90,0.23],[14,15,0,0.15],[16,13,60,0.3],[27,14,120,0.4]]}))
  }};
 const text=await forecastData(ctx,[],forecastSource(chart,previous),'2026-02-01','2026-02-02');
 assert.deepEqual(calls,['calculate','timeline','timeline']);
 assert.match(text,/2026-02-01 Д /);
 assert.match(text,/2026-02-01 Т /);
 assert.match(text,/Солнце 90° → Лилит/);
 assert.match(text,/Антивертекс 0° → Вертекс/);
 assert.match(text,/Лилит 60° → дом 1 /);
 assert.match(text,/Вертекс 120° → дом 12 /);
 assert.doesNotMatch(text,/old hypothesis/);
 await assert.rejects(forecastData(ctx,[],forecastSource(chart,null),'1991-04-03','1991-04-05'))
})
