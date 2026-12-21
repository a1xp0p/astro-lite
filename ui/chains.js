import {names,signs} from './descriptions.js';
import {rulers} from './dignities.js';
import {glyphs,axisLabel} from './wheel.js';
import {graph,layout,reachable} from './chain-layout.js';

const hint='Стрелка ведёт к управителю. Двойной контур — обитель, зелёный фон — цикл. Нажмите символ, чтобы выделить цепочку.';
function svg(parent,tag,attrs,text){
 const node=document.createElementNS('http://www.w3.org/2000/svg',tag);
 for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);
 if(text)node.textContent=text;
 parent.append(node);return node
}
function drawEdge(root,path,both){
 const g=svg(root,'g',{class:'chainEdge'});
 const line=path.map(p=>[p.x,p.y]);
 function trim(i,j,arrow){
   const a=path[i],b=path[j],len=Math.hypot(b.x-a.x,b.y-a.y);
   const dx=(b.x-a.x)/len,dy=(b.y-a.y)/len;
   const point=(d,w=0)=>[a.x+d*dx-w*dy,a.y+d*dy+w*dx];
   line[i]=point(arrow?30:23);
   if(arrow)svg(g,'polygon',{points:[point(22),point(31,4),point(31,-4)].join(' ')})
 }
 trim(0,1,both);trim(path.length-1,path.length-2,true);
 svg(g,'polyline',{points:line.join(' ')});
 return g
}
export function showChains(box,model,visible,info){
 if(!visible.some(Boolean)){info.textContent='Включите отображение небесных тел в настройках.';return}
 info.textContent=hint;
 let reset;
 for(const [side,{planets}] of (model.outer?[model,model.outer]:[model]).entries()){
   const caption=side?'② Внешний круг':'① Внутренний круг';
   if(model.outer){
     const label=document.createElement('strong');label.className='chainHead';label.textContent=caption;box.append(label)
   }
   const next=planets.map(([lon])=>rulers(lon));
   const data=graph(next,visible),{at,paths,height}=layout(data);
   const root=svg(box,'svg',{class:'chainMap',viewBox:'0 0 288 '+height,role:'group',
     'aria-label':model.outer?caption:'Цепочки по диспозиции'});
   const links=data.edges.map(({both},i)=>drawEdge(root,paths[i],both));
   const symbols=new Map();
   for(const i of data.nodes){
     const {x,y}=at[i],own=next[i].includes(i);
     const title=names[i]+' · '+signs[Math.floor(planets[i][0]/30)%12]+(own?' · обитель':'');
     const rulersText=next[i].map(p=>names[p]).join(', ');
     const description=title+'\n'+(next[i].length>1?'Управители':'Управитель')+' — '+rulersText;
     const g=svg(root,'g',{class:'chainSymbol'+(data.cycles.has(i)?' cycle':''),transform:'translate('+x+' '+y+')',
       tabindex:0,role:'button','aria-label':description,'aria-pressed':false});
     symbols.set(i,g);
     svg(g,'title',{},description);
     svg(g,'circle',{r:20});
     if(own)svg(g,'circle',{r:16.5,class:'domicile'});
     svg(g,'text',{x:0,y:1,'aria-hidden':true,class:axisLabel(i)?'axisLabel':''},glyphs[i]);
     function toggle(){
       const active=g.getAttribute('aria-pressed')==='true';
       reset?.();
       if(active)return;
       const chain=reachable(next,[i]);
       info.textContent=description;
       g.setAttribute('aria-pressed','true');
       for(const [p,node] of symbols)node.classList.toggle('muted',!chain.has(p));
       links.forEach((link,j)=>link.classList.toggle('muted',!chain.has(data.edges[j].a)));
       reset=()=>{
         g.setAttribute('aria-pressed','false');
         root.querySelectorAll('.muted').forEach(el=>el.classList.remove('muted'));
         info.textContent=hint;reset=null
       }
     }
     g.onclick=toggle;
     g.onkeydown=e=>{
       if(e.key==='Enter'||e.key===' '){e.preventDefault();toggle()}
       if(e.key==='Escape')reset?.()
     }
   }
 }
}
