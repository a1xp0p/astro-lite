import {prefs} from './settings.js';
import {catalog,providers,providerId,chatConfig} from './ai-settings.js';
import {nativeId,chartTables,answer} from './ai-engine.js';
const $=id=>document.getElementById(id),{invoke}=window.__TAURI__.core;
const cache=new Map(),thread=$('thread'),prompt=$('prompt'),picker=$('dialogs'),method=$('method');
const chatModel=$('chatModel');
let current,context,job;
export function editingChat(){return !!job || !!prompt.value.trim() || [...cache.values()].some(c=>c.unsaved)}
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
 $('modelNotice').textContent=current.chats[current.index]?.length?'При отправке контекст этого диалога получит '+(providers[providerId(ai)]?.label||ai.model):'';
 buttons()
};
function text(tag,s,cls=''){
 const e=document.createElement(tag);e.className=cls;e.textContent=s;return e
}
function line(s,cls){thread.append(text('div',s,cls))}
function buttons(){
 const ready=current?.ready&&!job;
 for(const b of document.querySelectorAll('[data-life]'))b.disabled=!context||!!job;
 $('sendAI').disabled=!ready||!prompt.value.trim()||!!current.unsaved;
 $('stopAI').hidden=!job;$('sendAI').hidden=!!job;
 $('newChat').disabled=chatModel.disabled=picker.disabled=method.disabled=prompt.disabled=$('showTables').disabled=!ready;
 $('retrySave').hidden=!current?.unsaved||!!job;
 $('aiStatus').textContent=current?.status||''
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
 line('Переписка сохраняется на этом компьютере без шифрования. При отправке модель получит вопрос, контекст диалога, методики и расчёт карты без имени и места рождения.','empty')
 }
 for(const t of turns){
 thread.append(text('small',t.date+' · '+t.mode));
 line(t.question,'mine');thread.append(text('small',[t.model,t.selection,t.methods.join(' / ')].filter(Boolean).join(' · ')));line(t.answer,'reply')
 }
 if(job?.owner===current&&job.question)line(job.question,'mine');
 if($('chatPanel').hidden)thread.dataset.scrollPending='1';
 else thread.scrollTop=thread.scrollHeight
}
function refresh(){
 resetModel();
 method.replaceChildren(new Option('Автовыбор методики',''));
 const groups=new Map();
 for(const m of catalog(prefs).filter(m=>!m.disabled)){
 if(!groups.has(m.folder)){
 const g=document.createElement('optgroup');g.label=m.folder;groups.set(m.folder,g);method.append(g)
 }
 groups.get(m.folder).append(new Option(m.title,m.id))
 }
}
export function clearChat(){
 current=context=null;$('native').textContent='';refresh();render()
}
export async function setChat(x,m,house,label){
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
 const c=current,question=prompt.value.trim(),{x,m,house}=context;
 const task=job={owner:c,question};
 const history=c.chats[c.index]||[],date=new Date().toLocaleString('ru-RU',{dateStyle:'short',timeStyle:'short'});
 const mode=({natal:'Натал',solar:'Соляр',direction:'Дирекция',transit:'Транзит',synastry:'Синастрия'})[x.mode]+(x.mode==='synastry'?'':x.second?' · '+x.second.date.replace('T',' '):'');
 const status=s=>{c.status=s;buttons()};
 const send=async body=>{
 if(task.cancelled)throw Error('Запрос остановлен');
 const r=await invoke('ai_request',{url:ai.url,auth:ai.auth,timeout:ai.timeout,body});
 if(task.cancelled)throw Error('Запрос остановлен');
 return r
 };
 c.draft='';render();
 try{
 const reply=await answer({ai,all:catalog(prefs),mode:x.mode,history,question,chart:chartTables(x,m,house,prefs.rules),manual:method.value,send,status});
 history.push({...reply,question,date,mode,model:ai.model});
 if(c===current)$('modelNotice').textContent='';
 if(c.index>=0)c.chats.splice(c.index,1);
 c.chats.unshift(history);c.index=0;task.question='';status('Сохранение…');await save(c)
 }catch(e){c.draft=question;status(String(e))}
 finally{job=null;if(current===c){render();prompt.focus()}else buttons()}
}
$('showTables').onclick=()=>{
 if(!context)return;
 const {x,m,house}=context;
 $('tableText').textContent=chartTables(x,m,house,prefs.rules);
 $('tablesDialog').showModal()
};
$('closeTables').onclick=()=>$('tablesDialog').close();
