import {createHash} from 'node:crypto';
import {readFile,writeFile,rename,copyFile,unlink} from 'node:fs/promises';
import {join} from 'node:path';

export const baseVersion='7.1.0';
const product='codex-glass-renderer-v1';
const repo='https://github.com/mabyes1/codex-glass-themes/releases/';
const valid=v=>typeof v==='string' && /^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(v);
function newer(a,b){
 const diff=a.split('.').map((part,i)=>+part-Number(b.split('.')[i]));
 return (diff.find(Boolean)||0)>0;
}
const hash=data=>createHash('sha256').update(data).digest('hex');

// No extraction or imports from downloaded files. Only the existing renderer
// gets script text, CSS and a PNG. Native helpers and account code stay local.
export function bundle(version,renderer){
 if(!valid(version))throw Error('Invalid version');
 const bytes=Buffer.from(JSON.stringify({product,version,renderer}));
 if(bytes.length>12*1024*1024)throw Error('Renderer too large');
 return {bytes,manifest:{product,version,sha256:hash(bytes)}};
}
function unpack(data,version){
 const {product:id,version:v,renderer:r}=JSON.parse(data);
 if(id!==product || !valid(v) || (version && version!==v) ||
    !['css','panelCss','panel','companion','astra'].every(key=>typeof r?.[key]==='string' && r[key].length) ||
    !r.astra.startsWith('iVBORw0KGgo') || !r.panel.includes('COMPANION_PLACEHOLDER'))throw Error('Invalid renderer');
 return {version:v,renderer:r};
}
async function download(url,limit){
 const signal=AbortSignal.timeout(40000);
 for(let i=0;i<5;i++){
  const u=new URL(url);
  if(u.protocol!=='https:' || u.port || u.username || u.password ||
     !(u.href.startsWith(repo) || ['release-assets.githubusercontent.com','objects.githubusercontent.com'].includes(u.hostname)))throw Error('Unexpected release URL');
  const res=await fetch(u,{redirect:'manual',signal,cache:'no-store'});
  if(res.status>=300 && res.status<400 && res.headers.has('location')){
   await res.body?.cancel();url=new URL(res.headers.get('location'),u);continue;
  }
  if(res.status===404){await res.body?.cancel();return null}
  if(!res.ok)throw Error('GitHub '+res.status);
  const chunks=[];let size=0;
  for await(const chunk of res.body){
   size+=chunk.length;if(size>limit)throw Error('Release size limit');
   chunks.push(chunk);
  }
  return Buffer.concat(chunks);
 }
 throw Error('Redirect limit');
}

export function createUpdates(runtime,get=download){
 const current=join(runtime,'renderer.json'),backup=current+'.bak';
 const installed={version:baseVersion,renderer:null};
 let active=installed,checking=false;
 async function restore(path){
  try{const item=unpack(await readFile(path));if(newer(item.version,baseVersion))return item}catch{}
  return installed;
 }
 return {
  get active(){return active},
  async init(){active=await restore(current)},
  async revert(){
   const old=await restore(backup);
   active=newer(active.version,old.version)?old:installed;
   if(active.renderer)await copyFile(backup,current);
   else await unlink(current).catch(()=>{});
  },
  async check(apply,allowed=()=>true){
   if(checking)return '正在檢查更新…';
   checking=true;
   try{
    const raw=await get(repo+'latest/download/manifest.json',16384);
    if(!raw)return '發行頁還沒有佈景更新清單。';
    const m=JSON.parse(raw);
    if(m.product!==product||!valid(m.version)||!/^[a-f0-9]{64}$/.test(m.sha256))throw Error('Invalid manifest');
    if(!newer(m.version,active.version))return '已是最新版';
    const bytes=await get(repo+'download/v'+m.version+'/glass-renderer.json',12*1024*1024);
    if(!bytes||hash(bytes)!==m.sha256)throw Error('SHA-256 mismatch');
    const next=unpack(bytes,m.version),old=active;
    if(!allowed())return '已取消更新';
    await writeFile(current+'.tmp',bytes);
    if(old.renderer)await copyFile(current,backup);
    else await unlink(backup).catch(e=>{if(e.code!=='ENOENT')throw e});
    try{
     await apply(next);
     await rename(current+'.tmp',current);
     active=next;
     return '已更新至 '+active.version;
    }catch(err){
     await unlink(current+'.tmp').catch(()=>{});
     await apply(old);
     throw err;
    }
   }finally{checking=false}
  }
 };
}