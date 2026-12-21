import {methods} from './methods.js';
const {invoke}=window.__TAURI__.core;
export const config={url:'https://api.openai.com/v1/responses',model:'gpt-6.3-astra',auth:true,timeout:990,tokens:16384,depth:4,role:'Отвечай на русском языке простыми словами. Обосновывай выводы положениями карты. Различай расчёт и символическую интерпретацию.'};
export const providers={
 astra:{label:'OpenAI · Astra 6.3',url:config.url,model:config.model,auth:true},
 deepseek:{label:'DeepSeek V4.1 Flash · 1214',url:'https://api.deepseek.com/chat/completions',model:'deepseek-flash',auth:true}
};
export function providerId(a){
 return Object.keys(providers).find(id=>{
   const p=providers[id];
   return a.url===p.url&&a.model===p.model&&a.auth===p.auth
 })||'custom'
}
function endpoint({url,model,auth}){return {url,model,auth}}
export function chatConfig(a,id){
 return providers[id]?{...a,...endpoint(providers[id])}:a
}
export const catalog=d=>methods.map(m=>d.overrides[m.id]??m).concat(Object.values(d.overrides).filter(m=>!methods.some(t=>t.id===m.id)));
export function validateAI(d){
 const a=d.ai;
 if(a.custom){
   const saved=a.custom;
   if(typeof saved.model!=='string'||typeof saved.url!=='string'||typeof saved.auth!=='boolean')throw Error('Проверьте параметры своей модели ИИ.');
   validateAddress(saved.url)
 }
 for(const [key,min,max] of [['tokens',128,32000],['timeout',5,1200],['depth',0,20]]){
 if(!Number.isInteger(a[key])||a[key]<min||a[key]>max)throw Error('Проверьте диапазоны в настройках ИИ.')
 }
 validateAddress(a.url);
 for(const m of catalog(d))if(!m.title.trim()||!m.folder.trim()||!m.algorithm.trim())throw Error('Инструменты ИИ — заполните группу, название и алгоритм.')
}
function validateAddress(address){
 let url;try{url=new URL(address)}catch{throw Error('Проверьте адрес API')}
 if(url.username||url.password||url.search||url.hash||!(url.protocol==='https:'||url.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(url.hostname)))throw Error('Укажите HTTPS без пароля и параметров либо локальный адрес HTTP.');
}
function el(tag,text='',cls=''){const e=document.createElement(tag);e.className=cls;e.textContent=text;return e}
function button(label,fn){const b=el('button',label);b.onclick=fn;return b}
function control(obj,k,label,type='text',min,max){
 const l=el('label',label),e=el(type==='area'?'textarea':'input');
 if(type!=='area')e.type=type;
 if(min!=null){e.min=min;e.max=max}
 if(type==='checkbox'){l.className='toggle';e.checked=obj[k];l.prepend(e)}
 else{e.value=obj[k];l.append(e)}
 e.oninput=()=>obj[k]=type==='checkbox'?e.checked:type==='number'?e.valueAsNumber:e.value;
 return l
}
export function connection(box,a){
 const form=el('div','','aiForm'),url=control(a,'url','Полный адрес API · Responses или Chat Completions'),model=control(a,'model','Идентификатор модели'),auth=control(a,'auth','Отправлять API-ключ','checkbox');
 const key=el('input'),status=el('small'),label=el('label','API-ключ'),actions=el('div','','pair');
 key.type='password';key.autocomplete='new-password';key.placeholder='Сохранённый ключ не показывается';label.append(key);
 let revision=0;
 async function manage(action){
 const address=a.url,id=++revision;
 status.textContent='Проверка…';
 try{
 const found=await invoke('ai_key',{action,url:address,key:action==='save'?key.value.trim():null});
 if(id!==revision||address!==a.url)return;
 status.textContent=found?'Ключ сохранён для этого адреса.':'Для этого адреса ключа нет.';
 if(action!=='check')key.value=''
 }catch(e){if(id===revision&&address===a.url)status.textContent=String(e)}
 }
 url.lastChild.addEventListener('input',()=>{key.value='';status.textContent=''});
 url.lastChild.onchange=()=>{a.url=a.url.trim();manage('check')};
 model.lastChild.onchange=()=>{a.model=a.model.trim();sync()};
 const choice=el('label','Модель по умолчанию'),select=el('select');
 select.id='defaultModel';
 for(const [id,p] of Object.entries(providers))select.add(new Option(p.label,id));
 select.add(new Option('Своя модель или локальный сервер','custom'));
 choice.append(select);
 const presets=el('div','','pair');
 function sync(){
   select.value=providerId(a);
   presets.hidden=select.value!=='custom'
 }
 function apply(p){
   Object.assign(a,endpoint(p));url.lastChild.value=a.url;model.lastChild.value=a.model;
   auth.firstChild.checked=a.auth;key.value='';sync();manage('check')
 }
 select.onchange=()=>{
   const id=select.value;
   if(providerId(a)==='custom'&&a.url.trim()){
     try{validateAddress(a.url);a.custom=endpoint(a)}catch{}
   }
   apply(providers[id]??a.custom??{url:'https://api.openai.com/v1/chat/completions',model:'',auth:true})
 };
 for(const field of [url.lastChild,model.lastChild,auth.firstChild])field.addEventListener('input',sync);
 for(const [name,address] of [['Chat Completions','https://api.openai.com/v1/chat/completions'],['Ollama','http://127.0.0.1:11434/v1/chat/completions'],['LM Studio','http://127.0.0.1:1234/v1/chat/completions']]){
   presets.append(button(name,()=>apply({url:address,model:'',auth:address.startsWith('https:')})))
 }
 sync();
 actions.append(button('Сохранить ключ',()=>manage('save')),button('Удалить ключ',()=>manage('forget')),status);
 const limits=el('div','','pair');
 limits.append(control(a,'tokens','Ответ, токенов (128–32000)','number',128,32000),control(a,'timeout','Ожидание, с (5–1200)','number',5,1200),control(a,'depth','Пар в контексте (0–20)','number',0,20));
 form.append(choice,el('small','Выбор действует для новых диалогов, ректификации и прогноза после записи настроек. В чате модель можно сменить на время диалога. Для DeepSeek нужен отдельный API-ключ.'),el('small','При отправке провайдер получает вопрос, контекст диалога, таблицы карты и методику. Услуги провайдера могут быть платными.'),presets,url,model,auth,label,actions,
 el('small','Кнопки ключа сразу меняют системное хранилище. Отмена настроек их не затрагивает. При смене адреса ключ нужно сохранить отдельно.'),
 el('small','Lite выбирает методику и собирает таблицы на компьютере. Модель получает один готовый запрос без доступа к инструментам.'),limits,control(a,'role','Стиль ответа и инструкции','area'));
 box.append(form);manage('check')
}
export function directoryAI(box,d){
 const layout=el('div','','toolLayout'),list=el('div','','toolList'),editor=el('div','','aiForm'),q=el('input'),bar=el('div','','pair');
 q.placeholder='Найти по названию или назначению';
 let active=catalog(d)[0].id;
 function draw(){
 list.replaceChildren();const folders=new Map();
 for(const m of catalog(d)){
 if(![m.title,m.folder,m.hint,m.id].join(' ').toLowerCase().includes(q.value.toLowerCase()))continue;
 let parent=list,path='';
 for(const part of m.folder.split('/').map(x=>x.trim()).filter(Boolean)){
 path+='/'+part;
 if(!folders.has(path)){
 const f=el('details');f.open=true;f.append(el('summary',part));parent.append(f);folders.set(path,f)
 }
 parent=folders.get(path)
 }
 const b=button((m.disabled?'○ ':'')+m.title,()=>edit(m.id));b.classList.toggle('on',active===m.id);parent.append(b)
 }
 }
 function edit(id){
 active=id;draw();
 const m=structuredClone(catalog(d).find(t=>t.id===id));
 const toggle=control(m,'disabled','Отключить инструмент','checkbox');
 editor.replaceChildren(el('small',m.id),toggle,control(m,'folder','Группа / подгруппа'),control(m,'title','Название'),control(m,'hint','Когда применять','area'),control(m,'algorithm','Алгоритм ответа','area'));
 editor.oninput=()=>{d.overrides[id]=m;draw()};
 if(Object.hasOwn(d.overrides,id))editor.append(button(methods.some(t=>t.id===id)?'Вернуть исходный текст':'Удалить инструмент',()=>{delete d.overrides[id];edit(methods.some(t=>t.id===id)?id:methods[0].id)}))
 }
 q.oninput=draw;
 bar.append(q,button('＋ Инструмент',()=>{
 const id='lite_'+crypto.randomUUID().replaceAll('-','');
 d.overrides[id]={id,title:'Новая методика',folder:'Мои инструменты',hint:'',algorithm:''};q.value='';edit(id)
 }));
 const builtIn=el('details');builtIn.append(el('summary','Встроенные инструменты → Таблицы карты (get_chart)'),el('p','Запускается локально перед каждым вопросом. Передаёт положения тел, дома, аспекты, рецепции, стихии и кресты. Для двойных карт включает внешний круг. Кнопка «Таблицы» в чате показывает результат до отправки.'));box.append(builtIn);
 box.append(el('small','Путь через / создаёт вложенные группы. Алгоритм передаётся модели как инструкция. Исполняемый код не запускается.'),bar,layout);
 layout.append(list,editor);edit(active)
}
