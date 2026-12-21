const $=id=>document.getElementById(id);
const {invoke}=window.__TAURI__.core;
let checking=null,downloading=false;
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
 $('updateInfo').textContent=name?name+' · перед обновлением сохраните изменения.':'На GitHub опубликован новый релиз.';
 go.textContent=!name?'Открыть GitHub':name.endsWith('.msi')?'Скачать и запустить установщик':'Скачать обновление';
 box.hidden=false;
 later.onclick=()=>box.hidden=true;
 go.onclick=async()=>{
   downloading=true;$('checkUpdates').disabled=true;go.disabled=true;later.disabled=true;
   $('updateInfo').textContent='Проверка релиза и загрузка…';
   try{
     $('updateInfo').textContent=await invoke('get_update',{version});
     go.hidden=true
   }catch(e){$('updateInfo').textContent=String(e);go.disabled=false}
   finally{downloading=false;$('checkUpdates').disabled=false;later.disabled=false;later.textContent='Закрыть'}
 }
}
