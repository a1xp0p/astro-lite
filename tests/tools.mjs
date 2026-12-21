import {test} from 'node:test';
import assert from 'node:assert/strict';
import {analyze} from '../ui/periods.js';
import {builtins,emptyCatalog,selectTools,validateCatalog} from '../ui/tool-catalog.js';
import {answer} from '../ui/ai-engine.js';

function directory(){
 const d=emptyCatalog();
 for(const [kind,g] of Object.entries(d))if(kind!=='builtin')g.items.push(
   {id:kind+'1',title:'Карьера',hint:'Смена работы',keywords:'профессия, призвание',algorithm:kind+' WORK'},
   {id:kind+'2',title:'Брак',hint:'Отношения',algorithm:kind+' PAIR'},
   {id:kind+'3',title:'Семья',hint:'Вопросы брака',algorithm:kind+' OFF',disabled:true});
 return d
}
test('Empty sections and required data',()=>{
 const d=emptyCatalog();
 assert.equal(Object.keys(d).length,8);
 validateCatalog(d);
 for(const key of Object.keys(d))assert.deepEqual(selectTools(d,key,'Брак'),[]);
 for(const field of ['title','hint','algorithm']){
   const bad=directory();bad.solar.items[0][field]='  ';
   assert.throws(()=>validateCatalog(bad))
 }
 const dup=directory();dup.natal.items[0].title='  БРАК ';
 assert.throws(()=>validateCatalog(dup));
 d.direction.description=' ';assert.throws(()=>validateCatalog(d))
});
test('Scope, synonyms, multi-topic questions, explicit and contextual choices',()=>{
 const d=directory();
 for(const kind of Object.keys(d)){
   if(kind==='builtin')continue;
   const ids=(q,manual,history)=>selectTools(d,kind,q,manual,history).map(m=>m.id);
   assert.deepEqual(ids('Что с профессией?'),[kind+'1']);
   assert.deepEqual(ids('Расскажи о работе и браке').sort(),[kind+'1',kind+'2']);
   assert.deepEqual(ids('Переезд'),[]);
   assert.deepEqual(ids('Переезд',kind+'2'),[kind+'2']);
   assert.throws(()=>ids('брак',kind+'3'));
   assert.deepEqual(ids('Подробнее',null,[{chartKind:kind,methodIds:[kind+'1']}]),[kind+'1']);
   assert.deepEqual(ids('Подробнее',null,[{chartKind:'other',methodIds:[kind+'1']}]),[]);
   d[kind].items[0].always=true;
   assert.deepEqual(ids('Переезд'),[kind+'1'])
 }
 assert.throws(()=>selectTools(d,'natal','Брак','solar2'))
});
test('One provider request with only selected instructions, plus chart tables',async()=>{
 for(const route of ['responses','chat/completions']){
   const d=directory(),calls=[];
   const args={mode:'synastry',question:'Брак',catalog:d,history:[],chart:'TABLES',
    ai:{url:'https://example.org/'+route,model:'test',tokens:512,depth:2},
    send:async body=>{calls.push(body);return {content:'OK'}},status(){}};
   const result=await answer(args);
   assert.equal(calls.length,1);
   const prompt=calls[0].instructions??calls[0].messages[0].content;
   assert.ok(prompt.includes(d.synastry.description));
   assert.match(prompt,/synastry PAIR/);assert.match(prompt,/TABLES/);
   assert.doesNotMatch(prompt,/WORK|OFF|natal PAIR/);
   assert.deepEqual(result.methods,['Брак']);
   d.synastry.items=[];
   const plain=await answer(args);assert.deepEqual(plain.methods,[]);
   assert.doesNotMatch(JSON.stringify(calls[1]),/PAIR|WORK|OFF/);
   assert.match(JSON.stringify(calls[1]),/TABLES/)
 }
})

test('Built-in providers are read-only and cannot be replaced by preferences',()=>{
 const d=emptyCatalog({builtin:{description:'Своё описание',items:[{id:'fake'}]}});
 assert.deepEqual(d.builtin.items,[]);
 assert.equal(d.builtin.description,'Своё описание');
 assert.deepEqual(builtins.map(m=>m.id),['get_chart','rect_data','forecast_data']);
 assert.throws(()=>{builtins[0].title='other'});
});
test('Rectification and forecast use separate directories and keep structured results',async()=>{
 const tools=directory();
 for(const rect of [true,false]){
   const mode=rect?'rectification':'forecast';
   const ctx={tools,rules:{enabled:[true]},ai:{role:'test',model:'test',url:'https://example.org/responses',tokens:512},
    status(){},call:async(name,{body})=>{
      assert.equal(name,'ai_request');
      assert.ok(body.instructions.includes(mode+' WORK'));
      assert.ok(!body.instructions.includes((rect?'forecast':'rectification')+' WORK'));
      assert.ok(!body.instructions.includes('natal WORK'));
      return {content:rect?JSON.stringify({shift:0,reason:'test',links:[]}):'forecast test'}
    }};
   const result=await analyze(ctx,rect?{best:[{shift:0,date:'2000-01-01'}],text:'data',candidates:[]}:'summary',[{title:'Работа',house:10}]);
   assert.equal(rect?result.reason:result,rect?'test':'forecast test');
   assert.ok(ctx.usedTools.includes('Карьера'))
 }
})
