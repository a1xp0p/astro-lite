import {kinds,descriptions,validateItem,builtins} from './tool-catalog.js';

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
export function directoryAI(box,catalog,mode){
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
 area.append(guidance,reset,bar,list,node('small','Чтобы сохранить изменения в справочнике, нажмите «Записать и закрыть».'));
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
     tools.append(action('Изменить',()=>edit(m)),action('Удалить',()=>remove(m),'removeAlgorithm'));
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
 function edit(old){
   const dialog=popup(old?'Изменить инструмент':'Новый инструмент'),form=node('form'),fields={};
   const section=node('label','Раздел *'),select=node('select');
   for(const [key,name] of Object.entries(kinds))if(key!=='builtin')select.add(new Option(name,key));
   select.required=true;select.value=mode;section.append(select);form.append(section);
   function field(key,label,type='input',required=true){
     const l=node('label',label+(required?' *':'')),e=fields[key]=node(type);
     e.name=key;e.required=required;e.value=old?.[key]||'';
     if(type==='input')e.type='text';
     l.append(e);form.append(l);return e
   }
   field('title','Название');
   field('hint','Когда применять','textarea').placeholder='Какие вопросы и ситуации разбирает инструмент';
   field('keywords','Ключевые слова и синонимы','input',false).placeholder='Например, работа, карьера, профессия';
   field('algorithm','Инструкция для ИИ','textarea').placeholder='Опишите последовательность действий для ИИ';
   for(const [key,title] of [['always','Применять ко всем вопросам раздела'],['disabled','Отключить инструмент']]){
     const l=node('label','','toggle'),e=fields[key]=node('input');
     e.name=key;e.type='checkbox';e.checked=!!old?.[key];l.append(e,title);form.append(l)
   }
   const error=node('small','','algorithmError'),buttons=node('div','','saveActions');
   error.setAttribute('role','alert');
   buttons.append(action('Отмена',()=>dialog.close()),node('button','Сохранить','primary'));
   form.append(error,buttons);dialog.append(form);
   form.onsubmit=e=>{
     e.preventDefault();
     const m={id:old?.id??crypto.randomUUID()};
     for(const [key,f] of Object.entries(fields))m[key]=f.type==='checkbox'?f.checked:f.value.trim();
     if(!select.value||select.value==='builtin'||!Object.hasOwn(kinds,select.value)){error.textContent='Выберите раздел.';return}
     const dest=catalog[select.value];
     try{validateItem(m,dest.items)}catch(err){error.textContent=err.message;return}
     if(old&&group===dest)Object.assign(old,m);
     else{
       if(old)group.items=group.items.filter(x=>x.id!==m.id);
       dest.items.push(m)
     }
     dialog.close();search.value='';draw();
     if(group!==dest)document.querySelector('#tree [data-kind="'+select.value+'"]').click()
   };
   dialog.showModal();fields.title.focus()
 }
 search.oninput=draw;draw()
}
