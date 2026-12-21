import {names,signs,aspects} from './descriptions.js';
import {degrees,elementGrid} from './wheel.js';
export function nativeId({name,date,lat,lon,originalDate}){
 date=originalDate||date;
 return JSON.stringify([name.trim().toLowerCase().replace(/\s+/g,' '),date.length===16?date+':00':date,Number(lat),Number(lon)])
}
const modes={solar:'Соляр',natal:'Натал',direction:'Дирекция',transit:'Транзит',synastry:'Синастрия'};
// Встроенный инструмент get_chart работает только с уже рассчитанной картой.
export function chartTables(x,m,house,rules){
 const lines=[modes[x.mode]+' · система домов '+x.input.system];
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
 elementGrid(m.planets,m.asc,rules.visible,names).forEach((cells,i)=>
 row(['Огонь','Земля','Воздух','Вода'][i],...cells.map(c=>c.join(', ')||'—')));
 return lines.join('\n')
}
function terms(s){
 return [...new Set((s.toLowerCase().replaceAll('ё','е').match(/[а-яa-z0-9]+/g)||[]).filter(w=>w.length>=3&&!['что','как','для','мне','мой','моя','про','или','при','карта','карты','карте','есть','будет','какие','меня','это','можно','расскажи'].includes(w)).map(w=>w.slice(0,5)))]
}
export function rank(all,q,mode){
 const words=terms(q),base=mode==='natal'?'razbor_natalnoy_karty':mode;
 const score=m=>{
 const title=terms(m.title.split(':').at(-1)),hint=terms(m.hint);
 return (m.id===base?3:0)+words.reduce((v,w)=>v+(title.includes(w)?5:hint.includes(w)?1:0),0)
 };
 return all.filter(m=>!m.disabled).map(m=>[m,score(m)]).sort((a,b)=>b[1]-a[1]).map(([m])=>m)
}
export async function answer({all,mode,question,history,chart,ai,manual,send,status}){
 const options=rank(all,question,mode);
 if(!options.length)throw Error('Включите хотя бы одну методику в инструментах ИИ.');
 const method=manual?options.find(m=>m.id===manual):options[0];
 if(!method)throw Error('Методика отключена. Выберите другую.');
 status('Методика · '+method.title);
 const past=ai.depth?history.slice(-ai.depth).flatMap(t=>[{role:'user',content:t.mode+' · '+t.question},{role:'assistant',content:t.answer}]):[];
 const input=[...past,{role:'user',content:question}];
 const instructions=[ai.role,
 'Карта уже построена в Astro Lite. Используй только готовые таблицы ниже. Не строй и не пересчитывай карту, не ищи сведения извне, не вызывай инструменты и не запрашивай личные данные. Если какой-либо информации нет, прямо укажи это. Положения и орбисы приводи как в таблицах. Отвечай простым текстом без Markdown.',
 'Применяй только подходящие к вопросу части методики. Пропускай шаги, требующие дополнительных данных, вычислений или поиска.',
 method.title,method.algorithm,'Текущая карта · get_chart',chart].join('\n\n');
 const body=/\/responses\/?$/.test(ai.url)?
 {model:ai.model,instructions,input,max_output_tokens:ai.tokens,store:false}:
 {model:ai.model,messages:[{role:'system',content:instructions},...input],max_tokens:ai.tokens};
 const r=await send(body);
 if(!r.content?.trim())throw Error('Модель не вернула текст. Проверьте лимит токенов.');
 return {answer:r.content.trim()+(r.truncated?'\n[Достигнут лимит ответа]':''),selection:manual?'Выбрано вручную':'Выбор Lite',methodIds:[method.id],methods:[method.title],tool:'get_chart'}
}
