import {prefs} from './settings.js';
import {providers,providerId,chatConfig} from './ai-settings.js';
import {nativeId,chartTables,answer} from './ai-engine.js';
import {usageLabel} from './chat-agent.js';
import {chartJSON} from './chat-tools.js';
import {rulesFor} from './periods.js';
import {upgradeSignature} from './profile.js';
const $=id=>document.getElementById(id),{invoke}=window.__TAURI__.core;
const cache=new Map(),thread=$('thread'),prompt=$('prompt'),picker=$('dialogs'),method=$('method');
const chatModel=$('chatModel');
let current,context,job;
const journalKey='astro.ai.journal.v1',journal=$('aiJournal'),list=$('journalList'),output=$('journalText');
let records=[],volatile=false;
try{
 const saved=JSON.parse(localStorage.getItem(journalKey));
 if(Array.isArray(saved))records=saved.filter(r=>typeof r?.title==='string'&&Array.isArray(r.lines)).slice(0,5)
}catch{volatile=true}
function showRecord(){
 output.textContent=records[list.selectedIndex]?.lines.join('\n')||'Записей пока нет';
 output.scrollTop=output.scrollHeight;
 $('copyJournal').disabled=!records.length;
 $('journalStatus').textContent=volatile?'Изменения только в памяти':''
}
function refreshJournal(){
 list.replaceChildren(...records.map((r,i)=>new Option(r.title,String(i))));
 $('clearJournal').disabled=!!job||!records.length;
 showRecord()
}
function persistJournal(){
 try{localStorage.setItem(journalKey,JSON.stringify(records));volatile=false}catch{volatile=true}
}
$('aiLog').onclick=()=>{journal.showModal();refreshJournal()};
$('closeJournal').onclick=()=>journal.close();
list.onchange=showRecord;
$('clearJournal').onclick=()=>{records=[];persistJournal();refreshJournal()};
$('copyJournal').onclick=async()=>{
 try{await navigator.clipboard.writeText(list.selectedOptions[0].text+'\n'+output.textContent);$('journalStatus').textContent='Скопировано'}
 catch{$('journalStatus').textContent='Выделите текст и нажмите Ctrl+C'}
};
// Передаём только служебные события. Не сохраняем содержимое запросов и ответов API.
function startJournal(ai){
 const start=Date.now(),record={title:new Date(start).toLocaleString('ru-RU')+' · '+(providers[providerId(ai)]?.label||'Своя модель'),lines:[]};
 records.unshift(record);records.length=Math.min(5,records.length);
 function log(message){
   record.lines.push('+'+((Date.now()-start)/1000).toFixed(2)+' с · '+message);
   if(record.lines.length>2200)record.lines.splice(1,1);
   persistJournal();
   if(journal.open&&list.selectedIndex===0)showRecord()
 }
 log('Лимиты · '+ai.timeout+' с · '+ai.tokens+' токенов · запросов '+(ai.useTools?ai.rounds:1));
 return log
}
function failureReason(e){
 const s=String(e?.message||e);
 const code=s.match(/^HTTP (\d{3})\./);
 if(code)return 'HTTP '+code[1]+' · '+({'401':'проверьте ключ','403':'нет доступа','429':'лимит провайдера','400':'проверьте модель, контекст и лимиты','422':'проверьте параметры запроса','404':'проверьте адрес модели'}[code[1]]||'ошибка API');
 const reasons=[
   [/время ожидания|время разбора/i,'истекло время ожидания'],
   [/лимит токенов ответа/i,'исчерпан лимит токенов'],
   [/лимит вызовов|лимита вызовов/i,'исчерпан лимит вызовов или токенов'],
   [/DSML/,'некорректная команда DSML'],
   [/API-ключ|ключа/,'ошибка ключа API'],
   [/соединение|подключиться/i,'ошибка соединения'],
   [/JSON/,'неверный JSON'],
   [/Нет текста/,'пустой ответ'],
   [/идентификатор вызова|список инструментов/,'ошибка формата вызова'],
   [/слишком большой ответ/i,'слишком большой ответ'],
   [/не вернул сообщение|поля output/,'неверная структура ответа']
 ];
 return reasons.find(([pattern])=>pattern.test(s))?.[1]||'сбой обработки ответа'
}
export function editingChat(){return !!job || !!prompt.value.trim() || [...cache.values()].some(c=>c.unsaved||c.deleting)}
function resetModel(){
 if(current)current.override=null;
 const id=providerId(prefs.ai);
 const name=providers[id]?.label||prefs.ai.model||'Настроить ИИ';
 chatModel.replaceChildren(new Option(name+' · по умолчанию',''));
 for(const [key,p] of Object.entries(providers))if(key!==id)chatModel.add(new Option(p.label,key));
 chatModel.value='';
 $('modelNotice').textContent='';
 chatModel.title=name+' · по умолчанию'
}
chatModel.onchange=()=>{
 current.override=chatModel.value?{id:chatModel.value,default:prefs.ai}:null;
 const ai=chatConfig(prefs.ai,chatModel.value);
 chatModel.title=ai.url;
 buttons()
};
function memoryNotice(){
 if(!current?.ready)return '';
 const ai=chatConfig(prefs.ai,chatModel.value),sources=[];
 const count=Math.min(ai.historyDepth,current.chats[current.index]?.length||0);
 if(count)sources.push('пар в истории: до '+count);
 if(ai.depth&&ai.useTools&&current.chats.length>(current.index<0?0:1))sources.push('фрагменты других диалогов по запросу');
 return sources.length?(providers[providerId(ai)]?.label||ai.model)+' · '+sources.join(', '):''
}
function text(tag,s,cls=''){
 const e=document.createElement(tag);e.className=cls;e.textContent=s;return e
}
function line(s,cls){thread.append(text('div',s,cls))}
function buttons(){
 const ready=current?.ready&&!job&&!current.deleting;
 $('deleteChat').disabled=!ready||current.unsaved||!current.chats[current.index];
 const notice=memoryNotice();
 if($('modelNotice').textContent!==notice)$('modelNotice').textContent=notice;
 for(const b of document.querySelectorAll('[data-life]'))b.disabled=!context||!!job;
 $('sendAI').disabled=!ready||!prompt.value.trim()||!!current.unsaved;
 $('stopAI').hidden=!job;$('sendAI').hidden=!!job;
 $('newChat').disabled=chatModel.disabled=picker.disabled=method.disabled=prompt.disabled=$('showTables').disabled=!ready;
 $('retrySave').hidden=!current?.unsaved||!!job;
 $('aiStatus').textContent=current?.status||''
}
function report(turn,live=false){
 if(!prefs.ai.showProcess||!turn.steps?.length)return;
 const box=text('details','','chatProgress');
 box.open=live;
 box.append(text('summary',(live?'В работе':'Ход работы')+' · '+(usageLabel(turn.usage)||'ожидание ответа')));
 for(const step of turn.steps)box.append(text('small',step));
 thread.append(box)
}
function render(){
 picker.replaceChildren();thread.replaceChildren();prompt.value=current?.draft||'';
 buttons();
 if(!current){line('Выберите или постройте карту для диалога.','empty');return}
 if(!current.ready){line(current.error||'Загрузка диалогов…','empty');return}
 const {chats,index}=current;
 if(index===-1)picker.add(new Option('Новый диалог','-1'));
 chats.forEach((c,i)=>picker.add(new Option(c[0].date+' · '+c[0].question.slice(0,65),String(i))));
 picker.value=String(index);
 const turns=chats[index]||[];
 if(!turns.length){
 line('О чём хотите спросить?','welcome');
 line('Например, «Какие аспекты важнее всего в этой карте?»','empty');
 line('Переписка хранится на этом компьютере без шифрования. Модель получает вопрос и расчёт карты.'+(prefs.ai.historyDepth?' В следующих запросах учитываются последние пары вопросов и ответов (до '+prefs.ai.historyDepth+').':'')+(prefs.ai.useTools&&prefs.ai.depth?' По теме вопроса возможен поиск в других диалогах этого натива.':'')+(prefs.ai.useTools&&prefs.ai.allowLife?' Доступ к событиям разрешён.':''),'empty')
 }
 for(const t of turns){
 thread.append(text('small',t.date+' · '+t.mode));
 line(t.question,'mine');report(t);thread.append(text('small',prefs.ai.showProcess?[t.model,t.selection,t.methods.join(' / ')].filter(Boolean).join(' · '):t.model));line(t.answer,'reply')
 }
 if(job?.owner===current&&job.question){line(job.question,'mine');report(job,true)}
 if($('chatPanel').hidden)thread.dataset.scrollPending='1';
 else thread.scrollTop=thread.scrollHeight
}
function refreshTools(mode){
 method.replaceChildren(new Option('Выбор методик моделью',''));
 for(const m of prefs.tools[mode]?.items||[]){
   if(!m.disabled)method.add(new Option(m.title,m.id))
 }
}
function refresh(){
 resetModel();refreshTools(context?.x.mode)
}
export function clearChat(){
 current=context=null;$('native').textContent='';refresh();render()
}
export async function setChat(x,m,house,label){
 if(method.dataset.mode!==x.mode){refreshTools(x.mode);method.dataset.mode=x.mode}
 context={x,m,house};
 $('native').textContent=label.replaceAll('\n',' · ');$('native').title=label;
 const native=nativeId(x.input);
 if(current?.native===native)return;
 refresh();
 if(cache.has(native)){
   current=cache.get(native);
   if(current.override?.default===prefs.ai){
     chatModel.value=current.override.id;chatModel.onchange()
   }else current.override=null;
   render();return
 }
 const c={native,chats:[],index:-1,draft:'',ready:false};
 current=c;render();
 try{
 c.chats=await invoke('ai_history',{native,data:null});
 if(!c.chats.every(a=>Array.isArray(a)&&a.length&&a.every(t=>typeof t.answer==='string'&&typeof t.question==='string'&&Array.isArray(t.methods))))throw Error('Неверный формат истории.');
 c.index=c.chats.length?0:-1;c.ready=true;
 if(current===c)cache.set(native,c)
 }catch(e){c.error=String(e)}
 if(current===c)render()
}
async function save(c){
 try{await invoke('ai_history',{native:c.native,data:c.chats});c.unsaved=false;c.status=''}
 catch(e){c.unsaved=true;c.status=String(e)+' · Ответ пока только в памяти.'}
 buttons()
}
$('retrySave').onclick=()=>save(current);
const removeDialog=$('deleteChatDialog');
$('cancelChatDelete').onclick=()=>removeDialog.close();
$('deleteChat').onclick=()=>{
 const c=current,index=c.index,chat=c.chats[index];
 if(!chat||job||c.unsaved||c.deleting)return;
 $('deleteChatDetails').textContent=picker.selectedOptions[0].textContent;
 $('confirmChatDelete').onclick=async()=>{
   removeDialog.close();
   if(current!==c||job||c.deleting||c.index!==index||c.chats[index]!==chat)return;
   const remaining=c.chats.filter((_,i)=>i!==index);
   c.deleting=true;c.status='Удаление диалога…';buttons();
   try{
     await invoke('ai_history',{native:c.native,data:remaining});
     c.chats=remaining;c.index=Math.min(index,remaining.length-1);c.status='';
     if(current===c){resetModel();method.value=''}
   }catch(e){c.status='Диалог сохранён. Не удалось удалить переписку. '+String(e)}
   finally{c.deleting=false;if(current===c)render()}
 };
 removeDialog.showModal()
};
removeDialog.onclose=()=>{$('confirmChatDelete').onclick=null};
$('aiModel').onclick=()=>{$('settings').click();document.querySelector('#tree [data-id="9"]').click()};
$('newChat').onclick=()=>{resetModel();current.index=-1;current.draft=current.status='';method.value='';render();prompt.focus()};
picker.onchange=()=>{resetModel();current.status='';current.index=Number(picker.value);current.draft='';method.value='';render()};
prompt.oninput=()=>{current.draft=prompt.value;buttons()};
prompt.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('sendAI').click()}};
$('stopAI').onclick=()=>{if(job){job.cancelled=true;invoke('ai_stop')}};
$('sendAI').onclick=async()=>{
 if(job||!current?.ready||!context)return;
 const ai=chatConfig(prefs.ai,chatModel.value);
 if(!ai.model.trim()){$('aiModel').click();return}
 const c=current,question=prompt.value.trim(),{m,house}=context,x=structuredClone(context.x);
 const task=job={owner:c,question},log=startJournal(ai);
 const history=c.chats[c.index]||[],date=new Date().toLocaleString('ru-RU',{dateStyle:'short',timeStyle:'short'});
 const mode=({natal:'Натал',solar:'Соляр',direction:'Дирекция',transit:'Транзит',synastry:'Синастрия'})[x.mode]+(x.mode==='synastry'?'':x.second?' · '+x.second.date.replace('T',' '):'');
 const status=(s,progress)=>{
   if(progress){Object.assign(task,progress);c.status=ai.showProcess?'':'Ожидание ответа…'}
   else c.status=s;
   if(progress&&ai.showProcess&&current===c)render();else buttons()
 };
 const check=()=>{if(task.cancelled)throw Error('Запрос остановлен')};
 const call=async(name,params)=>{
   check();const result=await invoke(name,params);check();return result
 };
 const send=(body,timeout)=>call('ai_request',{url:ai.url,auth:ai.auth,timeout,body});
 const rules=rulesFor(prefs);
 const life=async(kind,offset)=>{
   if(!ai.allowLife)return [];
   const [profile]=await call('native_profile',{native:c.native,data:null});
   if(!profile)return [];
   if(kind==='events')return profile.events.slice(offset,offset+10).map(({start,end,house,title,note})=>({start,end,house,title,note:note?.slice(0,600)}));
   const signature=JSON.stringify([profile.events.map(e=>[e.start,e.end,e.house,e.title,e.note]),x.input.system,x.input.zone,x.input.offset,
     {visible:rules.visible,enabled:rules.enabled,receptions:rules.receptions,common:rules.common,orbs:rules.orbs,movingOrb:1}]);
   const match=profile.results.find(t=>upgradeSignature(t.signature)===signature);
   return (match?.links??[]).slice(offset,offset+10).map(({planet,house,sphere,basis})=>({planet,house,sphere,basis:basis?.slice(0,500)}))
 };
 c.draft='';render();
 try{
 const reply=await answer({ai,log,catalog:prefs.tools,mode:x.mode,history,chats:c.chats,question,data:{x,m,house,rules,descriptions:prefs.descriptions},manual:method.value,send,status,check,call,life});
 history.push({...reply,question,date,mode,model:ai.model});
 if(c.index>=0)c.chats.splice(c.index,1);
 c.chats.unshift(history);c.index=0;task.question='';status('Сохранение…');await save(c)
 log(c.unsaved?'Ошибка сохранения · ответ только в памяти':'Ответ сохранён')
 }catch(e){
   log(task.cancelled?'Остановлено пользователем':'Ошибка · '+failureReason(e));
   c.draft=question;status((e.message||String(e))+' · См. «Журнал»')
 }
 finally{job=null;$('clearJournal').disabled=!records.length;if(current===c){render();prompt.focus()}else buttons()}
}
$('showTables').onclick=()=>{
 if(!context)return;
 const {x,m,house}=context;
 const raw=$('rawChart');
 raw.checked=false;
 const update=()=>{$('tableText').textContent=raw.checked?JSON.stringify(chartJSON(x,m,house,prefs.rules),null,2):chartTables(x,m,house,prefs.rules)};
 raw.onchange=update;update();
 $('tablesDialog').showModal()
};
$('closeTables').onclick=()=>$('tablesDialog').close();
