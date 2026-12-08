// Uses the application's own query cache and confirmation flow; never calls reset APIs.
function installUsageShortcuts() {
  window.__kenUsageShortcuts?.dispose();
  const host = document.createElement('div');
  host.id = 'ken-usage-shortcuts';
  const shadow = host.attachShadow({mode:'open'});
  shadow.innerHTML = `<style>
    :host{position:fixed;top:5px;left:350px;z-index:2147482900;-webkit-app-region:no-drag;color:var(--kg-primary,#eee);font:12px/1.3 "Segoe UI","Microsoft JhengHei",sans-serif}
    nav{display:flex;gap:6px}button{font:inherit;color:inherit;cursor:pointer;display:flex;align-items:center;gap:7px;height:28px;padding:0 11px;border:1px solid var(--kg-stroke,#ffffff25);border-radius:9px;background:color-mix(in srgb,var(--kg-menu,#17202b) 60%,transparent);backdrop-filter:blur(24px) saturate(135%);-webkit-app-region:no-drag}
    button:hover{background:var(--kg-hover,#ffffff25)}button:focus-visible{outline:2px solid var(--kg-focus,#9df)}strong{font-weight:600;font-variant-numeric:tabular-nums}span{opacity:.8}.meter{width:34px;height:3px;background:#8885;border-radius:3px;overflow:hidden}.meter i{display:block;height:100%;background:var(--kg-link,#98d4e4);width:0;transition:width .3s}
    button:disabled{opacity:.55;cursor:wait}@media(max-width:1050px){:host{left:345px}.meter{display:none}button{padding:0 7px;gap:4px}}@media(max-width:780px){:host{left:340px}button{padding:0 5px}span{display:none}}@media(max-width:620px){:host{display:none}}
  </style><nav aria-label="Usage shortcuts"><button id="primary" title="View 5-hour usage"><span>5 hours</span><strong>—</strong><b class="meter"><i></i></b></button><button id="weekly" title="View weekly usage"><span>Weekly</span><strong>—</strong><b class="meter"><i></i></b></button><button id="reset" title="Open native reset credits dialog; confirmation required"><span>Reset credits</span><strong>—</strong></button></nav>`;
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
      if (!b) throw Error('Native account menu not found');
      if (b.getAttribute('aria-expanded') !== 'true') b.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0,pointerType:'mouse'}));
      for (let n=0;n<20&&!nativeMenu();n++) await wait(50);
      const menu = nativeMenu();
      if (!menu) throw Error('Native menu did not open');
      const usage = [...menu.querySelectorAll('[role="menuitem"]')].find(e => /^(剩餘用量|Usage|Remaining usage)$/.test(e.innerText.trim()));
      if (usage && usage.parentElement.dataset.state !== 'open') select(usage);
      if (reset) {
        let target;
        for (let n=0;n<20&&!target;n++) {
          target = [...menu.querySelectorAll('[role="menuitem"],button')].find(e => /可用重置|resets? available|available resets?/i.test(e.innerText) && e.children.length < 10);
          if (!target) await wait(50);
        }
        if (!target) throw Error('Reset option is not ready. Open it from the native usage menu');
        target.click();
      }
    } catch (error) {
      shadow.getElementById('reset').title = error.message;
    } finally { busy = false; }
  }
  function usageQuery() {
    const queries = client.getQueryCache().findAll({queryKey:['rate-limit-status']})
      .filter(q => q.queryKey[1] !== 'image-generation' && q.state.data?.rate_limit);
    return queries.find(q => q.getObserversCount() > 0) || queries.find(q => q.queryKey.length === 1);
  }
  async function readLimits(force = false) {
    connect();
    let query = client && usageQuery();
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
      rateLimits: {
        primary: windowInfo(data.rate_limit?.primary_window),
        secondary: windowInfo(data.rate_limit?.secondary_window)
      },
      rateLimitResetCredits: {availableCount: data.rate_limit_reset_credits?.available_count},
      updatedAt: query.state.dataUpdatedAt
    };
  }
  function render() {
    if (disposed || !client) return;
    const query = usageQuery();
    const data = query?.state.data;
    updatedAt = query?.state.dataUpdatedAt || 0;
    for (const [id,win] of [['primary',data?.rate_limit?.primary_window],['weekly',data?.rate_limit?.secondary_window]]) {
      const b = shadow.getElementById(id), value = Number.isFinite(win?.used_percent) ? Math.max(0,Math.min(100,100-win.used_percent)) : null;
      b.querySelector('strong').textContent = value == null ? '—' : `${Math.round(value)}%`;
      b.querySelector('i').style.width = `${value ?? 0}%`;
      const label = id === 'primary' ? '5 hours' : 'Weekly';
      const reset = Number.isFinite(win?.reset_at) ? new Date(win.reset_at*1000).toLocaleString() : 'No data';
      b.title = `${label} remaining ${value == null ? 'No data' : Math.round(value)+'%'}\nReset time: ${reset}\nClick to view native usage details`;
      b.setAttribute('aria-label',b.title);
    }
    const reset = shadow.getElementById('reset'), count = data?.rate_limit_reset_credits?.available_count;
    reset.querySelector('strong').textContent = Number.isFinite(count) ? `${count}` : '—';
    reset.title = `Reset credits: ${Number.isFinite(count) ? count+' available' : 'No data'}; click to open the native dialog. Confirmation required`;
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
  const timer = setInterval(refresh,60000);
  const retry = setInterval(connect,3000);
  window.addEventListener('focus',refresh);
  window.__kenUsageShortcuts = {readLimits,getDiagnostics:()=>({connected:!!client,updatedAt,buttons:[...shadow.querySelectorAll('button')].map(e=>({text:e.textContent,title:e.title}))}),dispose(){disposed=true;clearInterval(timer);clearInterval(retry);unsubscribe?.();window.removeEventListener('focus',refresh);host.remove();delete window.__kenUsageShortcuts;}};
  connect();
}

// Runs only in the Codex main renderer. Images stay in local IndexedDB.
(function installGlass(css, appearanceFor, presets, panelCss, createAquarium, aquariumImage, fishAtlas, reefAtlas, createCosmos, galaxyImage, exoticAtlas) {
  window.__kenGlassPanel?.dispose(false);
  installUsageShortcuts();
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
  const prefs = {mode:'clear', opacity:82, keepForeground:true, backgroundOpacity:45, backgroundBlur:false, imageShade:28, surfaceStrength:50, aquariumMotion:true, aquariumOpacity:85, cosmosMotion:true, cosmosOpacity:90, ...saved};
  prefs.mode = {desktop:'clear', silver:'clear', blue:'color'}[prefs.mode] || prefs.mode;
  if (!['clear', 'color', 'image', 'aquarium', 'cosmos', 'original'].includes(prefs.mode)) prefs.mode = 'clear';
  prefs.aquariumMotion = prefs.aquariumMotion !== false;
  const oceanScenes=Array.isArray(aquariumImage)?aquariumImage:[{id:'original',name:'Deep Sea Glow',description:'Cool light and silver shadows in tranquil deep blue.',url:aquariumImage}];
  prefs.aquariumScene=oceanScenes.some(scene=>scene.id===prefs.aquariumScene)?prefs.aquariumScene:'original';
  prefs.cosmosMotion = prefs.cosmosMotion !== false;
  delete prefs.cosmosScene;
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
  const cosmos = createCosmos(background, galaxyImage);
  const fishFiles = ['fish-atlas.png', 'fish-atlas-reef.png', 'fish-atlas-exotic.png'];
  const galaxyFile = 'milky-way.png';
  const assetURLs = new Map(), pendingAssets = new Set();
  function requestAsset(file) {
    if (!file || assetURLs.has(file) || pendingAssets.has(file) || !window.__kenGlassLoadAsset) return;
    pendingAssets.add(file);
    window.__kenGlassLoadAsset(file);
  }
  function receiveAsset(file, url) {
    if (disposed || !pendingAssets.delete(file) || !url) return;
    assetURLs.set(file, url);
    const scene = oceanScene();
    if (file === scene.file) aquarium.setBackdrop(url, scene.id);
    if (file === galaxyFile) cosmos.setImage(url);
    if (fishFiles.includes(file) && fishFiles.every(name => assetURLs.has(name))) {
      aquarium.setAtlases(...fishFiles.map(name => assetURLs.get(name)));
    }
  }
  const animatedMode = () => prefs.mode === 'aquarium' || prefs.mode === 'cosmos';
  const host = document.createElement('div'); host.id = 'ken-glass-switcher';
  host.style.cssText = 'position:fixed;top:8px;right:160px;z-index:2147483000;-webkit-app-region:no-drag;';
  const shadow = host.attachShadow({mode:'open'});
  shadow.innerHTML = `<style>${panelCss}</style>

  <button id="toggle" aria-expanded="false" aria-haspopup="dialog" aria-controls="panel" aria-label="Open Theme Studio"><span id="toggle-dot" aria-hidden="true"></span>Theme</button>
  <section id="panel" hidden role="dialog" aria-modal="false" aria-labelledby="panel-title">
    <header class="panel-header"><div><div class="eyebrow">CODEX GLASS</div><h1 id="panel-title">Theme Studio</h1><p class="subtitle" id="active-name">Set the mood for your workday.</p></div><button id="close" aria-label="Close Theme Studio">×</button></header>
    <div class="panel-body">
      <div class="choices" role="group" aria-label="Background type">
        <button class="choice" data-mode="clear"><span class="swatch" id="swatch-clear" aria-hidden="true"></span>Clear</button>
        <button class="choice" data-mode="color"><span class="swatch" id="swatch-color" aria-hidden="true"></span>Colours</button>
        <button class="choice" data-mode="image"><span class="swatch" id="swatch-image" aria-hidden="true"></span>Image</button>
        <button class="choice" data-mode="aquarium"><span class="swatch" id="swatch-aquarium" aria-hidden="true"></span>Aquarium</button>
        <button class="choice" data-mode="cosmos"><span class="swatch" id="swatch-cosmos" aria-hidden="true"></span>Cosmos</button>
      </div>
      <div id="gallery-control">
        <div class="section-heading"><strong>Featured themes</strong><span>Click a thumbnail to apply</span></div>
        <div id="gallery" role="group" aria-label="Featured palettes"></div>
      </div>
      <details id="palette-control" hidden><summary>Fine-tune this palette</summary>
        <div class="palette"><label>Base colour<input id="color-base" type="color"></label><label>Left glow<input id="color-left" type="color"></label><label>Right glow<input id="color-right" type="color"></label></div>
        <button class="action" id="reset-colors">Reset to classic blue and purple</button><p class="note">Light backgrounds use dark text; dark backgrounds use light text.</p>
      </details>
      <div id="image-control" hidden>
        <p id="image-name">Choose a favourite photo as your background.</p>
        <details id="local-themes">
          <summary>Local themes gallery</summary>
          <button class="action" id="refresh-themes">Refresh themes</button>
          <p id="theme-gallery-status" role="status"></p>
          <div id="theme-gallery-list" aria-label="Local themes"></div>
          <img id="theme-preview" alt="" hidden>
          <button class="action" id="use-theme" disabled>Use this background</button>
        </details>
        <button class="action" id="choose">Choose background image…</button><input id="file" type="file" accept="image/png,image/jpeg,image/webp,image/avif" hidden>
        <label for="shade" class="range-label">Image darkening<output id="shade-value"></output></label><input id="shade" type="range" min="0" max="65">
        <p class="note">Images are stored locally. PNG, JPG, WebP or AVIF, up to 12 MB.</p>
      </div>
      <div id="aquarium-control" hidden>
        <div class="section-heading"><strong>Underwater scenes</strong><span>Choose a different ocean</span></div>
        <div id="ocean-gallery" role="group" aria-label="Deep sea backgrounds"></div>
        <p class="note" id="ocean-description"></p>
        <p class="note">16 fish species: whale sharks, rays, hammerheads, eels, pufferfish, seahorses, dragonets, sea bass, clownfish and more.</p>
        <label class="range-label" for="fish-count">Fish count<output id="fish-count-value"></output></label>
        <input id="fish-count" type="range" min="14" max="90" step="1">
        <div class="reading-options fish-density" role="group" aria-label="Fish density"><button data-fish-count="24">Calm · 24</button><button data-fish-count="60">Lively · 60</button><button data-fish-count="90">Packed · 90</button></div>
        <p class="note" id="token-feed-status" role="status">Token food: waiting for local usage events…</p>
        <p class="note">One pellet per 10,000 tokens, accumulated since startup.Astra 🥹✨ · Sol 😋💕 · Terra 😑💭 · Luna 🤢🤮。</p>
        <div class="section-heading"><strong>Manual feeding</strong><span>6 pellets at a time · not counted towards token usage</span></div>
        <div class="food-tasting" role="group" aria-label="Choose a food to try">
          <button data-food-tier="astra" title="Astra · Golden food">✦ Astra <span>🥹✨</span></button>
          <button data-food-tier="sol" title="Sol · Premium food">◈ Sol <span>😋💕</span></button>
          <button data-food-tier="terra" title="Terra · Standard food">⬡ Terra <span>😑💭</span></button>
          <button data-food-tier="luna" title="Luna · Poop-flavoured food">💩 Luna <span>🤢🤮</span></button>
        </div>
        <p class="note" id="food-tasting-status" role="status">Choose a flavour and watch the fish react.</p>
        <label class="range-label" for="aquarium-pause">Pause swimming<input id="aquarium-pause" type="checkbox"></label>
        <p class="note">Pausing keeps the fish still. Respects the system reduced-motion setting.</p>
      </div>
      <div id="cosmos-control" hidden>
        <div class="aquarium-title"><span aria-hidden="true">✧</span><div><strong>Milky Way</strong><p class="note">The distant Milky Way stretches across the sky, with occasional passing comets.</p></div></div>
        <label class="range-label" for="cosmos-pause">Pause starfield<input id="cosmos-pause" type="checkbox"></label>
        <p class="note">Pausing preserves the current scene and respects the system reduced-motion setting.</p>
      </div>
      <div class="control" id="desktop-control">
        <div class="section-heading" style="margin-top:0"><strong>Reading comfort</strong><span>Shared across themes</span></div>
        <div class="reading-options" role="group" aria-label="Reading comfort">
          <button data-reading="30">Light</button><button data-reading="50">Balanced</button><button data-reading="85">Focus</button>
        </div>
        <p class="note">Focus mode increases the background opacity of reading areas, cards and input boxes.</p>
        <label for="opacity" class="range-label"><span id="opacity-label">Background opacity</span><output id="opacity-value"></output></label><input id="opacity" type="range" min="0" max="100" step="1">
        <div class="range-ends"><span id="opacity-low">Clearer</span><span>More opaque</span></div>
        <p class="note" id="opacity-note"></p>
        <details><summary>Transparency effects</summary>
          <label for="keep-foreground">Keep text and buttons clear<input id="keep-foreground" type="checkbox"></label>
          <label id="blur-control" for="background-blur" class="range-label">Frosted glass background<input id="background-blur" type="checkbox"></label>
          <p class="note">Frosted glass blurs the desktop behind the window.</p>
        </details>
      </div>
    </div>
    <footer class="panel-footer"><div class="footer-actions"><button id="original">Restore original Codex appearance</button><button id="done">Done</button></div><div id="status" role="status" aria-live="polite"></div></footer>
  </section>`;
  document.body.append(host);
  const $ = id => shadow.getElementById(id);
  for(const scene of oceanScenes){
    const button=document.createElement('button');button.className='ocean-scene';button.dataset.oceanScene=scene.id;
    button.setAttribute('aria-label',scene.name);
    const preview=document.createElement('span');preview.className='ocean-preview';preview.setAttribute('aria-hidden','true');
    preview.style.backgroundImage=`url(${JSON.stringify(scene.url)})`;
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
  const save = () => { try { localStorage.setItem(key, JSON.stringify(prefs)); } catch { $('status').textContent = 'Theme applied, but preferences could not be saved.'; } };
  const backgroundStrength = () => prefs.mode === 'cosmos' ? prefs.cosmosOpacity : prefs.mode === 'aquarium' ? prefs.aquariumOpacity : prefs.backgroundOpacity;
  function restoreTheme() {
    root.removeAttribute('data-ken-glass');
    const t = window.__kenGlassOriginalTheme;
    t === null ? root.removeAttribute('data-theme') : root.setAttribute('data-theme', t);
  }
  function status() {
    $('status').textContent = prefs.mode === 'cosmos' ? `Saved automatically · Milky Way · ${cosmos.getDiagnostics().running ? 'Stars in motion' : 'Starfield paused'}` : prefs.mode === 'aquarium' ? `Saved automatically · ${oceanScene().name} · ${prefs.aquariumFishCount} fish · ${aquarium.getDiagnostics().running ? 'Swimming' : 'Aquarium paused'}` : prefs.mode === 'original' ? 'Original appearance restored' :
      prefs.keepForeground ? `Saved automatically · Background ${prefs.backgroundOpacity}% · ${compatibility ? 'Simulated glass (compatibility mode)' : prefs.backgroundBlur ? 'Frosted glass' : 'Clear glass'}` : `Saved automatically · Window opacity ${prefs.opacity}%`;
  }
  function native(force = false) {
    const value = {mode:prefs.mode === 'original' ? 'restore' : prefs.keepForeground ? compatibility ? 'restore' : 'background' : prefs.opacity === 100 ? 'restore' : 'set', opacity:prefs.keepForeground ? 100 : prefs.opacity, blur:!compatibility && (animatedMode() || prefs.backgroundBlur)};
    const signature = JSON.stringify(value);
    if (!force && signature === nativeSignature) { if (!nativeFailed) status(); return; }
    if (typeof window.__kenGlassNative !== 'function') { $('status').textContent = 'Transparency helper disconnected. Ensure the background helper is running.'; return; }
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
    if (mode === 'cosmos' && visibleBackground) requestAsset(galaxyFile);
    aquarium.setFishCount(prefs.aquariumFishCount);
    aquarium.setActive(mode === 'aquarium' && visibleBackground,prefs.aquariumMotion);
    cosmos.setActive(mode === 'cosmos' && visibleBackground,prefs.cosmosMotion);
    $('active-name').textContent = mode === 'cosmos' ? `Milky Way · Space behind glass` : mode === 'aquarium' ? `${oceanScene().name} · ${prefs.aquariumFishCount} fish swimming alongside you` : mode === 'color' ? `${preset?.name || 'My palette'} · ${expectedTheme === 'light' ? 'Light' : 'Dark'} glass` : mode === 'image' ? 'Image glass · Your favourite scenery' : mode === 'original' ? 'Original Codex appearance' : 'Clear glass · Let your desktop show through';
    $('toggle-dot').style.background = mode === 'color' || animatedMode() ? appearanceFor(prefs).background : mode === 'image' && imageURL ? `url(${JSON.stringify(imageURL)}) center/cover` : 'linear-gradient(135deg,#b5bdc9,#687686)';
    $('toggle').title = $('active-name').textContent;
    $('gallery-control').hidden = mode === 'image' || animatedMode();
    $('aquarium-control').hidden = mode !== 'aquarium';
    shadow.querySelectorAll('[data-ocean-scene]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.oceanScene===prefs.aquariumScene)));
    shadow.querySelectorAll('[data-fish-count]').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.fishCount)===prefs.aquariumFishCount)));
    $('ocean-description').textContent=oceanScene().description;
    $('fish-count').value=prefs.aquariumFishCount;$('fish-count-value').textContent=prefs.aquariumFishCount+' fish';
    $('aquarium-pause').checked = !prefs.aquariumMotion;
    $('cosmos-control').hidden = mode !== 'cosmos';
    $('cosmos-pause').checked = !prefs.cosmosMotion;
    $('desktop-control').hidden = mode === 'original';
    $('palette-control').hidden = mode !== 'color'; $('image-control').hidden = mode !== 'image';
    for (const k of Object.keys(firstColors)) $('color-' + k).value = prefs.colors[k];
    $('keep-foreground').checked = prefs.keepForeground; $('background-blur').checked = animatedMode() || prefs.backgroundBlur;
    $('background-blur').disabled = animatedMode();
    $('blur-control').hidden = !prefs.keepForeground;
    $('opacity').min = prefs.keepForeground ? '0' : '55';
    $('opacity').value = prefs.keepForeground ? backgroundStrength() : prefs.opacity;
    $('opacity-value').textContent = $('opacity').value + '%';
    $('opacity-label').textContent = prefs.keepForeground ? mode === 'cosmos' ? 'Sky opacity' : mode === 'aquarium' ? 'Water opacity' : 'Background opacity' : 'Window opacity';
    $('opacity-low').textContent = prefs.keepForeground ? 'Clearer' : 'More transparent';
    $('opacity-note').textContent = prefs.keepForeground ? 'Adjust background opacity while keeping text and buttons clear.' : 'Makes the entire window transparent, including text and buttons.';
    if (compatibility) {
      $('panel-title').textContent = 'Theme Studio · Compatibility mode';
      $('blur-control').firstChild.textContent = 'Blur theme background';
      $('blur-control').nextElementSibling.textContent = 'Simulates glass by blurring images and colours without revealing the desktop.';
      if (mode === 'clear') $('active-name').textContent = 'Neutral glass · Compatibility mode';
    }
    $('image-name').textContent = imageURL ? (typeof prefs.imageName === 'string' ? prefs.imageName : 'Saved background image') : 'Choose a favourite photo as your background.';
    $('shade').value = prefs.imageShade; $('shade-value').textContent = prefs.imageShade + '%';
    save(); if (updateNative || themeChanged) native(themeChanged); else if (!nativeFailed) status();
  }
  function open(value, returnFocus = false) {
    $('panel').hidden = !value; $('toggle').setAttribute('aria-expanded', String(value));
    if (value) (shadow.querySelector('.choice[aria-pressed="true"]') || $('close')).focus({preventScroll:true});
    else if (returnFocus) $('toggle').focus({preventScroll:true});
  }
  $('toggle').onclick = () => open($('panel').hidden);
  $('close').onclick = $('done').onclick = () => open(false,true);
  shadow.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => {
    prefs.mode = b.dataset.mode; apply();
    if (prefs.mode === 'image' && !imageURL) $('status').textContent = 'Choose an image to apply as the background.';
  });
  for (const k of Object.keys(firstColors)) $('color-' + k).oninput = () => { prefs.colors[k] = $('color-' + k).value; apply(false); };
  $('reset-colors').onclick = () => { prefs.colors = {...firstColors}; apply(false); };
  shadow.querySelectorAll('[data-reading]').forEach(b => b.onclick = () => { prefs.surfaceStrength = Number(b.dataset.reading); apply(false); });
  $('original').onclick = () => { prefs.mode = 'original'; apply(); };
  $('aquarium-pause').onchange = () => { prefs.aquariumMotion = !$('aquarium-pause').checked; apply(false); };
  $('fish-count').oninput=()=>{prefs.aquariumFishCount=Number($('fish-count').value);apply(false);};
  shadow.querySelectorAll('[data-fish-count]').forEach(b=>b.onclick=()=>{prefs.aquariumFishCount=Number(b.dataset.fishCount);apply(false);});
  shadow.querySelectorAll('[data-food-tier]').forEach(button=>button.onclick=()=>{
    const count=aquarium.previewFood(button.dataset.foodTier);
    $('food-tasting-status').textContent=count?`${button.dataset.foodTier} · ${count} sample pellets dropped!`:
      aquarium.getDiagnostics().running?'The fish are still eating. Wait a moment before feeding again.':'Resume swimming before feeding.';
    if(count)open(false);
  });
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
    if (!['image/png','image/jpeg','image/webp','image/avif'].includes(file.type) || file.size > 12*1024*1024) throw Error('Choose a PNG, JPG, WebP or AVIF image under 12 MB.');
    const url = await new Promise((r,j) => { const reader = new FileReader(); reader.onload = () => r(reader.result); reader.onerror = () => j(Error('Could not read the image.')); reader.readAsDataURL(file); });
    const img = new Image(); img.src = url; await img.decode();
    if (img.naturalWidth * img.naturalHeight > 60000000) throw Error('The image dimensions are too large. Resize it and try again.');
    await storeImage(url);
    if (disposed) return;
    imageURL = url; prefs.imageName = file.name; prefs.mode = 'image'; apply(); $('status').textContent = 'Image saved locally.';
  }
  $('file').onchange = async () => { try { await importFile($('file').files[0]); } catch(e) { $('status').textContent = e.message; } finally { $('file').value = ''; } };
  let galleryLoaded = false, galleryRequestId = 0, galleryRequest, galleryTimer, preview;
  function galleryStatus(message) { $('theme-gallery-status').textContent = message; }
  function clearPreview() {
    if (preview) URL.revokeObjectURL(preview.url);
    preview = null;
    $('theme-preview').removeAttribute('src');
    $('theme-preview').hidden = true;
    $('use-theme').disabled = true;
  }
  function galleryBusy(busy) {
    $('refresh-themes').disabled = busy;
    for (const button of $('theme-gallery-list').querySelectorAll('button')) button.disabled = busy;
    $('use-theme').disabled = busy || !preview;
  }
  function requestGallery(action, entry) {
    if (galleryRequest || $('refresh-themes').disabled) return;
    if (!window.__kenGlassGallery) {
      galleryStatus('The local themes gallery is unavailable. You can still choose an image manually.');
      return;
    }
    clearPreview();
    if (action === 'list') $('theme-gallery-list').replaceChildren();
    const requestId = ++galleryRequestId;
    galleryRequest = {requestId, entry};
    galleryBusy(true);
    galleryStatus(entry ? 'Loading preview…' : 'Scanning the themes folder…');
    galleryTimer = setTimeout(() => {
      galleryRequest = null;
      galleryBusy(false);
      galleryStatus('The gallery request timed out. Try again.');
    }, 30000);
    window.__kenGlassGallery(JSON.stringify({requestId, action, id:entry?.id}));
  }
  async function receiveGallery(requestId, response) {
    if (disposed || requestId !== galleryRequest?.requestId) {
      if (response.url) URL.revokeObjectURL(response.url);
      return;
    }
    clearTimeout(galleryTimer);
    const {entry} = galleryRequest;
    try {
      if (response.error) throw Error(response.error);
      if (!entry) {
        galleryLoaded = true;
        for (const image of response.images) {
          const button = document.createElement('button');
          button.className = 'action';
          button.textContent = image.name;
          button.onclick = () => requestGallery('read', image);
          $('theme-gallery-list').append(button);
        }
        galleryStatus(response.missing ? 'Create a themes folder in your installation folder and add images.' :
          response.limited ? 'Showing up to 200 images. Remove some files and refresh to see more.' :
          response.images.length ? 'Select an image to preview it.' : 'Add PNG, JPEG, WebP or AVIF images to the themes folder, then refresh.');
        return;
      }
      const img = new Image();
      img.src = response.url;
      await img.decode();
      if (disposed) return;
      if (img.naturalWidth * img.naturalHeight > 60000000) throw Error('The image dimensions are too large.');
      preview = {url:response.url, name:entry.name, type:response.type};
      $('theme-preview').src = preview.url;
      $('theme-preview').alt = entry.name;
      $('theme-preview').hidden = false;
      galleryStatus(entry.name);
    } catch (error) {
      if (!disposed) galleryStatus(error.message || 'Could not preview this image.');
    } finally {
      if (response.url && preview?.url !== response.url) URL.revokeObjectURL(response.url);
      galleryRequest = null;
      if (!disposed) galleryBusy(false);
    }
  }
  $('local-themes').ontoggle = () => {
    if ($('local-themes').open && !galleryLoaded) requestGallery('list');
  };
  $('refresh-themes').onclick = () => requestGallery('list');
  $('use-theme').onclick = async () => {
    if (!preview) return;
    galleryBusy(true);
    try {
      const blob = await (await fetch(preview.url)).blob();
      await importFile(new File([blob], preview.name, {type:preview.type}));
      if (!disposed) {
        clearPreview();
        galleryStatus('Image saved locally.');
      }
    } catch (error) {
      if (!disposed) galleryStatus(error.message || 'Could not save this image.');
    } finally {
      if (!disposed) galleryBusy(false);
    }
  };
  let checkScheduled = false, themeRepairs = 0, backdropRepairs = 0;
  function scheduleBackdropCheck() {
    if (checkScheduled) return;
    checkScheduled = true;
    queueMicrotask(() => {
      checkScheduled = false;
      if (!disposed && prefs.mode !== 'original' && prefs.keepForeground) window.__kenGlassNativeCheck?.('check');
    });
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
    getDiagnostics:() => ({themeRepairs,backdropRepairs,expectedTheme,nativeFailed,nativePending,tokenUsage,aquarium:aquarium.getDiagnostics(),cosmos:cosmos.getDiagnostics()}),
    receiveTokenUsage(usage) {
      if(disposed||!usage||!Array.isArray(usage.events))return;
      tokenUsage=usage;aquarium.feed(usage.events);
      const counts=usage.byModel||{};
      $('token-feed-status').textContent=`Token food · ${(usage.totalTokens||0).toLocaleString()} tokens · `+
        ['astra','sol','terra','luna'].map(k=>`${k} ${(counts[k]||0).toLocaleString()}`).join(' / ')+
        (counts.unknown?` / Unknown model ${counts.unknown.toLocaleString()}`:'')+(usage.errors?' · Some records are temporarily unavailable':'');
    },
    receiveAsset,
    receiveGallery,
    importFile,
    open:() => open(true),
    dispose(restore = true) {
      window.__kenUsageShortcuts?.dispose();
      disposed = true; aquarium.dispose(); cosmos.dispose(); themeGuard.disconnect(); titleGuard.disconnect(); unsubscribeSystemTheme?.();
      clearTimeout(galleryTimer); clearPreview();
      window.removeEventListener('message',backdropChanged);
      window.removeEventListener('focus',activated); document.removeEventListener('visibilitychange',visible);
      document.removeEventListener('pointerdown',outside); document.removeEventListener('keydown',escape,true);
      host.remove(); background.remove(); root.removeAttribute('data-ken-glass');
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
  }).catch(() => { if (!disposed && prefs.mode === 'image') $('status').textContent = 'Could not read the saved image. Choose it again.'; });
})(CSS_PLACEHOLDER, APPEARANCE_PLACEHOLDER, PRESETS_PLACEHOLDER, PANEL_CSS_PLACEHOLDER, AQUARIUM_PLACEHOLDER, AQUARIUM_IMAGE_PLACEHOLDER, FISH_ATLAS_PLACEHOLDER, REEF_ATLAS_PLACEHOLDER, COSMOS_PLACEHOLDER, GALAXY_IMAGE_PLACEHOLDER, EXOTIC_ATLAS_PLACEHOLDER);
