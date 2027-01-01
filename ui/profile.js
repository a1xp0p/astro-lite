import {prefs,extendRules} from './settings.js';
import {nativeId} from './ai-engine.js';
import {spheres,rectData,forecastSource,forecastData,analyze,rulesFor} from './periods.js';
const {invoke}=window.__TAURI__.core;
const $=id=>document.getElementById(id);
const dialog=$('life'),body=$('lifeBody'),status=$('lifeStatus');
let input,chart,native,house,openChart,profile,busy=false,cancelled=false,dirty=false,section,failed=false;
export function editingLife(){return busy || (dirty && (dialog.open || embedded()))}
const fmt=d=>d.slice(0,10).split('-').reverse().join('.')+(d.length>10?' '+d.slice(11):'');
const el=(tag,s='',cls='')=>{const e=document.createElement(tag);e.className=cls;e.textContent=s;return e};
function button(s,fn,cls=''){const b=el('button',s,cls);b.onclick=fn;return b}
function field(name,type,value){
 const l=el('label',name),c=el('input');c.type=type;c.value=value;l.append(c);
 if(type==='date'){c.min='1800-01-01';c.max='2040-12-30'}
 return l
}
function line(...items){const d=el('div','','lifeRow');d.append(...items);return d}
function notify(s){status.textContent=s}
function lock(value){
 busy=value;$('lifeStop').hidden=!busy;
 if(embedded())$('chatPanel').inert=value;
 $('lifeControls').disabled=busy;$('lifeClose').disabled=busy;$('lifeSave').disabled=busy;$('lifeDiscard').disabled=busy;
}
async function store(){
 const events=[...profile.events].sort((a,b)=>a.start.localeCompare(b.start));
 const reordered=events.some((e,i)=>e!==profile.events[i]);
 let saved=profile;
 if(reordered){
   // Keep historical event snapshots in their original order: links use row numbers.
   const before=signature(),after=signature(events);
   const update=r=>r.signature===before?{...r,signature:after}:r;
   saved={...profile,events,results:profile.results.map(update),forecasts:profile.forecasts.map(update)}
 }
 await invoke('native_profile',{native,data:[saved]});
 profile=saved;
 if(reordered&&section==='events')draw('events');
 dirty=false;failed=false
}
function valid(analysis=false){
 const birth=input.date.slice(0,10);
 for(const [i,e] of profile.events.entries()){
   function problem(key,message){
     if(section!=='events')draw('events');
     const control=body.querySelectorAll('tbody tr')[i]?.querySelector('[data-event="'+key+'"]');
     control?.focus();
     throw Error('Строка '+(i+1)+' · '+message)
   }
   if(!e.start)problem('start','Укажите дату начала события.');
   if(e.start<birth)problem('start','Начало раньше даты рождения ('+fmt(birth)+').');
   if(e.start>'2040-12-30')problem('start','Укажите дату начала по 30.12.2040 включительно.');
   if(section==='events'&&body.querySelectorAll('[data-event="end"]')[i]?.validity.badInput)problem('end','Дополните дату окончания или очистите её для одного дня.');
   if(e.end&&e.end<e.start)problem('end','Окончание периода раньше начала.');
   if(e.end>'2040-12-30')problem('end','Укажите окончание по 30.12.2040 включительно.');
   if(analysis&&!e.title?.trim()&&!e.note?.trim())problem('title','Для анализа укажите событие или его описание.')
 }
}
function signature(events=profile.events){
 const r=rulesFor(prefs);
 return JSON.stringify([events.map(e=>[e.start,e.end,e.house,e.title,e.note]),input.system,input.zone,input.offset,{visible:r.visible,enabled:r.enabled,receptions:r.receptions,common:r.common,orbs:r.orbs,movingOrb:1}])
}
// A saved calculation with unchanged settings should remain available
// after upgrading the chart's list of bodies. Leave unknown formats archived.
export function upgradeSignature(value){
 try{
   const data=JSON.parse(value),rules=data[4];
   if(rules?.visible?.length!==13)return value;
   extendRules(rules);
   return JSON.stringify(data)
 }catch{return value}
}
function current(){return profile.results.find(r=>r.signature===signature())}
function change(){dirty=true;notify('Изменения не записаны')}
function events(){
 const add=button('＋ Событие',()=>{
 profile.events.push({title:'',note:'',house:1,start:'',end:''});change();events();
 body.querySelector('tbody tr:last-child input')?.focus()
 });
 body.replaceChildren(line(add,el('small','Для одного дня оставьте окончание пустым. Можно вписать свой вид события.')));
 const list=el('datalist');list.id='types';
 for(const [s] of examples)list.append(new Option(s,s));
 const table=el('table');const tr=table.createTHead().insertRow();
 for(const h of ['№','Начало','Конец периода','Сфера жизни и событие','Описание',''])tr.append(el('th',h));
 const rows=table.createTBody();
 profile.events.forEach((e,i)=>{
 const row=rows.insertRow();row.insertCell().textContent=i+1;
 function edit(input,k){
   input.dataset.event=k;input.value=e[k]??'';
   input.oninput=()=>{e[k]=input.value;change()};
   return input
 }
 for(const k of ['start','end']){
 const c=edit(field('','date',e[k]).lastChild,k);c.min=input.date.slice(0,10);
 c.setAttribute('aria-label',(k==='start'?'Начало ':'Окончание ')+(i+1));row.insertCell().append(c)
 }
 const sphere=el('select');spheres.forEach((s,j)=>sphere.add(new Option((j+1)+'. '+s,j+1)));
 sphere.value=String(e.house);sphere.onchange=()=>{e.house=+sphere.value;change()};
 const title=edit(el('input'),'title');title.setAttribute('list','types');title.placeholder='Событие';
 title.onchange=()=>{const found=examples.find(([s])=>s===e.title);if(found){e.house=found[1];sphere.value=e.house}};
 const note=edit(el('textarea'),'note');note.placeholder='Подробности';
 row.insertCell().append(sphere,title);row.insertCell().append(note);
 const remove=button('×',()=>{profile.events.splice(i,1);change();events()});remove.title='Убрать строку';row.insertCell().append(remove)
 });
 body.append(list,table);
 if(!profile.events.length)body.append(el('p','Добавьте известные даты или периоды жизни. Например, переезд, брак или смену работы.'))
}
const examples=[['Привычка курить',1],['Йога',1],['Знакомство с женой',7],['Брак',7],['Расставание',7],['Переезд',4],['Покупка жилья',4],['Рождение ребёнка',5],['Начало работы',10],['Повышение',10],['Окончание учёбы',9],['Смена работы',10],['Начало обучения',3],['Начало отношений',7]];
function choice(title,values,selected){
 const l=el('label',title),s=el('select');
 for(const n of values)s.add(new Option(n+' мин',n));
 s.value=String(selected);l.append(s);return l
}
function history(list,show){
 if(!list.length)return;
 const picker=el('select'),out=el('div');picker.className='lifeHistory';
 list.forEach((r,i)=>picker.add(new Option(r.created+' · '+r.model+' · '+(r.from?fmt(r.from)+' — '+fmt(r.to):fmt(r.date))+(r.signature!==signature()?' · архив':''),i)));
 picker.onchange=()=>{
   const entry=list[+picker.value];out.replaceChildren();
   if(entry.tools?.length)out.append(el('small','Инструменты · '+entry.tools.join(' / ')));
   show(entry,out)
 };
 body.append(picker,out);picker.onchange()
}
function rectification(){
 const range=choice('Диапазон ±',[15,30,60,120],profile.radius);
 const step=choice('Шаг',[1,2,5,10,15],profile.step);
 const start=button('Выполнить ректификацию',()=>run('rect',{radius:+range.lastChild.value,step:+step.lastChild.value}),'primary');
 body.replaceChildren(line(range,step,start),
 el('p','Исходное время · '+fmt(input.date)+' · событий '+profile.events.length),
 el('small','Сравниваем символические дирекции и транзиты к куспиду выбранной сферы в 12:00 UTC. Для периода берём до пяти дат, включая границы. Один день даёт только предварительный разбор. Ректификация — астрологическая гипотеза, точность времени рождения она не подтверждает.'));
 history(profile.results,(r,out)=>{
 const active=r.signature===signature();
 out.append(el('h3','Предложено · '+fmt(r.date)+' ('+(r.shift>0?'+':'')+r.shift+' мин)'));
 if(Math.abs(r.shift)===r.radius)out.append(el('p','Выбрана граница диапазона. Для сравнения проверьте более широкий интервал, если он допустим.'));
 if(active)out.append(line(button('Открыть вариант карты',()=>open(r.date)),button('Исходная карта',()=>open(input.date))));
 else out.append(el('p','Архив · события или параметры карты изменились. Для обновления связей повторите расчёт.'));
 out.append(el('p',r.reason,'lifeText'));
 const table=el('table');const head=table.createTHead().insertRow();
 for(const h of ['Планета','Сфера','Событие','Основание'])head.append(el('th',h));
 const rows=table.createTBody();
 for(const l of r.links){
 const e=r.events[l.event-1],row=rows.insertRow();
 for(const s of [l.planet,l.sphere,fmt(e.start)+(e.end?' — '+fmt(e.end):'')+' · '+e.title,l.basis])row.insertCell().textContent=s
 }
 out.append(r.links.length?table:el('p','Обоснованные связи не найдены. Добавьте события.'));
 const details=el('details');details.append(el('summary','Сравнение времени и контакты по событиям'));
 details.append(el('small','Условные баллы показывают близость аспектов к куспиду. Это не вероятность. Д — дирекция, Т — транзит.'));
 details.append(el('p',r.grid.map(([t,v])=>fmt(t)+' · '+v).join('\n'),'lifeText'));
 r.events.forEach((e,i)=>details.append(el('p',e.title+' · '+(r.evidence[i].join(', ')||'Нет контактов в пределах 2°'))));out.append(details)
 })
}
const embedded=()=>dialog.parentElement===$('center');
let chartButton;
function embed(){
 if(embedded())return;
 if(dialog.open)dialog.close();
 chartButton=document.querySelector('#modes [data-mode].on');
 chartButton?.classList.remove('on');chartButton?.setAttribute('aria-pressed','false');
 $('rectMode').classList.add('on');$('rectMode').setAttribute('aria-pressed','true');
 $('viewport').hidden=true;
 for(const id of ['editor','switch','steps','toolbar','rectifiedLabel','eventList'])$(id).inert=true;
 $('center').append(dialog);dialog.show()
}
function hideLife(){
 dialog.close();
 if(!embedded())return;
 document.body.append(dialog);
 $('viewport').hidden=false;
 for(const id of ['editor','switch','steps','toolbar','rectifiedLabel','eventList','chatPanel'])$(id).inert=false;
 $('rectMode').classList.remove('on');$('rectMode').setAttribute('aria-pressed','false');
 chartButton?.classList.add('on');chartButton?.setAttribute('aria-pressed','true')
}
function open(date){
 if(dirty){notify('Сначала сохраните изменения.');return}
 hideLife();openChart({...input,date,originalDate:input.date})
}
function forecast(){
 const r=forecastSource(chart,current());
 const today=new Date();
 const start=new Date(Date.UTC(today.getFullYear(),today.getMonth(),today.getDate())),end=new Date(start);end.setUTCDate(end.getUTCDate()+30);
 const from=field('С','date',profile.from||start.toISOString().slice(0,10));
 const to=field('По','date',profile.to||end.toISOString().slice(0,10));
 const go=button('Составить прогноз',()=>run('forecast',{from:from.lastChild.value,to:to.lastChild.value}),'primary');
 go.disabled=!r;
 body.replaceChildren(line(from,to,go),
 el('p',go.disabled?'Нужна актуальная ректификация со связями планет и событий.':r.fromChart?'Время рождения из карты · '+fmt(r.date):'Время для прогноза · '+fmt(r.date)+' · связей '+r.links.length),
 el('small','Для каждого дня рассчитываются транзиты и дирекции в 12:00 UTC. ИИ использует методики из разделов «Прогноз» и «Транзит». Список выбранных методик сохраняется вместе с прогнозом. События и связи с планетами учитываются при наличии. Прогноз является символической интерпретацией.'));
 history(profile.forecasts,(f,out)=>{
 out.append(el('h3',fmt(f.from)+' — '+fmt(f.to)),el('small',(f.fromChart?'Время рождения из карты':'Ректификация от '+f.source)+' · '+fmt(f.date)),el('p',f.answer,'lifeText'))
 })
}
function showLifeTitle(tab){
 const date=tab==='forecast'&&chart.rectified?chart.date:input.date;
 $('lifeTitle').textContent=(input.name||input.place||'Натив')+' · '+fmt(date)
}
function draw(tab){
 section=tab;showLifeTitle(tab);
 for(const b of dialog.querySelectorAll('[data-tab]'))b.classList.toggle('on',b.dataset.tab===tab);
 ({events,rect:rectification,forecast})[tab]();body.scrollTop=0
}
async function run(kind,args){
 if(busy)return;
 if(!$('stopAI').hidden){notify('Дождитесь окончания ответа в чате.');return}
 try{
 valid(true);
 if(!prefs.ai.model.trim())throw Error('Сначала выберите модель в настройках ИИ.');
 if(kind==='rect'&&!profile.events.length)throw Error('Добавьте ключевые события.');
 if(kind==='forecast'&&(!args.from||!args.to||args.to>'2040-12-30'||args.from>args.to))throw Error('Укажите период по 30.12.2040 включительно.');
 cancelled=false;lock(true);
 Object.assign(profile,args);dirty=true;await store();
 const ctx={calendar:true,ai:prefs.ai,tools:prefs.tools,descriptions:prefs.descriptions,input,house,rules:rulesFor(prefs),status:notify,call:async(name,params)=>{
 if(cancelled)throw Error('Остановлено');
 const result=await invoke(name,params);
 if(cancelled)throw Error('Остановлено');
 return result
 }};
 const events=profile.events;
 const info={signature:signature(),model:prefs.ai.model,created:new Date().toLocaleString('ru-RU')};
 if(kind==='rect'){
 const prepared=await rectData(ctx,events,args.radius,args.step);
 const result=await analyze(ctx,prepared,events);
 profile.results.unshift({...info,tools:ctx.usedTools,...result,events:structuredClone(events),...args})
 }else{
 const source=forecastSource(chart,current());
 if(!source)throw Error('Для прогноза нужна актуальная ректификация.');
 const prepared=await forecastData(ctx,events,source,args.from,args.to);
 const answer=await analyze(ctx,prepared,events);
 profile.forecasts.unshift({...info,tools:ctx.usedTools,...args,answer,fromChart:!!source.fromChart,source:source.created,date:source.date})
 }
 dirty=true;draw(kind);await store();notify('Результат сохранён для этого натива.')
 }catch(e){notify(String(e.message||e))}
 finally{lock(false)}
}
async function save(){
 if(busy||failed)return false;
 try{valid();lock(true);await store();notify('Сохранено');return true}
 catch(e){notify(e.message||String(e));return false}
 finally{lock(false)}
}
export function setupLife(getRecord,findHouse,open){
 house=findHouse;openChart=open;
 const show=async tab=>{
 const x=getRecord();if(!x||dialog.open)return;
 chart=x.input;input={...chart,date:chart.originalDate||chart.date};native=nativeId(input);
 profile=null;dirty=false;failed=false;body.replaceChildren();notify('Загрузка…');
 showLifeTitle(tab);
 $('lifePrivacy').textContent='Профиль хранится локально без шифрования. При запуске анализа '+prefs.ai.model+' получит даты, события, описания и расчёты. Не указывайте лишние личные данные. Обычный чат их не получает.';
 if(tab==='rect'||tab==='forecast')embed();else dialog.showModal();
 lock(true);
 try{
 const rows=await invoke('native_profile',{native,data:null});
 profile=rows[0]??{events:[],results:[],forecasts:[],radius:30,step:5};
 for(const r of [...profile.results,...profile.forecasts])r.signature=upgradeSignature(r.signature);
 draw(tab);notify('')
 }catch(e){failed=true;notify(e.message||String(e))}
 finally{lock(false);$('lifeControls').disabled=$('lifeSave').disabled=failed}
 };
 function switchTab(tab){
   if(busy||failed)return;
   if(tab==='rect'||tab==='forecast')embed();
   draw(tab);notify(dirty?'Изменения не записаны':'')
 }
 for(const b of document.querySelectorAll('[data-life]'))b.onclick=()=>embedded()?switchTab(b.dataset.life):show(b.dataset.life);
 for(const b of dialog.querySelectorAll('[data-tab]'))b.onclick=()=>switchTab(b.dataset.tab);
 $('lifeStop').onclick=()=>{cancelled=true;invoke('ai_stop');notify('Остановка…')};
 $('lifeSave').onclick=save;
 const confirm=$('lifeConfirm');
 let pending;
 function leave(){
   hideLife();
   const action=pending;pending=null;action?.()
 }
 function close(action){
   if(busy){notify('Дождитесь окончания или остановите запрос.');return}
   pending=action;
   if(dirty)confirm.showModal();else leave()
 }
 document.querySelector('header').addEventListener('click',e=>{
   const b=e.target.closest('button');
   if(!embedded()||!b||b===$('rectMode'))return;
   e.stopImmediatePropagation();
   close(()=>b.click())
 },true);
 document.addEventListener('keydown',e=>{
   if(e.key==='Escape'&&embedded()&&!document.querySelector('dialog:modal')){
     e.preventDefault();close()
   }
 });
 $('lifeClose').onclick=()=>close();
 dialog.oncancel=e=>{e.preventDefault();close()};
 $('lifeBack').onclick=()=>confirm.close();
 $('lifeLeave').onclick=()=>{confirm.close();leave()};
 $('lifeWrite').onclick=async()=>{confirm.close();if(await save())leave()};
 $('lifeDiscard').onclick=()=>{if(!busy)hideLife()}
}
