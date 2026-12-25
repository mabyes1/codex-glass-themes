// Build a portable, offline preview using the same serialized renderer as the desktop app.
import {readFileSync,writeFileSync} from 'node:fs';
import {createCosmosLayer} from '../packaging/payload/theme/cosmos.mjs';
const embed=file=>'data:image/png;base64,'+readFileSync(new URL('../packaging/payload/theme/assets/'+file,import.meta.url)).toString('base64');
const renderer=createCosmosLayer.toString().replace('time=0,frames','time=freeze??0,frames');
writeFileSync(process.argv[2]||'Orbit.html',`<!doctype html>
<html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>星環遠航 · Codex Glass</title>
<style>
body{margin:0;background:#090c18;color:#eef7ff;font:15px/1.85 'Segoe UI','Microsoft JhengHei',sans-serif}
#sky{position:fixed;inset:0;opacity:.62}
main{position:relative;box-sizing:border-box;max-width:640px;padding:0 32px;margin:0 auto;top:32vh}
small{letter-spacing:.27em;color:#c4def6}h1{font-size:clamp(29px,4vw,54px);margin:8px 0;font-weight:500;letter-spacing:.1em}
p{color:#dae7fa;max-width:26em}button{font:inherit;font-size:13px;color:inherit;border:1px solid #afdbff4d;background:linear-gradient(115deg,#739acc30,#62588228);padding:6px 16px;border-radius:9px;margin:8px 6px 0 0;cursor:pointer}
button:hover{background:#99d6ff33}button:disabled{opacity:.5;cursor:default}
@media(max-width:800px){main{top:14vh}}
body.inspect #sky{opacity:1}
body.inspect main{position:fixed;top:auto;bottom:3vh;left:0;right:0;text-align:center;max-width:none;padding:4px}
body.inspect main :is(small,h1,p,#tiers){display:none}
body.inspect #sky [data-glass-cosmos]>div:has(canvas),body.inspect #sky [data-glass-cosmos]>div:has(> div[style*="background: url"]) {
  --diameter:min(86vw,133vh,1280px);
  width:var(--diameter)!important;left:calc(50% - var(--diameter)/2)!important;top:calc(45% - var(--diameter)*.3)!important;
}
</style>
<div id="sky"></div><main><small>CODEX GLASS　 /　 ASTRA 6.3</small>
<h1>星環遠航</h1><p>滑鼠輕輕移過，看看近處的衛星和遠方的星光。<br>想許願的話，現在就可以。</p>
<div id="tiers"><button data-tier="astra" style="color:#ffcf72">Astra</button><button data-tier="sol" style="color:#8fd4ff">Sol</button><button data-tier="terra" style="color:#79f7d9">Terra</button><button data-tier="luna" style="color:#dbb5ff">Luna</button></div>
<button id="zoom">近看星球</button><button id="shoot">看一場流星雨</button><button id="pause">暫停星空</button><button id="switch">只看銀河</button></main>
<script>
const params=new URLSearchParams(location.search),freeze=params.has('t')?Number(params.get('t')):null;
const layer=(${renderer})(document.getElementById('sky'),'${embed('milky-way.png')}',()=>layer.setPlanet('${embed('orbit.png')}'));
layer.setPlanet('${embed('orbit-material.png')}',true);
let motion=freeze===null,view='orbit';
document.body.classList.toggle('inspect',location.hash==='#detail');
const $=s=>document.getElementById(s);
function apply(){
 layer.setActive(true,motion,view);
 $('pause').textContent=motion?'暫停星空':'繼續播放';
 $('zoom').textContent=document.body.classList.contains('inspect')?'回到遠景':'近看星球';
 const disabled=!layer.getDiagnostics().running;
 $('shoot').disabled=disabled;
 document.querySelectorAll('[data-tier]').forEach(b=>b.disabled=disabled);
 $('switch').textContent=view==='orbit'?'只看銀河':'看星環';
 document.querySelector('h1').textContent=view==='orbit'?'星環遠航':'銀河星海';
}
$('pause').onclick=()=>{motion=!motion;apply()};
$('zoom').onclick=()=>{view='orbit';document.body.classList.toggle('inspect');apply()};
$('switch').onclick=()=>{document.body.classList.remove('inspect');view=view==='orbit'?'galaxy':'orbit';apply()};
document.querySelectorAll('[data-tier]').forEach(b=>b.onclick=()=>layer.preview(b.dataset.tier));
$('shoot').onclick=()=>layer.preview();
apply();
matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change',apply);
document.addEventListener('visibilitychange',apply);
Object.defineProperty(window,'__ready',{get(){const d=layer.getDiagnostics();return d.imageReady&&(view==='galaxy'||d.planetReady)}});
</script></html>`);
