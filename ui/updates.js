const $=id=>document.getElementById(id);
const {invoke}=window.__TAURI__.core;
let checking=null,downloading=false;
let beforeRestart;
export function setupUpdates(guard){
 beforeRestart=guard;
 void invoke('update_started').catch(()=>{});
 void checkUpdates()
}
function requestRelease(){
 if(!checking){
   let timer;
   const deadline=new Promise((_,reject)=>{timer=setTimeout(reject,8000)});
   checking=Promise.race([invoke('latest_release'),deadline]).finally(()=>{
     clearTimeout(timer);checking=null
   })
 }
 return checking
}
export async function checkUpdates(manual=false,fromMenu=false){
 if(downloading)return;
 const button=$('checkUpdates'),status=$(fromMenu?'checkMessage':'updateStatus');
 if(fromMenu)$('checkDialog').showModal();
 if(manual){button.disabled=true;status.textContent='Проверяем GitHub…'}
 let release;
 try{release=await requestRelease()}
 catch{
   if(manual)status.textContent='GitHub недоступен. Повторите проверку позже.';
   return
 }finally{if(manual)button.disabled=false}
 if(manual)status.textContent=release?'Доступна версия '+release[0]:'Установлена последняя версия.';
 if(!release)return;
 $('checkDialog').close();
 const [version,name]=release,box=$('updateNotice'),go=$('downloadUpdate'),later=$('later');
 if(box.open||downloading)return;
 const portable=name.endsWith('Windows-x64-Portable.zip'),msi=name.endsWith('.msi');
 const title=$('updateTitle'),info=$('updateInfo');
 title.textContent='Доступна Astro Lite '+version+'. '+(name?'Обновить сейчас?':'Открыть страницу релиза?');
 info.textContent=portable?'Программа скачает обновление и перезапустится. Карты и настройки останутся в папке Profiles.':
   msi?'Программа скачает и запустит установщик. Обновление будет установлено в прежнюю папку.':
   name?'Программа скачает архив в папку загрузок. После скачивания установите обновление вручную.':'Для вашей системы нет готового пакета. Откроется GitHub.';
 go.hidden=false;go.disabled=later.disabled=false;go.textContent='Да';later.textContent='Нет';
 later.onclick=()=>box.close();
 box.oncancel=e=>{if(downloading)e.preventDefault()};
 box.showModal();
 go.onclick=()=>{
   if(downloading)return;
   if(portable){
     // The unsaved-chart dialog must be able to take focus before restart.
     box.close();
     beforeRestart(download,msg=>{
       info.textContent=msg;
       if(!box.open)box.showModal()
     })
   }else download()
 };
 async function download(){
   if(!box.open)box.showModal();
   title.textContent='Обновление Astro Lite '+version;
   const areas=portable?[document.querySelector('header'),$('workspace'),$('preferences')]:[];
   for(const area of areas)area.inert=true;
   downloading=true;$('checkUpdates').disabled=true;go.disabled=true;later.disabled=true;
   $('updateInfo').textContent='Проверка релиза и загрузка…';
   try{
     $('updateInfo').textContent=await invoke('get_update',{version});
     go.hidden=true;
     if(portable)return
   }catch(e){title.textContent='Не удалось обновить Astro Lite';info.textContent=String(e);go.textContent='Повторить';go.disabled=false}
   for(const area of areas)area.inert=false;
   downloading=false;$('checkUpdates').disabled=false;later.disabled=false;later.textContent='Закрыть'
 }
}
