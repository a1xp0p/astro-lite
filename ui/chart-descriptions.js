import {names,angles,titles,pairText} from './descriptions.js';
import {rulers} from './dignities.js';
import {figures} from './chat-tools.js';

export function chartDescription(k,i,map,desc,house){
 const blocks=[];
 function add(group,index,label=titles[group][index],value=desc[group][index]){
   if(value?.trim())blocks.push({label,value})
 }
 const ring=k===4||k===5?map.outer:map;
 const sign=lon=>Math.floor(lon/30)%12;
 if(k===0||k===4){
   const [lon,speed]=ring.planets[i];
   add(0,i);
   if(i<10){
     add(6,12*i+sign(lon));
     const natal=house(lon,map.houses)-1;
     const own=ring.houses?house(lon,ring.houses)-1:natal;
     const index=12*i+own;
     if(k===4&&ring.houses){
       add(7,index,titles[7][index]+' · второй круг');
       if(natal!==own)add(7,12*i+natal,titles[7][12*i+natal]+' · натал')
     }else add(7,index)
   }
   if(speed<0)add(12,1)
 }else if(k===1||k===5){
   const cusp=ring.houses[i];
   add(2,i);add(10,sign(cusp));
   for(const j of rulers(cusp)){
     const target=house(ring.planets[j][0],ring.houses)-1;
     const index=i*12+target;
     add(8,index,titles[8][index]+' · '+names[j])
   }
   add(11,i);add(12,3)
 }else if(k===2){
   const [a,b,angle]=map.aspects[i];
   add(1,angles.indexOf(angle));
   const pair=titles[9].indexOf(names[Math.min(a,b)]+' — '+names[Math.max(a,b)]);
   if(pair>=0&&(!map.outer||angle===0)){
     const label=titles[9][pair]+(map.outer?' · общая трактовка пары':'');
     add(9,pair,label,pairText(desc[9][pair],angle));
     if(angle===0&&blocks.length>1)blocks.unshift(blocks.pop())
   }
   if(!map.outer&&angle===0&&(a===0||b===0))add(12,4);
   if(!map.outer){
     const seen=new Set();
     for(const [name,...members] of figures(map.aspects)){
       if(members.includes(names[a])&&members.includes(names[b])&&!seen.has(name)){
         seen.add(name);add(13,titles[13].indexOf(name))
       }
     }
   }
   add(12,2)
 }else if(k===3){
   add(12,0);for(const j of map.receptions[i])add(0,j)
 }else if(k===6){
   add(3,i);add(4,i%4);add(5,i%3)
 }else if(k===7||k===8)add(k-3,i);
 return blocks
}
