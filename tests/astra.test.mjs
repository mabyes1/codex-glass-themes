import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,appendFile,mkdir,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createUpdates,bundle} from '../packaging/payload/theme/theme-update.mjs';
import {createTokenFeed} from '../packaging/payload/theme/token-feed.mjs';

test('verified renderer survives restart, invalid digest and failed mount',async t=>{
 const root=await mkdtemp(join(tmpdir(),'glass-stage-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const make=v=>bundle(v,{panel:'COMPANION_PLACEHOLDER',panelCss:'a',css:'a',companion:'a',astra:'iVBORw0KGgo='});
 let release=make('7.0.2');
 const fetch=async url=>{
  assert.ok(url.startsWith('https://github.com/mabyes1/codex-glass-themes/releases/'));
  return url.endsWith('manifest.json')?Buffer.from(JSON.stringify(release.manifest)):release.bytes;
 };
 let updates=createUpdates(root,fetch);
 await updates.init();
 const applied=[];
 const apply=async next=>{applied.push(next.version);if(next.version==='7.0.4')throw Error('broken')};
 await updates.check(apply);
 updates=createUpdates(root,fetch);await updates.init();assert.equal(updates.active.version,'7.0.2');
 release=make('7.0.3');release.bytes[0]=0;
 await assert.rejects(updates.check(apply),/SHA-256/);
 release=make('7.0.3');await updates.check(apply);
 release=make('7.0.4');await assert.rejects(updates.check(apply),/broken/);
 assert.deepEqual(applied,['7.0.2','7.0.3','7.0.4','7.0.3']);
 await updates.init();assert.equal(updates.active.version,'7.0.3');
});
test('only new local command categories reach the renderer',async t=>{
 const root=await mkdtemp(join(tmpdir(),'glass-events-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const dir=join(root,'2026','12','22');await mkdir(dir,{recursive:true});
 const file=join(dir,'rollout-qa.jsonl');
 const line=exit_code=>JSON.stringify({timestamp:new Date().toISOString(),type:'event_msg',payload:{
 type:'item_completed',item:{type:'CommandExecution',exit_code,command:'private',aggregated_output:'private'}}})+'\n';
 await writeFile(file,line(1));const feed=createTokenFeed(root);
 assert.deepEqual((await feed.poll()).actions,[]);
 await appendFile(file,line(0)+line(2)+JSON.stringify({type:'compacted',timestamp:new Date().toISOString()})+'\n');
 const result=await feed.poll();
 assert.deepEqual(result.actions,['ok','error','pack']);
 assert.ok(!JSON.stringify(result).includes('private'));
 assert.deepEqual((await feed.poll()).actions,[]);
});