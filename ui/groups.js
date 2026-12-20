const {invoke}=window.__TAURI__.core;
const node=(tag,text='')=>{const el=document.createElement(tag);el.textContent=text;return el};
const parent=p=>p.slice(0,Math.max(0,p.lastIndexOf('/')));
const inside=(path,root)=>path===root||path.startsWith(root+'/');
const label=p=>p.split('/').join(' › ');
const ALL=null,BANK=false;

export async function folders(side,status,refresh){
 let data=await invoke('chart_groups'),current=ALL;
 const closed=new Set();
 const button=(title,fn)=>{const b=node('button',title);b.onclick=fn;return b};
 const location=file=>data.cards[file.source.name]||'';
 let hover=null,expandTimer;
 const targets=new WeakMap();
 function highlight(target){
   if(target===hover)return;
   clearTimeout(expandTimer);
   hover?.classList.remove('dropTarget');
   hover=target;
   if(!hover)return;
   hover.classList.add('dropTarget');
   const toggle=hover.previousElementSibling;
   if(toggle?.getAttribute('aria-expanded')==='false')expandTimer=setTimeout(()=>toggle.click(),600)
 }
 function draggable(group,file){
   group.className='cardHandle';
   group.title='Перетащите карту в группу слева';
   group.onpointerdown=start=>{
     if(start.button!==0||start.pointerType==='touch'||!start.isPrimary)return;
     const id=start.pointerId,dialog=group.closest('dialog'),tree=side.querySelector('.folderTree');
     let badge,scrollTimer;
     function point(e){
       const target=document.elementFromPoint(e.clientX,e.clientY)?.closest('button');
       return targets.has(target)?target:null
     }
     function cleanup(){
       clearInterval(scrollTimer);
       highlight(null);badge?.remove();
       group.classList.remove('dragging');
       dialog.removeEventListener('pointermove',move);
       dialog.removeEventListener('pointerup',end);
       dialog.removeEventListener('pointercancel',cleanup);
       dialog.removeEventListener('cancel',cancel);
       dialog.removeEventListener('close',cleanup);
       window.removeEventListener('blur',cleanup);
       if(group.hasPointerCapture(id))group.releasePointerCapture(id)
     }
     function cancel(e){if(badge)e.preventDefault();cleanup()}
     function move(e){
       if(e.pointerId!==id)return;
       if(!badge){
         if(Math.hypot(e.clientX-start.clientX,e.clientY-start.clientY)<5)return;
         group.setPointerCapture(id);
         group.classList.add('dragging');
         badge=node('div',file.title||file.input.name||file.input.date);
         badge.className='cardBadge';dialog.append(badge)
       }
       badge.style.left=Math.min(e.clientX+12,innerWidth-badge.offsetWidth)+'px';
       badge.style.top=e.clientY+12+'px';
       clearInterval(scrollTimer);
       const rect=tree.getBoundingClientRect();
       if(e.clientX>=rect.left&&e.clientX<=rect.right&&e.clientY>=rect.top&&e.clientY<=rect.bottom){
         const step=e.clientY<rect.top+22?-10:e.clientY>rect.bottom-22?10:0;
         if(step)scrollTimer=setInterval(()=>{tree.scrollTop+=step;highlight(point(e))},40)
       }
       highlight(point(e))
     }
     function end(e){
       if(e.pointerId!==id)return;
       const target=badge&&point(e);
       cleanup();
       if(target)drop(file,targets.get(target))
     }
     dialog.addEventListener('pointermove',move);
     dialog.addEventListener('pointerup',end);
     dialog.addEventListener('pointercancel',cleanup);
     dialog.addEventListener('cancel',cancel);
     dialog.addEventListener('close',cleanup);
     window.addEventListener('blur',cleanup)
   }
 }
 function assign(draft,file,path){
   const name=file.source.name;
   if(path)draft.cards[name]=path;else delete draft.cards[name]
 }
 async function save(draft,next){
   data=await invoke('save_groups',{data:draft});
   for(let p=next;p;p=parent(p))closed.delete(p);
   select(next)
 }
 async function drop(file,path){
   if(location(file)===path)return;
   const draft=structuredClone(data),library=side.closest('.library');
   assign(draft,file,path);
   library.inert=true;
   try{await save(draft,path)}
   catch(err){status.textContent=String(err)}
   finally{library.inert=false}
 }
 function select(path){
   current=path;draw();refresh(current===BANK)
 }
 function draw(){
   const tree=node('div'),tools=node('div');
   tree.className='folderTree';tools.className='folderTools';
   function branch(path,text){
     const b=button(text,()=>select(path));
     if(typeof path==='string')targets.set(b,path);
     b.setAttribute('aria-pressed',String(path===current));
     return b
   }
   tree.append(branch(ALL,'Все мои карты'),branch('','Без группы'));
   const children=new Map();
   for(const p of data.paths.sort((a,b)=>a.localeCompare(b,'ru'))){
     const key=parent(p);
     if(!children.has(key))children.set(key,[]);
     children.get(key).push(p)
   }
   function nest(key,box){
     for(const p of children.get(key)||[]){
       const line=node('div'),b=branch(p,p.split('/').pop());
       line.className='folderLine';b.title=label(p);
       const sub=node('div');sub.className='subfolders';
       if(children.has(p)){
         const toggle=button('',()=>{if(closed.has(p))closed.delete(p);else closed.add(p);expand()});
         function expand(){
           sub.hidden=closed.has(p);toggle.textContent=sub.hidden?'▸':'▾';
           toggle.setAttribute('aria-expanded',String(!sub.hidden));
           toggle.setAttribute('aria-label',(sub.hidden?'Развернуть ':'Свернуть ')+p)
         }
         expand();line.append(toggle);nest(p,sub)
       }
       line.append(b);box.append(line,sub)
     }
   }
   nest('',tree);
   const bank=branch(BANK,'AstroDatabank');bank.className='bankFolder';bank.title='Встроенная библиотека · только чтение';
   tree.append(bank);
   tools.append(button('＋ Создать группу',()=>edit('create')));
   if(current){
     tools.append(button('Переименовать',()=>edit('rename')));
     const del=button('Удалить группу',()=>edit('delete'));
     del.disabled=children.has(current)||Object.values(data.cards).includes(current);
     if(del.disabled)del.title='Можно удалить только пустую группу';
     tools.append(del)
   }
   side.replaceChildren(tree,tools);
   tree.querySelector('[aria-pressed=true]').scrollIntoView({block:'nearest'})
 }
 function edit(action,file){
   const modal=node('dialog'),title=node('h2'),input=node('input'),pick=node('select'),error=node('p'),actions=node('div');
   const cancel=button('Отмена',()=>modal.close()),ok=node('button');
   actions.className='saveActions';ok.className='primary';cancel.autofocus=action==='delete';
   const moving=action==='move',creating=action==='create',deleting=action==='delete';
   const base=creating?current||'':parent(current||'');
   title.textContent={move:'Переместить карту',create:'Создать группу',rename:'Переименовать группу',delete:'Удалить пустую группу?'}[action];
   ok.textContent={move:'Переместить',create:'Создать',rename:'Сохранить',delete:'Удалить'}[action];
   modal.className='folderDialog';modal.append(title);
   if(moving)modal.append(node('p',file.title||file.input.name||file.input.date));
   if(deleting)modal.append(node('p',label(current)));
   if(creating||moving){
     pick.add(new Option(moving?'Без группы':'Верхний уровень',''));
     for(const path of data.paths)pick.add(new Option(label(path),path));
     pick.value=moving?location(file):base;
     const l=node('label',moving?'Группа назначения':'Родительская группа');l.append(pick);modal.append(l)
   }
   if(!moving&&!deleting){
     input.maxLength=80;input.value=creating?'':current.split('/').pop();
     const l=node('label','Название группы');l.append(input);modal.append(l);
     input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();ok.click()}}
   }
   actions.append(cancel,ok);error.setAttribute('role','alert');modal.append(error,actions);
   modal.onclose=()=>modal.remove();modal.oncancel=e=>{if(ok.disabled)e.preventDefault()};
   ok.onclick=async()=>{
     const draft=structuredClone(data);
     let next=current;
     if(moving){
       assign(draft,file,pick.value);
       next=pick.value
     }else if(deleting){
       draft.paths=draft.paths.filter(p=>p!==current);next=base||ALL
     }else{
       const name=input.value.trim(),prefix=creating?pick.value:base;
       if(!name||name.includes('/')){error.textContent='Укажите название без символа «/».';return}
       next=prefix?prefix+'/'+name:name;
       if([...draft.paths.filter(p=>creating||p!==current),'AstroDatabank','Все мои карты','Без группы'].some(p=>p.toLowerCase()===next.toLowerCase())){
         error.textContent='Такое название уже занято.';return
       }
       if(creating)draft.paths.push(next);
       else{
         const rename=p=>inside(p,current)?next+p.slice(current.length):p;
         draft.paths=draft.paths.map(rename);
         for(const id in draft.cards)draft.cards[id]=rename(draft.cards[id])
       }
     }
     ok.disabled=cancel.disabled=true;
     try{
       await save(draft,next);
       modal.close()
     }catch(e){error.textContent=String(e)}
     finally{ok.disabled=cancel.disabled=false}
   };
   document.body.append(modal);modal.showModal();
   if(input.isConnected)input.select()
 }
 draw();
 return {
   draggable,
   matches:file=>current===ALL||inside(location(file),current),
   path:file=>label(location(file)),
   move:file=>edit('move',file),
   forget:name=>{delete data.cards[name];draw()}
 }
}
