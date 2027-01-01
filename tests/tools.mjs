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
function request(){
 const map={houses:[0,30],planets:[[12,1]],aspects:[],asc:12};
 return {mode:'synastry',question:'Брак',catalog:directory(),history:[],
   data:{x:{mode:'synastry',input:{system:'equal',name:'PRIVATE'}},m:{...map,outer:map},house:()=>1,rules:{visible:[true],enabled:[true]}},
   ai:{url:'https://example.org/responses',model:'test',tokens:2048,timeout:30,depth:2},status(){}}
}
function tool(name,args,id){
 return {id,type:'function',function:{name,arguments:JSON.stringify(args)}}
}
test('Both APIs: model searches, reads across sections, repeats and returns final text',async()=>{
 for(const route of ['responses','chat/completions']){
   const args=request(),requests=[];
   args.ai.url='https://example.org/'+route;
   const script=[[tool('search_methods',{section:'all',query:'Брак',offset:0},'a')],
     [tool('read_method',{id:'synastry2'},'b'),tool('read_method',{id:'natal2'},'c')],
     [tool('chart_details',{side:'outer'},'d')],[]];
   const result=await answer({...args,send:async body=>{
     requests.push(body);
     const calls=script.shift();
     return {content:calls.length?'':'OK',tool_calls:calls,usage:{total_tokens:125,output_tokens:20},
       replay:calls.map(c=>({type:'function_call',name:c.function.name,arguments:c.function.arguments,call_id:c.id}))}
   }});
   assert.equal(requests.length,4);
   assert.doesNotMatch(JSON.stringify(requests[0]),/PAIR|WORK|OFF|PRIVATE/);
   assert.equal(requests[3].max_tokens??requests[3].max_output_tokens,1988);
   assert.match(JSON.stringify(requests[3]),/synastry PAIR/);
   assert.match(JSON.stringify(requests[3]),/natal PAIR/);
   assert.doesNotMatch(JSON.stringify(requests[3]),/WORK|OFF/);
   assert.equal(result.usage.tokens,500);
   assert.deepEqual(result.methodIds,['synastry2','natal2']);
   const outputs=(requests[3].input??requests[3].messages).filter(m=>m.role==='tool'||m.type==='function_call_output');
   assert.deepEqual(outputs.map(m=>m.call_id??m.tool_call_id),['a','b','c','d'])
 }
});
test('Manual selection with tools and history off does not expose catalog or history',async()=>{
 const args=request();args.ai.useTools=false;args.ai.historyDepth=0;
 const r=await answer({...args,manual:'synastry2',history:[{question:'private',answer:'secret'}],send:async b=>{
   assert.ok(!b.tools);assert.match(b.instructions,/synastry PAIR/);
   assert.doesNotMatch(JSON.stringify(b),/private|secret|WORK|OFF/);return {content:'OK'}
 }});
 assert.deepEqual(r.methods,['Брак']);assert.equal(r.usage.missing,1)
});
test('Loop limit, invalid calls and cancellation',async()=>{
 const args=request();let calls=0;
 const r=await answer({...args,send:async b=>{
   calls++;
   if(b.tool_choice==='none')return {content:'end'};
   return {tool_calls:[tool('native_profile',{native:'x'},String(calls))],replay:[]}
 },call:()=>assert.fail()});
 assert.equal(calls,3);assert.equal(r.answer,'end');
 assert.match(r.steps.at(-1),/повтор действий/);
 await assert.rejects(answer({...args,check(){throw Error('stop')},send:()=>assert.fail()}),/stop/)
});
test('Both APIs allow longer analyses and reserve the last request for text',async()=>{
 for(const route of ['responses','chat/completions'])for(const rounds of [undefined,2,32,256]){
   const args=request(),limit=rounds??16;
   args.ai.url='https://example.org/'+route;
   args.ai.rounds=rounds;
   let n=0;
   const result=await answer({...args,send:async body=>{
     n++;
     const outputs=(body.input??body.messages).filter(m=>m.role==='tool'||m.type==='function_call_output');
     assert.equal(outputs.length,n-1);
     if(n===limit){
       assert.equal(body.tool_choice,'none');
       return {content:'Готово'}
     }
     assert.equal(body.tool_choice,'auto');
     const call=tool('search_methods',{section:'all',query:'Брак',offset:n},String(n));
     return {tool_calls:[call],replay:[{type:'function_call',...call.function,call_id:call.id}]}
   }});
   assert.equal(result.usage.requests,limit);
   assert.equal(result.answer,'Готово')
 }
});
test('Parallel calls are bounded and each call ID gets a response',async()=>{
 const args=request();
 args.ai.rounds=3;
 const result=await answer({...args,send:async body=>{
   if(body.tool_choice==='none'){
     const outputs=body.input.filter(x=>x.type==='function_call_output');
     assert.equal(outputs.length,7);
     assert.equal(outputs.filter(x=>JSON.parse(x.output).items).length,6);
     assert.match(outputs[6].output,/лимит/);
     return {content:'OK'}
   }
   return {tool_calls:Array.from({length:7},(_,i)=>tool('search_methods',{section:'all',query:'Брак',offset:i},String(i))),replay:[]}
 }});
 assert.equal(result.usage.requests,2)
});
test('Short follow-ups use recent pairs directly without a forced search',async()=>{
 const args=request();
 args.ai.url='https://api.openai.com/v1/responses';
 args.history=[{question:'Вопрос о браке',answer:'Первый ответ'}];
 args.chats=[args.history];
 args.question='Подробнее';
 for(const depth of [2,0]){
   args.ai.depth=depth;
   const result=await answer({...args,send:async body=>{
     assert.equal(body.tool_choice,'auto');
     assert.ok(!body.tools.some(t=>t.name==='search_dialogs'));
     assert.deepEqual(body.input.map(m=>m.content),['Вопрос о браке','Первый ответ','Подробнее']);
     return {content:'OK'}
   }});
   assert.equal(result.usage.requests,1)
 }
});
test('Both APIs send only the active conversation in order, even without tools',async()=>{
 for(const route of ['responses','chat/completions'])for(const useTools of [false,true]){
   const args=request();
   Object.assign(args.ai,{url:'https://example.org/'+route,historyDepth:2,useTools});
   args.history=Array.from({length:3},(_,i)=>({question:'Q'+i,answer:'A'+i,steps:['PRIVATE'],model:'PRIVATE'}));
   args.chats=[[{question:'OTHER',answer:'PRIVATE'}],args.history];
   const result=await answer({...args,send:async b=>{
     const messages=b.input??b.messages.slice(1);
     assert.deepEqual(messages.slice(0,5),[
       {role:'user',content:'Q1'},{role:'assistant',content:'A1'},
       {role:'user',content:'Q2'},{role:'assistant',content:'A2'},
       {role:'user',content:args.question}
     ]);
     assert.doesNotMatch(JSON.stringify(b),/PRIVATE|OTHER/);
     if(useTools&&messages.length===5){
       const c=tool('search_methods',{section:'all',query:'Брак',offset:0},'x');
       return {tool_calls:[c],replay:[{type:'function_call',...c.function,call_id:c.id}]}
     }
     return {content:'OK'}
   }});
   assert.equal(result.usage.requests,useTools?2:1);
   assert.equal(args.history.length,3)
 }
});
test('Search in other chats cannot retrieve older turns beyond depth or disabled history',async()=>{
 for(const historyDepth of [0,1]){
   const args=request();
   args.ai.historyDepth=historyDepth;
   args.history=[{question:'Брак',answer:'Брак PRIVATE'},{question:'Брак',answer:'Брак CURRENT'}];
   args.chats=[args.history,[{question:'Брак',answer:'Брак OTHER'}]];
   await answer({...args,send:async b=>{
     assert.doesNotMatch(JSON.stringify(b),/PRIVATE/);
     assert.equal(JSON.stringify(b).includes('CURRENT'),!!historyDepth);
     if(b.input.at(-1).role==='user'){
       assert.doesNotMatch(JSON.stringify(b),/OTHER/);
       return {tool_calls:[tool('search_dialogs',{query:'Брак'},'x')],replay:[]}
     }
     assert.match(b.input.at(-1).output,/OTHER/);
     assert.doesNotMatch(b.input.at(-1).output,/CURRENT/);
     return {content:'OK'}
   }})
 }
});
test('Default history is five complete exchanges and long answers are bounded',async()=>{
 const args=request();
 args.history=Array.from({length:7},(_,i)=>({question:'Q'+i,answer:'A'+i}));
 args.history.push({question:'incomplete',answer:''});
 await answer({...args,send:async b=>{
   assert.equal(b.input.length,11);
   assert.equal(b.input[0].content,'Q2');
   assert.equal(b.input.at(-2).content,'A6');
   return {content:'OK'}
 }});
 const long='🌙'.repeat(31000);
 args.history.push({question:'Q7',answer:long});
 await answer({...args,send:async b=>{
   assert.equal(b.input.length,3);
   assert.equal(b.input[0].content,'Q7');
   assert.ok(b.input[1].content.length<=59998);
   assert.match(b.input[1].content,/🌙…$/u);
   return {content:'OK'}
 }});
 assert.equal(args.history.at(-1).answer,long)
});
test('A small remaining output budget stops tools before the round limit',async()=>{
 const args=request();
 const result=await answer({...args,send:async body=>{
   if(body.tool_choice==='none'){
     assert.equal(body.max_output_tokens,248);
     return {content:'OK'}
   }
   return {tool_calls:[tool('search_methods',{section:'all',query:'Брак',offset:0},'x')],usage:{output_tokens:1800},replay:[]}
 }});
 assert.equal(result.usage.requests,2)
});
test('Built-in providers are read-only and cannot be replaced by preferences',()=>{
 const d=emptyCatalog({builtin:{description:'Своё описание',items:[{id:'fake'}]}});
 assert.deepEqual(d.builtin.items,[]);
 assert.equal(d.builtin.description,'Своё описание');
 assert.deepEqual(builtins.filter(m=>['get_chart','rect_data','forecast_data'].includes(m.id)).map(m=>m.id),['get_chart','rect_data','forecast_data']);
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

test('Long AI requests log timing, token use and malformed calls without private payloads',async()=>{
 const args=request(),lines=[];
 Object.assign(args.ai,{tokens:131072,timeout:7200});
 const call=tool('search_methods',{},'PRIVATE');
 call.function.arguments='PRIVATE';
 await answer({...args,log:s=>lines.push(s),send:async(body,seconds)=>{
   assert.ok(seconds>7100&&seconds<=7200);
   if(body.input.length>1){
     assert.equal(body.max_output_tokens,131065);
     return {content:'PRIVATE',finish:'PRIVATE'}
   }
   assert.equal(body.max_output_tokens,131072);
   return {tool_calls:[call],replay:[],usage:{output_tokens:7}}
 }});
 const log=lines.join(' ');
 assert.match(log,/Запрос 2/);
 assert.match(log,/выходных токенов 7/);
 assert.match(log,/search_methods/);
 assert.match(log,/некорректный JSON/);
 assert.doesNotMatch(log,/PRIVATE|Брак/)
})
