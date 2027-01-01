import {defaultSignColors,defaultAspectColors} from './wheel.js';
import {backupPage} from './backup.js';
import {checkUpdates} from './updates.js';
import {names,angles,aspects,titles,sections,descriptions,upgradeDescriptions} from './descriptions.js';
const {invoke}=window.__TAURI__.core;
const $=id=>document.getElementById(id);
function el(tag,text='',cls=''){const e=document.createElement(tag);e.className=cls;e.textContent=text;return e}
function button(label,fn,cls=''){const b=el('button',label,cls);b.type='button';b.onclick=fn;return b}
import {classical} from './dignities.js';
export const systems={placidus:'Плацидус',koch:'Кох',regio:'Региомонтан',equal:'Равнодомная',whole:'Целый знак'};
const [orbDefaults,planetDefaults]=await invoke('orb_defaults');
const oldOrbDefaults=[orbDefaults[0],orbDefaults[1],orbDefaults[1],orbDefaults[3]];
import {loadCatalog,kinds} from './tool-catalog.js';
import {directoryAI} from './tool-editor.js';
import {config,connection,validateAI} from './ai-settings.js';
const defaults={ai:config,tools:loadCatalog(),
 version:4,linkDirections:true,cities:{},system:'placidus',origin:'asc',
 synastryAries:true,chartData:{chains:true,speed:true,speedUnit:'degrees',dignities:true},
 rules:{visible:names.map((_,i)=>i!==11),enabled:names.map((_,i)=>i<10),receptions:true,includeAscInElements:true,common:orbDefaults.map(()=>angles.map(()=>0)),orbs:planetDefaults},
 look:{inner:200,outer:360,planet:30,double:26,degree:14,sign:100,house:15,line:1,signColors:defaultSignColors,aspectColors:defaultAspectColors,colors:['#f7d4d6','#cbe8bc','#fbf7c6','#ddf6fd']},
 descriptions,courseVersion:1
};
export let prefs=structuredClone(defaults);
let draft,section,callback,currentChart,leaveTools;
const sizes=[['inner','Радиус круга аспектов',150,205],['outer','Внешний радиус зодиака',345,360],['planet','Планеты натала',18,38],['double','Планеты двойной карты',16,32],['degree','Градусы планет',10,20],['house','Номера домов',10,20],['sign','Символы знаков',60,120],['line','Толщина линий аспектов',0.5,3]];
function validate(d){
 if(!d||d.version!==4||!Object.hasOwn(systems,d.system)||!['asc','aries'].includes(d.origin))throw Error('Проверьте параметры карты.');
 for(const [key,title,min,max] of sizes){
   const v=d.look[key];
   if(!Number.isFinite(v)||v<min||v>max)throw Error(title+' — укажите значение от '+min+' до '+max+'.')
 }
 for(const [palette,count] of [[d.look.colors,4],[d.look.signColors,4],[d.look.aspectColors,angles.length]]){
   if(!Array.isArray(palette)||palette.length!==count||!palette.every(x=>/^#[0-9a-f]{6}$/i.test(x)))throw Error('Проверьте цвета.')
 }
 for(const row of Object.values(d.cities))checkCity(row);
 if(!Array.isArray(d.rules.common)||d.rules.common.length!==4||!d.rules.common.every(row=>row.length===5&&row.every(v=>Number.isFinite(v)&&v>=0&&v<=15)))throw Error("Проверьте общие орбисы.");
 if(d.rules.orbs.length!==4||!d.rules.orbs.every(m=>m.length===names.length&&m.every(row=>row.length===5&&row.every(v=>Number.isFinite(v)&&v>=0&&v<=15))))throw Error('Укажите орбисы от 0 до 15 градусов.');
 for(const col of [d.rules.visible,d.rules.enabled])if(col.length!==names.length||!col.every(v=>typeof v==='boolean'))throw Error('Проверьте параметры тел.');
 if(!titles.every((group,i)=>group.every((_,j)=>typeof d.descriptions[i][j]==='string')))throw Error('Не удалось прочитать справочники.');
}
// Versions up to 0.8.12 stored 13 bodies. Preserve the existing indices.
function extendBodies(list,initial){
 if(list.length===13)list.push(...structuredClone(initial.slice(13)))
}
export function extendRules(rules){
 for(const key of ['visible','enabled'])extendBodies(rules[key],defaults.rules[key]);
 rules.orbs.forEach((rows,k)=>extendBodies(rows,planetDefaults[k]))
}
export async function readPrefs(){
 const data=await invoke('preferences');
 if(data)prefs=normalizePreferences(data);classical(prefs.rules.traditional)
}
function normalizePreferences(data){
   if(data.version===1){
     data.rules.orbs=data.rules.orbs.map(row=>data.rules.visible.map(()=>[...row]));
     data.cities={};data.version=2
   }
   if(data.version===2){
     data.rules.common=structuredClone(defaults.rules.common);
     data.rules.orbs=data.rules.orbs.map((matrix,k)=>matrix.map(row=>row.map((v,j)=>v===oldOrbDefaults[k][j]?0:v)));
     data.linkDirections=!data.rules.orbs[3].some(row=>row.some(Boolean));
     data.version=3
   }
   if(data.version===3){
     // Previously a completely empty tab meant only the built-in common limits.
     for(const k of [0,2]){
       if(!data.rules.common[k].some(Boolean)&&!data.rules.orbs[k].some(row=>row.some(Boolean)))
         data.rules.orbs[k]=structuredClone(planetDefaults[k]);
     }
     data.version=4
   }
   extendRules(data.rules);
   data.rules.includeAscInElements??=defaults.rules.includeAscInElements;
   extendBodies(data.descriptions[0],descriptions[0]);
   upgradeDescriptions(data);
   data.look.signColors??=[...defaultSignColors];
   data.look.aspectColors??=[...defaultAspectColors];
   data.synastryAries??=true;
   data.chartData={...defaults.chartData,...data.chartData};
   data.ai={...config,...data.ai};data.tools=loadCatalog(data.tools);
   delete data.overrides;
   validate(data);return data
}
function select(object,key,choices){
 const e=el('select');for(const [v,label] of Object.entries(choices))e.add(new Option(label,v));
 e.value=object[key];e.onchange=()=>object[key]=e.value;return e
}
function input(object,key,type,label,min,max){
 const e=el('input');e.type=type;e.setAttribute('aria-label',label);
 if(type==='checkbox')e.checked=object[key];
 else e.value=object[key]??'';
 if(type==='number'){e.min=min;e.max=max;e.step='any';e.required=true}
 e.oninput=()=>object[key]=type==='checkbox'?e.checked:type==='number'?e.valueAsNumber:e.value;
 return e
}
function field(name,control,help){
 const label=el('label',name,'setting');label.append(control);
 if(help)label.append(el('small',help));return label
}
function table(headers,rows){
 const t=el('table'),h=t.createTHead().insertRow(),body=t.createTBody();
 for(const title of headers)h.append(el('th',title));
 for(const row of rows){const tr=body.insertRow();for(const cell of row)tr.insertCell().append(cell)}
 return t
}
function directory(box,index){
 const search=el('input'),grid=el('div','','directory-list'),card=el('div','','card');
 search.type='search';search.placeholder='Поиск по названию или описанию';
 const values=draft.descriptions[index];
 const filters=el('div','','pair'),first=el('select'),second=el('select');
 filters.append(search);
 if([6,7,8].includes(index)){
   const rulers=index===8;
   first.add(new Option(rulers?'Все управители':'Все планеты',''));
   first.setAttribute('aria-label',rulers?'Управитель дома':'Планета');
   (rulers?titles[11]:names.slice(0,10)).forEach((label,i)=>first.add(new Option(label,i)));
   second.add(new Option(index===6?'Все знаки':'Все дома',''));
   second.setAttribute('aria-label',index===6?'Знак':'Дом положения');
   titles[index===6?3:2].forEach((label,i)=>second.add(new Option(label,i)));
   first.onchange=second.onchange=draw;filters.append(first,second)
 }
 function edit(i){
   for(const b of grid.querySelectorAll('button'))b.classList.toggle('on',+b.dataset.id===i);
   const area=el('textarea');area.value=values[i];area.maxLength=12000;area.setAttribute('aria-label','Описание');
   area.oninput=()=>{values[i]=area.value};
   const code=el('small','Код '+String(i+1).padStart(3,'0')+'   ·   '+sections[index]);
   card.replaceChildren(code,el('h3',titles[index][i]),el('label','Описание'),area,button('Восстановить описание',()=>{values[i]=descriptions[index][i];edit(i)}))
 }
 function draw(){
   grid.replaceChildren();card.replaceChildren();
   const q=search.value.toLowerCase().trim();
   titles[index].forEach((name,i)=>{
     if(first.value!==''&&Math.floor(i/12)!==+first.value||second.value!==''&&i%12!==+second.value)return;
     if(!(name+' '+values[i]).toLowerCase().includes(q))return;
     const b=button('',()=>edit(i));b.dataset.id=i;b.append(el('small',String(i+1).padStart(3,'0')),el('span',name));grid.append(b)
   });
   if(grid.firstChild)edit(+grid.firstChild.dataset.id);else grid.append(el('p','Нет совпадений'))
 }
 search.oninput=draw;draw();
 const pair=el('div','','catalog');pair.append(grid,card);box.append(filters,pair)
}
function checkCity(row){
 const [city,country,area,z,lat,lon,...extra]=row.split('|');
 if(!city.trim()||extra.length||!lat?.trim()||!lon?.trim()||!(Math.abs(+lat)<90&&Math.abs(+lon)<=180))
   throw Error('Атлас — проверьте название и координаты. Символ | недопустим.')
}
async function atlas(box){
 const edits=draft.cities,search=el('input'),grid=el('div','','directory-list'),card=el('div','','card');
 const pair=el('div','','catalog atlas'),status=el('small'),pager=el('div','','pager');
 const prev=button('← Назад',()=>{page--;draw()}),next=button('Далее →',()=>{page++;draw()});
 let page=0,seq=0,timer,zones;
 search.type='search';search.placeholder='Начало названия города';
 pair.append(grid,card);pager.append(prev,status,next);
 box.append(search,pager,pair,el('small','Изменения попадут в поиск мест после записи настроек. Сохранённые карты сохраняют прежние координаты.'));
 const now=new Date(),stamp=Number(new Date(+now-now.getTimezoneOffset()*60000).toISOString().slice(0,19).replace(/\D/g,''));
 try{zones=await invoke('zones',{stamp})}catch(e){status.textContent=String(e);return}
 function edit(id,row,b){
   for(const a of grid.querySelectorAll('button'))a.classList.toggle('on',a===b);
   const fields=(edits[id]??row).split('|');
   card.replaceChildren(el('h3','Населённый пункт'));
   const correction=el('small','','correction');
   function updateOffset(){
     const entry=zones[fields[3]];
     if(!entry){correction.textContent=fields[3]?'В 1С нет поправки для этой зоны. Укажите UTC вручную.':'Укажите UTC вручную.';return}
     const [from,seconds]=entry,t=Math.abs(seconds),d=String(from);
     const two=n=>String(n).padStart(2,'0');
     const utc='UTC'+(seconds<0?'−':'+')+two(Math.floor(t/3600))+':'+two(Math.floor(t/60)%60)+(t%60?':'+two(t%60):'');
     correction.textContent='Поправка '+utc+(from?' · с '+d.slice(6,8)+'.'+d.slice(4,6)+'.'+d.slice(0,4):' · постоянная')
   }
   const labels=['Название','Страна','Регион','Часовая зона','Широта','Долгота'];
   const save=()=>{
     const value=fields.join('|');
     if(value===id)delete edits[id];else edits[id]=value;
     b.firstChild.textContent=fields[0];b.lastChild.textContent=[fields[2],fields[1]].filter(Boolean).join(', ');
     try{checkCity(value);warning.textContent=''}catch(e){warning.textContent=e.message}
   };
   labels.forEach((name,i)=>{
     let control;
     if(i===3){
       control=el('select');control.add(new Option('UTC вручную',''));
       for(const z of new Set([...Object.keys(zones),...(fields[i]?[fields[i]]:[])]))control.add(new Option(z,z))
     }else{
       control=el('input');control.type=i>=4?'number':'text';control.step='any';control.maxLength=120
     }
     control.value=fields[i];
     control.oninput=()=>{fields[i]=control.value.replaceAll('|','');if(i<3)control.value=fields[i];if(i===3)updateOffset();save()};
     card.append(field(name,control));if(i===3){updateOffset();card.append(correction)}
   });
   const warning=el('small','','warning');
   card.append(warning,button('Восстановить запись',()=>{delete edits[id];draw()}));
 }
 async function draw(){
   const token=++seq;prev.disabled=next.disabled=true;
   try{
     const [count,rows]=await invoke('atlas_page',{q:search.value,start:page*60,edits});
     if(token!==seq||!pair.isConnected)return;
     grid.replaceChildren();card.replaceChildren();grid.scrollTop=0;
     prev.disabled=page===0;next.disabled=(page+1)*60>=count;
     status.textContent=count?(page*60+1)+'–'+(page*60+rows.length)+' из '+count.toLocaleString('ru'):'Нет совпадений';
     for(const [id,row] of rows){
       const [name,country,region]=row.split('|');
       const b=button('',()=>edit(id,row,b));
       b.append(el('span',name),el('small',[region,country].filter(Boolean).join(', ')));grid.append(b)
     }
     grid.firstChild?.click()
   }catch(e){status.textContent=String(e)}
 }
 search.oninput=()=>{seq++;page=0;clearTimeout(timer);timer=setTimeout(draw,140)};
 draw()
}
function orbs(box,r){
 const bar=el('div','','filters'),panel=el('div');
 const modes=['Натал','Транзиты','Синастрия','Дирекции'];
 function show(k){
   [...bar.children].forEach((b,j)=>b.classList.toggle('on',j===k));
   const link=el('label','','toggle');
   if(k===3){
     const toggle=input(draft,'linkDirections','checkbox','Как у транзитов');
     toggle.addEventListener('change',()=>show(3));
     link.append(toggle,'Использовать орбисы транзитов, как в 1С')
   }
   const idx=k===3&&draft.linkDirections?1:k;
   const hint=k===3?'Для аспекта к натальной планете берётся только орбис дирекционной планеты. Пустая ячейка или ноль включает резервный допуск.':k===1?'Для аспекта к натальной планете берётся только орбис транзитной планеты. Пустая ячейка или ноль включает резервный допуск.':'Для каждого аспекта берётся большее из двух значений тел. Если заполнено только одно, действует оно. Если обе ячейки пусты или равны нулю, действует резервный допуск.';
   function cell(row,j,label,placeholder){
     const e=input(row,j,'number',label+' · '+aspects[angles[j]],0,15);
     e.disabled=k!==idx;e.required=false;e.placeholder=String(placeholder);
     if(!row[j])e.value='';
     e.oninput=()=>{row[j]=e.value===''?0:e.valueAsNumber};
     e.onblur=()=>{if(!row[j])e.value=''};
     return e
   }
   const rows=names.map((name,i)=>[name,...angles.map((_,j)=>cell(r.orbs[idx][i],j,name,r.common[idx][j]||orbDefaults[k][j]))]);
   const restore=button('Восстановить эту вкладку',()=>{
     r.orbs[k]=structuredClone(planetDefaults[k]);r.common[k]=[0,0,0,0,0];show(k)
   });
   restore.disabled=k!==idx;
   panel.replaceChildren(...(k===3?[link]:[]),el('small',hint+' Он показан серым.'),table(['Тело',...angles.map(a=>aspects[a]+' '+a+'°')],rows),restore)
 }
 modes.forEach((m,k)=>bar.append(button(m,()=>show(k))));
 box.append(bar,panel);show(0)
}
function feedback(box){
 const form=el('form','','feedbackForm'),topic=el('input'),body=el('textarea'),reply=el('input'),status=el('small');
 topic.maxLength=90;topic.required=true;body.maxLength=1500;body.required=true;
 reply.type='email';reply.maxLength=254;reply.autocomplete='email';reply.placeholder='Необязательно';
 status.setAttribute('role','status');
 const send=el('button','Отправить','primary');send.type='submit';
 const label=(title,control)=>{const l=el('label',title);l.append(control);return l};
 form.append(label('Ваш адрес для ответа',reply),label('Тема',topic),label('Сообщение',body),
   el('small','В тему добавится версия Astro Lite. Карты, события и переписка не прикладываются.'),send,status);
 form.oninput=()=>{status.textContent=''};
 form.onsubmit=async e=>{
   e.preventDefault();
   if(send.disabled)return;
   if(!topic.value.trim()||!body.value.trim()){status.textContent='Заполните тему и сообщение.';return}
   const data={subject:topic.value.trim(),body:body.value,reply:reply.value.trim()};
   send.disabled=topic.disabled=body.disabled=reply.disabled=true;
   status.textContent='Отправка…';
   try{
     await invoke('feedback',data);
     form.reset();status.textContent='Спасибо! Почтовый сервер принял сообщение.'
   }catch(error){status.textContent=String(error)}
   finally{send.disabled=topic.disabled=body.disabled=reply.disabled=false}
 };
 box.append(form)
}
let profileGuard;
// Existing settings IDs 8–12 are reserved for non-directory pages.
const groups=['Карты','Тела','Орбисы','Внешний вид',...sections.slice(0,4),'Атлас','Настройки ИИ','Инструменты ИИ','Данные карты','Перенос профиля',...sections.slice(4)];
const directoryIndex=id=>id>=13?id-9:id-4;
function toggle(object,key,title){
 const label=el('label','','toggle');label.append(input(object,key,'checkbox',title),title);return label
}
function render(i,kind){
 leaveTools=null;
 section=i;$('defaultPrefs').hidden=i===10||i===12;$('prefError').textContent='';
 const box=$('page');box.replaceChildren();box.scrollTop=0;
 for(const b of $('tree').querySelectorAll('button'))b.classList.toggle('on',b.dataset.id===String(i)&&(i!==10||kind===b.dataset.kind));
 const selected=$('tree').querySelector('button.on');
 if(selected?.closest('details'))selected.closest('details').open=true;
 selected?.scrollIntoView({block:'nearest'});
 box.append(el('small',i===10?'Настройки  /  Инструменты ИИ':i<4||i===11?'Настройки  /  Карты':i>=8&&i<=12?'Настройки':'Настройки  /  Справочники'),el('h2',i===10?kinds[kind]:groups[i]));
 const r=draft.rules,l=draft.look;
 if(i===0){
   const profile=button(r.traditional?'Вернуть предыдущий профиль':'Включить традиционный профиль',()=>{
     if(r.traditional){
       const old=draft.previousSky||defaults;
       draft.system=old.system;
       for(const key of ['visible','enabled'])r[key]=[...old.rules[key]];
       delete draft.previousSky;r.traditional=false
     }else{
       draft.previousSky={system:draft.system,rules:{visible:[...r.visible],enabled:[...r.enabled]}};
       draft.system='whole';r.visible=names.map((_,j)=>j<7);r.enabled=[...r.visible];r.traditional=true
     }
     render(0)
   });
   box.append(profile,el('small','Семь планет, классические управители и целые знаки. Систему домов и дополнительные точки можно изменить ниже и в разделе планет. Возврат восстановит прежний набор и систему домов.'));
   box.append(field('Система домов',select(draft,'system',systems),'Применяется при построении и открытии карт.'),
    field('Начало карты',select(draft,'origin',{asc:'От Асцендента',aries:'От 0° Овна'}),'Выбранная точка располагается слева. Поворот не меняет расчёт долгот и домов.'),
    toggle(draft,'synastryAries','Автоматически строить синастрические карты от 0 градусов Овна'))
 }else if(i===11){
   box.append(toggle(r,'includeAscInElements','Учитывать Asc при построении блока «Стихии и Кресты»'),
     el('small','На двойной карте учитывается Asc натала. Настройка также действует в таблицах и данных для ИИ.'),
     toggle(draft.chartData,'chains','Цепочки по диспозиции'),
     toggle(draft.chartData,'speed','Скорость планет'),
     field('Единицы скорости',select(draft.chartData,'speedUnit',{degrees:'Градус в сутки',percent:'Процент от средней'}),
       '100% — средняя скорость тела по модулю. Минус означает ретроградное движение. Для оси Вертекса всегда показаны градусы в сутки.'),
     toggle(draft.chartData,'dignities','Обитель, экзальтация, изгнание и падение'),
     el('small','Цепочки строятся по обителям. Если у знака два управителя, показаны обе ветви.'))
 }else if(i===1){
   const check=el('label','','toggle');check.append(input(r,'receptions','checkbox','Показывать рецепции'),'Показывать рецепции');
   box.append(check,table(['Небесное тело','Отображать','Аспекты'],names.map((name,j)=>[name,input(r.visible,j,'checkbox','Показывать · '+name),input(r.enabled,j,'checkbox','Аспекты · '+name)])),
   el('small','Видимость символа и участие в аспектах независимы. Взаимные рецепции показаны для видимых планет натала.'))
 }else if(i===2){
   orbs(box,r)
 }else if(i===3){
   for(const [key,title] of [['colors','Цвета фона зодиака'],['signColors','Цвета символов зодиака'],['aspectColors','Цвета линий аспектов']]){
     const swatches=el('div','','swatches');
     swatches.dataset.palette=key;
     const labels=key==='aspectColors'?angles.map(a=>aspects[a]+' '+a+'°'):['Огонь','Земля','Воздух','Вода'];
     labels.forEach((s,j)=>swatches.append(field(s,input(l[key],j,'color',title+' · '+s))));
     box.append(el('h3',title),swatches)
   }
   for(const [key,title,min,max] of sizes){
    if(key==='inner')box.append(el('h3','Круги и линии'));
    if(key==='planet')box.append(el('h3','Размеры шрифтов'));
    const control=input(l,key,'number',title,min,max);control.step=key==='line'?0.1:1;
    box.append(field(title,control,min+' – '+max))
   }
   const license=el('details'),notice=el('pre','Загрузка…');
   notice.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;font:13px/1.5 monospace';
   license.append(el('summary','Astronomicon © 2021 Roberto Corona · SIL Open Font License 1.1'),notice);
   license.ontoggle=async()=>{
     if(!license.open)return;
     try{
       notice.textContent=await invoke('font_license')
     }catch{notice.textContent='Не удалось загрузить OFL-License.txt. Откройте раздел ещё раз.'}
   };
   box.append(el('h3','Лицензия шрифта'),license);
 }else if(i===12)backupPage(box,restore=>{
   if(editingSettings())throw Error('Сначала запишите изменения настроек или отмените их.');
   profileGuard(restore)
 },data=>validateAI(normalizePreferences(data)));
 else if(i===8)atlas(box);
 else if(i===9)connection(box,draft.ai);
 else if(i===10)leaveTools=directoryAI(box,draft.tools,kind,()=>{
   const chart=currentChart?.();
   return chart&&{...chart,descriptions:draft.descriptions}
 });
 else directory(box,directoryIndex(i))
}
function close(){
 $('preferences').hidden=true;$('workspace').hidden=false;
 for(const b of document.querySelectorAll('header button'))b.disabled=false;
 $('settings').classList.remove('on')
}
let prefsTouched=false;
export function editingSettings(){
 return !$('preferences').hidden && (prefsTouched || $('savePrefs').disabled || JSON.stringify(draft)!==JSON.stringify(prefs))
}
export function setupSettings(apply,guard,getChart){
 currentChart=getChart;
 profileGuard=guard;
 $('page').addEventListener('input',()=>{prefsTouched=true});
 callback=apply;
 const tree=$('tree');
 function branch(title){
   const group=el('details');group.open=true;group.append(el('summary',title));tree.append(group);return group
 }
 function entry(parent,id,title=groups[id],kind){
   const go=()=>render(id,kind);
   const b=button(title,()=>leaveTools?leaveTools(go):go());b.dataset.id=id;
   if(kind)b.dataset.kind=kind;
   parent.append(b)
 }
 const cards=branch('Карты');
 entry(cards,0,'Основные');
 for(const id of [11,1,2,3])entry(cards,id);
 const dirs=branch('Справочники');
 sections.forEach((_,i)=>entry(dirs,i<4?i+4:i+9));
 entry(tree,8);entry(tree,9);
 const tools=branch('Инструменты ИИ');
 for(const [kind,title] of Object.entries(kinds))entry(tools,10,title,kind);
 entry(tree,12);
 const feedbackDialog=$('feedbackDialog');
 feedback(feedbackDialog);
 const toggle=$('aboutToggle'),menu=$('aboutMenu');
 function showMenu(open){
   menu.hidden=!open;toggle.setAttribute('aria-expanded',String(open))
 }
 toggle.onclick=()=>showMenu(menu.hidden);
 menu.addEventListener('click',()=>{showMenu(false);toggle.focus()},true);
 document.addEventListener('click',e=>{if(!toggle.parentElement.contains(e.target))showMenu(false)});
 toggle.parentElement.addEventListener('focusout',e=>{if(e.relatedTarget&&!toggle.parentElement.contains(e.relatedTarget))showMenu(false)});
 document.addEventListener('keydown',e=>{
   if(e.key==='Escape'&&!menu.hidden){showMenu(false);toggle.focus()}
 });
 $('aboutTitle').textContent='О программе · '+document.title;
 $('aboutOpen').onclick=()=>$('aboutDialog').showModal();
 $('updateOpen').onclick=()=>checkUpdates(true,true);
 $('feedbackOpen').onclick=()=>feedbackDialog.showModal();
 $('feedbackClose').onclick=()=>feedbackDialog.close();
 const check=button('Проверить обновления',()=>checkUpdates(true));
 check.id='checkUpdates';
 const status=el('small');status.id='updateStatus';status.setAttribute('role','status');
 tree.append(check,status);
 $('settings').onclick=()=>{
   prefsTouched=false;draft=structuredClone(prefs);$('workspace').hidden=true;$('preferences').hidden=false;
   for(const b of document.querySelectorAll('header button'))b.disabled=!b.closest('.aboutGroup')&&b.id!=='telegramNews';
   $('settings').classList.add('on');$('prefError').textContent='';render(0)
 };
 $('cancelPrefs').onclick=close;
 $('defaultPrefs').onclick=()=>{
   const def=structuredClone(defaults);
   if(section===0){draft.system=def.system;draft.origin=def.origin;draft.synastryAries=def.synastryAries}
   if(section===11){
     draft.chartData=def.chartData;
     draft.rules.includeAscInElements=def.rules.includeAscInElements
   }
   if(section===1)Object.assign(draft.rules,{visible:def.rules.visible,enabled:def.rules.enabled,receptions:true});
   if(section===2){draft.linkDirections=true;Object.assign(draft.rules,{orbs:def.rules.orbs,common:def.rules.common})}
   if(section===3)draft.look=def.look;
   if(section===8)draft.cities={};
   if(section===9)draft.ai=def.ai;
   if(section>=13||section>=4&&section<8){
     const i=directoryIndex(section);draft.descriptions[i]=def.descriptions[i]
   }
   render(section);$('prefError').textContent='Раздел восстановлен. Для применения нажмите «Записать и закрыть».'
 };
 $('savePrefs').onclick=async()=>{
   try{
    const missing=Object.keys(kinds).find(key=>!draft.tools[key].description.trim());
    if(missing){render(10,missing);$('page').querySelector('textarea').focus()}
    validateAI(draft);validate(draft);$('savePrefs').disabled=$('cancelPrefs').disabled=true;
    await invoke('save_preferences',{data:draft});prefs=draft;classical(prefs.rules.traditional);close();callback()
   }catch(e){$('prefError').textContent=e.message||String(e)}
   finally{$('savePrefs').disabled=$('cancelPrefs').disabled=false}
 }
}
