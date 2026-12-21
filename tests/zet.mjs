import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseZet} from '../ui/zet.js';

const parse=s=>parseZet(new TextEncoder().encode(s)).rows;
test('ZET optional seconds, southern and western coordinates, fractional UTC',()=>{
 const [row]=parse('Тест; 29.02.2000; 7:04; -03:30; Город; 12s30; 45w15; F; Текст;');
 assert.equal(row.input.date,'2000-02-29T07:04:00');
 assert.equal(row.input.lat,-12.5);
 assert.equal(row.input.lon,-45.25);
 assert.equal(row.input.offset,-12600);
 assert.equal(row.input.zet.note,'Текст')
});
test('ZET Windows-1251 and explicit seconds',()=>{
 const bytes=Uint8Array.of(0xd2,0xe5,0xf1,0xf2,...new TextEncoder().encode('; 1.01.2012; 23:59:07; +5.5; ABC; 11n04; 100e10; M;;'));
 const {encoding,rows:[row]}=parseZet(bytes);
 assert.equal(encoding,'windows-1251');
 assert.equal(row.input.name,'Тест');
 assert.equal(row.input.offset,19800);
 assert.equal(row.input.date,'2012-01-01T23:59:07')
});
test('Errors are isolated and source line numbers survive blank lines',()=>{
 const good='Test; 1.01.2012; 10:11; +1; ABC; 11n04; 100e10;';
 const bad=['31.02.2012','10:68','+4:90','11n60','185e00'].map((v,i)=>good.replace(['1.01.2012','10:11','+1','11n04','100e10'][i],v));
 const rows=parse([...bad,'',good].join('\r\n'));
 assert.ok(rows.slice(0,5).every(r=>r.error));
 assert.equal(rows.at(-1).line,7);
 assert.equal(rows.at(-1).input.name,'Test')
})
