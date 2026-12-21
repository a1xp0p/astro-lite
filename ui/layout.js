const main=document.getElementById('workspace');
const key='astro.panelSizes';
const clamp=(v,min,max)=>Math.max(min,Math.min(v,max));
let sizes={};
try{sizes=JSON.parse(localStorage.getItem(key))||{}}catch{}
function persist(){try{localStorage.setItem(key,JSON.stringify(sizes))}catch{}}
if(!sizes.wideRight){
 if(Number.isFinite(sizes.right))sizes.right*=1.1;
 sizes.wideRight=true;persist()
}
function splitter(id){
 const bar=document.createElement('div');
 bar.className='splitter';bar.tabIndex=0;
 bar.setAttribute('role','separator');bar.setAttribute('aria-controls',id);
 bar.setAttribute('aria-label',id==='left'?'Левая панель':'Правая панель');
 bar.title='Перетащите для изменения размера. Двойной щелчок — исходный размер';
 let drag;
 const coordinate=e=>bar.axis==='bottom'?e.clientY:e.clientX;
 const change=delta=>{
   sizes[bar.axis]=clamp(bar.value+delta*(id==='left'?1:-1),bar.min,bar.max);
   layout()
 };
 bar.onpointerdown=e=>{
   if(e.button!==0)return;
   bar.setPointerCapture(e.pointerId);
   drag={at:coordinate(e),id:e.pointerId};
   main.classList.add('sizing')
 };
 bar.onpointermove=e=>{
   if(drag?.id!==e.pointerId)return;
   const at=coordinate(e);change(at-drag.at);drag.at=at
 };
 bar.onlostpointercapture=()=>{drag=null;main.classList.remove('sizing');persist()};
 bar.ondblclick=()=>{delete sizes[bar.axis];layout();persist()};
 bar.onkeydown=e=>{
   const keys=bar.axis==='bottom'?['ArrowUp','ArrowDown']:['ArrowLeft','ArrowRight'];
   if(!keys.includes(e.key))return;
   e.preventDefault();change(e.key===keys[0]?-10:10);persist()
 };
 main.append(bar);return bar
}
const left=splitter('left'),right=splitter('right');
function position(bar,axis,value,min,max,offset){
 Object.assign(bar,{axis,value,min,max});
 const below=axis==='bottom';
 bar.setAttribute('aria-orientation',below?'horizontal':'vertical');
 for(const [key,n] of Object.entries({now:value,min,max}))bar.setAttribute('aria-value'+key,Math.round(n));
 bar.style.cssText=below?'left:'+offset+'px;right:0;bottom:'+value+'px;':'top:0;bottom:0;'+axis+':'+value+'px'
}
export function layout(){
 const w=main.clientWidth,h=main.clientHeight;
 if(!w)return;
 const collapsed=document.getElementById('left').hidden;
 left.hidden=collapsed;
 const small=w<=880,compact=w<=1020;
 const space=w-300;
 const minLeft=compact?230:256,minRight=265;
 const l=clamp(sizes.left??(compact?248:clamp(w*.23,266,324)),minLeft,space-(small?0:minRight));
 const r=clamp(sizes.right??(compact?326:clamp(w*.3146,363,472)),minRight,space-l);
 const bottom=clamp(sizes.bottom??Math.min(innerHeight*.48,400),215,h-200);
 main.style.gridTemplateColumns=(collapsed?'':l+'px ')+'minmax(0,1fr)'+(small?'':' '+(collapsed?r+l:r)+'px');
 main.style.gridTemplateRows='minmax(0,1fr)'+(small?' '+bottom+'px':'');
 position(left,'left',l,minLeft,space-(small?0:r));
 right.hidden=collapsed&&!small;
 if(small)position(right,'bottom',bottom,215,h-200,collapsed?0:l);
 else position(right,'right',r,minRight,space-l)
}
function fold(hidden){
 document.getElementById('left').hidden=hidden;
 document.getElementById('expand').hidden=!hidden;
 layout()
}
document.getElementById('collapse').onclick=()=>fold(true);
for(const id of ['expand','new','library'])document.getElementById(id).addEventListener('click',()=>fold(false));
new ResizeObserver(layout).observe(main);
layout()
