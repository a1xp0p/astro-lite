import {kinds,descriptions,validateItem,builtins} from './tool-catalog.js';
import {symbols,references,chartCodes,resolveSymbols} from './method-symbols.js';
import {encodeMethod,decodeMethod,preview} from './method-md.js';

function node(tag,text='',cls=''){
 const e=document.createElement(tag);e.className=cls;e.textContent=text;return e
}
function action(text,click,cls=''){
 const b=node('button',text,cls);b.type='button';b.onclick=click;return b
}
function popup(title){
 const dialog=node('dialog','','algorithmDialog');
 dialog.setAttribute('aria-label',title);
 dialog.append(node('h2',title));
 dialog.onclose=()=>dialog.remove();
 document.body.append(dialog);
 return dialog
}
function dictionary(insert){
 const panel=node('div','','symbolPanel'),search=node('input'),list=node('div','','symbolList');
 search.type='search';search.placeholder='Поиск по коду или названию';
 search.setAttribute('aria-label',search.placeholder);
 const side=node('select');
 side.setAttribute('aria-label','Карта для обозначений');
 side.add(new Option('Натал · без суффикса',''));
 for(const [code,mode] of Object.entries(chartCodes))side.add(new Option(kinds[mode]+' · *'+code,'*'+code));
 panel.append(node('strong','Обозначения'),search,side,node('small','Без второй звёздочки — натал. Для других карт выберите тип выше. Дирекции используют дома натала.'),list);
 function draw(){
   list.replaceChildren();
   let last;
   for(const s of symbols){
     const code=s.code+side.value;
     if(!(code+' '+s.label).toLowerCase().includes(search.value.trim().toLowerCase()))continue;
     if(last!==s.category)list.append(node('h3',last=s.category));
     const row=insert?action('',()=>insert(code)):node('div');
     row.append(node('b',code),node('span',s.label));list.append(row)
   }
   if(!last)list.append(node('p','Совпадений нет'))
 }
 search.oninput=side.onchange=draw;draw();return panel
}
function markdown(form,area,currentChart){
 const bar=node('div','','pair mdBar'),view=node('div','','mdView'),info=node('small','','mdInfo');
 const label=area.parentElement;
 label.className='mdSource';
 area.placeholder='Например, разберите *У1 и его связь с *У10.';
 function insert(before,after='',sample=''){
   const start=area.selectionStart,end=area.selectionEnd;
   const selected=sample?(area.value.slice(start,end)||sample):'';
   area.focus();
   area.setRangeText(before+selected+after,start,end,'end');
   if(selected)area.setSelectionRange(start+before.length,start+before.length+selected.length);
   update()
 }
 function update(){
   const refs=references(area.value);
   const bad=refs.filter(r=>!r.entry);
   info.textContent=bad.length?'Проверьте обозначения — '+bad.map(r=>r.code).join(', '):
     'Знаков '+area.value.length+' · Обозначений '+refs.length+(panel.hidden?' · Нажмите на код в справочнике для вставки':' · Проверка обновляется автоматически');
   info.classList.toggle('algorithmError',!!bad.length);
   if(!panel.hidden)checkMethod(result,area.value,currentChart?.())
 }
 const toggle=action('Просмотр',()=>{
   const show=view.hidden;
   view.hidden=!show;label.hidden=show;
   toggle.textContent=show?'К тексту':'Просмотр';
   for(const b of bar.children)if(b!==toggle)b.disabled=show;
   if(show)preview(view,area.value);else area.focus()
 });
 view.hidden=true;
 for(const [title,a,b,sample] of [['Заголовок','## ','','Заголовок'],['Жирный','**','**','текст'],['Курсив','_','_','текст'],['Список','- ','','пункт'],['Нумерация','1. ','','шаг']]){
   bar.append(action(title,()=>insert(a,b,sample)))
 }
 bar.append(toggle);
 area.onfocus=()=>label.scrollIntoView({block:'nearest'});
 area.oninvalid=()=>{if(!view.hidden)toggle.click()};
 area.oninput=update;
 area.onkeydown=e=>{
   if((e.ctrlKey||e.metaKey)&&['KeyB','KeyI'].includes(e.code)){
     e.preventDefault();bar.children[e.code==='KeyB'?1:2].click()
   }
 };
 label.before(bar);label.after(view,info);
 const symbols=dictionary(code=>{
   if(!view.hidden)toggle.click();
   const gap=/[\p{L}\d_*]$/u;
   insert((gap.test(area.value[area.selectionStart-1]||'')?' ':'')+code+(gap.test(area.value[area.selectionEnd]||'')?' ':''))
 });
 const panel=node('section','','symbolPanel methodCheck'),result=node('div','','checkResult');
 panel.append(node('strong','Проверка обозначений'),action('К справочнику',()=>{
   panel.hidden=true;symbols.hidden=false;update();area.focus()
 }),result,node('small','Локально, без отправки в ИИ'));
 panel.hidden=true;update();
 const check=action('Проверить',()=>{
   if(!view.hidden)toggle.click();
   symbols.hidden=true;panel.hidden=false;update();
   result.scrollTop=0;area.focus()
 },'checkMethod');
 return {symbols,panel,check}
}
function checkMethod(panel,text,chart){
 const top=panel.scrollTop;
 const open=new Set([...panel.querySelectorAll('details[open]')].map(e=>e.dataset.entry));
 panel.replaceChildren();
 if(!chart){
   panel.append(node('p','Нет рассчитанной карты. Откройте или рассчитайте карту, затем повторите проверку.'))
 }else{
   const rows=resolveSymbols(text,chart.map,chart.house,chart.mode,chart.descriptions);
   panel.append(node('strong','Открытая карта · '+kinds[chart.mode]),node('small',chart.summary));
   if(!rows.length)panel.append(node('p','В инструкции нет обозначений. Вставьте код из справочника, например *У1.'));
   const list=node('dl');
   for(const {code,source,value,readings} of rows){
     const key=node('dt',code);
     key.append(node('small',source));
     const detail=node('dd',value);
     if(/^(нет |неизвестное)/.test(value))detail.classList.add('algorithmError');
     for(const [label,body] of Object.entries(readings)){
       const entry=node('details');
       entry.dataset.entry=code+' '+label;entry.open=open.has(entry.dataset.entry);
       entry.append(node('summary',label),node('p',body));detail.append(entry)
     }
     list.append(key,detail)
   }
   panel.append(list)
 }
 panel.scrollTop=top
}
export function directoryAI(box,catalog,mode,currentChart){
 let leave;
 function showPage(page){
   const previous=[...box.children],scroll=box.scrollTop,focus=document.activeElement;
   box.replaceChildren(page);box.scrollTop=0;
   return ()=>{
     leave=null;box.replaceChildren(...previous);box.scrollTop=scroll;focus?.focus({preventScroll:true})
   }
 }
 const group=catalog[mode],locked=mode==='builtin';
 const guidance=node('label','Когда применять инструменты раздела'),description=node('textarea');
 description.value=group.description;description.required=true;description.rows=2;
 description.oninput=()=>group.description=description.value;
 guidance.append(description);
 const reset=action('Вернуть описание',()=>{description.value=group.description=descriptions[mode]});
 const area=node('div','','tools'),bar=node('div','','pair'),search=node('input'),list=node('div','','algorithmList');
 search.type='search';search.placeholder='Поиск по названию, назначению или тексту';search.setAttribute('aria-label','Поиск инструментов');
 bar.append(search);
 if(!locked)bar.append(action('＋ Инструмент',()=>edit(), 'primary'));
 else area.append(node('small','Состав и действия встроенных инструментов заданы программой. Можно изменить описание раздела.'));
 const actions=node('div','','pair mdActions'),notice=node('small');
 notice.setAttribute('role','status');
 actions.append(action('Справочник обозначений',()=>{
   const page=node('section','','methodDictionary'),back=showPage(page);
   page.append(node('h2','Справочник обозначений'),dictionary(),action('К списку инструментов',back));
   page.querySelector('input').focus()
 }));
 if(!locked)actions.append(action('Импорт MD',()=>{
   const file=node('input');file.type='file';file.accept='.md,text/markdown';
   file.onchange=async()=>{
     const f=file.files[0];if(!f)return;
     try{
       if(!/\.md$/i.test(f.name)||f.size>1024*1024)throw Error('Выберите файл .md до 1 МБ.');
       const text=new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer());
       if(!area.isConnected)return;
       edit(null,decodeMethod(text,f.name,mode));notice.textContent=''
     }catch(e){notice.textContent=e instanceof TypeError?'Сохраните файл в UTF-8.':e.message}
   };
   file.click()
 }));
 actions.append(reset);
 area.append(guidance,actions,notice,bar,list,node('small','Чтобы сохранить изменения в справочнике, нажмите «Записать и закрыть».'));
 box.append(area);
 function draw(){
   list.replaceChildren();
   const q=search.value.trim().toLowerCase().replaceAll('ё','е');
   const shown=(locked?builtins:group.items).filter(m=>[m.title,m.hint,m.keywords,m.algorithm].join(' ').toLowerCase().replaceAll('ё','е').includes(q));
   if(!shown.length)list.append(node('p',q?'Совпадений нет.':'Инструментов пока нет. ИИ может ответить по таблицам карты.','algorithmEmpty'));
   for(const m of shown){
     const card=node('article'),text=node('div'),tools=node('div','','pair');
     text.append(node('strong',m.title),node('p',m.hint));
     if(locked){
       text.append(node('small',m.algorithm),node('small',m.id,'algorithmState'));
       card.append(text);list.append(card);continue
     }
     if(m.keywords)text.append(node('small',m.keywords));
     text.append(node('small',m.disabled?'Отключён':m.always?'Для всех вопросов раздела':'Подбор по вопросу','algorithmState'));
     tools.append(action('Изменить',()=>edit(m)),action('Экспорт MD',async()=>{
       try{
         const markdown=encodeMethod(m,mode);
         if(new Blob([markdown]).size>1024*1024)throw Error('Размер файла превышает 1 МБ.');
         const path=await window.__TAURI__.core.invoke('export_method',{title:m.title,markdown});
         notice.textContent='Сохранено в '+path
       }catch(e){notice.textContent=e.message||String(e)}
       notice.scrollIntoView({block:'nearest'})
     }),action('Удалить',()=>remove(m),'removeAlgorithm'));
     card.append(text,tools);list.append(card)
   }
 }
 function remove(item){
   const dialog=popup('Удалить инструмент?'),bar=node('div','','saveActions');
   const cancel=action('Отмена',()=>dialog.close());
   bar.append(cancel,action('Удалить',()=>{
     group.items=group.items.filter(m=>m.id!==item.id);dialog.close();draw()
   },'removeAlgorithm'));
   dialog.append(node('p','«'+item.title+'» · '+kinds[mode]),bar);
   dialog.showModal();cancel.focus()
 }
 function edit(old,initial=old){
   const page=node('section','','methodEditor'),form=node('form'),fields={};
   const title=old?'Изменить инструмент':initial?'Импорт MD · проверьте инструкцию перед сохранением':'Новый инструмент';
   const back=showPage(page),body=node('div','','methodBody');
   const warning=node('div','','methodWarning');warning.hidden=true;
   page.append(warning,body);body.append(node('h2',title),form);
   const section=node('label','Раздел *'),select=node('select');
   for(const [key,name] of Object.entries(kinds))if(key!=='builtin')select.add(new Option(name,key));
   select.required=true;select.value=initial?.section||mode;section.append(select);form.append(section);
   function field(key,label,type='input',required=true){
     const l=node('label',label+(required?' *':'')),e=fields[key]=node(type);
     e.name=key;e.required=required;e.value=initial?.[key]||'';
     if(type==='input')e.type='text';
     l.append(e);form.append(l);return e
   }
   field('title','Название');
   field('hint','Когда применять','textarea').placeholder='Какие вопросы и ситуации разбирает инструмент';
   field('keywords','Ключевые слова и синонимы','input',false).placeholder='Например, работа, карьера, профессия';
   const {symbols,panel,check}=markdown(form,field('algorithm','Инструкция для ИИ · Markdown','textarea'),currentChart);
   body.append(symbols,panel);
   for(const [key,title] of [['always','Применять ко всем вопросам раздела'],['disabled','Отключить инструмент']]){
     const l=node('label','','toggle'),e=fields[key]=node('input');
     e.name=key;e.type='checkbox';e.checked=!!initial?.[key];l.append(e,title);form.append(l)
   }
   const error=node('small','','algorithmError'),buttons=node('div','','saveActions');
   error.setAttribute('role','alert');
   buttons.append(check,action('Отмена',back),node('button','Сохранить','primary'));
   form.append(error,buttons);
   const snapshot=()=>JSON.stringify([select.value,...new FormData(form)]);
   const original=snapshot();
   leave=next=>{
     if(original===snapshot()&&(!initial||old))return next();
     warning.replaceChildren(node('span','Есть несохранённые изменения инструмента.'),
       action('Остаться',()=>{warning.hidden=true}),
       action('Перейти без сохранения',next,'removeAlgorithm'));
     warning.hidden=false;warning.querySelector('button').focus()
   };
   form.onsubmit=e=>{
     e.preventDefault();
     const m={id:old?.id??crypto.randomUUID()};
     for(const [key,f] of Object.entries(fields))m[key]=f.type==='checkbox'?f.checked:f.value.trim();
     if(!select.value||select.value==='builtin'||!Object.hasOwn(kinds,select.value)){error.textContent='Выберите раздел.';return}
     const dest=catalog[select.value];
     try{validateItem(m,dest.items)}catch(err){
       error.textContent=err.message;error.scrollIntoView({block:'nearest'});return
     }
     if(old&&group===dest)Object.assign(old,m);
     else{
       if(old)group.items=group.items.filter(x=>x.id!==m.id);
       dest.items.push(m)
     }
     back();search.value='';draw();
     if(group!==dest)document.querySelector('#tree [data-kind="'+select.value+'"]').click()
   };
   fields.title.focus()
 }
 search.oninput=draw;draw()
 return next=>leave?leave(next):next()
}
