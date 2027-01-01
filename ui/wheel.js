// Натальная карта. Геометрия и оформление модулей Настройки и ОтрисовкаКарты.
const planetInk=['#DAA520','#555','#8B7D3C','#C0506A','#CC3300','#806B40','#555','#008B8B','#2E5090','#7B3F7C','#666','#6B6040','#666','#393544','#126269','#126269'];
export const glyphs=[...'QRSTUVWXYZgqiz','Vx','AVx'];
export const axisLabel=i=>glyphs[i].length>1;
export const defaultSignColors=['#fae5e6','#e2f7da','#fdef2f','#f3fbfb'];
const angles={0:['ASC','#C03030'],3:['IC','#3A7D44'],6:['DSC','#2E7DB5'],9:['MC','#0050FF']};
export const roman='I II III IV V VI VII VIII IX X XI XII'.split(' ');
const styles={0:['#0e0fe5','2,2',''],60:['#8ee02d','4,3','✶'],90:['#d5374c','','□'],120:['#29e332','','△'],180:['#e22ba6','','']};
export const defaultAspectColors=Object.values(styles).map(([color])=>color);
const aspectIndex=Object.keys(styles);
const halo={'paint-order':'stroke',stroke:'#fff','stroke-width':2.5};
const round=x=>Math.round(x*10)/10;
const arc=(a,b)=>(b-a+360)%360;
export function degrees(lon,planet=false){
 // В табличной части 1С градус в знаке хранится с двумя десятичными знаками.
 const d=planet?Math.round((lon%30)*100+1e-8)/100:lon%30;
 return Math.floor(d)+'°'+Math.floor((d%1)*60+1e-8)+"'";
}

// Разрезаем круг в самом широком промежутке и сливаем тесные группы,
// сохраняя центр каждой группы, в том числе при переходе через ноль.
function spread(p,visible){
 const sorted=p.map(([d],i)=>({d,i})).filter(x=>visible[x.i]).sort((a,b)=>a.d-b.d);
 const n=sorted.length,step=8;
 if(!n)return [];
 let start=0,widest=-1;
 sorted.forEach(({d},i)=>{
   const gap=arc(d,sorted[(i+1)%n].d);
   if(gap>widest){widest=gap;start=(i+1)%n}
 });
 const groups=[];
 let lon=sorted[start].d;
 for(let j=0;j<n;j++){
   const k=(start+j)%n;
   if(j)lon+=arc(sorted[(k+n-1)%n].d,sorted[k].d);
   groups.push({first:j,count:1,sum:lon})
 }
 const first=g=>g.sum/g.count-step*(g.count-1)/2;
 const last=g=>first(g)+step*(g.count-1);
 let merged;
 do{
   merged=false;
   for(let j=1;j<groups.length;){
     const a=groups[j-1],b=groups[j];
     if(first(b)-last(a)>=step-.0001){j++;continue}
     a.count+=b.count;a.sum+=b.sum;groups.splice(j,1);merged=true
   }
   const a=groups[0],b=groups.at(-1);
   if(groups.length>1&&first(a)+360-last(b)<step-.0001){
     a.first=b.first-n;a.count+=b.count;a.sum+=b.sum-360*b.count;
     groups.pop();merged=true
   }
 }while(merged);
 for(const g of groups)for(let j=0;j<g.count;j++)
   sorted[(start+g.first+j+n)%n].display=first(g)+step*j;
 return sorted;
}

// Как в ОтрисовкаКарты.ТаблицаСтихийИКрестов: индекс знака от Овна,
// остаток по 4 задаёт стихию, по 3 — крест. На двойной карте берём натал.
export function elementGrid(planets,asc,visible,labels=glyphs,includeAsc=true){
 const cells=Array.from({length:4},()=>[[],[],[]]);
 function add(lon,value){
   const sign=Math.floor(((lon%360)+360)%360/30);
   cells[sign%4][sign%3].push(value);
 }
 planets.slice(0,10).forEach(([d],i)=>{if(!visible||visible[i])add(d,labels[i])});
 if(includeAsc&&Number.isFinite(asc))add(asc,'Asc');
 return cells;
}

function paintElements(wheel,svg,planets,asc,rules,sectors){
 const cells=elementGrid(planets,asc,rules.visible,glyphs,rules.includeAscInElements);
 const units=s=>s==='Asc'?1.7:1;
 const weight=cell=>cell.reduce((n,s)=>n+units(s),0);
 const widths=[0,1,2].map(c=>Math.max(2,...cells.map(row=>weight(row[c]))));
 const total=widths.reduce((a,b)=>a+b);
 const g=svg(wheel,'g',{'aria-label':rules.includeAscInElements===false?'Планеты по стихиям и крестам':'Планеты и Asc по стихиям и крестам'});
 const text=(x,y,s,size,font='Arial,sans-serif')=>svg(g,'text',{
   x:round(x),y,'font-size':round(size),'font-family':font,fill:'#091837'
 },s);
 ['Ог','Зм','Вз','Вд'].forEach((s,i)=>text(15,758+20*i,s,14).dataset.key='7-'+i);
 let left=32;
 ['Крд','Фкс','Мтб'].forEach((title,c)=>{
   const width=120*widths[c]/total;
   cells.forEach((row,r)=>{
     const cell=row[c],n=weight(cell),y=748+20*r;
     svg(g,'rect',{x:round(left),y,width:round(width),height:20,
       stroke:'#cfd3da','stroke-width':.8,fill:n?sectors[r]:'#fff'});
     if(!n)return;
     const step=Math.min(17,(width-4)/n);
     let x=left+(width-step*n)/2;
     for(const symbol of cell){
       const span=step*units(symbol);
       const t=symbol==='Asc'?text(x+span/2,y+10,symbol,step*.8):text(x+span/2,y+10,symbol,step,'Astro');
       t.dataset.key=symbol==='Asc'?'1-0':'0-'+glyphs.indexOf(symbol);
       x+=span;
     }
   });
   text(left+width/2,838,title,Math.min(13,width/2.2)).dataset.key='8-'+c;
   left+=width;
 });
}

// Объединяем по телам и кругам, а не по близости нарисованных значков.
export function conjunctions(aspects,p,outer){
 const sets=[];
 aspects.forEach(([i,j,k,,,left=0,right=outer?1:0],n)=>{
   if(k!==0)return;
   const points=new Map([[left+'-'+i,(left?outer.planets:p)[i][0]],[right+'-'+j,(right?outer.planets:p)[j][0]]]);
   const indices=[n];
   for(let z=sets.length-1;z>=0;z--){
     const part=sets[z];
     if(![...part.points.keys()].some(key=>points.has(key)))continue;
     for(const [key,d] of part.points)points.set(key,d);
     indices.push(...part.indices);sets.splice(z,1)
   }
   sets.push({points,indices})
 });
 return sets.map(({points,indices})=>{
   // Разрез по наибольшему промежутку сохраняет группы на границе Рыб и Овна.
   const ds=[...points.values()].sort((a,b)=>a-b);
   let start=ds[0],gap=start+360-ds.at(-1);
   for(let i=1;i<ds.length;i++)if(ds[i]-ds[i-1]>gap){gap=ds[i]-ds[i-1];start=ds[i]}
   return {start,span:360-gap,indices:indices.sort((a,b)=>a-b)}
 })
}

export function paint(wheel,svg,{planets:p,houses:h,aspects,receptions,outer,asc=h[0]},prefs,current){
 wheel.setAttribute('viewBox',current?'-90 -90 1030 1030':'0 0 850 850');
 const {look,rules}=prefs,{inner,outer:edge,colors:sectors,signColors=defaultSignColors}=look;
 const middle=(inner+edge)/2,start=prefs.origin==='aries'?0:asc;
 wheel.replaceChildren();
 const group=key=>svg(wheel,'g',{'data-key':key});
 function pos(d,r){
   const a=(d-start)*Math.PI/180;
   return [425-r*Math.cos(a),425+r*Math.sin(a)]
 }
 const pair=xy=>xy.map(round).join(',');
 function line(g,[x,y],[u,v],stroke,width,attrs={}){
   svg(g,'line',{x1:round(x),y1:round(y),x2:round(u),y2:round(v),stroke,'stroke-width':width,...attrs})
 }
 function ring(g,[x,y],r,fill,stroke='none',width=0){
   svg(g,'circle',{cx:round(x),cy:round(y),r,fill,stroke,'stroke-width':width})
 }
 function label(g,[x,y],s,size,fill,font='Georgia,serif',attrs={}){
   svg(g,'text',{x:round(x),y:round(y),'font-size':size,fill,'font-family':font,...attrs},s)
 }
 const center=[425,425];
 svg(wheel,'rect',{x:0,y:0,width:850,height:850,fill:'#fff'});
 for(let i=0;i<12;i++){
   const pts=[];
   for(let j=0;j<=8;j++)pts.push(pair(pos(30*i+30*j/8,edge)));
   for(let j=8;j>=0;j--)pts.push(pair(pos(30*i+30*j/8,inner)));
   svg(group('6-'+i),'polygon',{points:pts.join(' '),fill:sectors[i%4]})
 }
 ring(wheel,center,edge,'none','#bbb',1.5);
 ring(wheel,center,inner,'none','#bbb',1);
 for(let i=0;i<12;i++)label(group("6-"+i),pos(30*i+15,middle),String.fromCharCode(65+i),look.sign,signColors[i%4],'Astro',{'font-weight':'bold'});
 ring(wheel,center,inner,'#f9f9f9','#bbb',.8);
 function houseLayer(cusps,second){
 const split=!!outer?.houses;
 const houses=cusps.map((d,i)=>{
   const g=group((second?'5-':'1-')+i),a=pos(d,split?(second?edge:middle):edge+20),b=pos(d,second?middle:inner);
   line(g,a,b,'transparent',10);
   line(g,a,b,angles[i]?'#000':'#010',angles[i]?1.8:.6);
   return g
 });
 if(!split){
   const [x,y]=pos(asc,edge+20),dx=(y-425)*6/(edge+20),dy=(425-x)*6/(edge+20);
   svg(houses[0],'polygon',{points:[pos(asc,edge+34),[x+dx,y+dy],[x-dx,y-dy]].map(pair).join(' '),fill:angles[0][1]});
   ring(houses[9],pos(h[9],edge+26),6,'#fff',angles[9][1],1.8);
 }
 cusps.forEach((d,i)=>{
   const m=angles[i],[x,y]=pos(d+3,split?(second?edge+18:inner-20):edge+(m?40:45)),g=houses[i];
   label(g,[x,y],m?m[0]+(second?'²':''):roman[i],m?look.house-2:look.house,m?m[1]:'#777',undefined,m?{'font-weight':'bold'}:{});
   label(g,[x,y+(m?look.house-1:look.house)],degrees(d),11,m?m[1]:'#999')
 });
 }
 houseLayer(h,false);
 if(outer?.houses)houseLayer(outer.houses,true);
 if(outer)ring(wheel,center,middle,'none','#bbb',1);
 aspects.forEach(([i,j,k,orb,,left=0,right=outer?1:0],n)=>{
   if(k===0)return;
   const g=group('2-'+n),a=pos((left?outer.planets:p)[i][0],inner),b=pos((right?outer.planets:p)[j][0],inner);
   const [fallback,dash,symbol]=styles[k];
   const ink=look.aspectColors?.[aspectIndex.indexOf(String(k))]??fallback;
   const limit=outer?2:8;
   const opacity=round(.25+.65*(1-Math.min(limit,Math.round(orb*100)/100)/limit));
   line(g,a,b,'transparent',10);
   line(g,a,b,ink,look.line,dash?{opacity,'stroke-dasharray':dash}:{opacity});
   if(aspects[n].length>5&&left!==right&&Math.hypot(b[0]-a[0],b[1]-a[1])>42){
     const x=a[0]+.68*(b[0]-a[0]),y=a[1]+.68*(b[1]-a[1]);
     const angle=Math.atan2(b[1]-a[1],b[0]-a[0])*180/Math.PI;
     svg(g,'path',{d:'M -6 -4 L 2 0 L -6 4',transform:'translate('+x+' '+y+') rotate('+angle+')',fill:'none',stroke:ink,'stroke-width':1.7,'stroke-linecap':'round'})
   }
   if(symbol)label(g,[(a[0]+b[0])/2,(a[1]+b[1])/2],symbol,14,ink,'serif',halo);
 });
 receptions.forEach(([i,j],n)=>{
   const g=group('3-'+n),a=pos(p[i][0],inner),b=pos(p[j][0],inner);
   const x=(a[0]+b[0])/2,y=(a[1]+b[1])/2;
   let dx=x-425,dy=y-425,r=Math.hypot(dx,dy);
   if(r<1){dx=a[1]-b[1];dy=b[0]-a[0];const len=Math.hypot(dx,dy);dx/=len;dy/=len;r=1}
   const shift=Math.max(10,Math.min(36,.4*r))/r;
   const tip=[x-dx*shift,y-dy*shift];
   const d='M '+pair(a)+' Q '+pair([2*tip[0]-x,2*tip[1]-y])+' '+pair(b);
   svg(g,'path',{d,fill:'none',stroke:'transparent','stroke-width':10});
   svg(g,'path',{d,fill:'none',stroke:'#7B3F7C','stroke-width':2,opacity:.9});
   label(g,tip,'⇄',13,'#7B3F7C','serif',halo)
 });
 function bodyLabel(g,xy,i,size,ink){
   if(axisLabel(i))label(g,xy,glyphs[i],size*(glyphs[i]==='Vx' ? .57 : .44),ink,'Arial,sans-serif',{'font-weight':'bold'});
   else label(g,xy,glyphs[i],size,ink,'Astro')
 }
 function planetLayer(bodies,second){
 const radius=outer?(second?middle+22:inner+22):inner+32;
 for(const {i,d,display} of spread(bodies,rules.visible)){
   const g=group((second?'4-':'0-')+i),ink=planetInk[i],dot=pos(d,inner),xy=pos(display,radius);
   line(g,dot,pos(display,outer?radius-13:inner+14),ink,.4,{'stroke-dasharray':'2,2',opacity:.5});
   if(second)ring(g,dot,2.5,'#fff',ink,1);else ring(g,dot,2,ink);
   ring(g,xy,18,'transparent');
   bodyLabel(g,xy,i,outer?look.double:look.planet,ink);
   label(g,pos(display,outer?radius+25:radius+32),degrees(d,true),look.degree-(outer?2:0),'#888');
   if(bodies[i][1]<0)label(g,[xy[0]+12,xy[1]+12],'R',look.degree-(outer?2:0),'#CC0000',undefined,{'font-style':'italic'})
 }
 }
 planetLayer(p,false);
 if(outer)planetLayer(outer.planets,true);
 // Обводка идёт по истинным долготам. Клик доступен и при точном совпадении точек.
 for(const {start,span,indices} of conjunctions(aspects,p,outer)){
   const g=svg(wheel,'g',{'data-key':'2-'+indices[0],'data-pairs':indices.join(' '),class:'conjunction'});
   const ink=look.aspectColors?.[0]??styles[0][0],r=7,end=start+span;
   const attrs={fill:ink,'fill-opacity':.10,stroke:ink,'stroke-width':Math.max(1.6,look.line),'pointer-events':'all'};
   if(span<.05){
     const [cx,cy]=pos(start+span/2,inner);
     svg(g,'circle',{cx,cy,r,...attrs})
   }else{
     const hi=inner+r,lo=inner-r,big=span>180?1:0;
     const d=['M',pair(pos(start,hi)),'A',hi,hi,0,big,0,pair(pos(end,hi)),
       'A',r,r,0,0,0,pair(pos(end,lo)),'A',lo,lo,0,big,1,pair(pos(start,lo)),
       'A',r,r,0,0,0,pair(pos(start,hi)),'Z'].join(' ');
     svg(g,'path',{d,...attrs})
   }
 }
 if(current){
   const layer=svg(wheel,'g',{'aria-label':'Текущие транзиты','pointer-events':'none'});
   const radius=edge+108;
   ring(layer,center,edge+78,'none','#a0beb9',1);
   for(const {i,d,display} of spread(current,rules.visible)){
     const ink=planetInk[i];
     line(layer,pos(d,edge+78),pos(display,radius-15),ink,.8);
     bodyLabel(layer,pos(display,radius),i,look.double,ink);
     label(layer,pos(display,radius+24),degrees(d,true),look.degree,'#215951')
   }
 }
 paintElements(wheel,svg,p,asc,rules,sectors);
}
