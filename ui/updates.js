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
export async function checkUpdates(manual=false){
 if(downloading)return;
 const button=$('checkUpdates'),status=$('updateStatus');
 if(manual){button.disabled=true;status.textContent='Проверяем GitHub…'}
 let release;
 try{release=await requestRelease()}
 catch{
   if(manual)status.textContent='GitHub недоступен. Повторите проверку позже.';
   return
 }finally{if(manual)button.disabled=false}
 if(manual)status.textContent=release?'Доступна версия '+release[0]:'Установлена последняя версия.';
 if(!release){$('updateNotice').hidden=true;return}
 const [version,name]=release,box=$('updateNotice'),go=$('downloadUpdate'),later=$('later');
 go.hidden=false;go.disabled=false;later.textContent='Позже';
 $('updateTitle').textContent='Доступна Astro Lite '+version;
 const portable=name.endsWith('Windows-x64-Portable.zip');
 $('updateInfo').textContent=portable?'После загрузки Astro Lite закроется, обновится и снова запустится. Карты и настройки останутся в папке Profiles.':name?name+' · перед обновлением сохраните изменения.':'На GitHub опубликован новый релиз.';
 go.textContent=portable?'Обновить и перезапустить':!name?'Открыть GitHub':name.endsWith('.msi')?'Скачать и запустить установщик':'Скачать обновление';
 box.hidden=false;
 later.onclick=()=>box.hidden=true;
 go.onclick=()=>{
   if(downloading)return;
   if(portable)beforeRestart(download,msg=>{$('updateInfo').textContent=msg});
   else download()
 };
 async function download(){
   const areas=portable?[document.querySelector('header'),$('workspace'),$('preferences')]:[];
   for(const area of areas)area.inert=true;
   downloading=true;$('checkUpdates').disabled=true;go.disabled=true;later.disabled=true;
   $('updateInfo').textContent='Проверка релиза и загрузка…';
   try{
     $('updateInfo').textContent=await invoke('get_update',{version});
     go.hidden=true;
     if(portable)return
   }catch(e){$('updateInfo').textContent=String(e);go.disabled=false}
   for(const area of areas)area.inert=false;
   downloading=false;$('checkUpdates').disabled=false;later.disabled=false;later.textContent='Закрыть'
 }
}
