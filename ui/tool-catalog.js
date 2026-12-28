import {natalMethods} from './course-methods.js';
import {synastryMethods} from './synastry-methods.js';
import {transitMethods} from './transit-methods.js';
export const kinds={builtin:'Встроенные',natal:'Натал',synastry:'Синастрия',transit:'Транзит',direction:'Дирекция',solar:'Соляр',rectification:'Ректификация',forecast:'Прогноз'};
// Built-in data providers are fixed by the application, never loaded from settings.
export const builtins=Object.freeze([
 {id:'transit_windows',title:'Периоды транзитов',hint:'Для поиска длительных контактов и повторных сближений.',algorithm:'Группирует дневные срезы по транзитной планете, натальной точке и аспекту. Показывает границы наблюдения и дни наименьшего орбиса.'},
 {id:'get_chart',title:'Таблицы карты',hint:'При каждом вопросе по открытой карте.',algorithm:'Передаёт рассчитанные положения планет, дома, аспекты, рецепции, стихии и кресты. Для двойной карты учитывает оба круга.'},
 {id:'search_methods',title:'Поиск методик',hint:'Вопросы в чате.',algorithm:'Показывает модели названия, назначение и ключевые слова включённых методик из пяти разделов карт.'},
 {id:'read_method',title:'Чтение методики',hint:'После выбора методики моделью.',algorithm:'Передаёт полную инструкцию выбранной методики.'},
 {id:'interpretations',title:'Трактовки из справочников',hint:'Для разбора положений и управителей открытой карты.',algorithm:'Подбирает актуальные записи справочников по кодам карты. Для управителя учитывает знак, дом планеты и положение управителя дома в доме.'},
 {id:'search_dialogs',title:'Поиск по диалогам',hint:'Когда по теме вопроса нужны прежние обсуждения.',algorithm:'Ищет фрагменты в других диалогах открытого натива. Глубина текущего диалога задаётся отдельно.'},
 {id:'chart_details',title:'Управители, достоинства, цепочки и конфигурации',hint:'Для подробного разбора карты.',algorithm:'Рассчитывает связи по обителям, достоинства и конфигурации по аспектам одного круга.'},
 {id:'calculate_chart',title:'Дополнительная карта',hint:'Когда для ответа нужен другой расчёт.',algorithm:'Строит натал, транзит, дирекцию или соляр для открытого натива без изменения карты на экране.'},
 {id:'period_contacts',title:'Контакты за период',hint:'Когда нужно сравнить несколько дат.',algorithm:'Получает из Lite срезы транзитов или дирекций к натальным телам и куспидам. Время среза — 12:00 UTC.'},
 {id:'life_data',title:'События и связи с планетами',hint:'Только с разрешения в настройках ИИ.',algorithm:'Читает сохранённые события или связи из актуальной ректификации. Ничего не изменяет.'},
 {id:'rect_data',title:'Варианты времени рождения',hint:'При запуске ректификации по событиям.',algorithm:'Сопоставляет варианты времени рождения и готовит таблицы контактов на даты событий.'},
 {id:'forecast_data',title:'Данные прогноза',hint:'При составлении прогноза на период.',algorithm:'Рассчитывает транзиты и дирекции по времени рождения из отмеченной карты или по результату ректификации. Учитывает сохранённые события, если они есть.'}
].map(item=>Object.freeze(item)));
export const descriptions={
 builtin:'Для получения исходных данных из расчётов Lite. Используй готовые таблицы в соответствии с задачей, не пересчитывай карту.',
 natal:'Для вопросов о характере, способностях, отношениях и жизненных темах одного человека по карте рождения.',
 synastry:'Для сопоставления двух натальных карт и разбора совместимости, взаимного влияния и отношений партнёров.',
 transit:'Для анализа влияния текущих положений планет на натальную карту в выбранный день или период.',
 direction:'Для анализа символических дирекций, связи событий с возрастом и уточнения времени рождения.',
 solar:'Для анализа тем личного года от одного возвращения Солнца до следующего с учётом места встречи соляра и натальной карты.',
 rectification:'Для уточнения времени рождения по датам и периодам ключевых событий. Сравни варианты и укажи неопределённость.',
 forecast:'Для прогноза на выбранный период по транзитам и дирекциям. Учитывай прежние события и связи с планетами при их наличии.'
};
export function emptyCatalog(saved={}){
 return Object.fromEntries(Object.keys(kinds).map(key=>{
   const group=saved?.[key];
   return [key,{description:group?.description??descriptions[key],items:key!=='builtin'&&Array.isArray(group?.items)?group.items:[]}]
 }))
}
const normalize=s=>s.toLowerCase().replaceAll('ё','е').trim().replace(/\s+/g,' ');
export function loadCatalog(saved){
 const catalog=emptyCatalog(saved);
 // Убираем только прежние служебные строки, сохраняя правки и флаги методик.
 for(const group of Object.values(catalog)){
   group.items=group.items.map(item=>{
     if(!/^(course1-|inna-syn-)/.test(item.id)||typeof item.algorithm!=='string')return item;
     const algorithm=item.algorithm.replace('Сопоставь с вариантами курса. Чаша','Сопоставь с вариантами фигур. Чаша')
       .replace(/(?:\r?\n){1,2}_(?:Методичка 1 курса, стр\. [\d, –]+|Основа — Инна, [^\r\n_]+)\._(?=\r?$)/gm,'');
     return algorithm===item.algorithm?item:{...item,algorithm}
   })
 }
 const ids=new Set(Object.values(catalog).flatMap(g=>g.items.map(m=>m.id)));
 for(const [section,methods] of [['natal',natalMethods],['synastry',synastryMethods],['transit',transitMethods]]){
   const group=catalog[section];
   group.courseVersion=saved?.[section]?.courseVersion||1;
   if(saved?.[section]?.courseVersion)continue;
   const taken=new Set(group.items.map(m=>normalize(m.title)));
   group.items=[...group.items];
   for(const method of methods){
     if(ids.has(method.id))continue;
     let title=method.title;
     for(let n=1;taken.has(normalize(title));n++)title=method.title+' · Курс '+n;
     group.items.push({...method,title});taken.add(normalize(title));ids.add(method.id)
   }
 }
 return catalog
}
export function validateItem(item,others){
 for(const [key,label] of [['title','Название'],['hint','Когда применять'],['algorithm','Инструкция для ИИ']]){
   if(!item[key]?.trim())throw Error('Заполните поле «'+label+'».')
 }
 if(others.some(m=>m.id!==item.id&&normalize(m.title)===normalize(item.title)))
   throw Error('В этом разделе уже есть инструмент с таким названием.')
}
export function validateCatalog(catalog){
 for(const [key,label] of Object.entries(kinds)){
   const group=catalog[key];
   if(!group.description.trim())throw Error('Инструменты ИИ → '+label+' — заполните описание раздела.');
   for(const item of group.items)validateItem(item,group.items)
 }
}

// Search only the active chart or task. Normalize common Russian endings.
const stop=new Set('что как для мне мой моя мои моих про или при карта карты карте карту картой есть будет какие какая какой меня это можно расскажи расскажите когда применять если вопрос вопросы анализ разбора разбор человек человека хочу узнать сейчас этом этой здесь него нее'.split(' '));
export function terms(text){
 const words=normalize(text).match(/[\p{L}\d]+/gu)||[];
 return [...new Set(words.filter(w=>w.length>=3&&!stop.has(w)).map(w=>
   w.length>4?w.replace(/(иями|ями|ами|ого|ему|ому|ыми|ими|его|иях|иям|ией|ий|ый|ой|ая|яя|ые|ие|ую|юю|ое|ее|ов|ев|ам|ям|ом|ем|ах|ях|ей|ию|ии|ия|а|я|у|ю|ы|и|е|о|ь)$/,''):w))]
}
function score(item,words){
 const title=terms(item.title),tags=terms(item.keywords||''),hint=terms(item.hint);
 return words.reduce((n,w)=>n+(tags.includes(w)?6:title.includes(w)?5:hint.includes(w)?3:0),0)
}
export function selectTools(catalog,mode,question,manual='',history=[]){
 if(mode==='builtin')return [];
 const options=catalog[mode].items.filter(m=>!m.disabled);
 if(manual){
   const item=options.find(m=>m.id===manual);
   if(!item)throw Error('Инструмент недоступен для этой карты. Выберите другой.');
   return [item]
 }
 const words=terms(question);
 const ranked=options.map(m=>({m,points:score(m,words)})).filter(r=>r.points>0);
 if(!ranked.length&&/^(подробнее|продолж|уточни|объясни подробнее|расскажи подробнее|почему так|а почему|приведи пример)/i.test(normalize(question))){
   const last=history.at(-1);
   if(last?.chartKind===mode)for(const m of options)if(last.methodIds?.includes(m.id))ranked.push({m,points:1})
 }
 const matched=ranked.sort((a,b)=>b.points-a.points).slice(0,3).map(r=>r.m);
 return [...new Set([...options.filter(m=>m.always),...matched])]
}
export function sectionInstructions(catalog,mode,items){
 return ['Раздел «'+kinds[mode]+'». '+catalog[mode].description,
  ...items.map(m=>[m.title,'Когда применять — '+m.hint,m.algorithm].join('\n'))].join('\n\n')
}
export function instructions(catalog,mode,items){
 return 'Встроенные. '+catalog.builtin.description+'\n\n'+sectionInstructions(catalog,mode,items)
}

// Use the editable copies, never the seed text. Event history supplies themes,
// not a request for every specialised transit technique.
const transitIds=new Set(transitMethods.map(m=>m.id));
export function forecastTransits(catalog,task,topics,period){
 const enabled=catalog.transit.items.filter(m=>!m.disabled);
 const selected=new Set();
 const include=id=>{
   const m=enabled.find(item=>item.id===id);
   if(m)selected.add(m)
 };
 include('transit-overview');
 for(const m of enabled)if(m.always)selected.add(m);
 if(period?.repeated)include('transit-loop');
 if(period?.multiple)include('transit-multiple');
 if(period?.days<=7)include('transit-day');
 const thematic=['transit-work','transit-money','transit-home','transit-relationship'];
 const subject=terms(topics),query=terms([task,topics,period?.leader].join(' '));
 const ranked=enabled.filter(m=>!selected.has(m)).map(m=>{
   const words=thematic.includes(m.id)?subject:transitIds.has(m.id)?[]:query;
   return {m,points:score(m,words)}
 }).filter(r=>r.points>0).sort((a,b)=>b.points-a.points);
 for(const {m} of ranked.slice(0,2))selected.add(m);
 if(period?.leader){
   const body=terms(period.leader)[0];
   const planet=enabled.find(m=>m.id.startsWith('transit-body-')&&terms(m.keywords||'').includes(body));
   if(planet)selected.add(planet);
   if(['Северный узел','Южный узел'].includes(period.leader))include('transit-nodes');
   if(period.leader==='Лилит')include('transit-lilith')
 }
 return [...selected]
}

export function resolveTools(catalog,mode,question,manual='',history=[]){
 const id=mode==='rectification'?'rect_data':mode==='forecast'?'forecast_data':'get_chart';
 const source=builtins.find(b=>b.id===id);
 const selected=selectTools(catalog,mode,question,manual,history);
 return {source,selected,instructions:instructions(catalog,mode,selected)}
}
