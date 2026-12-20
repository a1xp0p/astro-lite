import {layout} from './layout.js';
import {paint} from './wheel.js';
import {prefs} from './settings.js';
import {nativeId} from './ai-engine.js';
import {spheres} from './periods.js';

const {invoke}=window.__TAURI__.core;
const $=id=>document.getElementById(id);
const dateText=date=>date.split('-').reverse().join('.');
const text=(tag,value)=>{const node=document.createElement(tag);node.textContent=value;return node};

export function setupEventView({getRecord,compute,svg,short,utc}){
 const button=$('eventMode'),wheel=$('eventWheel'),rows=$('eventRows'),clock=$('eventClock');
 const summary=$('eventSummary'),workspace=$('workspace');
 let original,input,selected,revision=0;
 let kind='transit';
 const kinds=[...$('eventKinds').querySelectorAll('button')];
 for(const b of kinds)b.onclick=()=>{
   if(kind===b.dataset.kind)return;
   kind=b.dataset.kind;
   for(const option of kinds)option.setAttribute('aria-pressed',String(option===b));
   if(selected)render()
 };
 function visible(show){
   workspace.classList.toggle('eventView',show);
   for(const id of ['left','center','right'])$(id).hidden=show;
   $('eventMap').hidden=$('eventList').hidden=!show;
   button.classList.toggle('on',show);button.setAttribute('aria-pressed',String(show));
   original.classList.toggle('on',!show);original.setAttribute('aria-pressed',String(!show));
   layout()
 }
 function close(){
   if(!input)return;
   revision++;visible(false);
   input=selected=null;
   wheel.replaceChildren();rows.replaceChildren()
 }
 async function render(){
   const token=++revision;
   const event=selected?.event;
   const time=clock.value;
   if(event&&!time){
     wheel.replaceChildren();summary.textContent='Укажите время расчёта.';return
   }
   const second=event?{...input,date:event.start+'T'+time,offset:input.zone?null:input.offset}:null;
   summary.textContent='Расчёт…';
   try{
     const model=await compute({mode:event?kind:'natal',input,second});
     if(token!==revision)return;
     paint(wheel,svg,model,prefs);
     const method=kind==='direction'?'Дирекция':'Транзит';
     const label=event?method+' · '+dateText(event.start)+' · '+time+' · '+utc(model.outer.offset):'Натальная карта';
     wheel.setAttribute('aria-label',label);
     summary.textContent=event?label+(model.outer.arc!=null?' · Дуга '+model.outer.arc.toFixed(5)+'°':''):rows.children.length?'Выберите событие для расчёта карты.':'Добавьте события кнопкой «Редактировать».'
   }catch(e){
     if(token!==revision)return;
     wheel.replaceChildren();summary.textContent=String(e.message||e)
   }
 }
 function choose(row,event){
   selected?.row.removeAttribute('aria-selected');
   selected={row,event};row.setAttribute('aria-selected','true');render()
 }
 async function load(){
   const token=++revision;
   rows.replaceChildren();selected=null;summary.textContent='Загрузка событий…';
   try{
     const [profile]=await invoke('native_profile',{native:nativeId(input),data:null});
     if(token!==revision)return;
     const events=(profile?.events||[]).sort((a,b)=>a.start.localeCompare(b.start));
     for(const event of events){
       const row=rows.insertRow(),dates=row.insertCell(),details=row.insertCell();
       const start=text('button',dateText(event.start));
       start.title='Построить карту на '+start.textContent;
       dates.append(start);
       if(event.end)dates.append(text('small','по '+dateText(event.end)));
       details.append(text('strong',event.title||spheres[event.house-1]||'Событие'));
       if(event.title&&spheres[event.house-1])details.append(text('small',spheres[event.house-1]));
       if(event.note)details.append(text('p',event.note));
       row.onclick=()=>choose(row,event)
     }
     $('eventScroll').scrollTop=0;render()
   }catch(e){if(token===revision)summary.textContent=String(e.message||e)}
 }
 button.onclick=()=>{
   if(input){close();return}
   const record=getRecord();if(!record)return;
   input={...record.input};
   original=document.querySelector('#modes [data-mode].on');
   $('eventNative').textContent=[short(input),input.place].filter(Boolean).join(' · ');
   if(!clock.value)clock.value='12:00';
   visible(true);load()
 };
 clock.oninput=()=>{if(selected)render()};
 $('eventClose').onclick=close;
 $('eventEdit').onclick=()=>{
   const life=$('life');
   document.querySelector('[data-life="events"]').click();
   if(life.open)life.addEventListener('close',()=>{if(input){wheel.replaceChildren();load()}},{once:true})
 };
 // Restore the active chart before another mode takes ownership of the workspace.
 document.querySelector('#life [data-tab="rect"]').addEventListener('click',close,true);
 document.querySelector('header').addEventListener('click',e=>{
   const target=e.target.closest('button');
   if(input&&target&&target!==button)close()
 },true);
 document.addEventListener('keydown',e=>{
   if(input&&e.key==='Escape'&&!document.querySelector('dialog:modal'))close()
 })
}
