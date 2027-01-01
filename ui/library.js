import {folders} from './groups.js';
const {invoke}=window.__TAURI__.core;
const node=(tag,text='')=>{const e=document.createElement(tag);e.textContent=text;return e};
const norm=s=>s.toLowerCase().replaceAll('ё','е');
const stamp=t=>t.slice(0,10).split('-').reverse().join('.')+' · '+t.slice(11);
export function unpack(line){
 const [name,d,tz,lat,lon,place]=line.split('|');
 const date=d.slice(0,4)+'-'+d.slice(4,6)+'-'+d.slice(6,8)+'T'+d.slice(8,10)+':'+d.slice(10,12)+(d.slice(12)==='00'?'':':'+d.slice(12));
 return {version:2,mode:'natal',input:{name,date,place,lat:+lat,lon:+lon,offset:Math.round(+tz),zone:''}};
}
export async function library({destination,modes,choose,openRecord,showDialog,openZet,onDeleted}){
 let bank=false;
 const wrap=node('section'),search=node('input'),status=node('small','Загрузка…'),list=node('div'),footer=node('div');
 const next=node('button','Далее →'),prev=node('button','← Назад');
 wrap.className='library';search.type='search';search.placeholder='Имя, город или дата';search.setAttribute('aria-label','Поиск карт');
 status.setAttribute('role','status');list.className='records';footer.className='pager';footer.append(prev,status,next);
 const selected=new Set(['natal']);
 const side=node('div'),pane=node('div'),filters=node('div');
 side.className='folderSide';pane.className='libraryPane';filters.className='filters';filters.hidden=bank;
 {
   for(const [id,title] of Object.entries(modes)){
     const label=node('label'),check=node('input');check.type='checkbox';check.checked=selected.has(id);
     check.onchange=()=>{if(check.checked)selected.add(id);else selected.delete(id);page=0;render()};
     label.append(check,title);filters.append(label)
   }
   pane.append(filters)
 }
 pane.append(search,list,footer);
 const column=node('div'),importButton=node('button','Импорт из Zet');
 importButton.id='importZet';importButton.title='Импорт из Zet';importButton.onclick=openZet;
 column.className='libraryFolders';column.append(side,importButton);wrap.append(column,pane);
 showDialog('Мои карты'+' · '+destination,wrap);
 const dialog=wrap.closest('dialog');search.focus();
 let seq=0,page=0,timer;
 let tree;
 try{
   tree=await folders(side,status,isBank=>{
     if(bank!==isBank)search.value='';
     bank=isBank;filters.hidden=bank;page=0;clearTimeout(timer);render()
   })
 }catch(e){side.textContent=String(e)}
 const local=invoke('my_charts').then(files=>{
   const entries=[];
   for(const f of files){
     if(!f.input?.date||![1,2].includes(f.version)||!Object.hasOwn(modes,f.mode||'natal')){
       entries.push({error:f.error||'Неизвестный формат',key:''});continue
     }
     const mode=f.mode||'natal';
     if(mode!=='natal'&&!f.second?.date)continue;
     const key=norm([modes[mode],f.title,f.input.name,f.input.place,stamp(f.input.date),f.second?.name,f.second?.place,f.second?stamp(f.second.date):''].join(' '));
     entries.push({file:f,key,mode})
   }
   return entries
 }).catch(e=>{status.textContent=String(e);return []});
 function confirmRemoval(file,mode){
   const byId=id=>document.getElementById(id);
   const modal=byId('deleteDialog'),cancel=byId('cancelDelete'),remove=byId('confirmDelete'),error=byId('deleteError');
   const describe=x=>[x.name,stamp(x.date),x.place].filter(Boolean).join(' · ');
   byId('deleteDetails').textContent=[modes[mode],file.title,describe(file.input),
     mode==='synastry'?describe(file.second):mode==='natal'?'':stamp(file.second.date)].filter(Boolean).join('\n');
   error.textContent='';
   cancel.onclick=()=>modal.close();
   modal.oncancel=e=>{if(cancel.disabled)e.preventDefault()};
   remove.onclick=async()=>{
     cancel.disabled=remove.disabled=true;
     try{
       const entries=await local,scroll=list.scrollTop;
       await invoke('delete_chart',{source:file.source});
       const index=entries.findIndex(entry=>entry.file===file);
       if(index>=0)entries.splice(index,1);
       tree?.forget(file.source.name);onDeleted(file.source.name);
       modal.close();
       await render();
       list.scrollTop=scroll;
     }catch(e){error.textContent=String(e)}
     finally{cancel.disabled=remove.disabled=false}
   };
   modal.showModal()
 }
 async function render(){
   const token=++seq,q=search.value.trim(),start=page*60;
   try{
     let items,total;
     if(bank){
       const data=await invoke('databank',{q,start});items=data.items.map(line=>({file:unpack(line)}));total=data.total
     }else{
       const words=norm(q).split(/\s+/);
       const filtered=(await local).filter(r=>selected.has(r.mode)&&(!tree||tree.matches(r.file))&&words.every(w=>r.key.includes(w)));
       if(token!==seq)return;
       if(start&&start>=filtered.length){page--;return render()}
       items=filtered.slice(start,start+60);total=filtered.length
     }
     if(token!==seq||!wrap.isConnected)return;
     list.replaceChildren();list.scrollTop=0;prev.disabled=!page;next.disabled=start+items.length>=total;
     status.textContent=total?(start+1)+'–'+(start+items.length)+' из '+total.toLocaleString('ru-RU'):'0 записей';
     if(!total)list.append(node('p',!bank&&!selected.size?'Отметьте хотя бы один тип карты.':q?'Ничего не найдено. Измените запрос.':'В выбранных типах нет карт.'));
     for(const {file,error} of items){
       if(error){list.append(node('small','Ошибка чтения · '+error));continue}
       const mode=file.mode||'natal',group=bank?list:node('div');
       const people=mode==='synastry'?[file.input,file.second]:[file.input];
       for(const [i,x] of people.entries()){
         const b=node('button'),title=node('strong',file.title||x.name||'Без названия');
         b.append(title,node('small',[file.title?x.name:'',stamp(x.date),x.place].filter(Boolean).join(' · ')));
         if(x.zet?.note)b.append(node('small',x.zet.note));
         if(!bank)b.append(node('span',modes[mode]+(mode==='solar'?' · '+file.year+' · '+file.second.place:'')+(people.length===2?' '+(i+1):'')));
         const early=Number(x.date.slice(0,4))<1800;
         if(early)b.append(node('small','До 1800 г. · только сведения'));
         b.onclick=()=>{
           if(early){status.textContent='Эфемериды с 1800 г.';b.lastChild.textContent='Широта '+x.lat+' · долгота '+x.lon+' · UTC '+(x.offset/3600).toFixed(2);return}
           dialog.close();choose(x,file)
         };
         group.append(b)
       }
       if(mode!=='natal'){
         const restore=node('button','Открыть карту целиком'+(mode==='synastry'?'':' · '+stamp(file.second.date)));
         restore.className='openSaved';
         restore.onclick=()=>{dialog.close();openRecord(file)};
         group.append(restore)
       }
       if(!bank){
         const row=node('div'),remove=node('button','Удалить');
         row.className='savedRow';remove.className='deleteChart';
         remove.setAttribute('aria-label','Удалить карту · '+(file.title||file.input.name||stamp(file.input.date)));
         remove.onclick=()=>confirmRemoval(file,mode);
         const actions=node('div');actions.className='recordActions';
         if(tree){
           tree.draggable(group,file);
           const move=node('button','Перенести');
           move.onclick=()=>tree.move(file);actions.append(move);
           const path=tree.path(file);
           if(path){const folder=node('small',path);folder.className='recordPath';group.prepend(folder)}
         }
         actions.append(remove);row.append(group,actions);list.append(row)
       }
     }
   }catch(e){if(token===seq)status.textContent=String(e)}
 }
 search.oninput=()=>{seq++;page=0;clearTimeout(timer);timer=setTimeout(render,100)};
 next.onclick=()=>{page++;render()};prev.onclick=()=>{page--;render()};
 await render()
}
