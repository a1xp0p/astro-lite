import {test} from 'node:test';
import assert from 'node:assert/strict';

test('Startup asks once, refusal avoids download, manual check can reopen',async()=>{
 const nodes=new Map();
 function get(id){
   if(!nodes.has(id))nodes.set(id,{open:false,showModal(){assert.ok(!this.open);this.open=true},close(){this.open=false}});
   return nodes.get(id)
 }
 globalThis.document={getElementById:get,querySelector:get};
 let release=['1.0.0','Setup.msi'],guard=0,downloads=0;
 globalThis.window={__TAURI__:{core:{async invoke(name){
   if(name==='latest_release')return release;
   if(name==='get_update'){downloads++;return 'OK'}
 }}}};
 const {setupUpdates,checkUpdates}=await import('../ui/updates.js');
 const step=()=>new Promise(resolve=>setImmediate(resolve));
 setupUpdates(()=>{guard++});
 await step();
 assert.ok(get('updateNotice').open);
 assert.match(get('updateTitle').textContent,/1\.0\.0.*Обновить сейчас/);
 get('later').onclick();
 assert.equal(downloads,0);
 assert.ok(!get('updateNotice').open);
 await checkUpdates(true);
 get('downloadUpdate').onclick();
 await step();
 assert.equal(downloads,1);
 get('later').onclick();
 release=['1.0.0','Astro-Lite-1.0.0-Windows-x64-Portable.zip'];
 await checkUpdates();
 get('downloadUpdate').onclick();
 assert.equal(guard,1);
 assert.ok(!get('updateNotice').open);
 assert.equal(downloads,1);
 release=null;
 await checkUpdates();
 assert.ok(!get('updateNotice').open)
})
