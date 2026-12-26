import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,appendFile,mkdir,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {baseVersion,createUpdates,bundle} from '../packaging/payload/theme/theme-update.mjs';
import {createTokenFeed} from '../packaging/payload/theme/token-feed.mjs';

test('verified renderer survives restart, invalid digest and failed mount',async t=>{
 const root=await mkdtemp(join(tmpdir(),'glass-stage-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const make=v=>bundle(v,{panel:'COMPANION_PLACEHOLDER',panelCss:'a',css:'a',companion:'a',astra:'iVBORw0KGgo='});
 const [major,minor,patch]=baseVersion.split('.').map(Number);
 const [first,second,broken]=[1,2,3].map(n=>[major,minor,patch+n].join('.'));
 let release=make(first);
 const fetch=async url=>{
  assert.ok(url.startsWith('https://github.com/mabyes1/codex-glass-themes/releases/'));
  return url.endsWith('manifest.json')?Buffer.from(JSON.stringify(release.manifest)):release.bytes;
 };
 let updates=createUpdates(root,fetch);
 await updates.init();
 const applied=[];
 const apply=async next=>{applied.push(next.version);if(next.version===broken)throw Error('broken')};
 await updates.check(apply);
 updates=createUpdates(root,fetch);await updates.init();assert.equal(updates.active.version,first);
 release=make(second);release.bytes[0]=0;
 await assert.rejects(updates.check(apply),/SHA-256/);
 release=make(second);await updates.check(apply);
 release=make(broken);await assert.rejects(updates.check(apply),/broken/);
 assert.deepEqual(applied,[first,second,broken,second]);
 await updates.init();assert.equal(updates.active.version,second);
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