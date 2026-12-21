const invoke=(...args)=>window.__TAURI__.core.invoke(...args);
function node(tag,text='',id=''){
 const e=document.createElement(tag);e.textContent=text;if(id)e.id=id;return e
}
export function backupPage(box,guard,validateSettings){
 const save=node('button','Экспорт профиля в ZIP','exportProfile');
 const load=node('button','Импорт профиля из ZIP','importProfile');
 const file=node('input','','profileZip');file.type='file';file.accept='.zip';file.hidden=true;
 const status=node('p','','profileStatus');status.setAttribute('role','status');
 const buttons=node('div');buttons.className='pair';buttons.append(save,load,file);
 const prompt=node('dialog','','profileConfirm');
 prompt.style.overflowWrap=status.style.overflowWrap='anywhere';
 box.append(node('p','В архив входят сохранённые карты и группы, настройки, правки атласа, справочники, методики, диалоги, события, ректификации и прогнозы. API-ключи остаются в системном хранилище.'),
 node('p','Архив не зашифрован. Храните его в безопасном месте. Закройте другие копии программы перед переносом профиля.'),
 buttons,status,prompt,node('small','Экспорт сохраняет ZIP в «Загрузки». Импорт заменяет профиль целиком. До подтверждения вы увидите состав архива. Прежняя папка останется рядом с LiteCharts.'));
 function progress(text){
   prompt.oncancel=e=>e.preventDefault();
   prompt.replaceChildren(node('p',text));
   if(!prompt.open)prompt.showModal()
 }
 function fail(e){prompt.close();status.textContent=e.message||String(e)}
 save.onclick=async()=>{
   try{
     guard(false);
     progress('Сохранение архива…');
     const path=await invoke('export_profile');
     prompt.close();status.textContent='Архив сохранён в '+path
   }catch(e){fail(e)}
 };
 load.onclick=()=>{try{guard(true);file.click()}catch(e){fail(e)}};
 file.oninput=e=>e.stopPropagation();
 file.onchange=async()=>{
   const source=file.files[0];file.value='';if(!source)return;
   let token;
   try{
     guard(true);
     if(!source.size||source.size>128*1024*1024)throw Error('Выберите непустой ZIP до 128 МБ.');
     progress('Проверка архива…');
     const info=await invoke('inspect_profile',new Uint8Array(await source.arrayBuffer()));
     token=info.token;
     if(info.settings)validateSettings(info.settings);
     const cancel=node('button','Отмена','cancelProfile');
     const apply=node('button','Заменить профиль','replaceProfile');apply.className='primary';
     const actions=node('div');actions.className='saveActions';actions.append(cancel,apply);
     prompt.replaceChildren(node('h2','Восстановить профиль?'),node('p',source.name),
       node('p','Карт — '+info.cards+' · диалогов — '+info.chats+' · профилей с событиями и результатами — '+info.natives),
       node('p','Настройки — '+(info.settings?'есть':'нет')+' · группы — '+(info.groups?'есть':'нет')),
       node('p','Текущие данные будут заменены, включая настройки ИИ. Используйте только доверенный архив. Прежний профиль останется в резервной папке.'),actions);
     const confirm=await new Promise(resolve=>{
       prompt.oncancel=e=>{e.preventDefault();resolve(false)};
       cancel.onclick=()=>resolve(false);apply.onclick=()=>resolve(true);cancel.focus()
     });
     progress(confirm?'Восстановление профиля…':'Отмена…');
     const old=await invoke('apply_profile',{token,confirm});
     token=null;
     if(!confirm){prompt.close();status.textContent='Импорт отменён. Профиль не изменён.';return}
     const ok=node('button','Открыть профиль','openProfile');ok.className='primary';
     prompt.replaceChildren(node('h2','Профиль восстановлен'),node('p',old?'Резервная папка — '+old:'Данные готовы к работе.'),ok);
     ok.onclick=()=>location.reload();ok.focus()
   }catch(e){
     if(token)await invoke('apply_profile',{token,confirm:false}).catch(()=>{});
     fail(e)
   }
 }
}
