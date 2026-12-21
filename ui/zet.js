const clean=s=>s.trim().replace(/\s+/g,' ').toLowerCase().replaceAll('ё','е');
const pad=n=>String(n).padStart(2,'0');
function check(ok,msg){if(!ok)throw Error(msg)}
function coordinate(value,latitude){
 const m=/^(\d{1,3})\s*([nsew])\s*(\d{1,2}(?:[.,]\d+)?)(?:[:' ](\d{1,2}(?:[.,]\d+)?))?$/i.exec(value);
 const reason=latitude?'Проверьте широту':'Проверьте долготу';
 check(m&&(latitude?/^[ns]$/i:/^[ew]$/i).test(m[2]),reason);
 const min=Number(m[3].replace(',','.')),sec=Number((m[4]||'0').replace(',','.'));
 const deg=Number(m[1])+min/60+sec/3600;
 check(min<60&&sec<60&&(latitude?deg<90:deg<=180),reason);
 return /[sw]/i.test(m[2])?-deg:deg
}
function correction(s){
 const m=/^([+-]?)(\d{1,2})(?::(\d\d)(?::(\d\d))?|[.,](\d+))?$/.exec(s.replace('−','-'));
 const reason='Проверьте поправку UTC';
 check(m,reason);
 const min=Number(m[3]||0),sec=Number(m[4]||0);
 const total=Number(m[2])*3600+min*60+sec+Math.round(Number('0.'+(m[5]||0))*3600);
 check(min<60&&sec<60&&total<=86400,reason);
 return m[1]==='-'?-total:total
}
function parseLine(line){
 const f=line.split(';').map(s=>s.trim());
 check(f.length>=7,'Недостаточно полей ZET');
 const [name,date,time,shift,place,lat,lon,sex,...extra]=f;
 const d=/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(date);
 const t=/^(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?$/.exec(time);
 check(d,'Проверьте дату');
 check(t&&+t[1]<24&&+t[2]<60&&+(t[3]||0)<60,'Проверьте время');
 const stamp=d[3]+'-'+pad(d[2])+'-'+pad(d[1])+'T'+pad(t[1])+':'+pad(t[2])+':'+pad(t[3]||0);
 const local=Date.parse(stamp+'Z');
 check(Number.isFinite(local)&&new Date(local).toISOString().slice(0,19)===stamp,'Несуществующая дата');
 const offset=correction(shift),utc=local-offset*1000;
 check(utc>=Date.UTC(1800,0,1)&&utc<=Date.UTC(2040,11,31),'Дата вне диапазона эфемерид');
 const zet={sex:sex||'',note:extra.join('; ').replace(/;\s*$/,'').trim()};
 return {name,date:stamp,place,zone:'',lat:coordinate(lat,true),lon:coordinate(lon,false),offset,zet}
}
export function parseZet(bytes){
 let text,encoding='UTF-8';
 if(bytes[0]===255&&bytes[1]===254)encoding='utf-16le';
 else if(bytes[0]===254&&bytes[1]===255)encoding='utf-16be';
 try{text=new TextDecoder(encoding,{fatal:true}).decode(bytes)}
 catch{encoding='windows-1251';text=new TextDecoder(encoding).decode(bytes)}
 check(!text.includes('\0'),'Ожидалась текстовая база ZET (.zbs).');
 const rows=[];
 for(const [i,s] of text.split(/\r\n?|\n/).entries()){
   if(!s.trim())continue;
   const line=i+1;
   try{rows.push({line,input:parseLine(s)})}
   catch(e){rows.push({line,error:e.message})}
 }
 check(rows.length,'В файле нет записей.');
 return {encoding,rows}
}
function identity(x){
 return JSON.stringify([clean(x.name||''),x.date.length===16?x.date+':00':x.date,x.offset,Math.round(x.lat*1e6),Math.round(x.lon*1e6)])
}
function offsetLabel(n){
 const a=Math.abs(n);
 return (n<0?'−':'+')+Math.floor(a/3600)+':'+pad(Math.floor(a/60)%60)+(a%60?':'+pad(a%60):'')
}
export function setupZet(getPrefs,refreshLibrary){
 const $=id=>document.getElementById(id),{invoke}=window.__TAURI__.core;
 const dialog=$('zet'),file=$('zetFile'),group=$('zetGroup'),all=$('zetAll'),apply=$('zetApply');
 const summary=$('zetSummary'),scroll=$('zetScroll'),body=$('zetRows'),pageSize=75;
 let rows=[],page=0,revision=0,busy=false,encoding,counts;
 function reset(){
   revision++;rows=[];page=0;group.replaceChildren();body.replaceChildren();
   apply.disabled=all.disabled=true;apply.textContent='Импортировать';
   scroll.hidden=$('zetPrev').hidden=$('zetNext').hidden=true;
   summary.textContent='Выберите файл для предварительного просмотра.';$('zetPage').textContent=''
 }
 let changed=false;
 $('zetClose').onclick=()=>dialog.close();
 dialog.oncancel=e=>{if(busy)e.preventDefault()};
 dialog.onclose=()=>{file.value='';reset();if(changed)refreshLibrary()};
 function update(){
   const selected=rows.filter(r=>r.selected).length;
   summary.textContent=[encoding,'Всего '+rows.length,'Выбрано '+selected,'Дубликаты '+counts.duplicates,'Ошибки '+counts.errors].join(' · ');
   all.checked=!!selected&&selected===counts.valid;
   all.indeterminate=!!selected&&!all.checked;
   all.disabled=!counts.valid;
   apply.disabled=!selected;
   apply.textContent='Импортировать ('+selected+')'
 }
 function draw(){
   body.replaceChildren();scroll.hidden=false;
   const start=page*pageSize,end=Math.min(start+pageSize,rows.length);
   for(const r of rows.slice(start,end)){
     const tr=body.insertRow(),cell=tr.insertCell(),x=r.input;
     tr.insertCell().textContent=r.line;
     if(r.error){
       tr.className='skipped';
       const error=tr.insertCell();error.colSpan=4;error.textContent=r.error;continue
     }
     if(r.duplicate)tr.className='skipped';
     else{
       const box=document.createElement('input');box.type='checkbox';box.checked=r.selected;
       box.setAttribute('aria-label','Строка '+r.line);
       box.onchange=()=>{r.selected=box.checked;update()};cell.append(box)
     }
     const name=tr.insertCell();name.textContent=x.name||'Без названия';
     if(r.duplicate){const note=document.createElement('small');note.textContent=r.duplicate;name.append(note)}
     tr.insertCell().textContent=x.date.slice(0,10).split('-').reverse().join('.')+' '+x.date.slice(11);
     tr.insertCell().textContent=offsetLabel(x.offset);
     const place=tr.insertCell();place.textContent=x.place;
     const coords=document.createElement('small');coords.textContent=x.lat.toFixed(5)+' · '+x.lon.toFixed(5);place.append(coords)
   }
   $('zetPage').textContent=(start+1)+'–'+end+' из '+rows.length;
   $('zetPrev').hidden=!page;$('zetNext').hidden=end>=rows.length;
   scroll.scrollTop=0;update()
 }
 $('zetPrev').onclick=()=>{page--;draw()};
 $('zetNext').onclick=()=>{page++;draw()};
 all.onchange=()=>{for(const r of rows)if(!r.error&&!r.duplicate)r.selected=all.checked;draw()};
 file.onchange=async()=>{
   reset();const token=revision,source=file.files[0];if(!source)return;
   summary.textContent='Проверка записей…';
   try{
     check(source.size<=16*1024*1024,'Размер базы превышает 16 МБ.');
     const parsed=parseZet(new Uint8Array(await source.arrayBuffer()));
     const [groups,existing]=await Promise.all([invoke('chart_groups'),invoke('my_charts')]);
     if(token!==revision)return;
     rows=parsed.rows;encoding=parsed.encoding;
     const saved=new Set(existing.filter(c=>(c.mode||'natal')==='natal'&&c.input?.date).map(c=>identity(c.input)));
     const seen=new Set();counts={duplicates:0,errors:0,valid:0};
     for(const r of rows){
       if(r.error){counts.errors++;continue}
       const id=identity(r.input);
       if(saved.has(id))r.duplicate='Уже в «Моих картах»';
       else if(seen.has(id))r.duplicate='Повтор в файле';
       if(r.duplicate)counts.duplicates++;
       else{r.selected=true;counts.valid++;seen.add(id)}
     }
     const dest='ZET · '+(source.name.replace(/\.zbs$/i,'').trim()||'Импорт');
     group.add(new Option(dest,dest));group.add(new Option('Без группы',''));
     for(const path of groups.paths)if(path!==dest)group.add(new Option(path.split('/').join(' › '),path));
     draw()
   }catch(e){if(token===revision)summary.textContent=e.message||String(e)}
 };
 // Use the zone only for later calculations. The birth offset and coordinates stay as recorded.
 async function enrich(input,cache){
   const city=input.place.split(',')[0].trim();
   if(!city)return;
   const name=clean(city);
   if(!cache.has(name))cache.set(name,await invoke('places',{q:city,edits:getPrefs().cities}));
   let best=0.1;
   for(const record of cache.get(name)){
     const [title,,,zone,lat,lon]=record.split('|');
     if(!zone||clean(title)!==name)continue;
     const dist=Math.hypot(input.lat-Number(lat),input.lon-Number(lon));
     if(dist<best){best=dist;input.zone=zone}
   }
 }
 apply.onclick=async()=>{
   if(busy)return;
   const selected=rows.filter(r=>r.selected),dest=group.value;
   if(!selected.length)return;
   busy=true;dialog.inert=true;apply.disabled=true;
   let added=0,problem='';
   try{
     const groups=await invoke('chart_groups'),cache=new Map();
     if(dest&&!groups.paths.includes(dest))groups.paths.push(dest);
     for(const {input} of selected){
       try{
         summary.textContent='Запись карт · '+(added+1)+' из '+selected.length;
         await enrich(input,cache);
         const data=JSON.stringify({version:2,mode:'natal',input:{...input,system:getPrefs().system},second:null});
         const source=await invoke('save_chart',{source:null,data});
         if(dest)groups.cards[source.name]=dest;
         added++
       }catch(e){problem=' Запись остановлена. '+String(e);break}
     }
     if(added&&dest){
       try{await invoke('save_groups',{data:groups})}
       catch(e){problem+=' Карты сохранены без группы. '+String(e)}
     }
   }catch(e){problem=' '+String(e)}
   finally{
     changed ||= added>0;busy=false;dialog.inert=false;
     reset();file.value='';
     summary.textContent='Добавлено в «Мои карты» · '+added+' из '+selected.length+'.'+problem;
     $('zetClose').focus()
   }
 }
 return ()=>{changed=false;reset();file.value='';dialog.showModal()};
}
