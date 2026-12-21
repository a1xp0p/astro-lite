import {test} from 'node:test';
import assert from 'node:assert/strict';
import {names} from '../ui/descriptions.js';

test('Upgrading 13 bodies preserves custom rules and previous rectifications',async()=>{
 const defaults=Array.from({length:4},(_,k)=>Array.from({length:names.length},()=>k%2?[0,0,0,0,0]:[3,1,2,2,2]));
 globalThis.document={getElementById:()=>null};
 globalThis.window={__TAURI__:{core:{invoke:async()=>[defaults.map(m=>m[0]),defaults]}}};
 const {upgradeSignature}=await import('../ui/profile.js');
 const existing={visible:Array(13).fill(false),enabled:Array(13).fill(false),orbs:defaults.map(m=>structuredClone(m.slice(0,13)))};
 existing.orbs[0][12][1]=7;
 const old=JSON.stringify([[],'equal','',0,existing]);
 const next=upgradeSignature(old);
 const rules=JSON.parse(next)[4];
 assert.equal(rules.orbs[0][12][1],7);
 for(const key of ['visible','enabled']){
   assert.deepEqual(rules[key].slice(0,13),existing[key]);
   assert.deepEqual(rules[key].slice(13),Array(3).fill(key==='visible'));
 }
 assert.deepEqual(rules.orbs[2].slice(13),defaults[2].slice(13));
 assert.equal(upgradeSignature(next),next);
 assert.equal(upgradeSignature('legacy'),'legacy')
})
