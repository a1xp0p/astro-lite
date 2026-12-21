import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {formatSpeed} from '../ui/speed.js';

test('Средние скорости совпадают с эфемеридами',()=>{
 const data=readFileSync(new URL('../data/eph.bin',import.meta.url));
 for(let i=0;i<12;i++){
   let total=0;
   for(let j=i*8+4;j<data.length;j+=96)total+=Math.abs(data.readInt32LE(j));
   const avg=total/(data.length/96)/1e6;
   assert.equal(formatSpeed(i,avg,'percent'),'100.0%');
   assert.equal(formatSpeed(i,-1.5*avg,'percent'),'-150.0%');
 }
});
test('Единицы, остановка, ось и дирекции',()=>{
 assert.equal(formatSpeed(1,1),'1.00000°/сут.');
 assert.equal(formatSpeed(2,0,'percent'),'0.0%');
 assert.equal(formatSpeed(12,-.052953929,'percent'),'-100.0%');
 assert.equal(formatSpeed(14,355,'percent'),'355.00000°/сут.');
 assert.equal(formatSpeed(14,1/365.2425,'percent',true),'100.0%');
});
