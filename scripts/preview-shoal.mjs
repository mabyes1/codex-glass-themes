import {readFile, writeFile, mkdir} from 'node:fs/promises';
import {createAquariumLayer} from '../packaging/payload/theme/aquarium.mjs';

const output=new URL('../dist/',import.meta.url);
await mkdir(output,{recursive:true});
const img=async name=>'data:image/png;base64,'+await readFile(new URL('../packaging/payload/theme/assets/'+name+'.png',import.meta.url),'base64');
const html=`<!DOCTYPE html>
<html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>銀白沙丁魚漩渦 · Codex Glass</title>
<style>
*{box-sizing:border-box}body{margin:0;color:#e4f4ff;background:#041329;font:14px/1.4 "Segoe UI","Microsoft JhengHei",sans-serif}
#water{position:fixed;inset:0;overflow:hidden}
nav{position:fixed;bottom:4vh;left:50%;transform:translateX(-50%);padding:5px;display:flex;gap:3px;border-radius:23px;background:#081a2e99;border:1px solid #c4edff33;backdrop-filter:blur(18px);transition:opacity .5s}
button{appearance:none;background:none;border:none;color:inherit;font:inherit;border-radius:20px;padding:9px 15px;white-space:nowrap;cursor:pointer}
button[aria-pressed=true]{background:#caeaff25}button:hover,button:focus-visible{background:#b9e7ff38}
body.quiet nav:not(:hover):not(:focus-visible){opacity:0}body.quiet{cursor:none}
@media(max-width:480px){button{font-size:12px;padding:9px}}
</style>
<div id="water"></div>
<nav aria-label="水族館"><button id="shoal" aria-pressed="true">沙丁魚漩渦</button><button id="pause">暫停</button><button id="feed">餵魚</button><button id="full">全螢幕</button></nav>
<script>
const $=id=>document.getElementById(id);
const aquarium=(${createAquariumLayer})($('water'),'${await img('deep-sea')}','${await img('fish-atlas')}','${await img('fish-atlas-reef')}','${await img('fish-atlas-exotic')}');
aquarium.setFishCount(24);aquarium.setSardines(true);aquarium.setActive(true);
let motion=true,shoal=true,timer;
$('shoal').onclick=()=>{shoal=!shoal;aquarium.setSardines(shoal);$('shoal').setAttribute('aria-pressed',shoal)};
$('pause').onclick=()=>{motion=!motion;aquarium.setActive(true,motion);$('pause').textContent=motion?'暫停':'繼續'};
$('feed').onclick=()=>aquarium.previewFood('astra');
$('full').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen();
document.onfullscreenchange=()=>{$('full').textContent=document.fullscreenElement?'退出全螢幕':'全螢幕'};
function show(){document.body.classList.remove('quiet');clearTimeout(timer);timer=setTimeout(()=>document.body.classList.add('quiet'),2600)}
window.onpointermove=window.onpointerdown=window.onkeydown=show;
show();
</script></html>`;
await writeFile(new URL('Silver-Shoal.html',output),html);