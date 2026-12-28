import {names,signs,aspects} from './descriptions.js';
import {dignity,rulers} from './dignities.js';
import {elementGrid} from './wheel.js';
import {terms,kinds} from './tool-catalog.js';
import {withChartData,resolveSymbols,references} from './method-symbols.js';

const modes=['natal','synastry','transit','direction','solar'];
const round=x=>+x.toFixed(6);
// Both the chat and period forecast feed this accumulator in chronological order.
// The day index is continuous across timeline batches and forecast intervals.
export function transitPeriods(){
 const last=new Map(),periods=[];
 function add(day,utc,[a,b,angle,orb]){
   const key=[a,b,angle].join('/');
   let p=last.get(key);
   if(!p||p.day+1!==day){
     p={moving:names[b],natal:names[a]??'Дом '+(a-names.length+1),angle,from:utc,minima:[],falling:true};
     periods.push(p);last.set(key,p)
   }
   // A retrograde return may never leave the orb.
   if(p.falling&&orb>p.orb)p.minima.push([p.to,round(p.orb)]);
   if(p.orb!==undefined&&orb!==p.orb)p.falling=orb<p.orb;
   p.day=day;p.to=utc;p.orb=orb
 }
 function finish(limit){
   return {total:periods.length,windows:periods.slice(0,limit).map(({day,orb,falling,...p})=>{
     if(falling)p.minima=[...p.minima,[p.to,round(orb)]];
     return p
   })}
 }
 return {add,finish}
}
const position=d=>({sign:signs[Math.floor(d/30)%12],longitude:round(d),degreeInSign:round(d%30)});
const visible=(r,i)=>r.visible[i]||r.enabled[i];

// Keep the two natal tables separate from the directed contacts ① → ②.
function relationshipData(m,rules){
 const {partner_aspects:second,first_receptions,second_receptions}=m.synastry;
 const first=m.natal_aspects;
 const natal=(ring,edges,receptions)=>({
   aspects:edges.map(([a,b,k,o])=>[names[a],names[b],k,round(o)]),
   receptions:rules.receptions?receptions.map(([a,b])=>[names[a],names[b]]):undefined,
   houseRulers:ring.houses.map(lon=>rulers(lon).map(i=>names[i])),
   sunDispositors:rulers(ring.planets[0][0]).map(i=>names[i]),
   dignities:ring.planets.slice(0,10).flatMap(([d],i)=>visible(rules,i)&&dignity(i,d)?[[names[i],dignity(i,d)]]:[])
 });
 const sharedPairs=[];
 for(const [a,b,k] of first){
   if(a>=10||b>=10)continue;
   const match=second.find(([i,j])=>i===a&&j===b||j===a&&i===b);
   if(match)sharedPairs.push([names[a],names[b],k,match[2]])
 }
 // Two contacts with the same partner planet complete a natal aspect.
 const triangles=[];
 const contacts=new Map(m.aspects.map(([a,b,k])=>[a*names.length+b,k]));
 for(const [side,edges] of [[1,first],[2,second]]){
   for(const [a,b,k] of edges){
     if(a>=10||b>=10)continue;
     for(let c=0;c<10;c++){
       const cross=i=>contacts.get(side===1?i*names.length+c:c*names.length+i);
       const x=cross(a),y=cross(b);
       if(x!==undefined&&y!==undefined)triangles.push([side,names[a],names[b],k,names[c],x,y])
     }
   }
 }
 const ascReceptions=[];
 for(const i of rulers(m.houses[0]))for(const j of rulers(m.outer.houses[0])){
   if(i!==j&&rulers(m.planets[i][0]).includes(j)&&rulers(m.outer.planets[j][0]).includes(i))
     ascReceptions.push([names[i],names[j]])
 }
 return {first:natal(m,first,first_receptions),second:natal(m.outer,second,second_receptions),
   sharedPairs,triangles,ascReceptions}
}
// Same 2° cusp tolerance as timeline. Not every house system puts MC on cusp X.
function transitAngles(m,system,rules){
 const axes=system==='whole'?[]:system==='equal'?[[0,'ASC'],[6,'DSC']]:[[0,'ASC'],[3,'IC'],[6,'DSC'],[9,'MC']];
 const hits=[];
 for(const [i,angle] of axes){
   for(const [point,body] of [['natal','transit'],['transit','natal'],['transit','transit']]){
     const cusp=(point==='natal'?m:m.outer)?.houses?.[i];
     if(cusp==null)continue;
     (body==='natal'?m:m.outer)?.planets.forEach(([lon],j)=>{
       const orb=Math.abs((lon-cusp+540)%360-180);
       if(rules.enabled[j]&&orb<=2)hits.push({point,angle,body,planet:names[j],orb:round(orb)})
     })
   }
 }
 return hits
}
export function chartJSON(x,m,house,rules){
 const pairs=edges=>edges?.map(([a,b,k,o])=>[names[a],names[b],k,round(o)]);
 function ring(r){
   return {bodies:r.planets.flatMap(([lon,v],i)=>visible(rules,i)?[{
     name:names[i],...position(lon),speedPerDay:round(v),natalHouse:house(lon,m.houses),
     outerHouse:m.outer?.houses?house(lon,m.outer.houses):undefined
   }]:[]),cusps:r.houses?.map(position)}
 }
 return {type:x.mode,system:x.input.system,units:'degrees',
   event:x.second&&x.mode!=='synastry'?{date:x.second.date,utcOffsetSeconds:m.outer.offset,arc:m.outer.arc??undefined}:undefined,
   natal:ring(m),outer:m.outer?ring(m.outer):undefined,
   transit:x.mode==='transit'?{natalAspects:pairs(m.natal_aspects),skyAspects:pairs(m.sky_aspects),
     angleConjunctions:transitAngles(m,x.input.system,rules),
     natalRulers:m.houses.map(lon=>rulers(lon).map(i=>names[i])),
     configurations:figures(m.natal_aspects??[])}:undefined,
   synastry:x.mode==='synastry'&&m.synastry?relationshipData(m,rules):undefined,
   aspects:m.aspects.map(([i,j,k,o,a])=>[names[i],names[j],aspects[k],k,round(o),a?'сходящийся':'расходящийся']),
   receptions:rules.receptions?m.receptions?.map(([i,j])=>[names[i],names[j]]):undefined,
   elements:elementGrid(m.planets,m.asc,rules.visible,names,rules.includeAscInElements)}
}

// All edges are already calculated with the user's orbs. Never combine rings.
export function figures(edges){
 const byPair=new Map();
 for(const [a,b,k] of edges){byPair.set(a+':'+b,k);byPair.set(b+':'+a,k)}
 const angle=(a,b)=>byPair.get(a+':'+b),out=[];
 for(let a=0;a<names.length;a++)for(let b=a+1;b<names.length;b++)for(let c=b+1;c<names.length;c++){
   const trio=[angle(a,b),angle(b,c),angle(a,c)].sort((x,y)=>x-y).join();
   const type={'120,120,120':'Большой трин','90,90,180':'Тау-квадрат','60,60,120':'Бисекстиль'}[trio];
   if(type)out.push([type,names[a],names[b],names[c]]);
   if(trio!=='90,90,180')continue;
   for(let d=c+1;d<names.length;d++){
     if([a,b,c].every(i=>{
       const sides=[a,b,c,d].filter(j=>i!==j).map(j=>angle(i,j));
       return sides.sort((x,y)=>x-y).join()==='90,90,180'
     }))out.push(['Большой крест',names[a],names[b],names[c],names[d]])
   }
 }
 return out
}
function details(chart,rules,side){
 const ring=side==='outer'?chart.outer:chart;
 if(!ring)throw Error('Нет второго круга');
 const labels=d=>rulers(d).map(i=>names[i]);
 const natalEdges=side==='outer'?chart.synastry?.partner_aspects??chart.sky_aspects:chart.natal_aspects??chart.aspects;
 return {side,houseRulers:ring.houses?.map(labels),
   bodies:ring.planets.flatMap(([d],i)=>visible(rules,i)?[{name:names[i],dignity:dignity(i,d),dispositors:labels(d)}]:[]),
   configurations:natalEdges?figures(natalEdges):undefined,
   note:chart.outer?'Конфигурации относятся только к выбранному кругу.':undefined}
}

const ignored=new Set(terms('обсуждали говорили раньше ранее диалог диалоги переписка вспомни напомни разговор вопрос ответ карта натальной натал расскажи тема темы данные пожалуйста подробно подробнее уточни объясни думаешь скажи стоит нужно можно какие какой перспективы насчет меня меняется будет есть году этом этом мои прогноз период ждать ожидать посмотреть покажи разбери влияет влияние значит означает положение планеты планета'));
const aliases=new Map();
for(const group of ['карьера работа профессия трудоустройство','бизнес предпринимательство предприниматель','деньги доход заработок финансы','брак замужество женитьба свадьба','переезд переселение релокация']){
 const words=terms(group);
 for(const w of words)aliases.set(w,words[0])
}
const topical=s=>[...new Set(terms(s).filter(w=>!ignored.has(w)&&!/^\d+$/.test(w)).map(w=>aliases.get(w)||w))];
const follow=/^(а )?(продолжи|подробнее|поясни|уточни|почему так|объясни подробнее|расскажи подробнее|приведи пример)([.!?… ]*)$/i;
const parts=s=>s.split(/(?<=[.!?])\s+|\n+/).filter(Boolean);
export function memory(chats,active,question,limit){
 const source=follow.test(question.trim())?[...active].reverse().find(t=>!follow.test(t.question.trim()))?.question||'':question;
 const anchors=topical(source),sent=new Set();
 // A model-supplied query can rank matching turns, never unlock an unrelated topic.
 return query=>{
   if(!anchors.length||sent.size>=limit)return [];
   const extra=topical(query),hits=[];
   const bestPart=text=>{
     let score=0,excerpt='';
     for(const part of parts(text)){
       const words=new Set(topical(part)),matches=anchors.filter(w=>words.has(w)).length;
       if(!matches)continue;
       const weight=matches*4+Math.min(3,extra.filter(w=>words.has(w)).length);
       if(weight>score){score=weight;excerpt=part}
     }
     return {score,excerpt}
   };
   for(const thread of chats)for(let i=thread.length-1;i>=0;i--){
     const t=thread[i];
     if(sent.has(t))continue;
     const q=bestPart(t.question),a=bestPart(t.answer);
     if(!q.score&&!a.score)continue;
     const excerpt=a.excerpt||(q.score&&parts(t.question).length===1?parts(t.answer)[0]:'');
     hits.push({t,score:q.score*2+a.score,question:q.excerpt.slice(0,400),excerpt:excerpt?.slice(0,800)})
   }
   return hits.sort((a,b)=>b.score-a.score).slice(0,Math.min(4,limit-sent.size)).map(({t,question,excerpt})=>{
     sent.add(t);return {date:t.date,mode:t.mode,question,excerpt}
   })
 }
}

const str=description=>({type:'string',description});
const one=(...values)=>({type:'string',enum:values});
const date=str('YYYY-MM-DD');
const section=one('all',...modes);
function schema(name,description,properties){
 return {name,description,parameters:{type:'object',properties,required:Object.keys(properties),additionalProperties:false},strict:true}
}
const tools=[
 schema('transit_windows','Периоды контактов к наталу на 12:00 UTC, до 366 дней. Общий запас с period_contacts 732 дня. До 80 периодов, при неполном списке сузь поиск. Минимум орбиса в выборке не гарантирует точный аспект.',{
   from:date,to:date,moving:one('медленные','быстрые',...names),target:str('Натальное тело, Дом 1 … Дом 12 или пустая строка для всех')}),
 schema('search_methods','Поиск методик по теме. Пустой query показывает полный список раздела. Смещение offset с нуля.',{section,query:str('Тема или синонимы'),offset:{type:'integer'}}),
 schema('read_method','Прочитать полную методику по коду из поиска. Можно выбирать несколько.',{id:str('Код методики')}),
 schema('interpretations','Получить положения и трактовки из справочников Lite для открытой карты. Запрашивай несколько связанных кодов вместе.',{codes:str('Например: *У1 *Д5 *Марс *Овен *А90. У — управитель, Д — дом, А — угол аспекта. Без суффикса натал, *Марс*Т транзит, *У1*С партнёр, *У1*Д дирекция, *У1*СОЛ соляр.')}),
 schema('search_dialogs','Найти связанные с вопросом фрагменты других диалогов этого натива. Только при необходимости.',{query:str('Тема вопроса')}),
 schema('chart_details','Управители домов, достоинства, рёбра цепочек диспозиций и конфигурации открытой карты.',{side:one('natal','outer')}),
 schema('calculate_chart','Карта натива с деталями. Для natal передай пустую строку, для solar год YYYY, для transit/direction дату и время UTC YYYY-MM-DDTHH:mm.',{kind:one('natal','transit','direction','solar'),date:str('Дата для выбранного типа')}),
 schema('period_contacts','Дневные срезы на 12:00 UTC за период до 366 дней. До 40 ближайших контактов. Можно уточнять период или фильтр по телу.',{kind:one('transit','direction'),from:date,to:date,body:str('Имя тела на русском или пустая строка')}),
 schema('life_data','Сохранённые события либо связи последней подходящей ректификации. Только если вопрос относится к ним.',{kind:one('events','links'),offset:{type:'integer'}})
];
function checkDate(d){
 if(typeof d!=='string'||!/^\d{4}-\d\d-\d\d$/.test(d)||d<'1800-01-01'||d>'2040-12-30'||!Number.isFinite(Date.parse(d))||new Date(d).toISOString().slice(0,10)!==d)throw Error('Проверь дату (1800–2040)');
 return Date.parse(d)
}
function validate(tool,args){
 if(!tool||!args||typeof args!=='object'||Array.isArray(args))throw Error('Недоступный инструмент или неверные аргументы');
 const props=tool.parameters.properties;
 if(Object.keys(args).length!==Object.keys(props).length)throw Error('Проверь поля инструмента');
 for(const [key,p] of Object.entries(props)){
   const v=args[key];
   if(p.enum?!p.enum.includes(v):p.type==='integer'?(!Number.isSafeInteger(v)||v<0):(typeof v!=='string'||v.length>300))throw Error('Проверь поле '+key)
 }
}
export function toolkit({catalog,mode,question,manual,ai,chats=[],history=[],data,call,life,check}){
 const options=modes.flatMap(section=>catalog[section].items.filter(m=>!m.disabled).map(m=>({...m,section})));
 const pinned=options.filter(m=>m.section===mode&&(manual?m.id===manual:m.always));
 if(manual&&!pinned.length)throw Error('Методика недоступна для этой карты.');
 const picked=new Set(pinned);
 const search=memory(chats,history,question,ai.depth);
 const available=tools.filter(t=>{
   if(['search_methods','read_method'].includes(t.name))return !manual&&options.length>pinned.length;
   if(t.name==='search_dialogs')return ai.depth>0&&chats.some(c=>c.length);
   if(t.name==='life_data')return ai.allowLife&&!!life;
   return true
 });
 const expand=text=>withChartData(text,data.m,data.house,mode,data.descriptions);
 const method=item=>({title:item.title,section:item.section,scope:catalog[item.section].description,when:item.hint,
   instructions:expand(item.algorithm)});
 const included=new Set(pinned.flatMap(item=>references(item.algorithm).map(r=>r.code)));
 const requested=references(question).filter(r=>r.entry&&!included.has(r.code)).map(r=>r.code);
 const sections=modes.filter(s=>options.some(m=>m.section===s)).map(s=>({section:s,name:kinds[s],when:catalog[s].description}));
 const {x,m,house,rules}=data;
 // Without tool calls the model cannot ask for missing entries during a general reading.
 if(ai.useTools===false&&!requested.length&&!included.size){
   for(let i=0;i<12;i++)requested.push('*У'+(i+1));
   names.slice(0,10).forEach((name,i)=>{if(visible(rules,i))requested.push('*'+name)})
 }
 let daysLeft=732;
 async function run(name,args){
   validate(available.find(t=>t.name===name),args);
   check();
   if(name==='interpretations'){
     const rows=resolveSymbols(args.codes,m,house,mode,data.descriptions);
     if(!rows.length)throw Error('Укажи коды, например *У1 *Марс.');
     return rows
   }
   if(name==='search_methods'){
     const words=terms(args.query);
     const ranked=options.filter(o=>args.section==='all'||o.section===args.section).map(o=>{
       const tags=new Set(terms([o.title,o.hint,o.keywords].join(' ')));
       return {o,n:words.filter(w=>tags.has(w)).length}
     }).sort((a,b)=>b.n-a.n||Number(b.o.section===mode)-Number(a.o.section===mode));
     return {total:ranked.length,items:ranked.slice(args.offset,args.offset+15).map(({o})=>({id:o.id,section:o.section,title:o.title.slice(0,180),when:o.hint.slice(0,500),keywords:o.keywords?.slice(0,250)}))}
   }
   if(name==='read_method'){
     const o=options.find(o=>o.id===args.id);
     if(!o)throw Error('Неизвестный код методики');
     picked.add(o);return method(o)
   }
   if(name==='search_dialogs')return search(args.query);
   if(name==='life_data')return life(args.kind,args.offset);
   if(name==='chart_details')return details(m,rules,args.side);
   if(name==='calculate_chart'){
     const {kind,date}=args;
     let map,target=null;
     if(kind==='solar'){
       if(!/^\d{4}$/.test(date)||+date<1800||+date>2040)throw Error('Нужен год соляра');
       [map,target]=await call('solar',{input:x.input,year:+date,meeting:x.meeting??null,rules})
     }else{
       if(kind!=='natal'){
         if(!/^\d{4}-\d\d-\d\dT([01]\d|2[0-3]):[0-5]\d$/.test(date))throw Error('Нужны дата и время UTC');
         checkDate(date.slice(0,10));target={...x.input,date,offset:0}
       }
       map=await call('calculate',{input:x.input,mode:kind,second:target,rules})
     }
     return {chart:chartJSON({mode:kind,input:x.input,second:target},map,house,rules),details:details(map,rules,map.outer?'outer':'natal')}
   }
   const start=checkDate(args.from),end=checkDate(args.to),count=(end-start)/86400000+1;
   if(count<1||count>366||count>daysLeft)throw Error('Сократи период. Осталось дней: '+daysLeft);
   const windows=name==='transit_windows';
   const filter=windows?'':args.body.trim().toLowerCase();
   if(filter&&!names.some(n=>n.toLowerCase()===filter))throw Error('Неизвестное тело');
   const target=windows?args.target.trim().toLowerCase():'';
   if(target&&!names.some(n=>n.toLowerCase()===target)&&!/^дом ([1-9]|1[0-2])$/.test(target))throw Error('Уточни натальную точку.');
   const periods=transitPeriods();
   daysLeft-=count;
   const hits=[];
   for(let i=0;i<count;i+=32){
     check();
     const dates=Array.from({length:Math.min(count-i,32)},(_,j)=>new Date(start+(i+j)*86400000).toISOString().slice(0,10)+'T12:00');
     const series=await call('timeline',{input:x.input,rules,dates});
     series.forEach((s,j)=>{for(const [a,b,k,orb] of s[windows?'transit':args.kind]){
       const moving=names[b],natal=names[a]??'Дом '+(a-names.length+1);
       if(windows){
         if(target&&natal.toLowerCase()!==target)continue;
         if(args.moving==='медленные'?b<5||b>9:args.moving==='быстрые'?b>4:moving!==args.moving)continue;
         periods.add(i+j,dates[j],[a,b,k,orb]);
         continue
       }
       if(!filter||[moving,natal].some(n=>n.toLowerCase()===filter))hits.push({utc:dates[j],moving,natal,angle:k,orb:round(orb)})
     }})
   }
   if(windows)return {...periods.finish(80),daysLeft};
   return {kind:args.kind,total:hits.length,closest:hits.sort((a,b)=>a.orb-b.orb).slice(0,40)}
 }
 return {available,picked,sections,pinned:pinned.map(method),requested:expand(requested.join(' ')),run}
}
