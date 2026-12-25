import test from 'node:test';
import assert from 'node:assert/strict';
import {symbols,references,resolveSymbols,withChartData} from '../ui/method-symbols.js';
import {decodeMethod,encodeMethod} from '../ui/method-md.js';
import {emptyCatalog} from '../ui/tool-catalog.js';
import {answer} from '../ui/chat-agent.js';
import {rectData,forecastData,analyze} from '../ui/periods.js';

const houses=Array.from({length:12},(_,i)=>30*i);
const planets=Array.from({length:16},(_,i)=>[i*20,1]);
const m={houses,planets,asc:0,aspects:[[0,1,90,0.12,true]]};
const house=d=>1+Math.floor(d/30);
const item={title:'Карьера',hint:'Работа\nи цели',keywords:'профессия',always:false,disabled:false,algorithm:'## Работа\nСравни *У1 и *У10.'};

test('Все коды, границы слов и Markdown',()=>{
 const text=symbols.map(s=>s.code).join(' ');
 assert.equal(symbols.length,57);
 assert.equal(references(text).length,57);
 const result=withChartData(text,m,house);
 assert.doesNotMatch(result,/undefined|NaN|неизвестное/);
 assert.match(result,/У8 → .*Марс.*Плутон/);
 assert.match(result,/А90 → .*Солнце — Луна/);
 assert.match(result,/Д1 → .*в доме: Солнце.*Луна/);
 assert.match(result,/Овен → .*куспиды домов 1/);
 assert.deepEqual(references('*У1 *У10 *У1 \\*У12 *Луна* **Марс** ***У2** _*У3_').map(r=>r.code),['*У1','*У10','*У12','*У2','*У3']);
 assert.match(withChartData('*У13',m,house),/неизвестное/);
 assert.match(withChartData('*У1:2',m,house),/нет второго круга/);
 const outer={houses:houses.map(n=>(n+30)%360),planets};
 assert.match(withChartData('*У1:2',{...m,outer},house),/Телец.*Венера/);
 assert.match(withChartData('*Д1:2',{...m,outer:{planets}},house),/нет домов/)
});
test('Тип карты, пробелы, соседние коды и несовпадение типа',()=>{
 const refs=references('* У1 * Т, *У1*Т *У1*С *У1*Д *У1 *Д10 *Солнце *У1*СОЛ');
 assert.deepEqual(refs.map(r=>r.code),['*У1*Т','*У1*С','*У1*Д','*У1','*Д10','*Солнце','*У1*СОЛ']);
 const outer={houses:houses.map(n=>(n+30)%360),planets:planets.map(([d,v])=>[d+30,v])};
 const chart={...m,outer,natal_aspects:[[2,3,90,1,false]]};
 for(const [suffix,mode] of [['Т','transit'],['С','synastry'],['СОЛ','solar']]){
   const result=withChartData('*У1, * У1 * '+suffix+', *А90, *А90*'+suffix+', *У1*Д',chart,house,mode);
   assert.match(result,/У1 → Дом 1 .*Овен.*Марс/);
   assert.ok(result.includes('*У1*'+suffix+' → Дом 1 · куспид Телец'));
   assert.match(result,/А90 → .*Меркурий — Венера/);
   assert.match(result,/А90\*.+ → .*Солнце — .*Луна/);
   assert.match(result,/У1\*Д → нет данных для карты «Дирекция»/)
 }
 const directed={...chart,outer:{...outer,houses:null}};
 assert.match(withChartData('*У1*Д',directed,house,'direction'),/Овен.*Марс · Рак/);
 assert.match(withChartData('*У1*Т',m,house),/нет данных для карты «Транзит»/)
});
test('Проверка черновика совпадает с данными методики и различает источники',()=>{
 const chart={...m,outer:{houses:houses.map(n=>(n+30)%360),planets:planets.map(([n,v])=>[n+30,v])}};
 const text='*Солнце *Т, *У1 *С, *Солнце, ***Солнце *Т**';
 const rows=resolveSymbols(text,chart,house,'transit');
 assert.equal(rows.length,3);
 assert.match(rows[0].value,/Солнце · Телец/);
 assert.match(rows[1].value,/нет данных/);
 assert.match(rows[2].value,/Солнце · Овен/);
 const payload=withChartData(text,chart,house,'transit');
 for(const {code,value} of rows)assert.ok(payload.includes(code+' → '+value));
 const partner=resolveSymbols(text,chart,house,'synastry')[1];
 assert.equal(partner.source,'Синастрия');
 assert.match(partner.value,/Телец.*Венера/);
 assert.deepEqual(resolveSymbols('Текст без кодов',chart,house,'synastry'),[])
});
test('MD сохраняет поля без переноса идентификатора',()=>{
 const md=encodeMethod({...item,id:'old'},'solar');
 assert.deepEqual(decodeMethod(md.replaceAll('\n','\r\n'),'x.md','natal'),{...item,section:'solar'});
 assert.equal(decodeMethod('# Тема\nТекст','x.md','natal').title,'Тема');
 assert.throws(()=>decodeMethod(' ','x.md','natal'))
});
for(const manual of ['demo',''])test(manual?'Ручной выбор':'Чтение через read_method',async()=>{
 const catalog=emptyCatalog();
 catalog.natal.items.push({...item,id:'demo'});
 const rules={visible:planets.map(()=>true),enabled:planets.map(()=>true)};
 let calls=0;
 await answer({catalog,mode:'natal',manual,question:'Карьера',status(){},ai:{url:'https://test.invalid/chat',tokens:1000,depth:0},
   data:{x:{mode:'natal',input:{}},m,house,rules},send:async({messages})=>{
     if(!manual&&!calls++)return {tool_calls:[{id:'m',function:{name:'read_method',arguments:{id:'demo'}}}]};
     const payload=manual?messages[0].content:messages.at(-1).content;
     assert.match(payload,/У1 → Дом 1 .*Марс/);
     assert.match(payload,/У10 → Дом 10 .*Сатурн/);
     return {content:'OK'}
   }});
 assert.equal(catalog.natal.items[0].algorithm,item.algorithm)
})

test('Для прогноза учитывается изменённое время, для ректификации — исходное',async()=>{
 const tools=emptyCatalog(),input={date:'2000-01-01T10:00'},date='2000-01-01T10:15';
 const events=[{title:'Переезд',house:4,start:'2020-05-01'}];
 for(const section of ['forecast','rectification'])tools[section].items.push({...item,always:true});
 const flags=planets.map(()=>true);
 const ctx={tools,input,house,ai:{url:'https://test.invalid/chat'},rules:{visible:flags,enabled:flags},status(){},
   async call(name,args){
     if(name==='calculate')return args.input.date===date?{...m,houses:houses.map(n=>(n+30)%360)}:m;
     if(name==='timeline')return args.dates.map(()=>({transit:[],direction:[]}));
     const prompt=args.body.messages[0].content;
     if(args.body.messages[1].content.includes('Сетка [')){
       assert.match(prompt,/У1 → Дом 1 .*Марс/);
       return {content:JSON.stringify({shift:0,links:[],reason:'OK'})}
     }
     assert.match(prompt,/У1 → Дом 1 .*Венера/);
     return {content:'OK'}
   }};
 await analyze(ctx,await rectData(ctx,events,15,15),events);
 await analyze(ctx,await forecastData(ctx,events,{date,links:[]},'2025-01-01','2025-01-02'),events)
})
