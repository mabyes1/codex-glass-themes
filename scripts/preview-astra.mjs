import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createCompanion} from '../packaging/payload/theme/companion.mjs';
import {createAquariumLayer} from '../packaging/payload/theme/aquarium.mjs';
import {createCosmosLayer} from '../packaging/payload/theme/cosmos.mjs';

const dir=new URL('../dist/',import.meta.url);
await mkdir(dir,{recursive:true});
const asset=async name=>'data:image/png;base64,'+await readFile(new URL('../packaging/payload/theme/assets/'+name+'.png',import.meta.url),'base64');
const html=`<!DOCTYPE html>
<html lang="zh-TW"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Astra · Codex Glass 7.1</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#050819;color:#f3f1ff;font:15px/1.4 "Segoe UI","Microsoft JhengHei",sans-serif;min-height:100svh;display:grid;place-items:center;isolation:isolate}
#scene,#veil{position:fixed;inset:0;overflow:hidden;pointer-events:none;z-index:-2}
#veil{z-index:-1;background:linear-gradient(180deg,#03052247,#07092306 60%,#0a061fc2)}
main{width:min(850px,91vw);padding:35px 0}
header,nav,footer,.bar,.group{display:flex;align-items:center}header,footer,.bar{justify-content:space-between}
header{margin-bottom:clamp(32px,7vh,100px)}.brand{font-size:12px;font-weight:600;letter-spacing:.22em}
button{border:0;font:inherit;color:inherit;background:none;cursor:pointer}
nav,.panel,.controls{border:1px solid #e2dbff36;box-shadow:0 14px 50px #0003,inset 0 1px #fff1;backdrop-filter:blur(23px);background:#15162966}
nav{padding:4px;border-radius:25px;font-size:14px}nav button{border-radius:22px;padding:7px 19px}
button:hover{background:#fff2}button[aria-pressed=true]{background:#f6f3ff;color:#25203b}
h1{font:normal clamp(62px,9vw,118px)/.96 Georgia,serif;letter-spacing:-.052em;margin:0}h1 span{font-size:.43em;vertical-align:top;color:#f6dbac;display:inline-block;margin-left:12px}
p{margin:15px 0 0;color:#eeeafd;letter-spacing:.07em}
#wrap{position:relative;margin-top:clamp(140px,22vh,225px)}
.panel{border-radius:25px;padding:20px 24px 15px;background:linear-gradient(120deg,#252440a1,#10132386)}
.ProseMirror{min-height:48px;font-size:18px;letter-spacing:.025em}
.bar{font-size:14px;color:#d8d8f4}.group{gap:7px}.model{background:#ffffff0f;border:1px solid #fff2;padding:6px 11px;border-radius:12px}
#ken-astra{transform-origin:bottom left}#ken-astra::part(sprite){transform:scale(1.32);transform-origin:bottom}
.controls{margin-top:18px;display:flex;justify-content:space-around;flex-wrap:wrap;border-radius:18px;padding:6px;gap:4px}
.controls button{font-size:14px;letter-spacing:.05em;border-radius:13px;flex:1 0 auto;padding:11px}
footer{font-size:12px;color:#cac4e5;margin-top:22px;gap:12px}
@media(max-width:540px){.brand{font-size:10px}nav button{padding:6px 10px}.panel{padding:14px}.bar>span{display:none}.group{margin-left:auto}.controls button{padding:8px}.ProseMirror{font-size:15px}}
</style>
<div id="scene"></div><div id="veil"></div>
<main>
<header><div class="brand">CODEX GLASS　/　7.1</div><nav><button id="sky" aria-pressed="true">星空</button><button id="ocean" aria-pressed="false">水族館</button></nav></header>
<h1>Astra<span>✦</span></h1>
<p>右鍵開啟遊戲 · 拖曳拋高</p>
<div id="wrap"><div class="ComposerLayoutRoot-preview panel">
<div class="ProseMirror" id="line" aria-live="polite">( •̀ᴗ•́ )و ✦</div>
<div class="bar"><span>✧　互動預覽</span><div class="group"><button class="model" data-selected-reasoning-effort="high">GPT-6.3 Astra　高</button></div></div>
</div></div>
<div class="controls">
<button id="playNow" style="background:#e7d7ff;color:#2b1f45">✦ 找她玩</button><button id="sceneAction">追流星</button><button data-action="read">讀檔</button><button data-action="work">寫程式</button><button data-action="ok">成功</button><button data-action="error">出錯</button><button data-action="pack">壓縮文件</button><button id="end">下班</button>
</div>
<footer><span>試試連戳她五次，或用滑鼠左右搔癢。</span><span>離線模擬 · 不會改變 Codex 設定</span></footer>
</main>
<script>
const $=id=>document.getElementById(id), box=$('scene'), b=document.querySelector('.model');
const aquarium=(${createAquariumLayer})(box,'${await asset('deep-sea')}','${await asset('fish-atlas')}');
const cosmos=(${createCosmosLayer})(box,'${await asset('milky-way')}');
const sheet='${await asset('astra')}';
const prefs={mode:'cosmos',astra:true,effortSlider:true,cosmosFeed:true,cosmosMotion:true,aquariumMotion:true};
const companion=(${createCompanion})(prefs,aquarium,()=>companion.load(sheet));
$('playNow').onclick=()=>companion.openPlay();
const model='gpt-6.3-astra',names={low:'低',medium:'中',high:'高',xhigh:'極高',max:'Max',ultra:'Ultra'};
const props={model,models:[],powerSelections:Object.keys(names).map(reasoningEffort=>({model,reasoningEffort})),reasoningEffort:'high',
 onSelectModel(_,level){this.reasoningEffort=level;b.dataset.selectedReasoningEffort=level;b.textContent='GPT-6.3 Astra　'+names[level];$('line').textContent='思考程度　/　'+names[level]}};
b.__reactFiber$preview={memoizedProps:props};
b.onclick=()=>{const keys=Object.keys(names);props.onSelectModel(model,keys[(keys.indexOf(props.reasoningEffort)+1)%keys.length]);companion.refresh()};
let off=false;
function resume(){off=false;companion.limits({});$('end').textContent='下班'}
function switchScene(sky){
 resume();prefs.mode=sky?'cosmos':'aquarium';aquarium.setActive(!sky);cosmos.setActive(sky);
 $('sky').setAttribute('aria-pressed',sky);$('ocean').setAttribute('aria-pressed',!sky);
 $('sceneAction').textContent=sky?'追流星':'餵魚';companion.refresh();
}
$('sky').onclick=()=>switchScene(true);$('ocean').onclick=()=>switchScene(false);
$('sceneAction').onclick=()=>{resume();if(prefs.mode==='cosmos'){cosmos.preview('astra');$('line').textContent='(つ≧▽≦)つ★'}else $('line').textContent='Σ(°△°|||)🐟';companion.scene()};
const lines={read:'( •̀ω•́ )✎',work:'(ง •̀_•́)ง ⌨',ok:'٩(ˊᗜˋ*)و',error:'(×﹏×)',pack:'(ง •̀_•́)ง ↓'};
document.querySelectorAll('[data-action]').forEach(el=>el.onclick=()=>{
 resume();const action=el.dataset.action;companion.receive({actions:[action]});
 $('line').textContent=companion.diagnostics().stage==='toss'?'(╯°□°)╯︵ ┻━┻':lines[action];
});
$('end').onclick=()=>{if(off){resume();$('line').textContent='(｡･∀･)ﾉﾞ';return}
 off=true;$('end').textContent='上班';$('line').textContent='(－ω－) zzZ';
 companion.limits({primary_window:{used_percent:100,reset_at:Date.now()/1000+18000}})};
switchScene(true);
const size=setInterval(()=>{const canvas=$('ken-astra')?.shadowRoot?.querySelector('button');if(canvas){canvas.setAttribute('part','sprite');clearInterval(size)}},120);
</script></html>`;
await writeFile(new URL('Astra-Playground.html',dir),html);