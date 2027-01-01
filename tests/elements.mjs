import test from 'node:test';
import assert from 'node:assert/strict';
import {elementGrid} from '../ui/wheel.js';
import {chartTables} from '../ui/ai-engine.js';
import {chartJSON} from '../ui/chat-tools.js';

test('Asc учитывается один раз по знаку во всех 12 секторах',()=>{
 for(let i=0;i<12;i++){
   const grid=elementGrid([],30*i);
   assert.deepEqual(grid[i%4][i%3],['Asc']);
   assert.deepEqual(grid.flat(2),['Asc'])
 }
});

test('Настройка Asc влияет только на блок стихий и крестов в таблицах и JSON',()=>{
 const x={mode:'natal',input:{system:'whole'}};
 const m={asc:124,planets:[[12,1],[89,1]],houses:Array.from({length:12},(_,i)=>i*30),aspects:[]};
 const rules={visible:[true,false],enabled:[true,false]};
 const house=()=>1;
 const before=chartJSON(x,m,house,rules);
 const table=chartTables(x,m,house,rules);
 assert.deepEqual(before.elements[0][1],['Asc']);
 assert.match(table,/Asc/);
 rules.includeAscInElements=false;
 const after=chartJSON(x,m,house,rules);
 assert.deepEqual(after.elements.flat(2),['Солнце']);
 assert.deepEqual(after,{...before,elements:after.elements});
 assert.equal(chartTables(x,m,house,rules),table.replace('Asc','—'))
});
