import test from 'node:test';
import assert from 'node:assert/strict';
import {loadCatalog} from '../ui/tool-catalog.js';
import {descriptions,upgradeDescriptions} from '../ui/descriptions.js';

test('Встроенные методики и справочники без библиографических подписей',()=>{
 assert.doesNotMatch(JSON.stringify([loadCatalog(),descriptions]),/Методичка|Основа — Инна|лекци[ия]|стр\. \d|В пособии/);
});
test('Загрузка удаляет прежние подписи и сохраняет пользовательский текст и флаги',()=>{
 const old=loadCatalog();
 for(const [section,line] of [['natal','_Методичка 1 курса, стр. 159–160._'],['synastry','_Основа — Инна, лекция 2, с. 3–7, лекция 9, с. 2–28, лекция 10._']]){
  const item=old[section].items[0];
  item.disabled=true;
  item.algorithm='Мой текст\n\n'+line+'\n\nМои правки';
  const next=loadCatalog(old);
  assert.deepEqual(next[section].items[0],{...item,algorithm:'Мой текст\n\nМои правки'});
  assert.deepEqual(loadCatalog(next),next)
 }
 const data={courseVersion:1,descriptions:structuredClone(descriptions)};
 data.descriptions[6][0]='Периоды по таблице курса, стр. 47 — 1822–1851. Мой текст';
 upgradeDescriptions(data);
 assert.equal(data.descriptions[6][0],'Периоды — 1822–1851. Мой текст')
});

import {readFileSync} from 'node:fs'
test('После источников сразу следует отказ от ответственности',()=>{
 const html=readFileSync(new URL('../ui/index.html',import.meta.url),'utf8')
 const about=html.split('id="aboutDialog"')[1].split('</dialog>')[0]
 assert.match(about,/Справочные данные Astro Lite собраны из открытых источников\.<\/p>\s*<h3>Отказ от ответственности/)
 assert.doesNotMatch(about,/школ/iu)
})
