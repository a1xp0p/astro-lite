import {chatRounds,chatHistory} from './chat-agent.js';
import {validateCatalog} from './tool-catalog.js';
const {invoke}=window.__TAURI__.core;
export const config={url:'https://api.openai.com/v1/responses',model:'gpt-6.3-astra',auth:true,timeout:1800,tokens:32768,rounds:chatRounds.initial,depth:4,historyDepth:chatHistory.initial,showProcess:true,useTools:true,allowLife:false,role:'Отвечай на русском языке простыми словами. Обосновывай выводы положениями карты. Различай расчёт и символическую интерпретацию.'};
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
export function validateAI(d){
 const a=d.ai;
 if(a.custom){
   const saved=a.custom;
   if(typeof saved.model!=='string'||typeof saved.url!=='string'||typeof saved.auth!=='boolean')throw Error('Проверьте параметры своей модели ИИ.');
   validateAddress(saved.url)
 }
 for(const [key,min,max] of [['tokens',128,131072],['timeout',5,7200],['depth',0,20],['historyDepth',0,chatHistory.max],['rounds',chatRounds.min,chatRounds.max]]){
 if(!Number.isInteger(a[key])||a[key]<min||a[key]>max)throw Error('Проверьте диапазоны в настройках ИИ.')
 }
 validateAddress(a.url);
 validateCatalog(d.tools)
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
   presets.hidden=select.value!=='custom';
   for(const b of presets.children){
     const active=a.url.trim().replace(/\/$/,'')===b.dataset.address;
     b.classList.toggle('on',active);
     b.setAttribute('aria-pressed',String(active))
   }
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
   const b=button(name,()=>{
     if(!b.classList.contains('on'))apply({url:address,model:'',auth:address.startsWith('https:')})
   });
   b.dataset.address=address;presets.append(b)
 }
 sync();
 actions.append(button('Сохранить ключ',()=>manage('save')),button('Удалить ключ',()=>manage('forget')),status);
 const memory=el('div','','pair');
 memory.append(control(a,'historyDepth','Глубина истории диалога (0–'+chatHistory.max+')','number',0,chatHistory.max),
   control(a,'depth','Фрагментов из других диалогов (0–20)','number',0,20));
 const limits=el('div','','pair');
 limits.append(control(a,'tokens','Лимит ответа (128–131072)','number',128,131072),control(a,'timeout','Ожидание, с (5–7200)','number',5,7200),
   control(a,'rounds','Запросов ИИ на вопрос ('+chatRounds.min+'–'+chatRounds.max+')','number',chatRounds.min,chatRounds.max));
 form.append(choice,el('small','Выбор действует для новых диалогов, ректификации и прогноза после записи настроек. В чате модель можно сменить на время диалога. Для DeepSeek нужен отдельный API-ключ.'),el('small','Провайдер получает вопрос, расчёты карты и разрешённую историю. Учитывайте это при смене модели.'),presets,url,model,auth,label,actions,
 el('small','Кнопки ключа сразу меняют системное хранилище. Отмена настроек их не затрагивает. При смене адреса ключ нужно сохранить отдельно.'),
 el('h3','Чат и инструменты'),control(a,'useTools','Разрешить модели вызывать инструменты','checkbox'),
 control(a,'showProcess','Показывать процесс работы и число токенов в правой панели','checkbox'),
 control(a,'allowLife','Разрешить чату читать события и связи из ректификации','checkbox'),
 el('small','Последний запрос отведён для ответа. Лимит вызовов инструментов вдвое больше числа запросов. Каждый запрос к модели может оплачиваться отдельно. В чате время ожидания и выходные токены выделяются на весь вопрос. У модели может быть свой предел. Счётчик включает также входные, если провайдер сообщил расход. Если модель не поддерживает инструменты, отключите вызовы.'),
 limits,el('h3','Память чата'),memory,
 el('small','Глубина задаётся в парах «вопрос — ответ». Последние пары передаются модели при каждом запросе, даже без инструментов. Длинная история сокращается до 60 000 символов. Чем больше история, тем выше расход токенов.'),
 el('small','Поиск по другим диалогам этого натива работает отдельно по запросу модели через инструменты. Ноль отключает соответствующую функцию. Чтобы не передавать переписку, укажите ноль в обоих полях.'),
 control(a,'role','Стиль ответа и инструкции','area'));
 box.append(form);manage('check')
}
