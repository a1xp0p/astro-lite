// A node has one outgoing edge per domicile ruler. Hidden rulers can still
// connect visible bodies, so follow the full closure of the visible seeds.
export function reachable(next,seeds){
 const seen=new Set(seeds);
 for(const p of seen)for(const q of next[p])seen.add(q);
 return seen
}

export function graph(next,visible){
 const nodes=[...reachable(next,next.map((_,i)=>i).filter(i=>visible[i]))];
 const edges=[],cycles=new Set();
 for(const a of nodes){
   for(const b of next[a]){
     if(reachable(next,[b]).has(a))cycles.add(a);
     const both=next[b].includes(a);
     if(a===b||both&&a>b)continue;
     edges.push({a,b,both})
   }
 }
 return {nodes,edges,cycles}
}

const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const cross=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
function intersects(a,b,c,d){
 return cross(a,b,c)*cross(a,b,d)<0&&cross(c,d,a)*cross(c,d,b)<0
}
function clear(a,b,points){
 const dx=b.x-a.x,dy=b.y-a.y;
 return points.every(p=>{
   if(p===a||p===b)return true;
   const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy)));
   return (p.x-a.x-t*dx)**2+(p.y-a.y-t*dy)**2>=25**2
 })
}

// Long edges that would cross a symbol are routed through gaps in the grid.
function route(a,b,points,gaps){
 if(clear(a,b,points))return [a,b];
 const todo=new Set([a,...gaps,b]),cost=new Map([[a,0]]),prev=new Map();
 while(todo.size){
   let p;
   for(const q of todo)if(cost.has(q)&&(!p||cost.get(q)<cost.get(p)))p=q;
   if(!p)throw Error('Нет пути между планетами');
   if(p===b)break;
   todo.delete(p);
   for(const q of todo){
     const score=cost.get(p)+distance(p,q)+15;
     if(score<(cost.get(q)??Infinity)&&clear(p,q,points)){cost.set(q,score);prev.set(q,p)}
   }
 }
 const path=[b];
 while(path[0]!==a)path.unshift(prev.get(path[0]));
 return path
}

// At most 16 bodies. Try pairwise swaps, preferring short links without
// crossings. Fixed positions keep the chart stable while the panel resizes.
export function layout({nodes,edges}){
 const cols=4,rows=Math.ceil(nodes.length/cols),height=rows*72;
 const points=Array.from({length:cols*rows},(_,i)=>({x:36+72*(i%cols),y:36+72*Math.floor(i/cols)}));
 const gaps=[];
 if(rows===1)for(let x=36;x<288;x+=72)gaps.push({x,y:6},{x,y:66});
 for(let y=72;y<height;y+=72)for(let x=72;x<288;x+=72)gaps.push({x,y});
 const costs=points.map(a=>points.map(b=>a===b?0:
   distance(a,b)/72+(clear(a,b,points)?0:12)+(b.y<a.y ? .18 : 0)));
 const pos=[];
 nodes.forEach((p,i)=>pos[p]=i);
 function score(){
   let sum=0;
   edges.forEach(({a,b},i)=>{
     const x=pos[a],y=pos[b];sum+=costs[x][y];
     for(let j=0;j<i;j++){
       const e=edges[j];
       if(intersects(points[x],points[y],points[pos[e.a]],points[pos[e.b]]))sum+=5
     }
   });
   return sum
 }
 const order=points.map((_,i)=>nodes[i]??-i-1);
 function swap(i,j){
   const a=order[i],b=order[j];
   order[i]=b;order[j]=a;
   if(a>=0)pos[a]=j;
   if(b>=0)pos[b]=i
 }
 let best=score();
 for(let pass=0;pass<8;pass++){
   const before=best;
   for(let i=0;i<order.length;i++)for(let j=i+1;j<order.length;j++){
     swap(i,j);
     const value=score();
     if(value<best-.001)best=value;else swap(i,j)
   }
   if(before===best)break
 }
 const at=pos.map(i=>points[i]),occupied=nodes.map(i=>at[i]);
 const paths=edges.map(({a,b})=>route(at[a],at[b],occupied,gaps));
 return {at,paths,height}
}
