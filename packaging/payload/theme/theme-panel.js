// Keep both shadow hosts in the document so React can replace a composer without
// tearing down the isolated account controls. Only the spacer lives inside React.
function mountComposerBar(usage, switcher, panel) {
  const bar=document.createElement('div');
  bar.id='ken-glass-composer-bar';
  bar.style.cssText='position:fixed;z-index:2147482900;display:flex;align-items:center;justify-content:space-between;pointer-events:none;-webkit-app-region:no-drag;gap:6px;container:glass-bar / inline-size;';
  const space=document.createElement('div');
  space.id='ken-glass-bar-space';
  space.setAttribute('aria-hidden','true');
  space.style.cssText='pointer-events:none;flex:none;box-sizing:border-box;height:34px;anchor-name:--ken-glass-bar-space;';
  const anchored=CSS.supports('top:anchor(--ken-glass-bar-space top)');
  bar.append(usage,switcher);
  document.body.append(bar);
  let current,frame,disposed=false;
  function placePanel(){
    if(panel.hidden)return;
    const r=switcher.getBoundingClientRect();
    const width=Math.min(420,innerWidth-24);
    const above=r.top-20,below=innerHeight-r.bottom-20;
    const up=above>=Math.min(560,below);
    const right=Math.max(12,Math.min(innerWidth-r.right,innerWidth-width-12));
    panel.style.right=right+'px';
    panel.style.top=up?'auto':r.bottom+8+'px';
    panel.style.bottom=up?(innerHeight-r.top+8)+'px':'auto';
    panel.style.maxHeight=Math.min(900,Math.max(120,up?above:below))+'px';
    panel.style.setProperty('--enter-y',up?'5px':'-5px');
  }
  function position(){
    frame=undefined;
    if(disposed || document.hidden)return;
    if(current?.isConnected && current.offsetWidth && space.isConnected){
      if(!anchored){
        const r=space.getBoundingClientRect();
        Object.assign(bar.style,{left:r.left+'px',right:'auto',width:r.width+'px',top:r.top+6+'px',bottom:'auto'});
      }
    }else if(current){attach(null);return}
    placePanel();
  }
  function schedule(){
    if(!disposed && !frame && !document.hidden)frame=requestAnimationFrame(position);
  }
  const observer=new ResizeObserver(schedule);
  function attach(composer){
    const target=composer?.closest('[data-codex-composer-root]')||composer?.parentElement;
    if(current===composer && space.parentElement===target && (target || bar.style.bottom))return;
    current=composer;
    observer.disconnect();
    if(target){
      const thread=!!target.closest('[data-thread-scroll-footer]');
      space.style.marginBottom=thread?'calc(8px - var(--thread-composer-bottom-inset, 16px))':'0px';
      target.append(space);
      observer.observe(target);
      observer.observe(space);
      if(anchored)Object.assign(bar.style,{positionAnchor:'--ken-glass-bar-space',left:'anchor(left)',right:'anchor(right)',width:'auto',top:'calc(anchor(top) + 6px)',bottom:'auto'});
    }else{
      space.remove();
      Object.assign(bar.style,{positionAnchor:'auto',left:'auto',right:'12px',width:'min(480px, calc(100vw - 24px))',top:'auto',bottom:'10px'});
    }
    schedule();
  }
  attach(null);
  window.addEventListener('resize',schedule);
  document.addEventListener('visibilitychange',schedule);
  return {attach,placePanel,dispose(){
    disposed=true;observer.disconnect();cancelAnimationFrame(frame);
    window.removeEventListener('resize',schedule);
    document.removeEventListener('visibilitychange',schedule);
    space.remove();bar.remove();
  }};
}

// Uses the application's own query cache and confirmation flow; never calls reset APIs.
function installUsageShortcuts(onLimits) {
  window.__kenUsageShortcuts?.dispose();
  const host = document.createElement('div');
  host.id = 'ken-usage-shortcuts';
  const shadow = host.attachShadow({mode:'open'});
  shadow.innerHTML = `<style>
    :host{display:block;pointer-events:auto;-webkit-app-region:no-drag;color:var(--kg-primary,#eee);font:12px/1.3 "Segoe UI","Microsoft JhengHei",sans-serif}
    nav{display:flex;gap:6px;white-space:nowrap;align-items:center}button{font:inherit;color:inherit;cursor:pointer;display:flex;align-items:center;gap:7px;height:28px;padding:0 11px;border:1px solid var(--kg-stroke,#ffffff25);border-radius:9px;background:color-mix(in srgb,var(--kg-menu,#17202b) 60%,transparent);backdrop-filter:blur(24px) saturate(135%);-webkit-app-region:no-drag}
    button:hover{background:var(--kg-hover,#ffffff25)}button:focus-visible{outline:2px solid var(--kg-focus,#9df)}strong{font-weight:600;font-variant-numeric:tabular-nums}span{opacity:.8}.meter{width:34px;height:3px;background:#8885;border-radius:3px;overflow:hidden}.meter i{display:block;height:100%;background:var(--kg-link,#98d4e4);width:0;transition:width .3s}
    button:disabled{opacity:.55;cursor:wait}@container glass-bar (width < 510px){button{padding:0 8px;gap:5px}.meter{width:26px}}
    @container glass-bar (width < 442px){.meter{display:none}button{padding:0 6px;gap:4px}nav{gap:4px}}
    @container glass-bar (width < 360px){button{padding:0 5px;gap:3px;font-size:11px}#reset span{display:none}}
    @container glass-bar (width < 313px){span{display:none}}
    @container glass-bar (width < 242px){nav{gap:2px}button{padding:0 3px;font-size:10px}}
    :host-context(html[data-ken-glass]) {
      & button {border-radius:8px;border-color:var(--kg-frost-border);background:var(--kg-frost-film),var(--kg-frost-control);box-shadow:var(--kg-frost-control-shadow);backdrop-filter:none}
      & button:hover:not(:disabled) {background-color:var(--kg-frost-hover)}
      & button:active:not(:disabled) {box-shadow:var(--kg-frost-pressed-shadow)}
    }
  </style><nav aria-label="額度快捷區"><button id="primary" title="讀取 5 小時額度"><span>5 小時</span><strong>—</strong><b class="meter"><i></i></b></button><button id="weekly" title="讀取每週額度"><span>每週</span><strong>—</strong><b class="meter"><i></i></b></button><button id="reset" title="開啟原生重置券視窗；仍需確認"><span>重置券</span><strong>—</strong></button></nav>`;
  document.body.append(host);
  let client, unsubscribe, disposed = false, busy = false, updatedAt = 0;
  const button = () => document.querySelector('[aria-label="開啟個人檔案選單"],[aria-label="Open profile menu"]');
  const fiber = node => node?.[Object.keys(node).find(k => k.startsWith('__reactFiber$'))];
  function discoverClient() {
    for (let f = fiber(button()); f; f = f.return) {
      const v = f.memoizedProps?.value || f.memoizedProps?.client;
      if (typeof v?.getQueryCache === 'function') return v;
    }
  }
  const nativeMenu = () => { const id = button()?.getAttribute('aria-controls'); return id ? document.getElementById(id) : null; };
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  function select(node) {
    for (let f = fiber(node); f; f = f.return) {
      if (typeof f.memoizedProps?.onSelect === 'function') {
        f.memoizedProps.onSelect({defaultPrevented:false,preventDefault(){this.defaultPrevented=true;},stopPropagation(){}});
        return true;
      }
      if (f.stateNode === nativeMenu()) break;
    }
    return false;
  }
  async function openNative(reset = false) {
    if (busy || disposed) return;
    busy = true;
    try {
      const b = button();
      if (!b) throw Error('找不到原生帳號選單');
      if (b.getAttribute('aria-expanded') !== 'true') b.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0,pointerType:'mouse'}));
      for (let n=0;n<20&&!nativeMenu();n++) await wait(50);
      const menu = nativeMenu();
      if (!menu) throw Error('原生選單未開啟');
      const usage = [...menu.querySelectorAll('[role="menuitem"]')].find(e => /^(剩餘用量|Usage|Remaining usage)$/.test(e.innerText.trim()));
      if (usage && usage.parentElement.dataset.state !== 'open') select(usage);
      if (reset) {
        let target;
        for (let n=0;n<20&&!target;n++) {
          target = [...menu.querySelectorAll('[role="menuitem"],button')].find(e => /可用重置|resets? available|available resets?/i.test(e.innerText) && e.children.length < 10);
          if (!target) await wait(50);
        }
        if (!target) throw Error('重置入口尚未就緒，請在原生用量區開啟');
        target.click();
      }
    } catch (error) {
      shadow.getElementById('reset').title = error.message;
    } finally { busy = false; }
  }
  function usageQuery(allowEmpty = false) {
    const queries = client.getQueryCache().findAll({queryKey:['rate-limit-status']})
      .filter(q => q.queryKey[1] !== 'image-generation' && (allowEmpty || q.state.data?.rate_limit));
    return queries.find(q => q.getObserversCount() > 0) || queries.find(q => q.queryKey.length === 1);
  }
  async function readLimits(force = false) {
    connect();
    let query = client && usageQuery(force);
    if (force && query) {
      await client.refetchQueries({queryKey:query.queryKey,exact:true},{throwOnError:true});
      query = usageQuery();
    }
    const data = query?.state.data;
    if (!data) return null;
    const windowInfo = value => value ? {
      usedPercent: value.used_percent,
      windowDurationMins: value.limit_window_seconds ? value.limit_window_seconds / 60 : null
    } : null;
    return {
      accountId: data.account_id,
      rateLimits: {
        planType: data.plan_type,
        primary: windowInfo(data.rate_limit?.primary_window),
        secondary: windowInfo(data.rate_limit?.secondary_window)
      },
      rateLimitResetCredits: {availableCount: data.rate_limit_reset_credits?.available_count},
      updatedAt: query.state.dataUpdatedAt
    };
  }
  function quotaWindows(rate) {
    const first = rate?.primary_window, second = rate?.secondary_window;
    function pick(seconds, fallback) {
      return [first, second].find(win => Number(win?.limit_window_seconds) === seconds)
        ?? (fallback?.limit_window_seconds == null ? fallback : null);
    }
    return {primary: pick(18000, first), weekly: pick(604800, second)};
  }
  let lastQuota;
  function render() {
    if (disposed || !client || (document.hidden && lastQuota !== undefined) || refreshFrame!==null || refreshTimer) return;
    const query = usageQuery();
    const data = query?.state.data;
    updatedAt = query?.state.dataUpdatedAt || 0;
    // Some cache updates mutate a window in place. Compare the values we show.
    const {primary, weekly} = quotaWindows(data?.rate_limit);
    const quota = JSON.stringify([primary?.used_percent, primary?.reset_at, weekly?.used_percent,
      weekly?.reset_at, data?.rate_limit_reset_credits?.available_count]);
    if (quota === lastQuota) return;
    lastQuota = quota;
    onLimits(data?.rate_limit);
    for (const [id,win] of [['primary',primary],['weekly',weekly]]) {
      const b = shadow.getElementById(id), value = Number.isFinite(win?.used_percent) ? Math.max(0,Math.min(100,100-win.used_percent)) : null;
      b.querySelector('strong').textContent = value == null ? '—' : `${Math.round(value)}%`;
      b.querySelector('i').style.width = `${value ?? 0}%`;
      const label = id === 'primary' ? '5 小時' : '每週';
      const reset = Number.isFinite(win?.reset_at) ? new Date(win.reset_at*1000).toLocaleString() : '尚無資料';
      b.title = `${label}剩餘 ${value == null ? '尚無資料' : Math.round(value)+'%'}\n恢復時間：${reset}\n點擊查看原生用量明細`;
      b.setAttribute('aria-label',b.title);
    }
    const reset = shadow.getElementById('reset'), count = data?.rate_limit_reset_credits?.available_count;
    reset.querySelector('strong').textContent = Number.isFinite(count) ? `${count} 次` : '—';
    reset.title = `重置券 ${Number.isFinite(count) ? count+' 次' : '尚無資料'}；點擊開啟原生視窗，仍需確認`;
    reset.setAttribute('aria-label',reset.title);
  }
  function connect() {
    if (disposed) return;
    const next = discoverClient();
    if (next && next !== client) {
      unsubscribe?.(); client = next;
      unsubscribe = client.getQueryCache().subscribe(event => {if(event.query?.queryKey?.[0] === 'rate-limit-status') render();});
    }
    render();
  }
  function refresh() {
    connect();
    const query = client && usageQuery();
    if (query && !document.hidden && Date.now()-updatedAt>60000) client.refetchQueries({queryKey:query.queryKey,exact:true,type:'active'}).catch(()=>{});
  }
  shadow.getElementById('primary').onclick = () => openNative();
  shadow.getElementById('weekly').onclick = () => openNative();
  shadow.getElementById('reset').onclick = () => openNative(true);
  let refreshTimer,refreshFrame=null;
  function deferRefresh(){
    clearTimeout(refreshTimer);refreshTimer=undefined;
    if(refreshFrame!==null)cancelAnimationFrame(refreshFrame);
    refreshFrame=null;
    if(!document.hidden)refreshFrame=requestAnimationFrame(()=>{
      refreshFrame=null;
      refreshTimer=setTimeout(()=>{refreshTimer=undefined;refresh()},720);
    });
  }
  const timer = setInterval(()=>{if(!document.hidden && refreshFrame===null && !refreshTimer)refresh()},60000);
  const retry = setInterval(()=>{if(!client && !document.hidden && refreshFrame===null && !refreshTimer)connect()},3000);
  window.addEventListener('focus',deferRefresh);
  document.addEventListener('visibilitychange',deferRefresh);
  window.__kenUsageShortcuts = {readLimits,getDiagnostics:()=>({connected:!!client,updatedAt,buttons:[...shadow.querySelectorAll('button')].map(e=>({text:e.textContent,title:e.title}))}),dispose(){disposed=true;clearInterval(timer);clearInterval(retry);unsubscribe?.();clearTimeout(refreshTimer);if(refreshFrame!==null)cancelAnimationFrame(refreshFrame);window.removeEventListener('focus',deferRefresh);document.removeEventListener('visibilitychange',deferRefresh);host.remove();delete window.__kenUsageShortcuts;}};
  connect();
}

// Runs only in the Codex main renderer. Images stay in local IndexedDB.
(function installGlass(css, appearanceFor, presets, panelCss, createAquarium, aquariumImage, fishAtlas, reefAtlas, createCosmos, galaxyImage, exoticAtlas, createCompanion) {
  // OTA does not restart the account isolated world. Preserve its toolbar node
  // (and closure) while replacing the theme button and the rest of the panel.
  const priorToolbar=document.getElementById('ken-glass-switcher')?.shadowRoot?.getElementById('glass-toolbar');
  window.__kenGlassPanel?.dispose(false);

  for (const id of ['ken-desktop-test', 'ken-glass-foreground', 'ken-glass-background', 'ken-glass-switcher']) {
    document.getElementById(id)?.remove();
  }
  const root = document.documentElement;
  const compatibility = window.__kenGlassWin10Compat === true;
  if (window.__kenGlassOriginalTheme === undefined) window.__kenGlassOriginalTheme = root.getAttribute('data-theme');
  const key = 'ken-glass-preferences-v1';
  const firstColors = {base:'#111d30', left:'#3b91b3', right:'#7e55a7'};
  let saved;
  try { saved = JSON.parse(localStorage.getItem(key) || '{}'); } catch { saved = {}; }
  const prefs = {astra:true,effortSlider:true,autoUpdate:true,mode:'clear', opacity:82, keepForeground:true, backgroundOpacity:45, backgroundBlur:false, imageShade:28, surfaceStrength:50, aquariumMotion:true, aquariumOpacity:85, cosmosMotion:true, cosmosOpacity:90, ...saved};
  prefs.mode = {desktop:'clear', silver:'clear', blue:'color'}[prefs.mode] || prefs.mode;
  if (!['clear', 'color', 'image', 'aquarium', 'cosmos', 'original'].includes(prefs.mode)) prefs.mode = 'clear';
  prefs.aquariumMotion = prefs.aquariumMotion !== false;
  prefs.sardines = prefs.sardines !== false;
  const oceanScenes=Array.isArray(aquariumImage)?aquariumImage:[{id:'original',name:'深海微光',description:'冷光與銀影，安靜的深藍。',url:aquariumImage}];
  prefs.aquariumScene=oceanScenes.some(scene=>scene.id===prefs.aquariumScene)?prefs.aquariumScene:'original';
  prefs.cosmosMotion = prefs.cosmosMotion !== false;
  prefs.cosmosScene = prefs.cosmosScene === 'galaxy' ? 'galaxy' : 'orbit';
  prefs.cosmosFeed = prefs.cosmosFeed !== false;
  const skyName = () => prefs.cosmosScene === 'orbit' ? '星環遠航' : '銀河星海';
  const number = (value, min, max, fallback) => Number.isFinite(Number(value)) ? Math.max(min, Math.min(max, Number(value))) : fallback;
  prefs.opacity = number(prefs.opacity, 55, 100, 82);
  prefs.backgroundOpacity = number(prefs.backgroundOpacity, 0, 100, 45);
  prefs.aquariumOpacity = number(prefs.aquariumOpacity, 0, 100, 85);
  prefs.aquariumFishCount = Math.round(number(prefs.aquariumFishCount, 14, 90, 60));
  prefs.cosmosOpacity = number(prefs.cosmosOpacity, 0, 100, 90);
  prefs.imageShade = number(prefs.imageShade, 0, 65, 28);
  prefs.surfaceStrength = number(prefs.surfaceStrength, 0, 100, 50);
  prefs.keepForeground = prefs.keepForeground === true;
  prefs.backgroundBlur = prefs.backgroundBlur === true;
  prefs.colors = {...firstColors, ...saved?.colors};
  for (const k of Object.keys(firstColors)) {
    if (!/^#[0-9a-f]{6}$/i.test(prefs.colors[k])) prefs.colors[k] = firstColors[k];
  }
  let imageURL = '', disposed = false, expectedTheme = 'dark', nativeSignature = '', nativeFailed = false, nativePending = false;
  let style = document.getElementById('ken-codex-glass');
  if (!style) { style = document.createElement('style'); style.id = 'ken-codex-glass'; document.head.append(style); }
  const background = document.createElement('div');
  background.id = 'ken-glass-background'; background.setAttribute('aria-hidden', 'true');
  document.body.prepend(background);
  const oceanScene=()=>oceanScenes.find(scene=>scene.id===prefs.aquariumScene)||oceanScenes[0];
  let tokenUsage=null;
  const aquarium = createAquarium(background, oceanScene().url, fishAtlas, reefAtlas, exoticAtlas);
  const cosmos = createCosmos(background, galaxyImage,()=>requestAsset('orbit.png'));
  let composerBar;
  const companion = createCompanion(prefs,aquarium,requestAsset,el=>composerBar?.attach(el));
  installUsageShortcuts(companion.limits);
  const fishFiles = ['fish-atlas.png', 'fish-atlas-reef.png', 'fish-atlas-exotic.png'];
  const galaxyFile = 'milky-way.png', planetFile = 'orbit-material.png';
  const assetURLs = new Map(), pendingAssets = new Set();
  function requestAsset(file) {
    if (!file || assetURLs.has(file) || pendingAssets.has(file) || !window.__kenGlassLoadAsset) return;
    pendingAssets.add(file);
    window.__kenGlassLoadAsset(file);
  }
  function receiveAsset(file, url) {
    if (disposed || !pendingAssets.delete(file)) return;
    if (!url) { if(file===planetFile)requestAsset('orbit.png'); return; }
    assetURLs.set(file, url);
    if(file==='astra.png') companion.load(url);
    const scene = oceanScene();
    if (file === scene.file) aquarium.setBackdrop(url, scene.id);
    if (file === galaxyFile) cosmos.setImage(url);
    if (file === planetFile) cosmos.setPlanet(url,true);
    if (file === 'orbit.png') cosmos.setPlanet(url);
    if (file === 'scene-strip.png') {
      const tiles = [...shadow.querySelectorAll('.ocean-preview'),shadow.querySelector('[data-sky="galaxy"] span'),shadow.querySelector('[data-sky="orbit"] span')];
      tiles.forEach((tile,i) => {
        tile.style.backgroundImage = 'url('+JSON.stringify(url)+')';
        tile.style.backgroundSize = '100% '+(tiles.length*100)+'%';
        tile.style.backgroundPosition = 'center '+(100*i/(tiles.length-1))+'%';
      });
    }
    if (fishFiles.includes(file) && fishFiles.every(name => assetURLs.has(name))) {
      aquarium.setAtlases(...fishFiles.map(name => assetURLs.get(name)));
    }
  }
  const animatedMode = () => prefs.mode === 'aquarium' || prefs.mode === 'cosmos';
  const host = document.createElement('div'); host.id = 'ken-glass-switcher';
  host.style.cssText = 'flex:none;pointer-events:auto;-webkit-app-region:no-drag;';
  const shadow = host.attachShadow({mode:'open'});
  shadow.innerHTML = `<style>${panelCss}</style>

  <div id="glass-toolbar">
    <button id="toggle" aria-expanded="false" aria-haspopup="dialog" aria-controls="panel" aria-label="開啟佈景工作室"><span id="toggle-dot" aria-hidden="true"></span>佈景</button>
  </div>
  <section id="panel" hidden role="dialog" aria-modal="false" aria-labelledby="panel-title">
    <header class="panel-header"><div><div class="eyebrow">CODEX GLASS</div><h1 id="panel-title">佈景工作室</h1><p class="subtitle" id="active-name">替今天的工作換個心情。</p></div><button id="close" aria-label="關閉佈景工作室"><span class="close-mark" aria-hidden="true"></span></button></header>
    <div class="panel-body">
      <div class="choices" role="group" aria-label="背景種類">
        <button class="choice" data-mode="clear"><span class="swatch" id="swatch-clear" aria-hidden="true"></span>清透</button>
        <button class="choice" data-mode="color"><span class="swatch" id="swatch-color" aria-hidden="true"></span>配色</button>
        <button class="choice" data-mode="image"><span class="swatch" id="swatch-image" aria-hidden="true"></span>圖片</button>
        <button class="choice" data-mode="aquarium"><span class="swatch" id="swatch-aquarium" aria-hidden="true"></span>水族館</button>
        <button class="choice" data-mode="cosmos"><span class="swatch" id="swatch-cosmos" aria-hidden="true"></span>宇宙</button>
      </div>
      <div id="gallery-control">
        <div class="section-heading"><strong>精選佈景</strong><span>點選縮圖，立即套用</span></div>
        <div id="gallery" role="group" aria-label="精選配色"></div>
      </div>
      <details id="palette-control" hidden><summary>微調這組配色</summary>
        <div class="palette"><label>底色<input id="color-base" type="color"></label><label>左側光暈<input id="color-left" type="color"></label><label>右側光暈<input id="color-right" type="color"></label></div>
        <button class="action" id="reset-colors">重設為經典藍紫</button><p class="note">明亮底色會搭配深色字，深色底色會搭配淺色字。</p>
      </details>
      <div id="image-control" hidden>
        <p id="image-name">選一張喜歡的照片，讓它陪你工作。</p>
        <button class="action" id="choose">選擇背景圖片…</button><input id="file" type="file" accept="image/png,image/jpeg,image/webp,image/avif" hidden>
        <label for="shade" class="range-label">圖片暗化<output id="shade-value"></output></label><input id="shade" type="range" min="0" max="65">
        <p class="note">圖片保存在本機。PNG、JPG、WebP、AVIF，最大 12 MB。</p>
      </div>
      <div id="aquarium-control" hidden>
        <div class="section-heading"><strong>海底風景</strong><span>點選換一片海</span></div>
        <div id="ocean-gallery" role="group" aria-label="深海背景"></div>
        <p class="note" id="ocean-description"></p>
        <p class="note">藍色小魚成群游過，偶爾遇見一兩尾彩色珊瑚礁魚。</p>
        <label class="range-label" for="fish-count">魚魚數量<output id="fish-count-value"></output></label>
        <input id="fish-count" type="range" min="14" max="90" step="1">
        <div class="reading-options fish-density" role="group" aria-label="魚群密度"><button data-fish-count="24">悠游 · 24</button><button data-fish-count="60">熱鬧 · 60</button><button data-fish-count="90">滿滿魚魚 · 90</button></div>
        <label class="range-label" for="sardines">銀白沙丁魚漩渦<input id="sardines" type="checkbox"></label>
        <p class="note">遠處的魚群會聚攏盤旋，再散成銀色長帶。這群魚不占上面的數量。</p>
        <p class="note" id="token-feed-status" role="status">Token 飼料：等候本機用量事件…</p>
        <p class="note">每 10,000 tokens 換一顆，啟動後累積。Astra 🥹✨ · Sol 😋💕 · Terra 😑💭 · Luna 🤢🤮。</p>
        <div class="section-heading"><strong>手動試吃</strong><span>一次 6 顆 · 不計入 token 用量</span></div>
        <div class="food-tasting" role="group" aria-label="選一種飼料試吃">
          <button data-food-tier="astra" title="Astra · 金色飼料">✦ Astra <span>🥹✨</span></button>
          <button data-food-tier="sol" title="Sol · 高級飼料">◈ Sol <span>😋💕</span></button>
          <button data-food-tier="terra" title="Terra · 普通飼料">⬡ Terra <span>😑💭</span></button>
          <button data-food-tier="luna" title="Luna · 大便口味飼料">💩 Luna <span>🤢🤮</span></button>
        </div>
        <p class="note" id="food-tasting-status" role="status">選個口味，看看魚魚的表情。</p>
        <label class="range-label" for="aquarium-pause">暫停游動<input id="aquarium-pause" type="checkbox"></label>
        <p class="note">休息時留下靜態魚影。也會配合系統的減少動態效果設定。</p>
      </div>
      <div id="cosmos-control" hidden>
        <div class="skies" role="group" aria-label="宇宙景色">
          <button data-sky="orbit"><span aria-hidden="true"></span>星環遠航</button>
          <button data-sky="galaxy"><span aria-hidden="true"></span>銀河星海</button>
        </div>
        <label class="range-label" for="cosmos-feed">用 token 點亮流星<input id="cosmos-feed" type="checkbox"></label>
        <p class="note">各模型每累積 1 萬 tokens 就會劃過一波流星。最近 20 秒燒得越快，雨勢越大。</p>
        <div class="meteor-samples" role="group" aria-label="試看不同模型的流星">
          <button data-meteor-tier="astra">Astra</button>
          <button data-meteor-tier="sol">Sol</button>
          <button data-meteor-tier="terra">Terra</button>
          <button data-meteor-tier="luna">Luna</button>
        </div>
        <p class="note">點模型試看流星，預覽不計入用量。</p>
        <button class="action" id="cosmos-preview">看一場流星雨</button>
        <label class="range-label" for="cosmos-pause">暫停星空<input id="cosmos-pause" type="checkbox"></label>
        <p class="note">暫停時保留眼前的風景，也會配合系統的減少動態效果設定。</p>
      </div>
      <div class="control" id="companion-control">
        <div class="section-heading"><strong>Astra</strong><span id="astra-version">Glass 7.0</span></div>
        <label class="range-label" for="astra">輸入框上的 Astra<input id="astra" type="checkbox"></label>
        <p class="note">點她摸頭，拖曳拋高，右鍵打開遊戲。移到她身上也會出現手把。</p>
        <div class="footer-actions"><button id="astra-play" class="action">找她玩</button><button id="astra-trip" class="action">摔一跤</button><button id="astra-scene" class="action">追流星</button></div>
        <label class="range-label" for="effortSlider">思考程度拉桿<input id="effortSlider" type="checkbox"></label>
        <label class="range-label" for="autoUpdate">自動更新佈景<input id="autoUpdate" type="checkbox"></label>
        <p class="note" id="ota-status" role="status">每 6 小時檢查 GitHub Releases。</p>
        <button class="action" id="ota-check">檢查更新</button>
      </div>
      <div class="control" id="desktop-control">
        <div class="section-heading" style="margin-top:0"><strong>閱讀舒適度</strong><span>各佈景共用</span></div>
        <div class="reading-options" role="group" aria-label="閱讀舒適度">
          <button data-reading="30">輕盈</button><button data-reading="50">均衡</button><button data-reading="85">專注</button>
        </div>
        <p class="note">專注模式加厚閱讀區、卡片與輸入框的底色。</p>
        <label for="opacity" class="range-label"><span id="opacity-label">背景濃度</span><output id="opacity-value"></output></label><input id="opacity" type="range" min="0" max="100" step="1">
        <div class="range-ends"><span id="opacity-low">更清透</span><span>更濃郁</span></div>
        <p class="note" id="opacity-note"></p>
        <details><summary>透明效果</summary>
          <label for="keep-foreground">保持文字與按鈕清晰<input id="keep-foreground" type="checkbox"></label>
          <label id="blur-control" for="background-blur" class="range-label">毛玻璃背景<input id="background-blur" type="checkbox"></label>
          <p class="note">毛玻璃柔化視窗後方的桌面。</p>
        </details>
      </div>
    </div>
    <footer class="panel-footer"><div class="footer-actions"><button id="original">還原 Codex 原始外觀</button><button id="done">完成</button></div><div id="status" role="status" aria-live="polite"></div></footer>
  </section>`;
  document.body.append(host);
  const $ = id => shadow.getElementById(id);
  if(priorToolbar?.querySelector('[data-glass-accounts]')){
    priorToolbar.querySelector('#toggle')?.remove();
    priorToolbar.append($('toggle'));
    $('glass-toolbar').replaceWith(priorToolbar);
  }
  composerBar=mountComposerBar(document.getElementById('ken-usage-shortcuts'),host,$('panel'));
  for(const scene of oceanScenes){
    const button=document.createElement('button');button.className='ocean-scene';button.dataset.oceanScene=scene.id;
    button.setAttribute('aria-label',scene.name);
    const preview=document.createElement('span');preview.className='ocean-preview';preview.setAttribute('aria-hidden','true');
    if(scene.url)preview.style.backgroundImage=`url(${JSON.stringify(scene.url)})`;
    const name=document.createElement('strong');name.textContent=scene.name;
    button.append(preview,name);button.onclick=()=>{prefs.aquariumScene=scene.id;apply(false);};
    $('ocean-gallery').append(button);
  }
  for (const preset of presets) {
    const appearance = appearanceFor({...prefs,mode:'color',colors:preset.colors,surfaceStrength:50});
    const button = document.createElement('button');
    button.className = 'preset'; button.dataset.preset = preset.id;
    button.setAttribute('aria-label', `${preset.name}，${preset.family}`);
    button.innerHTML = '<span class="preset-preview" aria-hidden="true"><span class="mini-app"><span class="mini-sidebar"></span><span class="mini-content"></span></span></span><span class="preset-copy"><strong></strong><small></small></span><span class="preset-check" aria-hidden="true">✓</span>';
    button.querySelector('strong').textContent = preset.name;
    button.querySelector('small').textContent = preset.family;
    const preview = button.querySelector('.preset-preview');
    preview.style.background = appearance.background;
    for (const [name,key] of Object.entries({main:'--kg-main',sidebar:'--kg-sidebar',stroke:'--kg-stroke',text:'--kg-primary',composer:'--kg-composer'})) preview.style.setProperty('--preview-'+name,appearance.variables[key]);
    button.onclick = () => { prefs.mode = 'color'; prefs.colors = {...preset.colors}; apply(); };
    $('gallery').append(button);
  }
  const selectedPreset = () => presets.find(p => Object.keys(firstColors).every(k => p.colors[k].toLowerCase() === prefs.colors[k].toLowerCase()));
  const save = () => { try { localStorage.setItem(key, JSON.stringify(prefs)); } catch { $('status').textContent = '目前可用，但無法儲存偏好。'; } };
  const backgroundStrength = () => prefs.mode === 'cosmos' ? prefs.cosmosOpacity : prefs.mode === 'aquarium' ? prefs.aquariumOpacity : prefs.backgroundOpacity;
  function restoreTheme() {
    root.removeAttribute('data-ken-glass');
    const t = window.__kenGlassOriginalTheme;
    t === null ? root.removeAttribute('data-theme') : root.setAttribute('data-theme', t);
  }
  function status() {
    $('status').textContent = prefs.mode === 'cosmos' ? `已自動儲存 · ${skyName()} · ${cosmos.getDiagnostics().running ? '星空流動中' : '靜靜看星空'}` : prefs.mode === 'aquarium' ? `已自動儲存 · ${oceanScene().name} · ${prefs.aquariumFishCount} 隻魚 · ${aquarium.getDiagnostics().running ? '悠游中' : '靜靜看海'}` : prefs.mode === 'original' ? '已還原原始外觀' :
      prefs.keepForeground ? `已自動儲存 · 背景 ${prefs.backgroundOpacity}% · ${compatibility ? '相容模式模擬玻璃' : prefs.backgroundBlur ? '毛玻璃' : '清透玻璃'}` : `已自動儲存 · 視窗不透明度 ${prefs.opacity}%`;
  }
  function native(force = false) {
    const value = {mode:prefs.mode === 'original' ? 'restore' : prefs.keepForeground ? compatibility ? 'restore' : 'background' : prefs.opacity === 100 ? 'restore' : 'set', opacity:prefs.keepForeground ? 100 : prefs.opacity, blur:!compatibility && (animatedMode() || prefs.backgroundBlur)};
    const signature = JSON.stringify(value);
    if (!force && signature === nativeSignature) { if (!nativeFailed) status(); return; }
    if (typeof window.__kenGlassNative !== 'function') { $('status').textContent = '透明度助手未連線，請確認背景助手正在執行。'; return; }
    nativeSignature = signature;
    nativePending = true;
    window.__kenGlassNative(signature);
  }
  function apply(updateNative = true) {
    const mode = prefs.mode;
    let themeChanged = false;
    if (mode === 'original') {
      style.textContent = ''; background.hidden = true; restoreTheme();
    } else {
      const appearance = appearanceFor(prefs, imageURL);
      themeChanged = expectedTheme !== appearance.theme;
      expectedTheme = appearance.theme;
      // Build directly from preferences, never from the current app's computed
      // background (which can be midway through a native theme transition).
      const nextCSS = `html[data-ken-glass]{${Object.entries(appearance.variables).map(([k,v]) => `${k}:${v};`).join('')}}\n${css}` + (compatibility ? `\nhtml[data-ken-glass]{background:${appearance.theme === 'light' ? '#e6e9ef' : '#10141b'}!important}` : '');
      if (style.textContent !== nextCSS) style.textContent = nextCSS;
      root.setAttribute('data-ken-glass', mode);
      root.setAttribute('data-theme', expectedTheme);
      background.style.background = appearance.background;
      if (compatibility) background.style.filter = prefs.backgroundBlur ? 'blur(12px)' : '';
      background.style.opacity = String(prefs.keepForeground && !nativeFailed ? backgroundStrength() / 100 : 1);
      background.hidden = false;
      $('swatch-color').style.background = appearanceFor({...prefs,mode:'color'}).background;
      if (imageURL) $('swatch-image').style.backgroundImage = `url(${JSON.stringify(imageURL)})`;
    }
    shadow.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
    const preset = mode === 'color' ? selectedPreset() : null;
    shadow.querySelectorAll('[data-preset]').forEach(b => b.setAttribute('aria-pressed',String(b.dataset.preset === preset?.id)));
    shadow.querySelectorAll('[data-reading]').forEach(b => b.setAttribute('aria-pressed',String(Number(b.dataset.reading) === prefs.surfaceStrength)));
    const scene = oceanScene();
    const visibleBackground = !prefs.keepForeground || backgroundStrength() > 0;
    if (mode === 'aquarium' && visibleBackground) {
      aquarium.setBackdrop(scene.url || assetURLs.get(scene.file), scene.id);
      requestAsset(scene.file);
      fishFiles.forEach(requestAsset);
    }
    if (mode === 'cosmos' && visibleBackground) {
      requestAsset(galaxyFile);
      if (prefs.cosmosScene === 'orbit') requestAsset(planetFile);
    }
    $('sardines').checked=prefs.sardines;
    $('sardines').parentElement.hidden=typeof aquarium.setSardines!=='function';
    $('sardines').parentElement.nextElementSibling.hidden=$('sardines').parentElement.hidden;
    aquarium.setSardines?.(prefs.sardines);
    aquarium.setFishCount(prefs.aquariumFishCount);
    aquarium.setActive(mode === 'aquarium' && visibleBackground,prefs.aquariumMotion);
    cosmos.setFeed(prefs.cosmosFeed);
    cosmos.setActive(mode === 'cosmos' && visibleBackground,prefs.cosmosMotion,prefs.cosmosScene);
    shadow.querySelectorAll('[data-sky]').forEach(b => b.setAttribute('aria-pressed',String(b.dataset.sky === prefs.cosmosScene)));
    $('cosmos-feed').checked = prefs.cosmosFeed;
    updateMeteorControls();
    $('active-name').textContent = mode === 'cosmos' ? `${skyName()} · 玻璃後的宇宙` : mode === 'aquarium' ? `${oceanScene().name} · ${prefs.aquariumFishCount} 隻魚陪你工作` : mode === 'color' ? `${preset?.name || '我的配色'} · ${expectedTheme === 'light' ? '明亮' : '深色'}玻璃` : mode === 'image' ? '圖片玻璃 · 讓喜歡的風景陪你工作' : mode === 'original' ? 'Codex 原始外觀' : '清透玻璃 · 留一點空間給桌面風景';
    $('toggle-dot').style.background = mode === 'color' || animatedMode() ? appearanceFor(prefs).background : mode === 'image' && imageURL ? `url(${JSON.stringify(imageURL)}) center/cover` : 'linear-gradient(135deg,#b5bdc9,#687686)';
    $('toggle').title = $('active-name').textContent;
    $('gallery-control').hidden = mode === 'image' || animatedMode();
    $('aquarium-control').hidden = mode !== 'aquarium';
    shadow.querySelectorAll('[data-ocean-scene]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.oceanScene===prefs.aquariumScene)));
    shadow.querySelectorAll('[data-fish-count]').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.fishCount)===prefs.aquariumFishCount)));
    $('ocean-description').textContent=oceanScene().description;
    $('fish-count').value=prefs.aquariumFishCount;$('fish-count-value').textContent=prefs.aquariumFishCount+' 隻';
    $('aquarium-pause').checked = !prefs.aquariumMotion;
    $('cosmos-control').hidden = mode !== 'cosmos';
    if(animatedMode() && !$('panel').hidden)requestAsset('scene-strip.png');
    $('cosmos-pause').checked = !prefs.cosmosMotion;
    $('companion-control').hidden = mode === 'original';
    for(const id of ['astra','effortSlider','autoUpdate']) $(id).checked=prefs[id];
    $('astra-scene').hidden=!animatedMode();
    $('astra-scene').textContent=mode==='aquarium'?'餵魚':'追流星';
    $('astra-play').disabled=$('astra-trip').disabled=$('astra-scene').disabled=!prefs.astra;
    companion.refresh();
    $('desktop-control').hidden = mode === 'original';
    $('palette-control').hidden = mode !== 'color'; $('image-control').hidden = mode !== 'image';
    for (const k of Object.keys(firstColors)) $('color-' + k).value = prefs.colors[k];
    $('keep-foreground').checked = prefs.keepForeground; $('background-blur').checked = animatedMode() || prefs.backgroundBlur;
    $('background-blur').disabled = animatedMode();
    $('blur-control').hidden = !prefs.keepForeground;
    $('opacity').min = prefs.keepForeground ? '0' : '55';
    $('opacity').value = prefs.keepForeground ? backgroundStrength() : prefs.opacity;
    $('opacity-value').textContent = $('opacity').value + '%';
    $('opacity-label').textContent = prefs.keepForeground ? mode === 'cosmos' ? '夜色濃度' : mode === 'aquarium' ? '水色濃度' : '背景濃度' : '視窗不透明度';
    $('opacity-low').textContent = prefs.keepForeground ? '更清透' : '更透明';
    $('opacity-note').textContent = prefs.keepForeground ? '調整背景的濃淡，文字與按鈕維持清晰。' : '整個視窗一起變透明，包含文字與按鈕。';
    if (compatibility) {
      $('panel-title').textContent = '佈景工作室 · 相容模式';
      $('blur-control').firstChild.textContent = '柔化佈景背景';
      $('blur-control').nextElementSibling.textContent = '模擬玻璃效果，柔化圖片與配色；不透出桌面。';
      if (mode === 'clear') $('active-name').textContent = '中性玻璃 · 相容模式';
    }
    $('image-name').textContent = imageURL ? (typeof prefs.imageName === 'string' ? prefs.imageName : '已儲存的背景圖片') : '選一張喜歡的照片，讓它陪你工作。';
    $('shade').value = prefs.imageShade; $('shade-value').textContent = prefs.imageShade + '%';
    save(); if (updateNative || themeChanged) native(themeChanged); else if (!nativeFailed) status();
  }
  function updateMeteorControls(){
    const paused=!cosmos.getDiagnostics().running;
    $('cosmos-preview').disabled=paused;
    shadow.querySelectorAll('[data-meteor-tier]').forEach(b=>b.disabled=paused);
  }
  function open(value, returnFocus = false) {
    if(value && animatedMode())requestAsset('scene-strip.png');
    $('panel').hidden = !value; $('toggle').setAttribute('aria-expanded', String(value));
    if (value) { composerBar.placePanel(); updateMeteorControls(); }
    if (value) (shadow.querySelector('.choice[aria-pressed="true"]') || $('close')).focus({preventScroll:true});
    else if (returnFocus) $('toggle').focus({preventScroll:true});
  }
  $('toggle').onclick = () => open($('panel').hidden);
  $('close').onclick = $('done').onclick = () => open(false,true);
  shadow.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => {
    prefs.mode = b.dataset.mode; apply();
    if (prefs.mode === 'image' && !imageURL) $('status').textContent = '選擇一張圖片，就能套用背景。';
  });
  for (const k of Object.keys(firstColors)) $('color-' + k).oninput = () => { prefs.colors[k] = $('color-' + k).value; apply(false); };
  $('reset-colors').onclick = () => { prefs.colors = {...firstColors}; apply(false); };
  shadow.querySelectorAll('[data-reading]').forEach(b => b.onclick = () => { prefs.surfaceStrength = Number(b.dataset.reading); apply(false); });
  for(const id of ['astra','effortSlider','autoUpdate']) $(id).onchange=()=>{
    prefs[id]=$(id).checked;apply(false);
    if(id==='autoUpdate')window.__kenGlassUpdate?.(prefs[id]?'on':'off');
  };
  $('ota-check').onclick=()=>window.__kenGlassUpdate?.('check');
  $('astra-play').onclick=()=>{open(false);companion.openPlay()};
  $('astra-trip').onclick=()=>{open(false);companion.preview()};
  $('astra-scene').onclick=()=>{open(false);if(prefs.mode==='cosmos')cosmos.preview('astra');companion.scene()};
  $('original').onclick = () => { prefs.mode = 'original'; apply(); };
  $('sardines').onchange=()=>{prefs.sardines=$('sardines').checked;apply(false)};
  $('aquarium-pause').onchange = () => { prefs.aquariumMotion = !$('aquarium-pause').checked; apply(false); };
  $('fish-count').oninput=()=>{prefs.aquariumFishCount=Number($('fish-count').value);apply(false);};
  shadow.querySelectorAll('[data-fish-count]').forEach(b=>b.onclick=()=>{prefs.aquariumFishCount=Number(b.dataset.fishCount);apply(false);});
  shadow.querySelectorAll('[data-food-tier]').forEach(button=>button.onclick=()=>{
    const count=aquarium.previewFood(button.dataset.foodTier);
    $('food-tasting-status').textContent=count?`${button.dataset.foodTier} · ${count} 顆試吃飼料落下了！`:
      aquarium.getDiagnostics().running?'魚魚還在吃，等一下再撒。':'先恢復魚魚游動，就可以試吃。';
    if(count)open(false);
  });
  shadow.querySelectorAll('[data-sky]').forEach(b => b.onclick = () => { prefs.cosmosScene = b.dataset.sky; apply(false); });
  $('cosmos-feed').onchange = () => { prefs.cosmosFeed = $('cosmos-feed').checked; apply(false); };
  shadow.querySelectorAll('[data-meteor-tier]').forEach(b=>b.onclick=()=>showMeteors(b.dataset.meteorTier));
  $('cosmos-preview').onclick = () => showMeteors();
  function showMeteors(tier) {
    if (cosmos.preview(tier)) {open(false,true);companion.scene()}
    else $('status').textContent = cosmos.getDiagnostics().running ? '流星正在劃過，稍等一下。' : '請先恢復星空動態。';
  };
  $('cosmos-pause').onchange = () => { prefs.cosmosMotion = !$('cosmos-pause').checked; apply(false); };
  $('opacity').oninput = () => {
    prefs[prefs.keepForeground ? prefs.mode === 'cosmos' ? 'cosmosOpacity' : prefs.mode === 'aquarium' ? 'aquariumOpacity' : 'backgroundOpacity' : 'opacity'] = Number($('opacity').value);
    if (prefs.keepForeground) apply(false); else $('opacity-value').textContent = $('opacity').value + '%';
  };
  $('opacity').onchange = () => { apply(); };
  $('keep-foreground').onchange = () => { prefs.keepForeground = $('keep-foreground').checked; apply(); };
  $('background-blur').onchange = () => { prefs.backgroundBlur = $('background-blur').checked; apply(); };
  $('shade').oninput = () => { prefs.imageShade = Number($('shade').value); apply(false); };
  $('choose').onclick = () => $('file').click();
  function database() {
    return new Promise((resolve,reject) => {
      const request = indexedDB.open('ken-glass-images',1);
      request.onupgradeneeded = () => request.result.createObjectStore('images');
      request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
    });
  }
  async function loadImage() {
    const db = await database();
    try { return await new Promise((r,j) => { const q = db.transaction('images').objectStore('images').get('background'); q.onsuccess = () => r(q.result); q.onerror = () => j(q.error); }); }
    finally { db.close(); }
  }
  async function storeImage(value) {
    const db = await database();
    try { await new Promise((r,j) => { const tx = db.transaction('images','readwrite'); tx.objectStore('images').put(value,'background'); tx.oncomplete = r; tx.onerror = () => j(tx.error); tx.onabort = () => j(tx.error); }); }
    finally { db.close(); }
  }
  async function importFile(file) {
    if (!file) return;
    if (!['image/png','image/jpeg','image/webp','image/avif'].includes(file.type) || file.size > 12*1024*1024) throw Error('請選擇 12 MB 以下的 PNG、JPG、WebP 或 AVIF。');
    const url = await new Promise((r,j) => { const reader = new FileReader(); reader.onload = () => r(reader.result); reader.onerror = () => j(Error('圖片讀取失敗。')); reader.readAsDataURL(file); });
    const img = new Image(); img.src = url; await img.decode();
    if (img.naturalWidth * img.naturalHeight > 60000000) throw Error('圖片尺寸太大，請縮小後再選擇。');
    await storeImage(url);
    if (disposed) return;
    imageURL = url; prefs.imageName = file.name; prefs.mode = 'image'; apply(); $('status').textContent = '圖片已儲存在本機。';
  }
  $('file').onchange = async () => { try { await importFile($('file').files[0]); } catch(e) { $('status').textContent = e.message; } finally { $('file').value = ''; } };
  let checkScheduled, themeRepairs = 0, backdropRepairs = 0;
  function scheduleBackdropCheck() {
    if (checkScheduled || document.hidden) return;
    checkScheduled = setTimeout(() => {
      checkScheduled = undefined;
      if (!disposed && !document.hidden && prefs.mode !== 'original' && prefs.keepForeground) window.__kenGlassNativeCheck?.('check');
    },180);
  }
  const themeGuard = new MutationObserver(() => {
    if (disposed || prefs.mode === 'original' || root.getAttribute('data-theme') === expectedTheme) return;
    themeRepairs++; root.setAttribute('data-theme',expectedTheme); scheduleBackdropCheck();
  });
  themeGuard.observe(root,{attributes:true,attributeFilter:['data-theme']});
  const backdropChanged = event => {
    if (event.data?.type !== 'electron-window-opaque-surface-changed' || prefs.mode === 'original') return;
    scheduleBackdropCheck();
  };
  const titleGuard = new MutationObserver(scheduleBackdropCheck);
  const title = document.head.querySelector('title');
  if (title) titleGuard.observe(title,{childList:true,characterData:true,subtree:true});
  const unsubscribeSystemTheme = window.electronBridge?.subscribeToSystemThemeVariant?.(scheduleBackdropCheck);
  const outside = event => { if (!event.composedPath().includes(host)) open(false); };
  const escape = event => {
    if ($('panel').hidden) return;
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); open(false,true); }
    if (event.key === 'Tab' && event.composedPath().includes(host)) {
      const elements = [...$('panel').querySelectorAll('button,input,summary')].filter(el => !el.disabled && el.getClientRects().length);
      const first = elements[0], last = elements.at(-1);
      if (event.shiftKey && shadow.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && shadow.activeElement === last) { event.preventDefault(); first?.focus(); }
    }
  };
  const activated = scheduleBackdropCheck;
  const visible = () => { if (document.visibilityState === 'visible') activated(); };
  window.addEventListener('message',backdropChanged);
  window.addEventListener('focus',activated); document.addEventListener('visibilitychange',visible);
  document.addEventListener('pointerdown',outside); document.addEventListener('keydown',escape,true);
  window.__kenGlassNativeResult = (ok,message) => {
    if (disposed) return;
    nativeFailed = !ok;
    nativePending = false;
    if (prefs.mode !== 'original') background.style.opacity = String(ok && prefs.keepForeground ? backgroundStrength() / 100 : 1);
    if (ok) status(); else { nativeSignature = ''; $('status').textContent = message; }
  };
  window.__kenGlassNativeRepaired = () => {
    if (disposed) return;
    backdropRepairs++; nativePending = false;
    status();
  };
  window.__kenGlassPanel = {
    getState:() => ({...prefs, colors:{...prefs.colors}, hasImage:!!imageURL}),
    updateStatus(version,text){$('astra-version').textContent='Glass '+version;$('ota-status').textContent=text},
    getDiagnostics:() => ({companion:companion.diagnostics(),themeRepairs,backdropRepairs,expectedTheme,nativeFailed,nativePending,tokenUsage,aquarium:aquarium.getDiagnostics(),cosmos:cosmos.getDiagnostics()}),
    receiveTokenUsage(usage) {
      if(disposed||!usage||!Array.isArray(usage.events))return;
      tokenUsage=usage;aquarium.feed(usage.events);
      const meteors=cosmos.feed(usage.events);
      companion.receive(usage,meteors);
      const counts=usage.byModel||{};
      $('token-feed-status').textContent=`Token 飼料 · ${(usage.totalTokens||0).toLocaleString()} tokens · `+
        ['astra','sol','terra','luna'].map(k=>`${k} ${(counts[k]||0).toLocaleString()}`).join(' / ')+
        (counts.unknown?` / 未知模型 ${counts.unknown.toLocaleString()}`:'')+(usage.errors?' · 部分紀錄暫時讀不到':'');
    },
    receiveAsset,
    importFile,
    open:() => open(true),
    dispose(restore = true) {
      window.__kenUsageShortcuts?.dispose();
      disposed = true; clearTimeout(checkScheduled); companion.dispose(); aquarium.dispose(); cosmos.dispose(); themeGuard.disconnect(); titleGuard.disconnect(); unsubscribeSystemTheme?.();
      window.removeEventListener('message',backdropChanged);
      window.removeEventListener('focus',activated); document.removeEventListener('visibilitychange',visible);
      document.removeEventListener('pointerdown',outside); document.removeEventListener('keydown',escape,true);
      composerBar.dispose(); host.remove(); background.remove(); root.removeAttribute('data-ken-glass');
      if (restore) { style.remove(); restoreTheme(); delete window.__kenGlassOriginalTheme; }
      delete window.__kenGlassPanel; delete window.__kenGlassNativeResult;
      delete window.__kenGlassNativeRepaired;
      delete window.__kenGlassNativeStats;
    }
  };
  apply();
  loadImage().then(url => {
    if (disposed || !url) return;
    imageURL = url; $('swatch-image').style.backgroundImage = `url(${JSON.stringify(imageURL)})`;
    if (prefs.mode === 'image') apply(false);
  }).catch(() => { if (!disposed && prefs.mode === 'image') $('status').textContent = '無法讀取已儲存的圖片，請重新選擇。'; });
})(CSS_PLACEHOLDER, APPEARANCE_PLACEHOLDER, PRESETS_PLACEHOLDER, PANEL_CSS_PLACEHOLDER, AQUARIUM_PLACEHOLDER, AQUARIUM_IMAGE_PLACEHOLDER, FISH_ATLAS_PLACEHOLDER, REEF_ATLAS_PLACEHOLDER, COSMOS_PLACEHOLDER, GALAXY_IMAGE_PLACEHOLDER, EXOTIC_ATLAS_PLACEHOLDER, COMPANION_PLACEHOLDER);
