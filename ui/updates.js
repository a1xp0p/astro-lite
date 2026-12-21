const $=id=>document.getElementById(id);
const {invoke}=window.__TAURI__.core;
export async function checkUpdates(){
 const release=await invoke('latest_release').catch(()=>null);
 if(!release)return;
 const [version,name]=release,box=$('updateNotice'),go=$('downloadUpdate'),later=$('later');
 $('updateTitle').textContent='Доступна Astro Lite '+version;
 $('updateInfo').textContent=name?name+' · перед обновлением сохраните изменения.':'На GitHub опубликован новый релиз.';
 go.textContent=!name?'Открыть GitHub':name.endsWith('.msi')?'Скачать и запустить установщик':'Скачать обновление';
 box.hidden=false;
 later.onclick=()=>box.hidden=true;
 go.onclick=async()=>{
   go.disabled=true;later.disabled=true;
   $('updateInfo').textContent='Проверка релиза и загрузка…';
   try{
     $('updateInfo').textContent=await invoke('get_update',{version});
     go.hidden=true
   }catch(e){$('updateInfo').textContent=String(e);go.disabled=false}
   finally{later.disabled=false;later.textContent='Закрыть'}
 }
}
