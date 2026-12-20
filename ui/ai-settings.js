import {methods} from './methods.js';
const {invoke}=window.__TAURI__.core;
export const config={url:'https://api.openai.com/v1/responses',model:'gpt-6.3-astra',auth:true,timeout:990,tokens:16384,depth:4,role:'Отвечай на русском языке простыми словами. Обосновывай выводы положениями карты. Различай расчёт и символическую интерпретацию.'};
export const catalog=d=>methods.map(m=>d.overrides[m.id]??m).concat(Object.values(d.overrides).filter(m=>!methods.some(t=>t.id===m.id)));
export function validateAI(d){
 const a=d.ai;
 for(const [key,min,max] of [['tokens',128,32000],['timeout',5,1200],['depth',0,20]]){
 if(!Number.isInteger(a[key])||a[key]<min||a[key]>max)throw Error('Проверьте диапазоны в настройках ИИ.')
 }
 let url;try{url=new URL(a.url)}catch{throw Error('Проверьте адрес API')}
 if(url.username||url.password||url.search||url.hash||!(url.protocol==='https:'||url.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(url.hostname)))throw Error('Укажите HTTPS без пароля и параметров либо локальный адрес HTTP.');
 for(const m of catalog(d))if(!m.title.trim()||!m.folder.trim()||!m.algorithm.trim())throw Error('Инструменты ИИ — заполните группу, название и алгоритм.')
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
 async function manage(action){
 const address=a.url;
 status.textContent='Проверка…';
 try{
 const found=await invoke('ai_key',{action,url:address,key:action==='save'?key.value.trim():null});
 if(address!==a.url)return;
 status.textContent=found?'Ключ сохранён для этого адреса.':'Для этого адреса ключа нет.';
 key.value=''
 }catch(e){if(address===a.url)status.textContent=String(e)}
 }
 url.lastChild.addEventListener('input',()=>{key.value='';status.textContent=''});
 url.lastChild.onchange=()=>{a.url=a.url.trim();manage('check')};
 model.lastChild.onchange=()=>a.model=a.model.trim();
 const presets=el('div','','pair');
 for(const [name,address] of [['Astra 6.3',config.url],['Chat Completions','https://api.openai.com/v1/chat/completions'],['Ollama','http://127.0.0.1:11434/v1/chat/completions'],['LM Studio','http://127.0.0.1:1234/v1/chat/completions']]){
 presets.append(button(name,()=>{if(address===config.url)model.lastChild.value=a.model=config.model;else if(a.model===config.model)model.lastChild.value=a.model='';url.lastChild.value=a.url=address;auth.firstChild.checked=a.auth=address.startsWith('https://api.openai.com/');key.value='';manage('check')}))
 }
 actions.append(button('Сохранить ключ',()=>manage('save')),button('Удалить ключ',()=>manage('forget')),status);
 const limits=el('div','','pair');
 limits.append(control(a,'tokens','Ответ, токенов (128–32000)','number',128,32000),control(a,'timeout','Ожидание, с (5–1200)','number',5,1200),control(a,'depth','Пар в контексте (0–20)','number',0,20));
 form.append(el('small','Запросы выполняются только при отправке сообщения. Провайдер получает вопрос, недавнюю переписку, расчёт карты и выбранные методики. Имя и место рождения автоматически не передаются. Услуги провайдера могут быть платными.'),presets,url,model,auth,label,actions,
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
