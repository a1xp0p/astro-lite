import {names,signs,aspects} from './descriptions.js';
import {degrees,elementGrid} from './wheel.js';
export function nativeId({name,date,lat,lon,originalDate}){
 date=originalDate||date;
 return JSON.stringify([name.trim().toLowerCase().replace(/\s+/g,' '),date.length===16?date+':00':date,Number(lat),Number(lon)])
}
import {kinds as modes} from './tool-catalog.js';
export function chartTables(x,m,house,rules){
 const lines=[modes[x.mode]+' · система домов '+x.input.system];
 if(rules.traditional)lines.push('Традиционные управители от Овна до Рыб — Марс, Венера, Меркурий, Луна, Солнце, Меркурий, Венера, Марс, Юпитер, Сатурн, Сатурн, Юпитер.');
 const pos=(d,planet=false)=>signs[Math.floor(d/30)%12]+' '+degrees(d,planet).replace("'",'′');
 const row=(...values)=>lines.push(values.join(' | '));
 if(['transit','direction'].includes(x.mode))lines.push('Время события '+x.second.date+' · сдвиг UTC в часах '+m.outer.offset/3600);
 if(m.outer?.arc!=null)lines.push('Дуга дирекции '+m.outer.arc.toFixed(5)+'°');
 function ring(r,label){
 lines.push('',label);
 const columns=['Тело','Положение','Скорость °/сут','Дом ①'];
 if(m.outer?.houses)columns.push('Дом ②');
 row(...columns);
 r.planets.forEach(([d,v],i)=>{
 if(!rules.visible[i]&&!rules.enabled[i])return;
 const cells=[names[i],pos(d,true),v.toFixed(5),house(d,m.houses)];
 if(m.outer?.houses)cells.push(house(d,m.outer.houses));
 row(...cells)
 });
 if(r.houses){
 lines.push('Куспиды домов');
 r.houses.forEach((d,i)=>row(i+1,pos(d)))
 }
 }
 ring(m,'① Натал');
 if(x.mode==='solar')ring(m.outer,'② Соляр · '+x.second.place+' · '+x.second.date+' · UTC '+m.outer.offset/3600);
 else if(m.outer)ring(m.outer,'② '+(x.mode==='synastry'?'Партнёр':modes[x.mode]));
 lines.push('','Аспекты');
 row('Тело ①',m.outer?'Тело ②':'Тело ①','Аспект','Угол','Орбис','Фаза');
 for(const [i,j,k,o,a] of m.aspects)row(names[i],names[j],aspects[k],k+'°',o.toFixed(3)+'°',a?'сходящийся':'расходящийся');
 if(!m.aspects.length)lines.push('Нет рассчитанных аспектов');
 if(m.receptions?.length&&rules.receptions){
 lines.push('','Взаимные рецепции ①');
 for(const [i,j] of m.receptions)row(names[i],names[j])
 }
 lines.push('','Стихии и кресты ①');
 row('Стихия','Кардинальный','Фиксированный','Мутабельный');
 elementGrid(m.planets,m.asc,rules.visible,names,rules.includeAscInElements).forEach((cells,i)=>
 row(['Огонь','Земля','Воздух','Вода'][i],...cells.map(c=>c.join(', ')||'—')));
 return lines.join('\n')
}
export {answer} from './chat-agent.js';
