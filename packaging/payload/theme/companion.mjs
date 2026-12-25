// Serialized into the renderer by theme-host. Keep this closure self-contained.
export function createCompanion(prefs, aquarium, requestAsset, dock) {
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const make = (id, html) => {
    const el = document.createElement('div');
    el.id = id;
    el.attachShadow({mode:'open'}).innerHTML = html;
    return el;
  };
  const pet = make('ken-astra', `<style>
    :host{position:absolute;bottom:100%;left:0;z-index:3;pointer-events:none;-webkit-app-region:no-drag}
    :host([hidden]){display:none!important}
    button{display:block;position:relative;width:78px;height:78px;padding:0;background:none;border:0;cursor:grab;touch-action:none;pointer-events:auto;user-select:none}
    button:active{cursor:grabbing}button:focus-visible{outline:2px solid #c4aeff;border-radius:50%}
    canvas{display:block;width:100%;height:100%;filter:drop-shadow(0 2px 2px #21133766)}
    output{position:absolute;bottom:94%;left:50%;transform:translateX(-50%);background:#251e3aeb;color:#ffefff;box-shadow:0 2px 8px #20183938;border:1px solid #e6d6ff55;border-radius:12px;padding:3px 8px;white-space:nowrap;font:600 11px/1.4 system-ui;pointer-events:none}
    output:empty{display:none}
    i{position:absolute;top:40%;left:50%;font:16px/1 system-ui;color:#ffbdde;text-shadow:0 0 6px #ff6da1;pointer-events:none}
  </style><button type="button" title="Astra · 點一下摸頭，拖曳後放開" aria-label="摸摸 Astra"><canvas width="176" height="176"></canvas><output></output></button>`);
  const dial = make('ken-effort', `<style>
    :host{display:flex;align-items:center;position:relative;height:26px;margin-inline:5px 9px!important;pointer-events:auto;-webkit-app-region:no-drag;--accent:#d2acff}
    :host([hidden]){display:none!important}
    div{position:absolute;inset:11px 6px;height:4px;background:linear-gradient(to right,var(--accent) var(--v),color-mix(in srgb,currentColor 18%,transparent) var(--v));border-radius:5px;display:flex;align-items:center;justify-content:space-between;pointer-events:none}
    i{border-radius:50%;background:var(--kg-primary,#eee);width:3px;height:3px}
    input{appearance:none;margin:0;width:100%;height:24px;background:none;position:relative;cursor:pointer;touch-action:none}
    input::-webkit-slider-thumb{appearance:none;width:12px;height:12px;background:var(--accent);border-radius:50%;border:2px solid #fff;box-shadow:0 1px 4px #251e4255}
    input:focus-visible{outline:1px solid var(--accent);border-radius:9px}
    :host([data-hot]) input::-webkit-slider-thumb{box-shadow:0 0 8px 2px var(--accent),inset 0 0 2px #fff}
    input:disabled{cursor:default;opacity:.6}
    output{display:none;position:absolute;bottom:100%;left:50%;transform:translateX(-50%);color:#fff;background:#211933ed;white-space:nowrap;font:600 11px/1.5 system-ui;padding:2px 9px;border-radius:10px;pointer-events:none}
    input:is(:active,:focus-visible,:hover)+output{display:block}
  </style><div></div><input type="range" min="0" step="1" aria-label="思考程度"><output></output>`);
  const slider = dial.shadowRoot.querySelector('input'), track = dial.shadowRoot.querySelector('div');
  const button = pet.shadowRoot.querySelector('button'), bubble = button.querySelector('output');
  const ctx = button.querySelector('canvas').getContext('2d'), sheet = new Image();
  const labels = {minimal:'極低',low:'低',medium:'中',high:'高',xhigh:'極高',max:'最大',ultra:'Ultra',persistent:'持續'};
  let root, trigger, levels=[], model='', editing=false, disposed=false, loaded=false, nativeEffort;
  // React keeps the DOM pointer on one of two alternating trees. Read the committed one.
  function picker(b) {
    let f = b?.[Object.keys(b || {}).find(k=>k.startsWith('__reactFiber$'))];
    let top = f;
    while(top?.return) top=top.return;
    if(top?.stateNode?.current && top.stateNode.current!==top) f=f.alternate;
    for(;f;f=f.return) {
      const p=f.memoizedProps;
      if(typeof p?.onSelectModel==='function' && Array.isArray(p.models)) return p;
    }
  }
  function options(p) {
    if (!p || p.isSelectionPreview || p.selectionMode && p.selectionMode!=='model') return [];
    const items = Array.isArray(p.powerSelections)
      ? p.powerSelections.filter(x=>x.model===p.model && !x.isCurrentOnly && !x.isDisabled)
      : p.models.find(m=>m.model===p.model)?.supportedReasoningEfforts || [];
    return [...new Set(items.map(x=>x.reasoningEffort).filter(Boolean))];
  }
  let lastLabel;
  function paintDial() {
    const value=levels[+slider.value];
    const key=levels.join()+':'+value;
    if(lastLabel===key)return;
    lastLabel=key;
    dial.style.setProperty('--v',100*slider.value/Math.max(1,levels.length-1)+'%');
    dial.toggleAttribute('data-hot',['xhigh','max','ultra','persistent'].includes(value));
    slider.nextElementSibling.textContent=labels[value]||value;
    slider.setAttribute('aria-valuetext',labels[value]||value);
  }
  function commit() {
    editing=false;
    const p=picker(trigger), next=levels[+slider.value];
    if(!p || p.disabled || p.reasoningEffortDisabled || trigger.disabled || p.model!==model ||
       !options(p).includes(next) || p.reasoningEffort===next) return;
    p.onSelectModel(model,next);
    if (dial.hasAttribute('data-hot')) react('jump',1300,next.toUpperCase()+' ✦');
  }
  slider.oninput=()=>{editing=true;paintDial()};
  slider.onchange=commit;
  slider.onpointercancel=slider.onblur=()=>{editing=false};
  slider.onpointerup=()=>{editing=false};
  slider.onkeydown=e=>e.stopPropagation();
  slider.onwheel=e=>{
    if(slider.disabled || e.ctrlKey || !e.deltaY) return;
    e.preventDefault(); e.stopPropagation();
    slider.value=String(+slider.value+Math.sign(-e.deltaY));paintDial();commit();
  };
  function syncDial() {
    const b=root?.querySelector('button[data-selected-reasoning-effort]');
    const p=prefs.effortSlider && b && picker(b), list=options(p);
    if(list.length<2 || !list.includes(p.reasoningEffort)) {dial.remove();trigger=null;editing=false;return}
    if(trigger!==b || model!==p.model || levels.join()!==list.join()){editing=false;trigger=b;model=p.model}
    const r=b.getBoundingClientRect();
    let left=root.getBoundingClientRect().left+8;
    for(const other of root.querySelectorAll('button')) {
      const box=other.getBoundingClientRect();
      if(other!==b && box.width && box.right<=r.left && box.bottom>r.top && box.top<r.bottom) left=Math.max(left,box.right);
    }
    const width=Math.min(112,Math.floor(r.left-left-28));
    if(width<60 || !r.width) {dial.remove();return}
    if(dial.nextSibling!==b) b.before(dial);
    dial.style.width=width+'px';
    if(levels.join()!==list.join()){
      levels=list;slider.max=String(list.length-1);
      track.innerHTML='<i></i>'.repeat(list.length);
    }
    const accent=/sol/i.test(model)?'#ffbc64':/terra/i.test(model)?'#54d5bd':/luna/i.test(model)?'#89c8ff':'#c197ff';
    dial.style.setProperty('--accent',accent);
    slider.disabled=!!(b.disabled || p.disabled || p.reasoningEffortDisabled);
    nativeEffort=p.reasoningEffort;
    if(!editing && !slider.matches(":active")){slider.value=String(levels.indexOf(nativeEffort));paintDial()}
  }

  // Crop individual painted frames, with their feet aligned on a common baseline.
  const frames=[
    [6,0,281,308],[324,0,270,309],[634,0,276,308],[949,0,275,308],
    [10,312,279,314],[328,314,264,312],[634,311,286,310],[933,347,321,264],
    [7,629,279,299],[320,630,274,298],[620,628,320,304],[953,627,301,312],
    [0,943,310,309],[321,940,285,314],[617,941,324,313],[946,942,308,312]
  ];
  let lastFrame=-1, face=1, x=12, span=0, clock=0, last=0, timer, drag, lift=0, stage='idle', since=0, until=2;
  let lastError=-100, lastScene=-30, lastSuccess=-30, away='', hit=false, previousMode;
  const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
  const paused=()=>motion.matches || (prefs.mode==='aquarium' && !prefs.aquariumMotion) || (prefs.mode==='cosmos' && !prefs.cosmosMotion);
  const enabled=()=>prefs.astra && prefs.mode!=='original';
  function draw(i,up=0) {
    if(!loaded)return;
    if(i!==lastFrame) {
      const [sx,sy,w,h]=frames[i];
      ctx.clearRect(0,0,176,176);
      ctx.imageSmoothingQuality='high';
      ctx.drawImage(sheet,sx,sy,w,h,(176-w*.535)/2,174-h*.535,w*.535,h*.535);
      lastFrame=i;
    }
    button.firstChild.style.transform='scaleX('+face+')';
    pet.style.transform='translate3d('+x.toFixed(1)+'px,'+(-up).toFixed(1)+'px,0)';
  }
  function burst(symbol) {
    for(let i=-2;i<=2;i++) {
      const star=document.createElement('i');star.textContent=symbol;button.append(star);
      star.animate([{opacity:0,transform:'scale(.4)'},{opacity:1,offset:.22},
        {opacity:0,transform:'translate('+i*21+'px,'+(-65+Math.abs(i)*14)+'px) rotate('+i*16+'deg)'}],
        {duration:800+Math.abs(i)*60,easing:'ease-out'}).onfinish=()=>star.remove();
    }
  }
  function react(name,ms,text='') {
    if(resumeFrame!==null || settling || !enabled() || paused() || drag || document.hidden || !root || !loaded)return;
    stage=name;since=clock;until=clock+ms/1000;bubble.textContent=text;hit=false;
    if(name==='jump')burst('♥');
    wake();
  }
  function scene(force=false) {
    if(!force && clock-lastScene<17)return;
    if(prefs.mode==='cosmos' && (prefs.cosmosFeed||force)){
      react('orbit',3200,'✦');lastScene=clock;
    }else if(prefs.mode==='aquarium'){
      react('feed',3600);lastScene=clock;
    }else if(force)react('trip',2600,'(×_×)');
  }
  function next() {
    if(away){react('off',4500,away);return}
    if(['trip','toss','drop','feed'].includes(stage)){react('rest',2100);return}
    if(stage==='walk'){react('rest',4400);return}
    if(stage==='rest' || stage==='idle'){react('walk',4500+Math.random()*4500);return}
    react('idle',1600);
  }
  function tick() {
    timer=undefined;
    if(disposed || document.hidden || !root?.isConnected || !loaded || !enabled() || paused() || drag)return;
    const now=performance.now(),dt=last?Math.min(.1,(now-last)/1000):0;
    last=now;clock+=dt;
    if(clock>=until) next();
    const t=clock-since;
    let pose=4,up=0,speed=0;
    switch(stage){
      case 'walk':pose=Math.floor(t*6)%4;up=2*Math.abs(Math.sin(t*Math.PI*3));speed=32;break;
      case 'rest':pose=5;up=-9;break;
      case 'read':pose=8;break;
      case 'work':pose=9;up=Math.abs(Math.sin(t*15))*1.5;break;
      case 'pack':pose=11;up=4*Math.abs(Math.sin(t*5));break;
      case 'off':pose=15;speed=13;up=1.6*Math.abs(Math.sin(t*6));break;
      case 'jump':pose=6;up=32*Math.max(0,1-((t-.39)/.39)**2);break;
      case 'toss':pose=t<.32?9:10;break;
      case 'trip':pose=t<.17?2:7;speed=t<.37?66*(1-t/.37):0;up=t<.17?5:-2;break;
      case 'drop':up=Math.max(0,lift-940*t*t);pose=up?6:7;break;
      case 'orbit':
        pose=14;up=9+18*Math.sin(t*.96);speed=12+170*Math.exp(-(((t-1.8)/.46)**2));
        if(!hit && t>1.45){hit=true;burst('✦')}
        break;
      case 'feed':
        pose=t<1.9?12:13;
        if(t>.32&&!hit) {
          hit=true;const r=button.getBoundingClientRect();
          aquarium.feedAt?.((r.left+r.width*(face===1 ? .8 : .2))/innerWidth,r.top/innerHeight);
        }
        if(t>1.9&&hit){hit=false;stage='wet';aquarium.splash?.();burst('◌')}
        break;
      case 'wet':pose=13;up=14*Math.max(0,1-((t-2.18)/.28)**2);break;
    }
    if(speed){
      x+=dt*speed*face;
      if(x>=span||x<=0){face=x>=span?-1:1;x=clamp(x,0,span)}
    }
    draw(pose,up);
    if(!timer)timer=setTimeout(tick,!document.hasFocus()?140:speed || up>0 || stage==='drop' || stage==='wet'?40:100);
  }
  function wake(){if(!settling && !timer && !drag && !paused() && !document.hidden)timer=setTimeout(tick,32)}
  button.onpointerdown=e=>{
    if(e.button!==0 || paused())return;
    e.preventDefault();button.setPointerCapture(e.pointerId);
    drag={x:e.clientX,y:e.clientY,start:x,moved:false};lift=0;bubble.textContent='';
  };
  button.onpointermove=e=>{
    if(!drag)return;
    if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>4)drag.moved=true;
    if(drag.moved){x=clamp(drag.start+e.clientX-drag.x,0,span);lift=clamp(drag.y-e.clientY,0,innerHeight*.6);draw(6,lift)}
  };
  button.onlostpointercapture=()=>{
    if(!drag)return;
    const moved=drag.moved;drag=null;
    react(moved?'drop':'jump',moved?2300:1350,moved?'(×_×)':'♥');
  };
  button.onclick=e=>{if(e.detail===0)react('jump',1350,'♥')};
  function receive(usage,meteors=false) {
    if(!enabled() || document.hidden || !loaded || paused() || drag)return;
    const actions=usage.actions||[];
    if(away || stage==='drop')return;
    if(actions.includes('pack'))return react('pack',3600,'Context ↓');
    if(actions.includes('error')){
      const repeat=clock-lastError<35;lastError=clock;
      return react(repeat?'toss':'trip',2600,repeat?'…！':'(×_×)');
    }
    if(clock<until && !['idle','walk','rest','work','read'].includes(stage))return;
    if(clock-lastScene>=17 && (prefs.mode==='cosmos' && meteors ||
       prefs.mode==='aquarium' && usage.events?.some(e=>e.tokens>=10000)))scene();
    else if(actions.includes('ok') && clock-lastSuccess>15){lastSuccess=clock;react('jump',1500,'OK!')}
    else if(actions.includes('read'))react('read',2600);
    else if(actions.includes('work')||actions.includes('ok'))react('work',2300);
  }
  function limits(rate) {
    const exhausted=[rate?.primary_window,rate?.secondary_window].filter(w=>w?.used_percent>=100);
    const at=Math.max(...exhausted.map(w=>w.reset_at||0));
    away=exhausted.length?(at>Date.now()/1000?new Date(at*1000).toLocaleString(undefined,{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})+' ↻':'休息中'):'';
    if(away && stage!=='off')react('off',4500,away);
    if(!away && stage==='off')until=0;
  }
  let settling,resumeFrame=null;
  function switched(){
    clearTimeout(timer);timer=undefined;last=0;
    clearTimeout(settling);settling=undefined;
    if(resumeFrame!==null)cancelAnimationFrame(resumeFrame);
    resumeFrame=null;
    if(document.hidden){drag=null;return}
    resumeFrame=requestAnimationFrame(()=>{
      resumeFrame=null;
      settling=setTimeout(()=>{settling=undefined;refresh()},450);
    });
  }
  function refresh() {
    if(disposed || settling || resumeFrame!==null)return;
    if(document.hidden){clearTimeout(timer);timer=undefined;last=0;drag=null;return}
    const active=prefs.mode!=='original' && (prefs.astra||prefs.effortSlider);
    if(!root?.isConnected || !root.offsetWidth || !root.querySelector('.ProseMirror'))
      root=[...document.querySelectorAll('[data-composer-layout],[class*="ComposerLayoutRoot-"]')].find(el=>el.offsetWidth && el.querySelector('.ProseMirror'));
    dock?.(root||null);
    if(!active || !root){pet.remove();dial.remove();drag=null;return}
    syncDial();
    if(!enabled()){pet.remove();drag=null;return}
    if(!loaded){requestAsset('astra.png');return}
    if(pet.parentNode!==root.parentElement)root.parentElement.append(pet);
    span=Math.max(0,root.offsetWidth-78);x=clamp(x,0,span);
    if(previousMode!==prefs.mode || paused()){
      drag=null;
      stage='idle';until=clock+1.6;bubble.textContent='';previousMode=prefs.mode;draw(4);
    }
    wake();
  }
  sheet.onload=()=>{loaded=true;refresh()};
  const scan=setInterval(refresh,750);
  document.addEventListener('visibilitychange',switched);
  window.addEventListener('focus',switched);
  window.addEventListener('blur',switched);
  motion.addEventListener('change',refresh);
  return {refresh,receive,limits,load(url){sheet.src=url},scene:()=>scene(true),preview:()=>react('trip',2400,'(×_×)'),
    diagnostics:()=>({stage,loaded,pose:lastFrame,pet:pet.isConnected,slider:dial.isConnected,model,levels,nativeEffort}),
    dispose(){disposed=true;clearInterval(scan);clearTimeout(timer);sheet.onload=null;pet.remove();dial.remove();
      clearTimeout(settling);
      if(resumeFrame!==null)cancelAnimationFrame(resumeFrame);
      document.removeEventListener('visibilitychange',switched);
      window.removeEventListener('focus',switched);
      window.removeEventListener('blur',switched);
      motion.removeEventListener('change',refresh)}
  };
}