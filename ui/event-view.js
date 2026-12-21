import {nativeId} from './ai-engine.js';
import {spheres} from './periods.js';

const {invoke}=window.__TAURI__.core;
const $=id=>document.getElementById(id);
const dateText=date=>date.split('-').reverse().join('.');
const text=(tag,value)=>{const node=document.createElement(tag);node.textContent=value;return node};

export function setupEventView({getRecord,compute,applyEvent,short,utc}){
 const rows=$('eventRows'),clock=$('eventClock'),summary=$('eventSummary');
 let input,selected,revision=0;
 let kind='transit';
 const kinds=[...$('eventKinds').querySelectorAll('button')];
 for(const b of kinds)b.onclick=()=>{
   if(kind===b.dataset.kind)return;
   kind=b.dataset.kind;
   for(const option of kinds)option.setAttribute('aria-pressed',String(option===b));
   if(selected)render()
 };
 async function render(){
   if(!selected)return;
   const token=++revision;
   const event=selected.event;
   const time=clock.value;
   if(!time){
     summary.textContent='Укажите время расчёта.';return
   }
   const second={...input,date:event.start+'T'+time,offset:input.zone?null:input.offset};
   summary.textContent='Расчёт…';
   try{
     const model=await compute({mode:kind,input,second});
     if(token!==revision)return;
     if(!getRecord()||nativeId(getRecord().input)!==nativeId(input))return;
     second.offset=model.outer.offset;
     applyEvent(kind,second,model);
     const method=kind==='direction'?'Дирекция':'Транзит';
     const label=method+' · '+dateText(event.start)+' · '+time+' · '+utc(model.outer.offset);

     summary.textContent=label+(model.outer.arc!=null?' · Дуга '+model.outer.arc.toFixed(5)+'°':'')
   }catch(e){
     if(token!==revision)return;
     summary.textContent=String(e.message||e)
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
     $('eventScroll').scrollTop=0;summary.textContent=events.length?'Выберите событие для расчёта карты.':'Добавьте события кнопкой «Редактировать».'
   }catch(e){if(token===revision)summary.textContent=String(e.message||e)}
 }
 function sync(force=false){
   const record=getRecord();
   if(!record){
     revision++;input=selected=null;rows.replaceChildren();$('eventNative').textContent='';
     summary.textContent='Для просмотра событий нужны данные натива.';return
   }
   if(!force&&input&&JSON.stringify(input)===JSON.stringify(record.input))return;
   input={...record.input};
   $('eventNative').textContent=[short(input),input.place].filter(Boolean).join(' · ');
   load()
 }
 clock.oninput=()=>{if(selected)render()};
 $('life').addEventListener('close',()=>sync(true));
 return sync
}
