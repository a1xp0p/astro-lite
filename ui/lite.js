import './layout.js';
import {aspectView,motionGraph} from './motion.js';
import {setupUpdates} from './updates.js';
import {setupLife,editingLife} from './profile.js';
const $=id=>document.getElementById(id),{invoke}=window.__TAURI__.core;
import {names,signs,aspects} from './descriptions.js';
import {dignity} from './dignities.js';
import {chartDescription} from './chart-descriptions.js';
import {showChains} from './chains.js';
import {prefs,readPrefs,setupSettings,editingSettings} from './settings.js';
const aspectIcon={0:'☌',60:'⚹',90:'□',120:'△',180:'☍'};
import {paint,degrees,roman,glyphs,axisLabel} from './wheel.js';
import {setChat,clearChat,editingChat} from './assistant.js';
const sideTabs=[...document.querySelectorAll('#rightTabs [role=tab]')];
function showPanel(selected){
 for(const b of sideTabs){
   const active=b===selected;
   b.setAttribute('aria-selected',String(active));b.tabIndex=active?0:-1;
   $(b.getAttribute('aria-controls')).hidden=!active
 }
 const thread=$('thread');
 if(selected===$('chatTab')&&thread.dataset.scrollPending){
   thread.scrollTop=thread.scrollHeight;delete thread.dataset.scrollPending
 }
}
sideTabs.forEach((b,i)=>{
 b.onclick=()=>showPanel(b);
 b.onkeydown=e=>{
   if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
   e.preventDefault();
   const target=sideTabs[e.key==='Home'?0:e.key==='End'?sideTabs.length-1:(i+(e.key==='ArrowRight'?1:-1)+sideTabs.length)%sideTabs.length];
   showPanel(target);target.focus()
 }
});
const tabs=[...document.querySelectorAll('#dataPanel nav button')];
const wheel=$('wheel');
let zone='',rawMap,result,record,tab=0,seq=0,lookup=0;
let zoom=1,tx=0,ty=0,drag,transitRun;
function message(s,error=false){$('message').textContent=String(s);$('message').classList.toggle('error',error)}
function element(tag,text){const e=document.createElement(tag);e.textContent=text;return e}
function showDialog(title,...els){$('modalTitle').textContent=title;$('content').replaceChildren(...els);$('dialog').showModal()}
$('close').onclick=()=>$('dialog').close();
function format(d,full=false){
 const z=Math.floor(d/30)%12;
 const sign=full?signs[z]:String.fromCodePoint(0x2648+z)+'︎';
 return degrees(d,tab===0||tab===4)+' '+sign;
}
function stamp(t){return t.slice(0,10).split('-').reverse().join('.')+' · '+t.slice(11)}
function utc(sec){const a=Math.abs(sec);return 'UTC'+(sec<0?'−':'+')+Math.floor(a/3600)+':'+String(Math.floor(a/60)%60).padStart(2,'0')+(a%60?':'+String(a%60).padStart(2,'0'):'')}
function input(){
 const data={name:$('name').value.trim(),date:$('date').value+'T'+$('time').value,place:$('place').value.trim(),zone,
 lat:$('lat').value===''?null:+$('lat').value,lon:$('lon').value===''?null:+$('lon').value,offset:$('offset').value===''?null:Math.round(3600*Number($('offset').value)),system:prefs.system};
 const previous=slot?partner:base;
 if(previous?.zet)data.zet=previous.zet;
 data.rectified=previous?.rectified===true;
 if(previous?.originalDate&&previous.name===data.name&&previous.lat===data.lat&&previous.lon===data.lon&&previous.date.slice(0,16)===data.date.slice(0,16)&&(previous.date.slice(17)||'00')===(data.date.slice(17)||'00'))data.originalDate=previous.originalDate;
 return data
}
let meeting=null,cleanMeeting='null',solarZone='';
function writeMeeting(){
 const site=meeting??base;
 $('solarPlace').value=site.place;
 $('solarLat').value=site.lat;
 $('solarLon').value=site.lon;
 solarZone=site.zone||'';
 const offset=meeting?meeting.offset:solarZone?null:base.offset;
 $('solarOffset').value=offset==null?'':offset/3600;
 $('solarOffset').placeholder=solarZone?'По атласу':'Вручную';
 $('solarRegion').textContent=(meeting?'Выбранное место':'Место рождения')+(solarZone?' · '+solarZone:'');
 $('solarReset').disabled=!meeting
}
function readMeeting(){
 const num=id=>$(id).value===''?null:Number($(id).value);
 const hours=num('solarOffset');
 meeting={place:$('solarPlace').value.trim(),lat:num('solarLat'),lon:num('solarLon'),zone:solarZone,offset:hours==null?null:Math.round(hours*3600)};
 $('solarReset').disabled=false
}
let solarYear=new Date().getFullYear(),cleanYear=solarYear;
const modes={natal:'Натал',transit:'Транзит',synastry:'Синастрия',direction:'Дирекция',solar:'Соляр'};
let mode='natal',slot=0,base,partner,eventTime;
const timed=()=>mode==='transit'||mode==='direction';
// Compare editable fields independently of the last successful calculation.
let cleanBase,cleanPartner,cleanEvent;
let opened={};
function sourceOf(file){
 return file?.source?{source:file.source,title:file.title||'',label:file.title||file.input.name||file.input.place||'Без названия'}:null
}
function showSource(){
 const entry=opened[mode];
 $('chartLabel').hidden=!entry;
 $('chartLabel').textContent=entry?'Мои карты · '+entry.label:''
}
function blockSave(disabled){$('save').disabled=$('saveAs').disabled=disabled}
function fields(x){
 const date=x.date==='T'?'':x.date.length===16?x.date+':00':x.date;
 return JSON.stringify([x.name?.trim(),date,x.place?.trim(),x.lat,x.lon,x.zone||'',x.offset,x.rectified===true])
}
function remember(all=false){
 cleanBase=fields(base);
 if(all||mode==='synastry')cleanPartner=fields(partner);
 if(all||mode==='solar'){cleanYear=solarYear;cleanMeeting=JSON.stringify(meeting)}
 if(all||timed())cleanEvent=fields(eventTime)
}
function chartInput(){
 const input={...base,system:prefs.system};
 const second=timed()?{...input,...eventTime}:mode==='synastry'?{...partner,system:prefs.system}:null;
 return mode==='solar'?{mode,input,year:solarYear,meeting,second:record?.mode==='solar'&&record.year===solarYear?record.second:null}:{mode,input,second}
}
const buttons=[...document.querySelectorAll('#modes [data-mode]')];
function writeBirth(x){
 for(const f of ['name','place','lat','lon'])$(f).value=x[f];
 $('date').value=x.date.slice(0,10);$('time').value=x.date.slice(11);zone=x.zone;
 $('offset').value=x.offset==null?'':x.offset/3600;
 $('offset').placeholder=zone?'По атласу':'Вручную';
 $('region').textContent=zone?'Поправка по атласу · '+zone:'Координаты вручную';
 closeHits()
}
function currentTime(){
 const now=new Date(),offset=-now.getTimezoneOffset()*60;
 return {date:new Date(now.getTime()+offset*1000).toISOString().slice(0,16),offset}
}
function capture(){
 if(!slot)base=input();
 else if(timed())eventTime={date:$('onDate').value+'T'+$('onTime').value,offset:$('onOffset').value===''?null:Math.round(3600*Number($('onOffset').value))};
 else if(mode==='synastry')partner=input()
}
function short(x){return [x.name||x.place,stamp(x.date)].filter(Boolean).join(' · ')}
function syncRectification(){
 const marked=base.rectified===true;
 $('rectified').checked=marked;
 $('rectMode').textContent=marked?'Прогноз':'Ректификация';
 $('rectMode').dataset.life=marked?'forecast':'rect'
}
$('rectified').onchange=()=>{
 base.rectified=$('rectified').checked;
 if(record)record.input.rectified=base.rectified;
 syncRectification()
};
function editor(index){
 syncRectification();
 slot=index;closeHits();showSource();
 const target=slot===1&&timed();
 const solar=slot===1&&mode==='solar';
 $('birth').hidden=$('birth').disabled=target||solar;
 $('solarLocation').hidden=$('solarLocation').disabled=!solar;
 $('target').hidden=$('target').disabled=!target;
 $('switch').hidden=mode==='natal';
 $('highlight').hidden=!['direction','synastry','solar'].includes(mode);
 $('solarInfo').hidden=mode!=='solar';
 if(mode==='solar'&&record?.mode!=='solar')$('solarInfo').textContent='Соляр · '+solarYear;
 $('first').textContent=mode==='synastry'?'Карта 1':'Натал';
 $('second').textContent=mode==='synastry'?'Карта 2':modes[mode];
 $('first').classList.toggle('on',!slot);$('second').classList.toggle('on',!!slot);
 $('context').textContent=slot?(solar?'Натал · ':'Внутри · ')+short(base):mode==='synastry'&&partner.date.length>=16?'Снаружи · '+short(partner):'';
 timeButtons()
 buttons.forEach(b=>{b.classList.toggle('on',b.dataset.mode===mode);b.setAttribute('aria-pressed',String(b.dataset.mode===mode))});
 if(target){
  $('onDate').value=eventTime.date.slice(0,10);$('onTime').value=eventTime.date.slice(11);
  $('onOffset').value=eventTime.offset==null?'':eventTime.offset/3600;
  $('rule').textContent=(mode==='direction'?'Шаг 1° за 365,2425 суток. Дома натала.':'Дома транзита рассчитаны для места рождения. Потяните карту вправо или вверх на час вперёд, влево или вниз — назад.')+' Проверьте сдвиг UTC на выбранную дату.'
 }else if(solar)writeMeeting();else writeBirth(slot?partner:base)
}
function reset(blank=false){
 opened={};meeting=null;mode='natal';solarYear=new Date().getFullYear();eventTime=currentTime();
 base={name:'',date:eventTime.date,place:'Москва',lat:55.752222,lon:37.615556,zone:'USSR06',offset:null,system:prefs.system};
 if(blank)base={...base,date:'',place:'',lat:null,lon:null,zone:''};
 partner={...base,date:'',name:''};clearMap();editor(0);remember(true);message('');
 if(!blank)calculate()
}
function clearMap(){
 clearChat();
 transitRun=drag=null;
 closeObjectMenu();$('aspectControl').hidden=true;seq++;rawMap=result=record=null;syncEvents();wheel.replaceChildren();$('rows').replaceChildren();$('summary').textContent='';$('info').textContent='';blockSave(true);
 tabs.forEach(b=>b.disabled=true);fit()
}
function switchMode(next){
 if(next===mode)return;
 if(!slot&&!$('editor').reportValidity())return;
 capture();mode=next;if(mode==='solar'){solarYear=cleanYear=new Date().getFullYear();delete opened.solar}clearMap();editor(mode==='natal'?0:1);
 if(mode==='synastry'&&partner.date.length<16){message('Введите данные партнёра или выберите сохранённую карту.');return}
 if($('editor').reportValidity())calculate()
}
buttons.forEach(b=>b.onclick=()=>switchMode(b.dataset.mode));
$('first').onclick=()=>{if(mode==='solar'&&slot&&!$('editor').reportValidity())return;capture();editor(0)};
$('second').onclick=()=>{if(!slot&&!$('editor').reportValidity())return;capture();editor(1)};
$('now').onclick=()=>{eventTime=currentTime();editor(1);calculate()};
$('new').onclick=()=>beforeReplace(()=>{reset(true);$('name').focus()});
function changed(){if(mode==='solar')$('solarInfo').textContent='Соляр · '+solarYear;clearChat();transitRun=drag=null;record=null;closeObjectMenu();$('aspectControl').hidden=true;syncEvents();seq++;blockSave(false);message('')}
$('editor').oninput=changed;
$('editor').onsubmit=e=>{e.preventDefault();calculate()};
function closeHits(){lookup++;$('hits').hidden=$('solarHits').hidden=true}
document.addEventListener('click',e=>{if(!e.target.closest('.field'))closeHits()});
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeHits()});
function setupPlace(solar){
 const field=name=>$(solar?'solar'+name[0].toUpperCase()+name.slice(1):name);
 const place=field('place'),lat=field('lat'),lon=field('lon'),offset=field('offset'),region=field('region'),box=field('hits');
 function setZone(value){
   if(solar)solarZone=value;else zone=value;
   offset.placeholder=value?'По атласу':'Вручную'
 }
 function manual(){
   setZone('');region.textContent='Укажите сдвиг UTC вручную.'
 }
 lat.oninput=lon.oninput=manual;
 place.oninput=async()=>{
   manual();lat.value=lon.value='';closeHits();
   if(solar)offset.value='';
   const id=lookup,q=place.value.trim();if(q.length<2)return;
   try{
     const cities=await invoke('places',{q,edits:prefs.cities});if(id!==lookup)return;
     box.replaceChildren();box.hidden=false;
     if(!cities.length)box.append(element('p','Нет совпадений. Введите координаты вручную.'));
     for(const row of cities){
       const [city,country,area,z,y,x]=row.split('|');
       const b=element('button',city);b.type='button';
       b.append(element('small',[area,country].filter(Boolean).join(', ')+' · '+y+', '+x));
       b.onclick=()=>{
         closeHits();setZone(z);place.value=city;lat.value=y;lon.value=x;offset.value='';
         region.textContent=[area,country].filter(Boolean).join(', ');changed();
         if(solar){readMeeting();if(z)calculate();else offset.focus()}
       };
       box.append(b)
     }
   }catch(e){if(id===lookup)message(e,true)}
 }
}
setupPlace(false);setupPlace(true);
$('solarLocation').oninput=readMeeting;
$('solarReset').onclick=()=>{meeting=null;closeHits();writeMeeting();changed();calculate()};
async function calculate(){
 transitRun=drag=null;
 closeHits();
 if(!$('editor').reportValidity())return;
 capture();
 if(mode==='synastry'&&(partner.date.length<16||partner.lat==null||partner.lon==null)){editor(1);message('Проверьте дату, время и координаты партнёра.',true);return}
 if(timed()&&(![16,19].includes(eventTime.date.length)||eventTime.offset==null)){editor(1);message('Укажите дату, время и сдвиг UTC расчёта.',true);return}
 const x=chartInput(),id=++seq;blockSave(true);
 try{
 const m=await compute(x);if(id!==seq)return;
 display(x,m,false)
 }catch(e){if(id===seq){clearMap();message(e,true)}}
}
function compute(x){
 const rules=structuredClone(prefs.rules);
 if(prefs.linkDirections){rules.orbs[3]=rules.orbs[1];rules.common[3]=rules.common[1]}
 if(x.mode==='solar')return invoke('solar',{input:x.input,year:x.year,meeting:x.meeting,rules}).then(([map,target])=>{x.second=target;return map});
 return invoke('calculate',{...x,rules})
}
function display(x,m,keepView){
 const {second}=x;
 x.input.rectified=base.rectified===true;record=x;rawMap=m;closeObjectMenu();
 $('aspectControl').hidden=!m.outer;
 result=aspectView(m,$('aspectFlow').value,x.mode);
 const lines=[(x.mode==='solar'?'① Натал · ':m.outer?'① ':'')+short(x.input)+' · '+utc(m.offset)];
 if(x.mode==='solar'){
   const place=second.place||[second.lat,second.lon].join(', ');
   const label='Соляр '+x.year+' · '+stamp(second.date)+' · '+utc(m.outer.offset)+' · '+place;
   lines.push('② '+label);
   $('solarInfo').textContent=label;
   if(slot&&solarZone)$('solarOffset').placeholder=utc(m.outer.offset)+' · авто'
 }else if(m.outer)lines.push('② '+(timed()?modes[mode]+' · '+stamp(second.date):short(second))+' · '+utc(m.outer.offset));
 if(m.outer?.arc!=null)lines.push('Дуга '+m.outer.arc.toFixed(5)+'°');
 $('summary').textContent=lines.join('\n');
 if(!$('birth').hidden)$('offset').placeholder=zone?utc(slot?m.outer.offset:m.offset)+' · авто':'Вручную';
 setChat(x,m,houseOf,$('summary').textContent);
 paintChart();syncEvents();
 tabs.forEach(b=>b.disabled=false);
 tabs[0].textContent=m.outer?'Планеты ①':'Планеты';tabs[1].textContent=m.outer?'Дома ①':'Дома';
 tabs[3].hidden=!!m.outer||!prefs.rules.receptions;tabs[4].hidden=!m.outer;tabs[5].hidden=!m.outer?.houses;
 tabs[4].textContent='Планеты ②';tabs[5].textContent='Дома ②';
 tabs[6].hidden=!prefs.chartData.chains;
 if(tabs[tab].hidden)tab=0;
 rows();if(!keepView)fit();message('');blockSave(!!transitRun);
}
function timeButtons(){
 const box=$('steps');box.replaceChildren();
 const units=mode==='solar'?['год']:mode==='natal'?['минута','час','день']:timed()?['день','неделя','месяц','год']:[];
 for(const unit of units)for(const d of [-1,1]){
   const b=element('button',(d<0?'− ':'+ ')+unit);if(mode==='solar')b.disabled=solarYear+d<1800||solarYear+d>2040;b.onclick=()=>shift(unit,d);box.append(b)
 }
}
function shifted(value,unit,d){
 const t=new Date(value+'Z');
 if(unit==='месяц'||unit==='год'){
   const day=t.getUTCDate();t.setUTCDate(1);
   t.setUTCMonth(t.getUTCMonth()+d*(unit==='год'?12:1));
   const last=new Date(t);last.setUTCMonth(last.getUTCMonth()+1,0);
   t.setUTCDate(Math.min(day,last.getUTCDate()))
 }else t.setUTCMinutes(t.getUTCMinutes()+d*({минута:1,час:60,день:1440,неделя:10080}[unit]));
 if(t.getUTCFullYear()>9999||t.getUTCFullYear()<1||isNaN(+t))return;
 return t.toISOString().slice(0,value.length)
}
function shift(unit,d){
 if(!$('editor').reportValidity())return;
 if(mode==='solar'){capture();solarYear+=d;clearMap();editor(1);calculate();return}
 if(timed()&&!slot){capture();editor(1)}
 const date=$(timed()?'onDate':'date'),time=$(timed()?'onTime':'time');
 const value=shifted(date.value+'T'+time.value,unit,d);
 if(!value)return;
 date.value=value.slice(0,10);time.value=value.slice(11);changed();calculate()
}
function chartEdited(){
 capture();
 const firstEdited=fields(base)!==cleanBase;
 const secondEdited=mode==='synastry'&&fields(partner)!==cleanPartner;
 const eventEdited=mode==='solar'?solarYear!==cleanYear||JSON.stringify(meeting)!==cleanMeeting:timed()&&fields(eventTime)!==cleanEvent;
 return firstEdited||secondEdited||eventEdited
}
function beforeReplace(proceed){
 if(!chartEdited()){proceed();return}
 const x=chartInput();
 // Allow saving the first natal while the other participant is still blank.
 if(x.mode==='synastry'&&!secondEdited&&partner.date.length<16){
   x.mode='natal';x.second=null
 }
 saveDialog(x,false,proceed)
}
function saveDialog(x,asCopy,proceed){
 const dialog=$('unsaved'),save=$('saveBefore'),discard=$('discardBefore'),cancel=$('cancelBefore');
 const entry=opened[x.mode],update=!!entry&&!asCopy;
 const field=$('copyTitle');
 $('unsavedTitle').textContent=proceed?'Сохранить изменения карты?':asCopy?'Сохранить как':update?'Обновить карту?':'Сохранить карту?';
 $('saveHint').textContent=update?'Обновится запись «'+entry.label+'» в «Моих картах».':asCopy?'Будет создана отдельная карта. Дальнейшие изменения будут сохраняться в ней.':'Карта будет добавлена в «Мои карты» на этом компьютере.';
 discard.hidden=!proceed;
 $('titleField').hidden=!asCopy;
 if(asCopy)field.value=((entry?.label||x.input.name||x.input.place||modes[x.mode]).slice(0,110)+' — копия');
 const describe=p=>[p.name||p.place,p.date.length>=16?stamp(p.date):''].filter(Boolean).join(' · ');
 const summary=[modes[x.mode],describe(x.input)];
 if(x.mode==='solar')summary.push((x.meeting??x.input).place);
 if(x.second)summary.push(x.mode==='synastry'?describe(x.second):x.second.date.replace('T',' '));
 $('unsavedCard').textContent=summary.filter(Boolean).join('\n');
 $('saveProblem').textContent='';
 cancel.onclick=()=>dialog.close();
 discard.onclick=()=>{dialog.close();proceed()};
 dialog.oncancel=e=>{if(save.disabled)e.preventDefault()};
 save.onclick=async()=>{
   const title=asCopy?field.value.trim():entry?.title||'';
   if(asCopy&&!title){$('saveProblem').textContent='Введите название копии.';field.focus();return}
   save.disabled=discard.disabled=cancel.disabled=field.disabled=true;
   let model,saved;
   try{
     if(x.mode===mode&&!$('editor').checkValidity())throw Error('Проверьте заполнение полей карты. Нажмите «Отмена», чтобы вернуться к редактированию.');
     model=await compute(x);
     const data=JSON.stringify({version:2,...x,...(title?{title}:{})});
     const source=await invoke('save_chart',{data,source:update?entry.source:null});
     saved={...x,title,source}
   }catch(e){
     $('saveProblem').textContent='Карта не сохранена. '+(e.message||String(e));return
   }finally{save.disabled=discard.disabled=cancel.disabled=field.disabled=false}
   opened[x.mode]=sourceOf(saved);
   dialog.close();
   if(proceed){proceed(saved);return}
   remember();showSource();display(x,model,true);
   message(update?'Карта обновлена в «Моих картах».':asCopy?'Копия сохранена.':'Карта сохранена в «Мои карты».')
 };
 field.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();save.click()}};
 dialog.showModal();
 if(asCopy){field.focus();field.select()}
}
function saveCurrent(asCopy){
 if(!$('editor').reportValidity())return;
 capture();saveDialog(chartInput(),asCopy)
}
$('save').onclick=()=>saveCurrent(false);
$('saveAs').onclick=()=>saveCurrent(true);
function openRecord(file){
 opened={[file.mode||'natal']:sourceOf(file)};
 mode=file.mode||'natal';base=file.input;
 meeting=mode==='solar'?file.meeting??null:null;
 if(mode==='solar')solarYear=file.year;
 partner=mode==='synastry'?file.second:{...base,date:'',name:'',rectified:false};
 eventTime=timed()?{date:file.second.date,offset:file.second.offset}:currentTime();
 clearMap();editor(mode==='natal'?0:1);remember(true);calculate()
}
import {setupEventView} from './event-view.js';
import {library} from './library.js';
import {setupZet} from './zet.js';
const openZet=setupZet(()=>prefs,browse);
function replaceNative(person,file){
 // A person selected from a composite chart is not the whole saved file.
 // Keep the active composite as the edit target, never its donor chart.
 if(mode==='natal')opened={natal:(file.mode||'natal')==='natal'?sourceOf(file):null};
 else if(!(mode==='synastry'&&slot===1)){
   opened={[mode]:opened[mode],natal:(file.mode||'natal')==='natal'?sourceOf(file):null}
 }
 // In timed modes the second editor holds the event, never a second person.
 if(mode==='synastry'&&slot===1)partner={...person};
 else {base={...person};meeting=null;cleanMeeting='null'}
 clearMap();editor(slot);remember();message('');
 if(mode==='synastry'&&!slot&&(partner.date.length<16||partner.lat==null||partner.lon==null)){
   message('Выберите «Карта 2» и заполните данные партнёра.');return
 }
 calculate()
}
function browse(){
 const destination=mode==='synastry'?'Карта '+(slot+1):timed()||mode==='solar'?modes[mode]+' · замена натала':'Натал';
 library({destination,modes,showDialog,openZet,
   onDeleted:name=>{
     for(const key of Object.keys(opened)){
       if(opened[key]?.source.name===name)delete opened[key]
     }
     showSource()
   },
   choose:(person,file)=>beforeReplace(saved=>{
     if(saved&&saved.source.name===file.source?.name){
       replaceNative(person===file.second?saved.second:saved.input,saved)
     }else replaceNative(person,file)
   }),
   openRecord:file=>beforeReplace(saved=>openRecord(saved&&saved.source.name===file.source?.name?saved:file))})
}
$('library').onclick=browse;
function apply(){
 const bound=(zoom-1)*Math.min(wheel.clientWidth,wheel.clientHeight)/2;
 tx=Math.max(-bound,Math.min(bound,tx));ty=Math.max(-bound,Math.min(bound,ty));
 wheel.style.transform='translate('+tx+'px,'+ty+'px) scale('+zoom+')';$('fit').textContent=Math.round(zoom*100)+'%';
 $('minus').disabled=zoom===1;$('plus').disabled=zoom===5;
}
function fit(){tx=ty=0;zoom=1;apply()}
function scale(k){zoom=Math.min(5,Math.max(1,zoom*k));apply()}
$('fit').onclick=fit;$('minus').onclick=()=>scale(.8);$('plus').onclick=()=>scale(1.25);
$('viewport').onwheel=e=>{e.preventDefault();scale(e.deltaY<0?1.12:1/1.12)};
// Координата относительно начала жеста даёт целое число часов без накопления ошибки.
const pixelsPerHour=16;
function transitDate(start,offset,hours){
 const origin=Date.parse(start+'Z')-offset*1000;
 const min=Math.ceil((Date.UTC(1800,0,1)-origin)/3600000);
 const max=Math.floor((Date.UTC(2040,11,31)-origin)/3600000);
 return shifted(start,'час',Math.max(min,Math.min(max,hours)))
}
// Пока Rust считает, запоминаем только последнее положение мыши.
function seekTransit(date){
 if(transitRun){transitRun.date=date;return}
 if(date===record.second.date)return;
 blockSave(true);
 transitRun={date};
 redrawTransit(transitRun)
}
async function redrawTransit(run){
 if(run!==transitRun)return;
 const x={...record,second:{...record.second,date:run.date}};
 try{
   const m=await compute(x);
   if(run!==transitRun)return;
   eventTime={date:x.second.date,offset:x.second.offset};
   if(slot){
     $('onDate').value=eventTime.date.slice(0,10);
     $('onTime').value=eventTime.date.slice(11)
   }
   display(x,m,true);
   if(run.date!==x.second.date){
     requestAnimationFrame(()=>redrawTransit(run));return
   }
 }catch(e){
   if(run!==transitRun)return;
   message(e,true)
 }
 transitRun=null;blockSave(false)
}
const viewport=$('viewport');
viewport.onpointerdown=e=>{
 if(e.button!==0||drag)return;
 const scrub=mode==='transit'&&record?.mode==='transit'&&(!$('save').disabled||transitRun)&&!e.shiftKey;
 drag={id:e.pointerId,x:e.clientX,y:e.clientY,tx,ty,moved:false,
   start:scrub?(transitRun?.date??record.second.date):null,hours:0};
 viewport.setPointerCapture(e.pointerId)
};
function movePointer(e){
 if(!drag||drag.id!==e.pointerId)return;
 const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
 if(!drag.moved){
   if(Math.hypot(dx,dy)<=4)return;
   drag.moved=true;drag.horizontal=Math.abs(dx)>=Math.abs(dy)
 }
 if(!drag.start){tx=drag.tx+dx;ty=drag.ty+dy;apply();return}
 const hours=Math.trunc((drag.horizontal?dx:-dy)/pixelsPerHour);
 if(hours===drag.hours)return;
 drag.hours=hours;
 if(!slot)editor(1);
 seekTransit(transitDate(drag.start,record.second.offset,hours))
}
viewport.onpointermove=movePointer;
viewport.onpointerup=e=>{
 if(drag?.id!==e.pointerId)return;
 movePointer(e);
 const click=!drag.moved;drag=null;
 if(click){
   const key=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-key]')?.dataset.key;
   if(key)select(key,true)
 }
};
viewport.onpointercancel=viewport.onlostpointercapture=e=>{if(drag?.id===e.pointerId)drag=null};
function svg(parent,tag,attrs,text){
 const e=document.createElementNS('http://www.w3.org/2000/svg',tag);
 for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);
 if(text!=null)e.textContent=text;
 parent.append(e);return e;
}
function houseOf(d,cusps){
 const index=cusps.findIndex((start,j)=>(d-start+360)%360<(cusps[(j+1)%12]-start+360)%360);
 return index<0?1:index+1
}
import {formatSpeed} from './speed.js';
$('telegramNews').onclick=()=>invoke('open_news').catch(e=>message(e,true));
function speedText(i,v,digits){
 return formatSpeed(i,v,prefs.chartData.speedUnit,tab===4&&mode==='direction',digits)
}
function details(i){
 const p=tab===4?result.outer.planets:result.planets;
 const h=tab===5||tab===4&&mode==='synastry'?result.outer.houses:result.houses,a=result.aspects;
 if(tab===3){
 const [x,y]=result.receptions[i];
 return ['⇄',names[x]+' — '+names[y],'','Взаимная рецепция\n'+names[x]+' · '+format(p[x][0],true)+'\n'+names[y]+' · '+format(p[y][0],true)]
 }
 if(tab===1||tab===5)return [roman[i],'Дом '+roman[i],format(h[i]),'Куспид дома '+roman[i]+' · '+format(h[i],true)];
 if(tab===2){
 const [x,y,k,orb,applying,left=0,right=0]=a[i];
 const pair=names[x]+(result.outer?' '+(left?'②':'①')+(left===right?' — ':' → ')+(right?'②':'①')+' ':' — ')+names[y];
 return [aspectIcon[k],pair,orb.toFixed(2)+'°',aspects[k]+' · '+k+'°\n'+pair+'\nОрбис '+orb.toFixed(3)+'° · '+(applying===null?'постоянный':applying?'сходящийся':'расходящийся')]
 }
 const [d,v]=p[i];
 const position=mode==='synastry'||mode==='solar'?'① Дом '+roman[houseOf(d,result.houses)-1]+' · ② Дом '+roman[houseOf(d,result.outer.houses)-1]
    :(tab===4?'Дом натала ':'Дом ')+roman[houseOf(d,h)-1];
 return [glyphs[i],names[i],format(d)+(v<0?' ℞':''),names[i]+' · '+format(d,true)+'\n'+position+'\n'+(v<0?'Ретроградное':'Прямое')+' движение · '+speedText(i,v,4)]
}
function rows(){
 tabs.forEach((b,i)=>b.classList.toggle('on',i===tab));
 const box=$('rows');box.replaceChildren();box.scrollTop=0;
 wheel.querySelector('.active')?.classList.remove('active');
 if(tab===6){showChains(box,result,prefs.rules.visible,$('info'));return}
 $('info').textContent=tab===2?'Справа указан орбис аспекта.':'Выберите объект на карте или строку в списке.';
 const records=[result.planets,result.houses,result.aspects,result.receptions,result.outer?.planets,result.outer?.houses][tab];
 if(!records)return;
 if(!records.length)$('info').textContent=tab===3?'Нет взаимных рецепций.':'Нет аспектов.';
 records.forEach((_,i)=>{
 if((tab===0||tab===4)&&!prefs.rules.visible[i])return;
 const [icon,name,line]=details(i),b=element('button','');
 b.append(element('b',icon),element('span',name),element('small',line));
 if(tab===0||tab===4){
   b.firstChild.className=axisLabel(i)?'planet axisLabel':'planet';
   const [lon,speed]=records[i];
   const status=prefs.chartData.dignities?dignity(i,lon):'';
   if(status||prefs.chartData.speed)b.className='planetData';
   if(status){
     const badge=element('span',status);badge.className='dignity';b.append(badge)
   }
   if(prefs.chartData.speed){
     const v=element('span',speedText(i,speed));
     v.className='planetSpeed';v.title=v.textContent.endsWith('%')?'Процент от средней скорости · '+speed.toFixed(5)+'°/сут.':'Скорость по долготе, градусов в сутки';b.append(v)
   }
 }
 if(tab===1||tab===5)b.firstChild.className='houseNumber';
 b.title='Правая кнопка — описание'+([0,2,4].includes(tab)?' и график':'');
 b.oncontextmenu=e=>objectMenu(e,tab+'-'+i);
 b.dataset.index=i;
 b.onclick=()=>select(tab+'-'+i);box.append(b)
 })
}
function outline(key){
 return wheel.querySelector('[data-key="'+key+'"]')||(key.startsWith('2-')?wheel.querySelector('[data-pairs~="'+key.slice(2)+'"]'):null)
}
function conjunctionText(index){
 const [x,y,,orb,applying,left=0,right=0]=result.aspects[index];
 const pair=names[x]+(result.outer?(left?' ②':' ①'):'')+' ☌ '+names[y]+(result.outer?(right?' ②':' ①'):'');
 return pair+' · '+orb.toFixed(3)+'° · '+(applying===null?'постоянное':applying?'сходящееся':'расходящееся')
}
function select(key,fromWheel=false){
 if(!result)return;
 showPanel($('dataTab'));
 const [k,i]=key.split('-').map(Number);if(k<6&&k!==tab){tab=k;rows()}
 wheel.querySelector('.active')?.classList.remove('active');
 const selected=outline(key);
 selected?.classList.add('active');
 $('rows').querySelector('.on')?.classList.remove('on');
 const blocks=descriptionBlocks(k,i);
 if(fromWheel&&selected?.dataset.pairs){
   const extra=[];
   for(const n of selected.dataset.pairs.split(' ').map(Number)){
     if(n===i)continue;
     const block=descriptionBlocks(2,n)[0];
     extra.push({label:conjunctionText(n),value:block?.value||'Описание не заполнено.'})
   }
   blocks.splice(1,0,...extra)
 }
 if(k<6){
   const row=$('rows').querySelector('[data-index="'+i+'"]');
   row?.classList.add('on')
 }
 const info=$('info');
 info.replaceChildren(element('small','Описание'),element('strong',k<6?details(i)[3]:blocks[0]?.label||''));
 if(!blocks.length)info.append(element('p','Описание не заполнено.'));
 blocks.forEach(({label,value},index)=>{
   if(!index){info.append(element('p',value));return}
   const section=element('details','');
   section.append(element('summary',label),element('p',value));
   section.ontoggle=()=>{
     if(section.open&&section.isConnected)info.scrollTop+=section.getBoundingClientRect().top-info.getBoundingClientRect().top-4
   };
   info.append(section)
 });
 info.scrollTop=0;
 $('rows').querySelector('.on')?.scrollIntoView({block:'nearest'})
}
tabs.forEach((b,i)=>b.onclick=()=>{if(result){tab=i;rows()}});
setupLife(()=>record,houseOf,input=>beforeReplace(()=>openRecord({mode:'natal',input})));
const syncEvents=setupEventView({getRecord:()=>record,compute,short,utc,applyEvent(kind,second,m){
 seq++;transitRun=drag=null;mode=kind;eventTime={date:second.date,offset:second.offset};
 cleanEvent=fields(eventTime);editor(1);display(chartInput(),m,false)
}});
let overlayId=0;
async function paintChart(){
 const id=++overlayId;
 if(!result||!record)return;
 const look=mode==='synastry'&&prefs.synastryAries?{...prefs,origin:'aries'}:prefs;
 paint(wheel,svg,result,look);
 if($('highlight').hidden||!$('transitLight').checked)return;
 try{
   const {lat,lon}=record.mode==='solar'?record.second:record.input;
   const current=await invoke('current_planets',{lat,lon});
   if(id===overlayId&&record)paint(wheel,svg,result,look,current)
 }catch(e){if(id===overlayId)message(e,true)}
}
$('transitLight').onchange=paintChart;
setInterval(()=>{if(!document.hidden&&!$('highlight').hidden&&$('transitLight').checked)paintChart()},60000);
setupSettings(()=>{
 clearMap();
 if($('editor').checkValidity())calculate();else changed()
},restore=>{
 if(editingChat()||editingLife())throw Error('Сначала завершите работу с диалогом ИИ и событиями.');
 if(restore&&chartEdited())throw Error('Сначала сохраните изменения карты или отмените их.');
 if(restore&&[...document.querySelectorAll('.feedbackForm input,.feedbackForm textarea')].some(e=>e.value.trim()))throw Error('В обратной связи остался черновик. Отправьте или очистите его.')
},()=>record&&result?{map:rawMap,mode:record.mode,house:houseOf,summary:$('summary').textContent}:null);
try{await readPrefs();reset()}catch(e){reset();$('region').textContent=String(e)}
setupUpdates((run,notify)=>{
 if(editingSettings())return notify('Сначала запишите изменения в настройках или отмените их.');
 if(editingLife())return notify('Сохраните изменения или завершите расчёт в разделе событий.');
 if(editingChat())return notify('Завершите работу с текущим сообщением ИИ перед перезапуском.');
 if(document.querySelector('.feedbackForm button:disabled'))return notify('Дождитесь отправки сообщения.');
 if([...document.querySelectorAll('.feedbackForm input,.feedbackForm textarea')].some(el=>el.value.trim()))
   return notify('В разделе «Обратная связь» остался черновик. Отправьте или очистите его перед обновлением.');
 beforeReplace(saved=>{
   if(saved){remember();showSource()}
   run()
 })
});

async function practice(){
 try{
  if(editingLife()||editingChat())throw Error('Сначала завершите редактирование событий или диалога.');
  capture();
  const missing=base.date.endsWith('T');
  if(!base.date.slice(0,10)||base.lat==null||base.lon==null)throw Error('Укажите дату и место рождения. При неизвестном времени оставьте его пустым.');
  const x=missing?{mode:'natal',input:{...base,date:base.date+'12:00',system:'whole'}}:chartInput();
  const m=await compute(x);
  const {workbench}=await import('./workbench.js');
  await workbench({x,m,prefs,houseOf,svg,missing,jump:jumpFromGraph,openFile:file=>beforeReplace(()=>openRecord(file))})
 }catch(e){message(e.message||String(e),true)}
}
$('practice').onclick=()=>practice();
wheel.addEventListener('contextmenu',e=>objectMenu(e,e.target.closest('[data-key]')?.dataset.key));


function descriptionBlocks(k,i){
 let source=result;
 if(k===2&&result.outer){
  const [, , , , ,left,right]=result.aspects[i];
  if(left===right){
   const aspects=result.aspects.filter(a=>a[5]===left&&a[6]===left);
   i=aspects.indexOf(result.aspects[i]);
   source={...result,outer:null,aspects}
  }
 }
 return chartDescription(k,i,source,prefs.descriptions,houseOf)
}
function closeObjectMenu(){$('objectMenu').hidden=true}
function objectMenu(e,key){
 e.preventDefault();closeObjectMenu();
 if(!record||!result)return;
 if(!key){practice();return}
 const [kind,index]=key.split('-').map(Number);
 const menu=$('objectMenu'),info=$('objectText'),graph=$('objectGraph');
 const loop=$('objectLoop');
 loop.hidden=![0,4].includes(kind)||index<2||index>9;
 loop.onclick=async()=>{
  closeObjectMenu();
  const {showLoops}=await import('./loops.js');
  showLoops({index,date:(kind===4?record.second:record.input).date,svg,jump:jumpFromGraph,invoke})
 };
 graph.disabled=![0,2,4].includes(kind);
 graph.title=graph.disabled?'Графики доступны для планет и аспектов':'';
 info.onclick=()=>{
  closeObjectMenu();
  const pairs=e.target.closest('[data-pairs]')?.dataset.pairs;
  if(pairs){
    const sections=pairs.split(' ').map(Number).flatMap(n=>{
      const block=descriptionBlocks(2,n)[0];
      const body=element('p',block?.value||'Описание не заполнено.');
      body.className='objectPlain';
      return [element('strong',conjunctionText(n)),body]
    });
    showDialog('Соединения',...sections);return
  }
  const block=descriptionBlocks(kind,index)[0];
  const body=element('p',block?.value||'Описание не заполнено.');
  body.className='objectPlain';
  showDialog(block?.label||'Описание',body)
 };
 graph.onclick=()=>{
  closeObjectMenu();
  motionGraph({record,map:result,kind,index,svg,invoke,prefs,jump:jumpFromGraph}).catch(e=>message(e.message||String(e),true))
 };
 menu.hidden=false;
 menu.style.left=Math.max(4,Math.min(e.clientX,innerWidth-menu.offsetWidth-5))+'px';
 menu.style.top=Math.max(4,Math.min(e.clientY,innerHeight-menu.offsetHeight-5))+'px';
 info.focus({preventScroll:true})
}
document.addEventListener('pointerdown',e=>{if(!e.target.closest('#objectMenu'))closeObjectMenu()},true);
document.addEventListener('focusin',e=>{if(!e.target.closest('#objectMenu'))closeObjectMenu()});
window.addEventListener('resize',closeObjectMenu);
window.addEventListener('blur',closeObjectMenu);
$('objectMenu').onkeydown=e=>{
 if(e.key==='Escape'){e.preventDefault();closeObjectMenu()}
 if(e.key==='ArrowDown'||e.key==='ArrowUp'){
  e.preventDefault();
  const items=[...$('objectMenu').querySelectorAll('button:not([hidden]):enabled')];
  items[(items.indexOf(e.target)+(e.key==='ArrowDown'?1:-1)+items.length)%items.length].focus()
 }
};
$('aspectFlow').onchange=()=>{
 if(!record||!rawMap?.outer)return;
 result=aspectView(rawMap,$('aspectFlow').value,record.mode);
 rows();paintChart()
};


import {dateOf} from './sky.js';
// Compute first so a failed jump cannot replace the chart or its edit state.
async function jumpFromGraph(t,ring,offset,requested,dialog){
 if(editingLife()||editingChat())throw Error('Сначала завершите редактирование событий или диалога.');
 const next=requested==='solar'?(ring?'transit':'natal'):requested;
 const date=dateOf(t+offset/86400);
 const update=x=>{
  const y={...x,date,offset,system:prefs.system};
  if(date!==x.date){delete y.originalDate;y.rectified=false}
  return y
 };
 const input=ring?{...base,system:prefs.system}:update(base);
 let second=null;
 if(next==='synastry')second=ring?update(partner):{...partner,system:prefs.system};
 else if(next==='transit'||next==='direction')second={...input,...(ring?{date,offset}:eventTime)};
 const x={mode:next,input,second};
 const map=await compute(x);
 if(!dialog.open)return;
 dialog.close();
 seq++;transitRun=drag=null;
 if(mode!==next)delete opened[next];
 mode=next;base=input;
 if(next==='synastry')partner=second;
 if(timed())eventTime={date:second.date,offset:second.offset};
 editor(ring);
 display(x,map,true);
 if(requested==='solar'&&ring)message('Транзит на выбранный момент. Дома транзита рассчитаны по месту рождения.');
}
