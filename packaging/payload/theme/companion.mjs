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
    #play{position:absolute;top:12px;width:28px;height:28px;display:grid;place-items:center;background:linear-gradient(160deg,#493767,#231f40);color:#f3e3ff;border:1px solid #d9bcff80;border-radius:50%;box-shadow:0 3px 9px #16042650;opacity:0;pointer-events:none;cursor:pointer}
    :host(:hover) #play,:host(:focus-within) #play{opacity:1;pointer-events:auto}
    #play:hover{background:#75589c}
    button:active{cursor:grabbing}button:focus-visible{outline:2px solid #c4aeff;border-radius:50%}
    canvas{display:block;width:100%;height:100%;filter:drop-shadow(0 2px 2px #21133766)}
    output{position:absolute;bottom:94%;left:50%;transform:translateX(-50%);background:#251e3aeb;color:#ffefff;box-shadow:0 2px 8px #20183938;border:1px solid #e6d6ff55;border-radius:12px;padding:3px 8px;white-space:nowrap;font:600 11px/1.4 system-ui;pointer-events:none}
    output:empty{display:none}
    i{position:absolute;top:40%;left:50%;font:16px/1 system-ui;color:#ffbdde;text-shadow:0 0 6px #ff6da1;pointer-events:none}
  </style><button type="button" title="Astra · 點一下摸頭，拖曳拋高，右鍵玩遊戲" aria-label="摸摸 Astra"><canvas width="176" height="176"></canvas><output></output></button><button id="play" type="button" title="跟 Astra 玩" aria-label="跟 Astra 玩"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M8 6h8c3 0 4 2 5 7l1 4c0 3-3 4-5 2l-3-3h-4l-3 3c-2 2-5 1-5-2l1-4c1-5 2-7 5-7Z"/><path d="M6 11h4m-2-2v4m7-1h.2M18 10h.2"/></svg></button>`);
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
    if (dial.hasAttribute('data-hot')) react('jump',1300,'(ง •̀_•́)ง ✦');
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
    [0,943,310,309],[321,940,285,314],[617,941,324,313],[946,942,308,312],
    // Expansion. Coordinates are local to the second 1254px sheet.
    [0,4,298,306],[315,0,310,312],[627,6,309,299],[944,8,310,296],
    [4,315,293,313],[312,312,305,317],[620,315,329,304],[951,314,303,311],
    [0,632,306,299],[313,629,301,304],[619,631,323,301],[952,632,302,299],
    [3,940,303,314],[315,940,303,314],[624,941,319,313],[947,940,307,314]
  ];
  let lastFrame=-1, face=1, x=12, span=0, clock=0, last=0, timer, drag, lift=0, stage='idle', since=0, until=2;
  let lastError=-100, lastScene=-30, lastSuccess=-30, away='', hit=false, previousMode;
  const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
  const paused=()=>motion.matches || (prefs.mode==='aquarium' && !prefs.aquariumMotion) || (prefs.mode==='cosmos' && !prefs.cosmosMotion);
  const enabled=()=>prefs.astra && prefs.mode!=='original';
  // All interaction stays inside the companion or this temporary popover.
  // Only scores and unlocked keepsakes persist, never conversation data.
  function createDen(){
    // Keep the original save keys even when games leave the menu.
    const stamps=[
      [5,'摸不到吧','逗龍棒撐過 8 秒','☄'],
      [6,'全糖去冰','請她喝 3 杯珍奶','🧋'],
      [7,'空中煞車','把她往上拋高','🪽'],
      [8,'流星連鎖','一次飛行收集 4 星','🌠'],
      [9,'蟲洞旅行','穿過傳送門','🌀'],
      [10,'星海霸主','完成第 8 關','🏆'],
      [11,'一發入魂','一發完成整關','💫']
    ];
    const key='ken-astra-play-v1';
    let book={};
    try{book=JSON.parse(localStorage.getItem(key))||{}}catch{}
    if(typeof book!=='object'||Array.isArray(book))book={};
    const save=()=>{try{localStorage.setItem(key,JSON.stringify(book))}catch{}};
    const count=()=>stamps.filter(([i])=>book['s'+i]).length;
    const hub=make('ken-astra-play',`<style>
      :host{position:fixed;z-index:2147482899;pointer-events:auto;color-scheme:dark;display:block;user-select:none;-webkit-app-region:no-drag;--accent:#dfc4ff;color:#f6f1ff;font:13px/1.45 "Segoe UI","Microsoft JhengHei",system-ui,sans-serif}
      *{box-sizing:border-box}button{font:inherit;color:inherit;background:none;cursor:pointer;border:0;outline-offset:1px}button:focus-visible{outline:2px solid var(--accent)}button:hover{background:#ffffff15}button:active{background:#ffffff23}
      main{background:radial-gradient(ellipse at 10% 0,#473456b3,transparent 58%),linear-gradient(148deg,#211d39,#111527 88%);border:1px solid #eedaff45;border-radius:19px;box-shadow:0 18px 48px #06061675,0 2px 7px #08072063,inset 0 1px #fff1;overflow:auto;overscroll-behavior:contain;max-height:inherit;scrollbar-width:thin}
      header,footer,.row{display:flex;align-items:center;gap:6px}
      header{height:43px;padding:5px 10px 5px 14px}header strong{font-size:14px;letter-spacing:.04em;white-space:nowrap}
      header button,footer button{border-radius:9px;min-height:28px;padding:3px 8px;white-space:nowrap}
      #album{margin-left:auto;color:#ffdc99;font-size:12px}#close,#back{font:20px/1 system-ui;color:#dbcfe8;width:28px;padding:0}
      #label{color:var(--accent);font-variant-numeric:tabular-nums;margin-left:auto;font-size:12px}
      [hidden]{display:none!important}
      #intro{position:relative;display:flex;align-items:center;gap:14px;margin:0 12px 10px;padding:0 9px;height:83px;border-radius:13px;background:radial-gradient(ellipse at 14% 90%,#9762db57,transparent 52%),linear-gradient(127deg,#141533,#29234b);overflow:hidden}
      #intro::before{content:"✧　　　 ✦　　　·　　　　　　　　　　　　　　　　　✦";position:absolute;left:5px;right:0;top:6px;font-size:10px;color:#fae4ab95;pointer-events:none}
      #intro button{width:90px;height:83px;flex:none;padding:0;z-index:1}#intro button:hover{background:transparent}
      #guest{width:83px;height:83px;display:block;margin:auto}
      #intro q{font-size:18px;font-weight:600;line-height:1.4;quotes:none;display:block;margin-bottom:3px}
      #intro small{font-size:11px;color:#c3b4dd}
      #close{margin-left:auto}#album:not([hidden])+#close,#label:not([hidden])~#close{margin-left:0}
      .game{margin:0 12px 9px;width:calc(100% - 24px);display:flex;align-items:center;gap:12px;border-radius:13px;background:radial-gradient(ellipse at 85% 80%,#9565c5ad,transparent 60%),linear-gradient(105deg,#2b3d78,#343366);border:1px solid #b6cdf660;padding:8px 14px;text-align:left}
      .game:hover{border-color:#ffdd8a;background-color:#664998}.game svg{width:54px;height:36px;flex:none}
      .game b{display:block;color:#ffe5ac;letter-spacing:.05em}.game small{color:#f3e3ff}.game span{margin-left:auto;color:#ffe7a6;font-weight:700}
      #flight{display:block;width:100%;aspect-ratio:520/296;touch-action:none;cursor:grab;outline:none}
      #tools,#gear{display:flex;align-items:center;gap:4px}#tools{padding:7px 10px;border-top:1px solid #fff1}
      #tools button{border:1px solid #b7c3ff35;background:#fff1;padding:4px 8px;border-radius:9px;font:16px/1.2 system-ui}
      #tools button:hover,#gear button[aria-pressed=true]{background:#a393ff3d;border-color:#a8e4ff}
      @media(max-width:370px){#tools{gap:3px;padding-inline:5px}#tools button{padding:4px 5px}#sector{font-size:10px}#launches{letter-spacing:0}}\n      #tools button:disabled{opacity:.25;cursor:default}
      #launches{color:#f9d28e;margin-right:auto;letter-spacing:2px}
      #sector{font-size:12px;color:#bbe7ff;white-space:nowrap}
      :host([data-pin]) #foot{padding:6px 12px;min-height:28px}
      :host([data-pin]) #hint{text-align:center;color:#e6dcff}
      #chase{background:radial-gradient(ellipse at 80% 80%,#31898070,transparent 60%),linear-gradient(105deg,#17354b,#223555);border-color:#9ee6d147}
      #chase:hover{border-color:#a8fce2}
      #chase b,#chase span{color:#b6f4dd}
      .game span{white-space:nowrap;font-size:12px;font-variant-numeric:tabular-nums}
      #shelf div:last-child:nth-child(odd){grid-column:1/-1}
      small{color:#cbc5df;font-size:11px}
      #snack{padding:0 12px 12px}#snack button{background:#ffffff0b;flex:1;border:1px solid #ffffff1f}
      #snack button:hover{background:#ffffff21}
      #arena{width:100%;display:block;aspect-ratio:400/172;touch-action:none;outline-offset:-3px}
      #arena:focus-visible{outline:1px solid var(--accent)}
      #hint{font-size:12px;color:#e5dff9;flex:1}
      #foot{padding:10px 13px;min-height:54px;gap:10px}
      #action{background:var(--accent);color:#201a31;font-weight:700;padding:6px 14px;min-width:78px;touch-action:none;box-shadow:0 1px 0 #fff7 inset}
      #action:active{filter:brightness(.85)}#action[disabled]{opacity:.65}
      #shelf{display:grid;grid-template-columns:1fr 1fr;gap:7px;padding:0 12px 14px}
      #shelf div{padding:9px 8px;display:flex;align-items:center;gap:8px;background:#ffffff07;border-radius:12px;border:1px solid #ffffff0c}
      #shelf .won{background:#ffc87010;border-color:#ffd27850;color:#ffe2a7}
      #shelf span{font-size:19px;width:24px;text-align:center}#shelf small{display:block}
      #prize{position:absolute;top:44px;left:50%;transform:translateX(-50%);background:#392940f5;border:1px solid #fbd18685;border-radius:22px;z-index:3;padding:5px 12px;font-weight:600;white-space:nowrap;color:#ffdf97;pointer-events:none}
      @media(max-width:390px){.game{gap:6px;padding:8px}.game svg{width:34px}.game small{display:block}}
    </style><main role="dialog" aria-label="Astra 的摸魚時間">
    <header><button id="back" aria-label="回遊戲選單">‹</button><strong id="heading"></strong><span id="label"></span><button id="album"></button><button id="close" aria-label="收起遊戲">×</button></header>
    <div id="prize" hidden></div>
    <div id="intro"><button id="talk" title="戳她一下" aria-label="戳她一下"><canvas id="guest" width="200" height="200"></canvas></button><section><q id="joke"></q><small>☝　✦　♡</small></section></div>
    <canvas id="arena" width="800" height="344" tabindex="0"></canvas>
    <button id="slingshot" class="game"><svg viewBox="0 0 60 40" fill="none"><path d="M4 33Q21 0 53 15" stroke="#d2f1ff" stroke-width="2" stroke-linecap="round" stroke-dasharray="1 5"/><path d="M36 7l4 9 10 1-8 7 2 10-8-6-9 6 3-10-8-7 10-1Z" fill="#ffd276" stroke="#fff3be" stroke-width="2"/><path d="M5 23l10-2m-6 9 11-4" stroke="#badbff" stroke-width="2" stroke-linecap="round"/></svg><section><b>星軌彈射</b><small>向後拉瞄準 · 空中再點一次衝刺</small></section><span id="badge"></span></button>
    <canvas id="flight" width="1040" height="592" hidden tabindex="0" aria-label="向後拉發射，飛行時按住重新瞄準，收集所有星星"></canvas>
    <div id="tools" hidden><span id="launches"></span><div id="gear"><button data-gear="0" title="磁吸 · 擴大收星範圍">🧲</button><button data-gear="1" title="翅膀 · 兩次空中衝刺">🪽</button><button data-gear="2" title="龍焰 · 撞破地雷">🔥</button></div><button id="retry" title="重來">↻</button><button id="prev" title="上一關">‹</button><span id="sector"></span><button id="next" title="下一關">›</button></div>
    <button id="chase" class="game" data-game="chase"><svg viewBox="0 0 60 40" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M13 34L35 14" stroke="#cefff3" stroke-width="4"/><path d="M36 3l3 8 9 3-9 3-3 9-3-9-9-3 9-3Z" fill="#6be3c5" stroke="#e2fff9" stroke-width="2"/><path d="M17 6v8m-4-4h8m23 15v8m-4-4h8" stroke="#bbeddc" stroke-width="2"/></svg><section><b>逗龍棒</b><small>拖著星星躲開她的爪子</small></section><span id="chase-best"></span></button>
    <footer id="snack"><button data-treat="tea">🧋 珍奶</button><button data-treat="cake">🍰 蛋糕</button><button data-treat="fire">🔥 噴火</button></footer>
    <div id="shelf" hidden></div>
    <footer id="foot"><div id="hint" role="status"></div><button id="action"></button></footer>
    </main>`);
    const ui=id=>hub.shadowRoot.getElementById(id);
    const arena=ui('arena'),g=arena.getContext('2d'),action=ui('action');
    const active=()=>hub.isConnected;
    const pin=()=>mode==='sling';
    let celebration=false,mode='',state='ready',score=0,elapsed=0,at=0,prev=0,handle=0,prizeTimer;
    let stars=[],target,dragon;
    const sin=Math.sin,cos=Math.cos,pi=Math.PI,random=Math.random;
    const lines=[
      [28,'┬┴┬┴┤･ω･)ﾉ'],
      [24,'(っ˘ڡ˘ς) 🧋'],
      [30,'(¬_¬ )'],
      [9,'( •̀ω•́ )و ⌨'],
      [31,'♛ (￣▽￣)ノ'],
      [26,'(－ω－) zzZ'],
      [23,'Σ(°△°|||)︴'],
      [25,'(๑´ڡ`๑) 🍰'],
      [11,'(ง •̀_•́)ง ↓'],
      [29,'ꉂ(ˊᗜˋ*)'],
      [19,'(づ｡◕‿‿◕｡)づ ★'],
      [12,'(っ・ω・)っ 𓆟']
    ];
    let line=Math.floor(random()*lines.length);
    function talk(pose,words){
      const guest=ui('guest'),pen=guest.getContext('2d');
      pen.clearRect(0,0,200,200);pen.imageSmoothingQuality='high';stamp(pen,pose,100,199,196);
      ui('joke').textContent=words;
      if(!motion.matches)guest.animate([{transform:'translateY(5px)'},{transform:'translateY(-3px)'},{transform:'translateY(0)'}],{duration:260,easing:'ease-out'});
    }
    function quip(){line=(line+1)%lines.length;talk(...lines[line])}
    ui('talk').onclick=quip;
    ui('chase').onpointerenter=()=>talk(17,'ε=ε=ヾ(•̀ᴗ•́)ﾉ');
    for(const el of ui('snack').children)el.onpointerenter=()=>talk(...({tea:[24,'( ˘▽˘)っ 🧋'],cake:[25,'(๑>ڡ<๑) ♡'],fire:[22,'( ﾟДﾟ)ﾉ⌒🔥']})[el.dataset.treat]);
    function unlock(i){
      if(book['s'+i])return;
      const icon=stamps.find(([id])=>id===i)[3];
      book['s'+i]=1;save();
      if(!active()){bubble.textContent='(๑•̀ㅂ•́)و '+icon;return}
      ui('prize').textContent='✦ '+icon+'　'+count()+' / '+stamps.length;
      ui('prize').hidden=false;clearTimeout(prizeTimer);prizeTimer=setTimeout(()=>ui('prize').hidden=true,1600);
    }
    function locate(){
      if(!active() || !root?.isConnected)return;
      const r=root.getBoundingClientRect(),w=Math.min(pin()?540:416,innerWidth-18);
      const height=pin()?Math.ceil(w*296/520)+138:340;
      const bottom=clamp(innerHeight-r.top+9,8,Math.max(8,innerHeight-height));
      const left=clamp(r.left+x+39-w/2,9,innerWidth-w-9);
      Object.assign(hub.style,{width:w+'px',left:left+'px',bottom:bottom+'px',maxHeight:Math.max(100,innerHeight-bottom-10)+'px'});
    }
    function close(){
      if(!active())return;
      flight.cancel();
      hub.remove();clearTimeout(handle);handle=0;prev=0;clearTimeout(prizeTimer);
      ui('prize').hidden=true;pet.hidden=false;mode='';last=0;stars=[];
      document.removeEventListener('pointerdown',outside,true);
      document.removeEventListener('keydown',escape,true);
      window.removeEventListener('resize',locate);
      if(!disposed){
        until=clock;
        if(celebration && !document.hidden && !paused())play('crown',2100,'✦');
        wake();
      }
      celebration=false;
    }
    function outside(e){if(!e.composedPath().includes(hub))close()}
    function escape(e){if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close()}}
    function open(next='menu'){
      if(!loaded || !enabled() || !root?.isConnected || disposed)return;
      if(!active()){
        celebration=false;
        clearTimeout(timer);timer=undefined;drag=null;pet.hidden=true;
        document.body.append(hub);locate();
        document.addEventListener('pointerdown',outside,true);
        document.addEventListener('keydown',escape,true);
        window.addEventListener('resize',locate);
      }
      clearTimeout(handle);handle=0;prev=0;elapsed=0;at=0;stars=[];
      clearTimeout(prizeTimer);ui('prize').hidden=true;
      mode=next;score=0;state='ready';
      flight.cancel();hub.toggleAttribute('data-pin',pin());locate();
      ui('flight').hidden=ui('tools').hidden=!pin();
      ui('slingshot').hidden=mode!=='menu';
      ui('badge').textContent=String(Math.min(8,(book.orbitLevel||0)+1)).padStart(2,'0')+' / 08 ▶';
      const chase=mode==='chase',menu=mode==='menu';
      hub.style.setProperty('--accent',chase?'#9ee6d1':'#dfc4ff');
      ui('heading').textContent=pin()?'星軌彈射':menu?'Astra ✦':chase?'逗龍棒':'戰利品';
      ui('label').hidden=!chase&&!pin();ui('album').hidden=!menu;ui('back').hidden=menu;
      ui('intro').hidden=ui('chase').hidden=ui('snack').hidden=!menu;
      ui('chase-best').textContent='♛ '+Number(book.chase||0).toFixed(1)+' s ▶';
      if(menu)quip();
      ui('shelf').hidden=mode!=='album';arena.hidden=!chase;ui('foot').hidden=!chase&&!pin();
      ui('album').textContent='✦ 戰利品  '+count()+' / '+stamps.length;
      ui('shelf').innerHTML=stamps.map(([i,title,hint,icon])=>'<div class="'+(book['s'+i]?'won':'')+'"><span>'+(book['s'+i]?icon:'·')+'</span><section><b>'+title+'</b><small>'+hint+'</small></section></div>').join('');
      if(pin()){
        action.hidden=true;flight.init();
        ui('flight').focus({preventScroll:true});
      }
      if(chase){
        arena.setAttribute('aria-label','逗龍棒 · 拖著星星躲開她的爪子');
        arena.style.cursor='crosshair';
        reset();paint();
        arena.focus({preventScroll:true});
      }
      ui('heading').parentElement.parentElement.scrollTop=0;
    }
    function reset(){
      state='ready';at=elapsed;score=0;stars=[];
      target={x:270,y:76};dragon={x:65,y:95};
      tell('按住星星四處拖，別讓她抓到！','開始');hud();
    }
    function hud(){
      const text=score.toFixed(1)+' s　♛ '+Math.max(score,book.chase||0).toFixed(1)+' s';
      if(ui('label').textContent!==text)ui('label').textContent=text;
    }
    function tell(tip,caption=''){
      ui('hint').textContent=tip;action.textContent=caption;action.hidden=!caption;
    }
    function enter(value){state=value;at=elapsed}
    function finish(message,win){
      enter(win?'won':'lost');
      const value=+score.toFixed(1);
      if(value>(book[mode]||0)){book[mode]=value;save();message='♛ '+message;celebration=true}
      hud();tell(message,win?'再來':'再試一次');if(win)scatter(200,68,16);
    }
    function scatter(x,y,n){
      for(let i=0;i<n;i++)stars.push({x,y,dx:random()*175-88,dy:-40-random()*92,born:elapsed,r:2+random()*4});
    }
    function press(point){
      if(state==='lost'||state==='won')reset();
      if(point)target=point;
      if(state!=='ready')return;
      arena.focus({preventScroll:true});
      enter('lead');tell('ε=ε=(ノ≧∇≦)ノ　★');run();
    }
    function pointer(e){
      const r=arena.getBoundingClientRect();
      return {x:clamp((e.clientX-r.left)*400/r.width,18,382),y:clamp((e.clientY-r.top)*172/r.height,18,151)};
    }
    arena.onpointerdown=e=>{
      if(e.button!==0)return;
      e.preventDefault();arena.setPointerCapture(e.pointerId);press(pointer(e));
    };
    action.onclick=()=>press();
    arena.onkeydown=e=>{
      if(e.code==='Space'||e.key==='Enter'){e.preventDefault();if(!e.repeat)press()}
    };
    arena.onpointermove=e=>{if(mode==='chase' && !['lost','won'].includes(state)){target=pointer(e);if(state==='ready')paint()}};
    hub.shadowRoot.addEventListener('keydown',e=>e.stopPropagation());
    ui('close').onclick=close;ui('back').onclick=()=>open();
    ui('album').onclick=()=>open('album');
    ui('chase').onclick=()=>open('chase');
    for(const btn of ui('snack').children)btn.onclick=()=>{
      const treat=btn.dataset.treat;close();
      if(treat==='tea'){
        book.tea=(book.tea||0)+1;save();play('tea',3000,book.tea%3===0?'(◉_◉) ✦':'(๑´ڡ`๑)♡');
        if(book.tea>=3)unlock(6);
      }else if(treat==='cake')play('cake',2900,'(っ˘ڡ˘ς)');
      else play('fire',3100,'( •̀ω•́ )✧');
    };
    function advance(dt){
      const t=elapsed-at;
      if(state==='lead'&&t>1)enter('chasing');
      if(state==='chasing'){
        score=t;
        const dx=target.x-dragon.x,dy=target.y-dragon.y,d=Math.max(1,Math.hypot(dx,dy));
        const step=Math.min(1,(68+Math.min(t,24)*11+(sin(t*4)>.8?65:0))*dt/d);
        dragon.x+=step*dx;dragon.y+=step*dy;
        if(t>=8)unlock(5);
        if(d<29)finish('(っ˘ω˘)っ ★　'+t.toFixed(1)+'s',t>=8);
        else if(t>=25)finish('(×﹏×) ～☆',true);
        else hud();
      }
    }
    function star(x,y,r,angle=0,alpha=1){
      g.save();g.translate(x,y);g.rotate(angle);g.globalAlpha=alpha;
      g.beginPath();
      for(let j=0;j<10;j++){const a=j*pi/5-pi/2,len=j%2?r*.55:r;g.lineTo(len*cos(a),len*sin(a))}
      g.closePath();g.fillStyle='#ffcf5a';g.strokeStyle='#fff1b1';g.lineWidth=1.5;g.fill();g.stroke();
      g.restore();
    }
    function sprite(i,x,y,size,face=1){
      g.save();g.translate(x,y);g.scale(face,1);
      stamp(g,i,0,0,size);g.restore();
    }
    function text(str,x,y,col='#fff',size=12){
      g.fillStyle=col;g.font='600 '+size+'px "Segoe UI", "Microsoft JhengHei", sans-serif';g.textAlign='center';g.fillText(str,x,y);
    }
    function paint(){
      g.setTransform(2,0,0,2,0,0);
      const over=state==='won'||state==='lost';
      const bg=g.createLinearGradient(0,0,0,172);
      bg.addColorStop(0,'#10142f');bg.addColorStop(1,'#3d346c');
      g.fillStyle=bg;g.fillRect(0,0,400,172);
      for(let j=0;j<53;j++){
        const x=(j*157.23)%397,y=(j*53.84)%142;
        g.fillStyle=j%3?'#ffeede70':'#a5d8ff9c';g.fillRect(x,y,j%4?1.3:2,j%4?1.3:2)
      }
      g.fillStyle='#0d112e61';g.beginPath();g.ellipse(206,176,295,34,0,0,pi*2);g.fill();
      if(mode==='chase'){
        const side=target.x<dragon.x?-1:1;
        for(let i=1;i<=5 && state==='chasing';i++)star(dragon.x+(target.x-dragon.x)*i/6,dragon.y+(target.y-dragon.y)*i/6,2.1,elapsed,.23);
        sprite(over?19:state==='chasing'?(Math.floor(elapsed*7)%2?17:18):16,dragon.x,dragon.y+32,75,side);
        if(!over)star(target.x,target.y,14,elapsed*3);
        if(state==='lead')text('➜',193,64,'#ffe791',20);
      }
      stars=stars.filter(s=>elapsed-s.born<.7);
      for(const p of stars){const f=elapsed-p.born;star(p.x+p.dx*f,p.y+p.dy*f+130*f*f,p.r,f*4,1-f/.7)}
    }
    // Slingshot. The preview follows the same fixed-step physics as the shot.
    function makeFlight(){
      const W=520,H=296,R=14,base={x:90,y:224},step=1/120;
      const field=ui('flight'),pen=field.getContext('2d');
      const boards=[
        // stars, elastic planets, wormholes, mines
        [[[183,150],[278,97],[377,65],[462,46]],[[299,232,29],[443,207,20]]],
        [[[154,84],[263,52],[376,126],[465,205],[260,232]],[[213,167,29],[371,221,20],[435,68,17]]],
        [[[158,150],[208,74],[352,54],[442,124],[375,222]],[[267,167,27],[465,235,20]],[[238,69],[400,58]]],
        [[[150,55],[266,88],[403,45],[463,198],[313,230],[157,208]],[[190,123,18],[385,170,25]],[],[[285,158],[450,104]]],
        [[[166,199],[263,220],[417,212],[456,64],[308,55],[158,67]],[[325,156,27],[80,94,21]],[[174,126],[451,151]],[[251,112],[388,92]]],
        [[[109,70],[239,42],[386,63],[459,151],[361,230],[238,168],[173,246]],[[182,108,22],[308,96,16],[297,233,22],[407,146,17]],[],[[102,155],[337,161]]],
        [[[148,202],[230,104],[336,48],[445,83],[462,217],[336,238],[252,199]],[[112,79,21],[309,159,23]],[[182,64],[401,229]],[[226,154],[407,146],[135,139]]],
        [[[142,129],[196,44],[275,128],[362,47],[459,127],[384,213],[267,249],[173,213]],[[205,157,18],[331,182,23],[450,235,18]],[[266,60],[437,176]],[[134,69],[265,191],[379,123]]]
      ];
      let level,items,pads,gates,mines,body,pull,charge=0,shots,chain,recall,tail=[],fx=[],hitAt,lag,points,best,theme,gear=0,sky;
      const hues=['#84ddff','#bd9aff','#ffae92','#69f1cd','#f5a6eb','#93a9ff','#fbbc77','#cdbaff'];
      const taunts=['(๑•̀ㅂ•́)و✧','(ง •̀ω•́)ง','٩(ˊᗜˋ*)و','( •̀ᴗ•́ )و'];
      function round(x,y,r,color,stroke=0,c=pen){
        c.beginPath();c.arc(x,y,r,0,2*pi);
        if(stroke){c.strokeStyle=color;c.lineWidth=stroke;c.stroke()}
        else{c.fillStyle=color;c.fill()}
      }
      function glow(x,y,r,col,c=pen){
        const grad=c.createRadialGradient(x,y,0,x,y,r);grad.addColorStop(0,col);grad.addColorStop(1,col.slice(0,7)+'00');
        c.fillStyle=grad;c.fillRect(x-r,y-r,r*2,r*2);
      }
      function path(points,ink,w=1,c=pen){
        c.beginPath();for(const [x,y] of points)c.lineTo(x,y);
        c.lineWidth=w;c.strokeStyle=ink;c.stroke();
      }
      function caption(str,x,y,ink='#fff',size=14){
        pen.font='bold '+size+'px "Segoe UI",system-ui,sans-serif';pen.fillStyle=ink;pen.textAlign='center';pen.fillText(str,x,y);
      }
      function gem(x,y,r,a=0,col='#ffcf68'){
        pen.save();pen.translate(x,y);pen.rotate(a);pen.beginPath();
        for(let j=0;j<10;j++){const angle=j*pi/5-pi/2,l=j%2?r*.54:r;pen.lineTo(cos(angle)*l,sin(angle)*l)}
        pen.closePath();pen.fillStyle=col;pen.fill();pen.lineWidth=1.6;pen.strokeStyle='#fff2bc';pen.stroke();
        pen.fillStyle='#fff8c7';pen.beginPath();pen.moveTo(0,-r*.9);pen.lineTo(0,0);pen.lineTo(-r*.35,-r*.28);pen.fill();
        pen.restore();
      }
      function background(){
        sky=document.createElement('canvas');sky.width=W*2;sky.height=H*2;
        const c=sky.getContext('2d');c.scale(2,2);
        const grad=c.createLinearGradient(0,0,W,H);
        grad.addColorStop(0,'#0d112b');grad.addColorStop(.53,'#142550');grad.addColorStop(1,'#261a47');
        c.fillStyle=grad;c.fillRect(0,0,W,H);
        glow(382,92,219,theme+'36',c);glow(76,228,190,'#a64ffc44',c);
        for(let j=0;j<230;j++){
          const x=((j*89.478+level*13)%W),y=((j*j*12.62+j*35.57)%H);
          round(x,y,.28+(j%7)*.106,['#faffff99','#c6e6ff88','#bed5ff44'][j%3],0,c);
          if(j%23===1){glow(x,y,9,'#b1cafe55',c);path([[x-2,y],[x+2,y]],'#f0f3ff99',.7,c);path([[x,y-3],[x,y+3]],'#f0f3ff99',.7,c)}
        }
        // Limb of a planet and two atmospheric arcs, all cached per map.
        const sea=c.createLinearGradient(0,239,0,H+30);
        sea.addColorStop(0,theme+'76');sea.addColorStop(.45,'#37295b');sea.addColorStop(1,'#0c132e');
        round(330,1121,864,sea,0,c);
        for(const [r,ink,w] of [[866,theme+'2c',9],[864,theme+'ae',1],[875,theme+'3b',.9],[881,theme+'1c',.7]])round(330,1121,r,ink,w,c);
        path([[0,H-1],[0,1],[W,1],[W,H-1]],theme+'60',3,c);
        for(let j=0;j<13;j++)path([[j*40+6,292],[j*40+33,292]],'#ff8ca698',1.5,c);
      }
      function init(n=Number(book.orbitLevel)||0){
        level=clamp(Math.floor(n),0,boards.length-1);theme=hues[level];gear=Number(book.gear)||0;
        const [gems,bumpers,portals=[],traps=[]]=boards[level];
        items=gems.map(([x,y])=>({x,y,got:false}));
        pads=bumpers.map(([x,y,r])=>({x,y,r,flash:-10}));
        gates=portals.map(([x,y])=>({x,y}));
        mines=traps.map(([x,y])=>({x,y,broken:false}));
        best=Number(book['board'+level])||0;points=0;shots=4;fx=[];lag=0;
        ui('sector').textContent='✦  '+String(level+1).padStart(2,'0')+' / 08';
        ui('prev').disabled=!level;
        ui('next').disabled=level>=Math.min(7,book.orbitMax||0);
        for(const el of ui('gear').children)el.setAttribute('aria-pressed',String(+el.dataset.gear===gear));
        background();ready();draw();
      }
      function ready(){
        enter('aim');pull=null;body={...base,vx:0,vy:0,age:0,lock:0};chain=0;tail=[];hitAt=-10;
        charge=gear===1?2:1;recall=0;update();
      }
      function update(){
        const wings='◆'.repeat(charge)+'◇'.repeat((gear===1?2:1)-charge);
        ui('label').textContent='★ '+items.filter(o=>o.got).length+'/'+items.length+'　'+wings+'　'+points;
        ui('launches').textContent='●'.repeat(shots)+'○'.repeat(4-shots);
        const moving=state==='flying'||state==='fall';
        for(const el of ui('gear').children)el.disabled=moving;
        ui('hint').textContent=state==='clear'?'٩(ˊᗜˋ*)و ✧':state==='fail'?'(×﹏×) ↻':state==='flying'?(charge?'☝  ↗   ✦':'(ﾉ◕ヮ◕)ﾉ*:･ﾟ✧'):state==='fall'?'(╥﹏╥)':pick(taunts);
      }
      function burstAt(x,y,ink,n=10,tag=''){
        for(let i=0;i<n;i++){
          const angle=random()*pi*2,v=30+random()*120;
          fx.push({x,y,ink,age:0,vx:v*cos(angle),vy:v*sin(angle),life:.28+random()*.31});
        }
        if(tag)fx.push({x,y,ink,age:0,vx:0,vy:-43,tag,life:.78});
      }
      function move(o,dt,live){
        o.age+=dt;o.lock-=dt;
        o.vy+=352*dt;o.x+=o.vx*dt;o.y+=o.vy*dt;
        if(o.x<R||o.x>W-R){
          o.x=clamp(o.x,R,W-R);o.vx*=-.95;
          if(live)burstAt(o.x,o.y,theme,4);
        }
        if(o.y<R){o.y=R;o.vy=Math.abs(o.vy)*.94;if(live)burstAt(o.x,o.y,theme,4)}
        for(const b of pads){
          let dx=o.x-b.x,dy=o.y-b.y,d=Math.max(.01,Math.hypot(dx,dy));
          if(d>b.r+R)continue;
          dx/=d;dy/=d;
          o.x=b.x+dx*(b.r+R+.1);o.y=b.y+dy*(b.r+R+.1);
          const vn=o.vx*dx+o.vy*dy;
          if(vn>=0)continue;
          const push=Math.max(300,-vn*1.1)-vn;
          o.vx+=dx*push;o.vy+=dy*push;
          const cap=Math.min(1,690/Math.hypot(o.vx,o.vy));o.vx*=cap;o.vy*=cap;
          if(live){b.flash=elapsed;burstAt(o.x,o.y,theme,9);hitAt=elapsed}
        }
        if(o.lock<=0)for(let j=0;j<gates.length;j++){
          const p=gates[j];if(Math.hypot(p.x-o.x,p.y-o.y)>21)continue;
          const exit=gates[1-j];
          o.x=exit.x;o.y=exit.y;o.lock=.3;
          if(live){tail=[];burstAt(p.x,p.y,'#dbacff');burstAt(o.x,o.y,'#88ffff');unlock(9)}
          break;
        }
        for(const m of mines){
          if(m.broken||Math.hypot(m.x-o.x,m.y-o.y)>26)continue;
          if(gear!==2)return 'burn';
          if(live){m.broken=true;burstAt(m.x,m.y,'#ff9584',16,'+75');points+=75;update()}
        }
        if(o.y>H+R||o.age>7)return 'out';
        if(!live)return;
        for(const obj of items){
          if(obj.got || Math.hypot(obj.x-o.x,obj.y-o.y)>(gear===0?43:26))continue;
          obj.got=true;chain++;const value=100*chain;
          points+=value;hitAt=elapsed;
          burstAt(obj.x,obj.y,'#ffdf8e',13,'×'+chain+'  +'+value);
          if(chain>=4)unlock(8);
          if(items.every(st=>st.got))return 'clear';
          update();
        }
      }
      function end(result){
        pull=null;
        if(result==='clear'){
          enter('clear');points+=shots*150;celebration=true;
          book.orbitMax=Math.max(book.orbitMax||0,Math.min(level+1,7));
          book.orbitLevel=Math.min(7,level+1);
          best=book['board'+level]=Math.max(points,best);
          if(level===7)unlock(10);
          if(shots===3)unlock(11);
          save();
          for(let i=0;i<6;i++)burstAt(55+i*82,58+random()*130,theme,11);
        }else{
          enter(shots?'fall':'fail');recall=result==='burn'?23:7;
          burstAt(body.x,Math.min(body.y,275),'#ff879e',15);
        }
        update();
      }
      function advanceFlight(dt){
        for(const f of fx){f.age+=dt;f.x+=dt*f.vx;f.y+=dt*f.vy;if(!f.tag)f.vy+=dt*128}
        fx=fx.filter(f=>f.age<f.life);
        if(state==='fall' && elapsed-at>.72)ready();
        if(state!=='flying'||pull)return;
        lag+=dt;
        while(lag>=step && state==='flying'){
          lag-=step;const result=move(body,step,true);
          if(result)end(result);
        }
        tail.push({x:body.x,y:body.y});
        if(tail.length>14)tail.shift();
      }
      function coords(e){
        const r=field.getBoundingClientRect();
        return {x:(e.clientX-r.x)*W/r.width,y:(e.clientY-r.y)*H/r.height};
      }
      function impulse(){
        const dx=pull.from.x-pull.to.x,dy=pull.from.y-pull.to.y;
        const dist=Math.hypot(dx,dy),power=Math.min(6.1,640/Math.max(dist,1));
        if(dist>7)return [dx*power,dy*power];
        const x=pull.from.x-body.x,y=pull.from.y-body.y,d=Math.hypot(x,y);
        if(d<22)return null;
        const t=clamp(d/480,.26,.94);
        return [x/t,y/t-176*t];
      }
      function launch(vector){
        if(!vector)return;
        if(state==='flying')charge--;else{shots--;enter('flying')}
        [body.vx,body.vy]=vector;body.age=0;lag=0;
        burstAt(body.x,body.y,theme,8);update();run();
      }
      field.onpointerdown=e=>{
        if(e.button!==0 || pull)return;
        e.preventDefault();field.focus({preventScroll:true});
        if(state==='clear'||state==='fail'){init(state==='clear'?(level+1)%boards.length:level);return}
        if(state!=='aim' && (state!=='flying'||!charge))return;
        field.setPointerCapture(e.pointerId);
        pull={from:coords(e),to:coords(e),id:e.pointerId};field.style.cursor='grabbing';draw();
      };
      field.onpointermove=e=>{if(pull && e.pointerId===pull.id){pull.to=coords(e);draw()}};
      field.onpointerup=e=>{
        if(!pull||e.pointerId!==pull.id)return;
        pull.to=coords(e);const v=impulse();cancel();launch(v);draw();
      };
      function cancel(){pull=null;field.style.cursor='grab'}
      field.onlostpointercapture=()=>{if(pull){cancel();draw();run()}};
      field.onkeydown=e=>{
        if(e.key==='r'||e.key==='R')init(level);
        if(e.key==='Enter' && ['clear','fail'].includes(state))init(state==='clear'?(level+1)%8:level);
      };
      ui('retry').onclick=()=>init(level);
      ui('prev').onclick=()=>init(level-1);
      ui('next').onclick=()=>init(level+1);
      for(const el of ui('gear').children)el.onclick=()=>{
        if(state==='flying'||state==='fall')return;
        gear=book.gear=+el.dataset.gear;save();
        for(const bt of ui('gear').children)bt.setAttribute('aria-pressed',String(+bt.dataset.gear===gear));
        charge=gear===1?2:1;
        if(state==='aim'){update();draw()}
      };
      function pad(b){
        const {x,y,r}=b,flash=clamp(1-(elapsed-b.flash)*4,0,1);
        const f=r+flash*3;
        glow(x,y,f*1.9,'#76eaff52');
        const shade=pen.createRadialGradient(x-f*.4,y-f*.52,0,x,y,f);
        shade.addColorStop(0,'#cbfffa');shade.addColorStop(.2,'#60c9d9');shade.addColorStop(.68,'#245595');shade.addColorStop(1,'#192657');
        round(x,y,f,shade);round(x,y,f,flash?'#fff':'#8dfaf8',2);
        pen.beginPath();pen.ellipse(x,y,f*1.38,f*.31,-.31,.06,pi-.06);pen.lineWidth=2.2;pen.strokeStyle='#a4fbff';pen.stroke();
      }
      function draw(){
        pen.setTransform(2,0,0,2,0,0);pen.drawImage(sky,0,0,W,H);
        pen.lineCap='round';
        pen.setLineDash([2,6]);path(items.map(it=>[it.x,it.y]),'#f9cd8480',1);pen.setLineDash([]);
        pads.forEach(pad);
        for(const [j,p] of gates.entries()){
          const col=j?'#94f8ff':'#de89ff';glow(p.x,p.y,38,col+'a6');
          round(p.x,p.y,18,'#100b30');
          for(let i=0;i<3;i++){
            pen.beginPath();pen.ellipse(p.x,p.y,21+i*1.4,15+i*1.4,elapsed*1.6+i*.72,0,pi*1.59);pen.lineWidth=1.9;pen.strokeStyle=col;pen.stroke();
          }
          caption('↻',p.x,p.y+5,col,15);
        }
        for(const m of mines)if(!m.broken){
          glow(m.x,m.y,32,'#fc38588c');
          for(let i=0;i<8;i++){let a=i*pi/4+elapsed*.6;path([[m.x+cos(a)*10,m.y+sin(a)*10],[m.x+cos(a)*17,m.y+sin(a)*17]],'#ff879c',3)}
          round(m.x,m.y,12,'#791d51');round(m.x,m.y,12,'#ff819b',2);caption('×',m.x,m.y+5,'#ffeef1',16);
        }
        for(const o of items){
          if(o.got){round(o.x,o.y,3,'#f9da8d90');continue}
          glow(o.x,o.y,32,'#ffaf457a');gem(o.x,o.y,13,elapsed*.8+o.x);
        }
        const win=state==='clear',lost=state==='fail',flying=state==='flying';
        if(flying)for(let j=0;j<tail.length;j++){
          const o=tail[j];pen.globalAlpha=.06+j*.026;round(o.x,o.y,j*.73+2,theme);
        }
        pen.globalAlpha=1;
        const x=clamp(body.x,17,W-17),y=clamp(body.y,22,H-21);
        if(pull||state==='aim'){
          const vector=pull?impulse():[427,-366];
          if(vector){
            const o={...body,vx:vector[0],vy:vector[1],age:0};
            for(let i=0;i<128;i++){
              if(move(o,step,false))break;
              if(i%5===0){
                pen.globalAlpha=(1-i/140)*(pull ? .95 : .54);round(o.x,o.y,2.65-i*.01,'#c5f9ff');
              }
            }
            pen.globalAlpha=1;
          }
          if(pull){path([[pull.from.x,pull.from.y],[pull.to.x,pull.to.y]],'#fffffff0',2);round(pull.to.x,pull.to.y,7,theme,2)}
          else{
            path([[x-15,y+12],[x-53,y+42],[x-38,y+41],[x-53,y+42],[x-51,y+29]],'#ffe5a2',2.2);
            round(x-53,y+42,12,'#ffe5a260',1.4);
          }
        }
        if(!win&&!lost){
          const pose=recall|| (pull?16:flying?elapsed-hitAt<.16?19:body.vy<0?17:18:4);
          const sz=state==='aim'?66:52;
          pen.save();pen.translate(x,y);pen.rotate(recall?0:clamp(body.vy*.0008,-.4,.4));
          if(body.vx<0)pen.scale(-1,1);
          if(flying && gear===2)glow(0,0,43,'#ff652e9a');
          if(flying && gear===0)round(0,0,42,'#baeeff40',1);
          stamp(pen,pose,0,sz/2,sz);pen.restore();
        }
        if(chain>1 && flying)caption('×'+chain,x,Math.max(17,y-29),'#ffe799',16);
        for(const f of fx){
          pen.globalAlpha=Math.min(1,(1-f.age/f.life)*2);
          if(f.tag)caption(f.tag,clamp(f.x,45,W-45),Math.max(16,f.y-12),f.ink,14);
          else round(f.x,f.y,2.5*(1-f.age/f.life),f.ink);
        }
        pen.globalAlpha=1;
        if(win||lost){
          pen.fillStyle='#080b24b0';pen.fillRect(0,0,W,H);
          stamp(pen,win?31:recall,260,156,132);
          caption(win?'٩(ˊᗜˋ*)و ✧':'(っ °Д °;)っ',260,181,'#fff2ce',21);
          caption('★ '+points+'    ♛ '+best,260,209,theme,17);
          round(260,248,19,theme);caption(win?'▶':'↻',260,255,'#192044',20);
        }
      }
      function running(){return !pull && (state==='flying'||state==='fall'||fx.length>0)}
      return {init,draw,advance:advanceFlight,running,cancel,info:()=>({level:level+1,shots,charge,chain,points,gear})};
    }

    const flight=makeFlight();
    ui('slingshot').onclick=()=>open('sling');
    ui('slingshot').onpointerenter=()=>talk(18,'ε=ε=ε= (っ•̀ω•́)っ ✦');
    function loop(){
      handle=0;
      if(!active() || document.hidden || !document.hasFocus() || (arena.hidden && !pin())){prev=0;return}
      const now=performance.now(),dt=prev?Math.min(.065,(now-prev)/1000):0;
      prev=now;elapsed+=dt;
      if(pin()){
        flight.advance(dt);flight.draw();
        if(flight.running())handle=setTimeout(loop,20);
        else prev=0;
        return;
      }
      advance(dt);paint();
      if(!['ready','lost','won'].includes(state)||stars.length)handle=setTimeout(loop,30);
      else prev=0;
    }
    function run(){if(!handle && active() && (!arena.hidden||pin()))handle=setTimeout(loop,16)}
    function suspend(){
      clearTimeout(handle);handle=0;prev=0;
      if(pin())flight.cancel();
    }
    function resume(){
      if(pin()){if(flight.running())run();return}
      if(!['ready','lost','won'].includes(state)||stars.length)run();
    }
    return {active,open,close,unlock,run:resume,suspend,locate,info:()=>({mode,state,score,stamps:count(),flight:pin()?flight.info():null})};
  }

  const den=createDen();
  const gamepad=pet.shadowRoot.getElementById('play');
  const pick=a=>a[Math.floor(Math.random()*a.length)];
  let taps=0,lastTap=-Infinity,quietUntil=0,throwSpeed=0,vertical=0,bounces=0,roll=0;
  let hovered=false,hoverUntil=0,idleDeck=[],lastInvitation=-90;
  function stamp(c,i,cx,base,size){
    if(i>=16 && sheet.naturalHeight<2400)i=[4,6,6,6,4,4,6,7,5,5,5,4,4,6,4,6][i-16]||4;
    const [sx,sy,w,h]=frames[i],ratio=size/Math.max(318,w,h);
    c.drawImage(sheet,sx,sy+(i>=16?1254:0),w,h,cx-w*ratio*.5,base-h*ratio,w*ratio,h*ratio);
  }
  function draw(i,up=0,angle=0) {
    if(!loaded)return;
    if(i!==lastFrame) {
      ctx.clearRect(0,0,176,176);
      ctx.imageSmoothingQuality='high';
      stamp(ctx,i,88,174,171);
      lastFrame=i;
    }
    button.firstChild.style.transform='rotate('+angle.toFixed(1)+'deg) scaleX('+face+')';
    pet.style.transform='translate3d('+x.toFixed(1)+'px,'+(-up).toFixed(1)+'px,0)';
    const side=x<span*.5?1:-1;
    const anchor=clamp(x+39,72,Math.max(72,span+6))-x;
    bubble.style.left=anchor+'px';
    gamepad.style.left=side===1?'66px':'-16px';
  }
  function burst(symbol) {
    if(paused()||button.childElementCount>12)return;
    for(let i=-2;i<=2;i++) {
      const star=document.createElement('i');star.textContent=symbol;button.append(star);
      star.animate([{opacity:0,transform:'scale(.4)'},{opacity:1,offset:.22},
        {opacity:0,transform:'translate('+i*21+'px,'+(-65+Math.abs(i)*14)+'px) rotate('+i*16+'deg)'}],
        {duration:800+Math.abs(i)*60,easing:'ease-out'}).onfinish=()=>star.remove();
    }
  }
  function react(name,ms,text='') {
    if(den.active() || resumeFrame!==null || settling || !enabled() || paused() || drag || document.hidden || !root || !loaded)return;
    stage=name;since=clock;until=clock+ms/1000;bubble.textContent=text;hit=false;
    if(name==='jump')burst('♥');
    wake();
  }
  function play(name,ms,text){
    quietUntil=clock+ms/1000+.45;
    react(name,ms,text);
  }
  function scene(force=false) {
    if(!force && clock-lastScene<17)return;
    if(prefs.mode==='cosmos' && (prefs.cosmosFeed||force)){
      react('orbit',3200,'✦');lastScene=clock;
    }else if(prefs.mode==='aquarium'){
      react('feed',3600);lastScene=clock;
    }else if(force)react('trip',2600,'(×_×)');
  }
  function next(){
    if(away){react('off',4500,away);return}
    if(stage==='nap'){react('stretch',1900,'(っ﹏-) .｡o');return}
    if(stage==='pout'){react('peek',2000,'┤･ω･)？');return}
    if(stage==='trip'||stage==='toss'||stage==='drop'||stage==='wet'){react('rest',1800);return}
    if(stage==='walk'||stage==='idle'){
      if(clock-lastInvitation>70){
        lastInvitation=clock;react('peek',3700,pick(['(っ˙꒳˙)っ 🎮','(◕ᴗ◕✿)？','(¬‿¬) ✧']));return;
      }
      if(!idleDeck.length){
        idleDeck=['nap','peek','patrol','stretch','tea','read','rest','sneeze','star','rest','cake'];
        for(let i=idleDeck.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[idleDeck[i],idleDeck[j]]=[idleDeck[j],idleDeck[i]]}
      }
      const s=idleDeck.pop();
      react(s,({nap:6400,stretch:1700,patrol:3500,star:3000,sneeze:2700})[s]||3300,s==='nap'?'z Z':s==='star'?'✦':'');return;
    }
    react('walk',2800+Math.random()*4200);
  }
  function tick(){
    timer=undefined;
    if(disposed||den.active()||document.hidden||!root?.isConnected||!loaded||!enabled()||paused()||drag)return;
    const now=performance.now(),dt=last?Math.min(.14,(now-last)/1000):0;
    last=now;clock+=dt;
    if(clock>=until)next();
    const t=clock-since;
    let pose=4,up=0,speed=0,angle=0,fast=false;
    const arc=(mid,duration,height)=>height*Math.max(0,1-((t-mid)/duration)**2);
    const sayOnce=(words,icon)=>{if(!hit){hit=true;bubble.textContent=words;if(icon)burst(icon)}};
    switch(stage){
      case 'walk':
        if(hovered && clock<hoverUntil){pose=4;angle=face*5;break}
        pose=Math.floor(t*6)%4;up=2*Math.abs(Math.sin(t*Math.PI*3));speed=32;break;
      case 'rest':pose=5;up=-8+Math.sin(3*t)*1.5;break;
      case 'read':pose=t%2<1.78?8:4;angle=2*Math.sin(t*3);break;
      case 'work':pose=t%1.6<1.42?9:4;up=Math.abs(Math.sin(t*15))*1.5;break;
      case 'pack':pose=11;up=4*Math.abs(Math.sin(t*5));break;
      case 'off':pose=15;speed=13;up=1.6*Math.abs(Math.sin(t*6));break;
      case 'jump':pose=t<.12?16:t<.98?6:29;up=arc(.52,.40,35);fast=true;break;
      case 'toss':pose=t<.32?9:t<1.5?10:30;angle=t<.55?6*Math.sin(26*t):0;break;
      case 'trip':pose=t<.17?2:t<1.8?7:16;speed=t<.37?66*(1-t/.37):0;up=t<.17?5:-2;break;
      case 'drop':{
        fast=true;
        if(bounces<2){
          vertical-=1060*dt;lift+=vertical*dt;x+=throwSpeed*dt;
          if(x<0||x>span){x=clamp(x,0,span);throwSpeed*=-.57;face=throwSpeed>0?1:-1}
          if(lift<=0 && vertical<=0){
            lift=0;vertical=-vertical*.27;throwSpeed*=.56;bounces++;
            if(bounces===1){burst('✦');bubble.textContent=pick(['(ノ°Д°)ノ','(＠_＠;)','(￣▽￣)ゞ'])}
            if(vertical<48)bounces=2;
          }
          roll+=dt*throwSpeed*.09;
        }
        pose=bounces?7:vertical>0?17:18;up=lift;angle=bounces?0:clamp(roll,-30,30);
        break;
      }
      case 'orbit':pose=14;up=9+18*Math.sin(t*.96);speed=12+170*Math.exp(-(((t-1.8)/.46)**2));
        if(t>1.45)sayOnce('✦','✦');break;
      case 'feed':pose=t<1.9?12:13;
        if(t>.32&&!hit){hit=true;const r=button.getBoundingClientRect();aquarium.feedAt?.((r.left+r.width*(face===1 ? .8 : .2))/innerWidth,r.top/innerHeight)}
        if(t>1.9&&hit){hit=false;stage='wet';aquarium.splash?.();burst('◌')}
        break;
      case 'wet':pose=13;up=arc(2.18,.28,14);break;
      case 'tea':pose=t<.2?5:24;angle=-4*face*Math.sin(t*4);if(t>1.95)sayOnce('( ˘ڡ˘ )','◌');break;
      case 'cake':pose=t<.24?4:25;up=2*Math.abs(Math.sin(t*8));if(t>1.9)sayOnce('(๑>ڡ<๑)','♡');break;
      case 'nap':pose=t<.65?27:26;angle=1.8*Math.sin(t*2);break;
      case 'stretch':pose=t<.25?26:t<1.38?27:4;up=arc(.87,.50,5);break;
      case 'peek':pose=t%1.55<.92?28:4;angle=face*6*Math.sin(t*4);break;
      case 'sneeze':
      case 'fire':
        pose=t<.45?20:t<.93?21:t<1.58?22:23;fast=t<1.8;
        if(t>.92 && t<1.58){speed=-25;angle=face*-5}
        if(t>1.58)sayOnce(stage==='sneeze'?'( >д<)､;':'( ꒪⌓꒪)','✷');break;
      case 'laugh':pose=29;angle=Math.sin(20*t)*6;up=Math.abs(Math.sin(9*t))*5;break;
      case 'pout':pose=30;angle=Math.sin(t*17)*Math.max(0,6-10*t);break;
      case 'dodge':pose=t<.16?16:t<.82?18:28;speed=t<.82?155:0;up=arc(.49,.34,37);break;
      case 'star':pose=t<.25?16:t<.66?17:t<1.08?18:19;up=arc(.69,.44,52);speed=t>.25&&t<1.13?103:0;
        if(t>1.08)sayOnce('(つ≧▽≦)つ★','✦');break;
      case 'patrol':pose=t<.25?16:t<.59?17:t>3.18?16:Math.sin(t*10)>0?18:17;
        up=Math.max(0,Math.min(1,(t-.25)*3,(3.18-t)*3))*(30+9*Math.sin(t*5));speed=up>0?84:0;break;
      case 'crown':pose=31;up=arc(.46,.4,17);if(t>.35)sayOnce('♛ (￣▽￣)','✧');break;
    }
    if(speed){
      x+=dt*speed*face;
      if(x>=span||x<=0){if(speed>0)face=x>=span?-1:1;x=clamp(x,0,span)}
    }
    draw(pose,up,angle);
    if(!timer)timer=setTimeout(tick,!document.hasFocus()?140:fast||speed||up>0||stage==='wet'||stage==='laugh'?33:stage==='nap'?180:95);
  }
  function wake(){if(!disposed && !den.active() && !settling && !timer && !drag && !paused() && !document.hidden)timer=setTimeout(tick,32)}
  function petHead(){
    if(paused()){den.open();return}
    taps=clock-lastTap<2.2?taps+1:1;lastTap=clock;
    if(stage==='nap'){play('stretch',1800,'(つω－)｡o');return}
    if(stage==='pout'&&taps===1){play('laugh',1800,'(｡•̀ᴗ-)✧');return}
    if(taps===1)play('jump',1450,pick(['♥','(⁄ ⁄•⁄ω⁄•⁄ ⁄)','( •̀ᴗ•́ )و']));
    else if(taps===2)play('laugh',1750,'(≧▽≦)♡');
    else if(taps===3)play('pout',2300,'(｡•̀︿•́｡)');
    else if(taps===4)play('dodge',1800,'ε≡(っ≧ω≦)っ');
    else{taps=0;play('fire',3000,'(╬ಠ益ಠ)')}
  }
  gamepad.onclick=e=>{e.stopPropagation();den.open()};
  button.oncontextmenu=e=>{e.preventDefault();e.stopPropagation();den.open()};
  button.onpointerenter=()=>{hovered=true;hoverUntil=clock+3};
  button.onpointerleave=()=>{hovered=false};
  button.onpointerdown=e=>{
    if(e.button!==0 || drag)return;
    e.preventDefault();
    if(paused()){den.open();return}
    button.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,start:x,lastX:e.clientX,lastY:e.clientY,time:e.timeStamp,vx:0,vy:0,moved:false,rubs:0,dir:0};
    lift=0;bubble.textContent='';
  };
  button.onpointermove=e=>{
    if(!drag||drag.id!==e.pointerId)return;
    const dx=e.clientX-drag.lastX,dy=e.clientY-drag.lastY,dt=Math.max(8,e.timeStamp-drag.time);
    const dir=Math.sign(dx);
    if(Math.abs(dx)>2 && dir!==drag.dir){drag.rubs++;drag.dir=dir}
    if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>5)drag.moved=true;
    if(drag.moved){
      x=clamp(drag.start+e.clientX-drag.x,0,span);lift=clamp(drag.y-e.clientY,0,innerHeight*.56);
      drag.vx=.53*drag.vx+.47*dx*1000/dt;drag.vy=.53*drag.vy-.47*dy*1000/dt;
      draw(drag.rubs>=5?29:17,lift,clamp(-drag.vx/35,-24,24));
      if(drag.rubs===5 && !bubble.textContent){bubble.textContent='(＠_＠;)';burst('✦')}
    }
    drag.time=e.timeStamp;drag.lastX=e.clientX;drag.lastY=e.clientY;
  };
  button.onlostpointercapture=e=>{
    if(!drag||drag.id!==e.pointerId)return;
    const d=drag;drag=null;
    if(!d.moved){petHead();return}
    if(d.rubs>=5 && lift<34){play('laugh',2050,'(≧∇≦)ﾉ');burst('♥');return}
    const fresh=e.timeStamp-d.time<105;
    throwSpeed=fresh?clamp(d.vx,-820,820):0;roll=0;bounces=0;
    vertical=fresh?clamp(d.vy,-450,Math.min(520,Math.sqrt(Math.max(0,innerHeight*.63-lift)*2120))):0;
    if(Math.abs(throwSpeed)>30)face=throwSpeed<0?-1:1;
    play('drop',2550,'Σ(っ°Д°;)っ');
    if(lift+Math.max(0,vertical)**2/2120>125)den.unlock(7);
  };
  button.onclick=e=>{if(e.detail===0)petHead()};
  button.onkeydown=e=>{if(e.key==='ArrowDown'||e.key==='ContextMenu'){e.preventDefault();den.open()}};

  function receive(usage,meteors=false) {
    if(!enabled() || document.hidden || !loaded || paused() || drag)return;
    const actions=usage.actions||[];
    if(den.active() || clock<quietUntil || away || stage==='drop')return;
    if(actions.includes('pack'))return react('pack',3600,'(ง •̀_•́)ง ↓');
    if(actions.includes('error')){
      const repeat=clock-lastError<35;lastError=clock;
      return react(repeat?'toss':'trip',2600,repeat?'(╯°□°)╯︵ ┻━┻':'(×_×)');
    }
    if(clock<until && !['idle','walk','rest','work','read'].includes(stage))return;
    if(clock-lastScene>=17 && (prefs.mode==='cosmos' && meteors ||
       prefs.mode==='aquarium' && usage.events?.some(e=>e.tokens>=10000)))scene();
    else if(actions.includes('ok') && clock-lastSuccess>15){lastSuccess=clock;react('jump',1500,'٩(ˊᗜˋ*)و')}
    else if(actions.includes('read'))react('read',2600);
    else if(actions.includes('work')||actions.includes('ok'))react('work',2300);
  }
  function limits(rate) {
    const exhausted=[rate?.primary_window,rate?.secondary_window].filter(w=>w?.used_percent>=100);
    const at=Math.max(...exhausted.map(w=>w.reset_at||0));
    away=exhausted.length?(at>Date.now()/1000?'(－ω－) '+new Date(at*1000).toTimeString().slice(0,5)+' ↻':'(－ω－) zzZ'):'';
    if(away && stage!=='off')react('off',4500,away);
    if(!away && stage==='off')until=0;
  }
  let settling,resumeFrame=null;
  function switched(){
    den.suspend();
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
    if(!active || !root){den.close();pet.remove();dial.remove();drag=null;return}
    syncDial();
    if(!enabled()){den.close();pet.remove();drag=null;return}
    if(den.active()){den.locate();if(document.hasFocus())den.run();return}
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
  return {refresh,receive,limits,openPlay:()=>den.open(),load(url){sheet.src=url},scene:()=>scene(true),preview:()=>react('trip',2400,'(×_×)'),
    diagnostics:()=>({stage,play:den.info(),loaded,pose:lastFrame,pet:pet.isConnected,slider:dial.isConnected,model,levels,nativeEffort}),
    dispose(){disposed=true;den.close();clearInterval(scan);clearTimeout(timer);sheet.onload=null;pet.remove();dial.remove();
      clearTimeout(settling);
      if(resumeFrame!==null)cancelAnimationFrame(resumeFrame);
      document.removeEventListener('visibilitychange',switched);
      window.removeEventListener('focus',switched);
      window.removeEventListener('blur',switched);
      motion.removeEventListener('change',refresh)}
  };
}