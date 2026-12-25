// Self-contained: serialized into the renderer alongside the theme panel.
export function createAquariumLayer(container, backdropURL = '', fishURL = '', reefURL = '', exoticURL = '') {
  let canvas, context, observer, sprites, plate, backdropId='original';
  const atlasImages=new Set();
  let spriteBytes=0,loadedAtlases=0;
  let fishReady=false,fishError=null;
  let active = false, motion = true, disposed = false, timer = null;
  let time = 0, lastTick = 0, frames = 0, drawTime = 0, bodiesDrawn = 0;
  const fps = 24, usualPoses = 12, maxPoses = 14, maxWidth = 1920, maxHeight = 1280;
  const cycleAngle = Math.PI * 2;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  // Longer bodies coast between strokes. Short-bodied species make smaller, quicker corrections.
  const swimProfiles={
    whale:{hz:.40,bend:.025,arc:.007,poses:maxPoses,exposure:.78,finLag:3.6},
    manta:{hz:.35,bend:.009,arc:.016,poses:maxPoses,exposure:.84,finLag:1.5},
    arowana:{hz:.78,bend:.037,arc:.013,poses:maxPoses,exposure:1.02,finLag:3.9},
    hammer:{hz:.63,bend:.032,arc:.008,poses:10,exposure:.84,finLag:3.5},
    moray:{hz:.72,bend:.049,arc:.013,exposure:.86,finLag:5.3},
    seahorse:{hz:1.35,bend:.002,arc:.011,poses:8,exposure:.96,finLag:2},
    puffer:{hz:1.56,bend:.008,arc:.012,poses:10,exposure:.99,finLag:2.1},
    betta:{hz:.85,bend:.043,arc:.015,exposure:1,finLag:3.7},
    lion:{hz:.69,bend:.026,arc:.010,exposure:.91,finLag:3.2},
    angel:{hz:1.03,bend:.025,arc:.013,poses:10,exposure:.91,finLag:2.7},
    butterfly:{hz:1.30,bend:.026,arc:.014,poses:10,exposure:.98,finLag:2.8},
    clown:{hz:1.38,bend:.023,arc:.016,poses:10,exposure:.99,finLag:2.6},
    tang:{hz:1.55,bend:.024,arc:.014,poses:10,exposure:.93,finLag:2.7},
    small:{hz:1.38,bend:.038,arc:.015,poses:8,exposure:.9,finLag:2.9},
    default:{hz:1.15,bend:.034,arc:.014,exposure:.97,finLag:3.1}
  };
  // Screen composition sizes: species retain their own scale when a slot changes fish.
  const speciesSizes={whale:500,manta:258,arowana:218,hammer:185,moray:158,puffer:76,seahorse:48,mandarin:64,anthias:68};
  // Only one accent slot per shoal, including when fish return from offscreen.
  const reefAccents=['angel','clown','tang','butterfly','betta','lion'];
  const accents=[...reefAccents,'seahorse','puffer','mandarin','anthias'];
  const pickAccent=pool=>pool[Math.floor(Math.random()*pool.length)];
  function accentSlot(){
    const pool=exoticURL?accents:reefURL?reefAccents:['angel'];
    return {kind:pickAccent(pool),pool,accent:true};
  }
  const fish = [
    {kind:'whale', pool:['whale','manta'], x:.61, y:.48, size:500, speed:.008, direction:-1, alpha:.40, phase:2},
    {kind:'arowana', x:.18, y:.25, size:218, speed:.016, direction:1, alpha:.78, phase:0},
    {kind:'manta', pool:['manta','arowana'], x:.79, y:.69, size:258, speed:.011, direction:-1, alpha:.52, phase:3},
    {kind:'small', x:.15, y:.72, size:44, speed:.013, direction:1, alpha:.62, phase:1},
    {...accentSlot(), x:.27, y:.79, size:62, speed:.014, direction:1, alpha:.57, phase:4},
    {kind:'small', x:.84, y:.36, size:46, speed:.014, direction:-1, alpha:.55, phase:2},
    ...Array.from({length:8}, (_, i) => ({kind:'small', x:.31 + (i % 4) * .052,
      y:.38 + Math.floor(i / 4) * .065 + Math.sin(i * 2) * .024,
      size:26 + (i % 3) * 6, speed:.022 + (i % 3) * .001,
      direction:i % 2 ? -1 : 1, alpha:.48 + (i % 3) * .055, phase:i * 1.7}))
  ].map(f=>({...f,depth:f.alpha,speed:f.speed*(.78+Math.random()*.44),
    driftPhase:Math.random()*cycleAngle,tailRate:.85+Math.random()*.3,schoolPhase:f.phase}));
  // A single deeper lane alternates the long reef species.
  const reefStarts=[[.76,.165,-1,.013]];
  function addSchoolFish(i) {
    const school=Math.floor(i/14)%4, member=i%14;
    const medium=member===5;
    const species=exoticURL&&i===0?{kind:'hammer',pool:['hammer','moray']}:medium?accentSlot():{kind:'small'};
    const startPoint=exoticURL&&reefStarts[i];
    const speed=(startPoint?startPoint[3]:(medium ? .015 : .025)*(1+school*.08))*(.86+Math.random()*.28);
    const direction=startPoint?startPoint[2]:(school%2?-1:1),margin=.12,span=1+2*margin;
    // Join the school at its current position, even if the density changes mid-swim.
    const x=(startPoint?startPoint[0]:[.20,.43,.66,.81][school]+((member%7)-3)*.059)+(Math.random()-.5)*.025;
    const start=((x+margin-direction*time*speed)%(2*span)+2*span)%(2*span)-margin;
    return {...species,x:start,
      y:(startPoint?startPoint[1]:[.13,.32,.55,.755][school]+Math.floor(member/7)*.085+.039*Math.sin(member*2.37))+(Math.random()-.5)*.045,
      size:medium?48+Math.random()*30:24+Math.random()*24,speed,direction,
      depth:medium?.65:.42+Math.random()*.25,phase:i*1.7,
      driftPhase:Math.random()*cycleAngle,tailRate:.85+Math.random()*.3,schoolPhase:school*1.8};
  }
  const pellets=[], effects=[], foodRemainder={astra:0,sol:0,terra:0,luna:0,unknown:0};
  const foodColors={astra:'#ffd45c',sol:'#a9d8ff',terra:'#bc9568',luna:'#795136',unknown:'#a2aab4'};
  const eaten={astra:0,sol:0,terra:0,luna:0,unknown:0};
  let lastFoodTime=0,receivedTokens=0,droppedFood=0,manualPellets=0,vomitBursts=0,lastCapture=null,contestedPellets=0,lostRaces=0,missedAttempts=0,expiredFood=0;
  const ornamentCache=new Map();let ornamentUnit=0,ornamentBytes=0;
  const reactionEmoji={astra:'🥹💖✨',sol:'😋💕',terra:'😑💭',luna:'🤢🤮',unknown:'🤔❔'};
  const clamp=(value,low,high)=>Math.max(low,Math.min(high,value));
  const wrapAngle=value=>Math.atan2(Math.sin(value),Math.cos(value));
  const canForage=f=>!['whale','manta','hammer','moray'].includes(f.kind);
  function spawnFood(tier,count,manual=false,origin){
    if(disposed||!Object.hasOwn(foodRemainder,tier)||!shouldRun())return 0;
    const visible=Math.min(count,manual?6:12,48-pellets.length);
    // Small, faceted token chips; a loose shower instead of one magnetic target.
    const center=origin?.x??(.30+Math.random()*.40);
    for(let i=0;i<visible;i++){
      const spread=(i-(visible-1)/2)*.035+(Math.random()-.5)*.025;
      pellets.push({tier,x:clamp(center+spread,.10,.90),y:(origin?.y??-.012)-i*.014,
        born:time+i*.13,phase:Math.random()*6.28,manual,spin:.5+Math.random()*.7,contenders:[],winner:null});
      droppedFood++;if(manual)manualPellets++;
    }
    return visible;
  }
  function previewFood(tier){return spawnFood(tier,6,true);}
  function feed(events) {
    if(disposed||!Array.isArray(events))return;
    for(const event of events){
      if(!Number.isSafeInteger(event.tokens)||event.tokens<=0||!Object.hasOwn(foodRemainder,event.tier))continue;
      receivedTokens+=event.tokens;foodRemainder[event.tier]+=event.tokens;
      const count=Math.floor(foodRemainder[event.tier]/10000);foodRemainder[event.tier]%=10000;
      spawnFood(event.tier,count);
    }
  }
  function loseFood(f,race=true){
    const p=f.food;f.food=null;f.foodCooldown=time+4;
    if(p){p.contenders=p.contenders.filter(other=>other!==f);if(p.winner===f){p.winner=null;p.suction=false;}}
    if(f.forage){f.forage.stage='missed';f.forage.at=time;}
    f.disappointment={at:time+.25,race};
    if(race)lostRaces++;else missedAttempts++;
  }
  function updateFood(w,h,dt){
    if(!pellets.length)return;
    // Eligibility is shared by all food this frame; score each candidate once
    // per pellet, keeping only its nearest three instead of sorting every fish.
    const candidates=fish.filter(f=>canForage(f)&&f.screen&&!f.food&&!f.forage&&
      time>=(f.foodCooldown||0)&&f.screen.x>0&&f.screen.x<w);
    for(let i=pellets.length-1;i>=0;i--){
      const p=pellets[i];if(time<p.born)continue;
      if(!p.suction){p.y+=dt*.026;p.x+=Math.sin(time*.8+p.phase)*dt*.0015;}
      p.contenders=p.contenders.filter(f=>fish.includes(f)&&f.food===p);
      if(p.winner&&!p.contenders.includes(p.winner)){p.winner=null;p.suction=false;}
      if(p.y>1.05||time-p.born>38){
        for(const f of p.contenders)loseFood(f,false);
        expiredFood++;pellets.splice(i,1);continue;
      }
      if(!p.winner&&p.y>.07&&p.contenders.length<3){
        const nearest=[],limit=3-p.contenders.length;
        for(const f of candidates){
          if(f.food||time-p.born<=.5+f.tailRate*.25)continue;
          const dx=p.x*w-f.screen.x,dy=p.y*h-f.screen.y,distance2=dx*dx+dy*dy;
          if(distance2>=w*w*.09)continue;
          const headingCost=1+Math.max(0,-f.screen.heading*dx/w)*2,score=distance2*headingCost*headingCost;
          let slot=0;while(slot<nearest.length&&nearest[slot].score<=score)slot++;
          if(slot<limit){nearest.splice(slot,0,{f,score});if(nearest.length>limit)nearest.pop();}
        }
        const available=nearest.map(item=>item.f);
        for(const f of available.slice(0,3-p.contenders.length)){
          f.food=p;f.noticeAt=time+.08+(f.phase%1)*.24;p.contenders.push(f);
        }
        if(!p.contested&&p.contenders.length>1){p.contested=true;contestedPellets++;}
      }
    }
  }
  function ornament(key,unit,paint,width,height){
    if(ornamentUnit!==unit){
      for(const item of ornamentCache.values()){item.width=0;item.height=0;}
      ornamentCache.clear();ornamentBytes=0;ornamentUnit=unit;
    }
    let cached=ornamentCache.get(key);
    if(!cached){
      cached=document.createElement('canvas');cached.width=Math.ceil(width*unit);cached.height=Math.ceil(height*unit);
      paint(cached.getContext('2d'),cached.width,cached.height);ornamentCache.set(key,cached);
      ornamentBytes+=cached.width*cached.height*4;
    }
    return cached;
  }
  function emoji(text,x,y,unit){
    const cached=ornament('emoji:'+text,unit,(ctx,w,h)=>{
      ctx.font=`${Math.max(14,19*unit)}px sans-serif`;ctx.textAlign='center';
      ctx.shadowColor='#03101e';ctx.shadowBlur=2*unit;ctx.fillText(text,w/2,h-10*unit);
    },110,48);
    context.drawImage(cached,x-cached.width/2,y-cached.height+10*unit,cached.width,cached.height);
  }
  function drawFood(w,h,unit){
    for(const p of pellets){
      if(time<p.born)continue;
      const cached=ornament('chip:'+p.tier,unit,(ctx,cw,ch)=>{
        ctx.translate(cw/2,ch/2);ctx.fillStyle=foodColors[p.tier];
        if(p.tier==='astra'){ctx.shadowColor='#ffd45c';ctx.shadowBlur=8*unit;}
        const r=3.2*unit;ctx.beginPath();
        for(let k=0;k<6;k++){const a=k*Math.PI/3;ctx[k?'lineTo':'moveTo'](Math.cos(a)*r,Math.sin(a)*r);}
        ctx.closePath();ctx.fill();ctx.strokeStyle=p.tier==='luna'?'#bfaa70':'#fff4cbb0';ctx.lineWidth=.65*unit;ctx.stroke();
        ctx.shadowBlur=0;ctx.strokeStyle=p.tier==='luna'?'#46301e':'#142a4b';ctx.lineWidth=.7*unit;
        ctx.beginPath();ctx.moveTo(-.5*unit,-1.5*unit);ctx.lineTo(-1.5*unit,0);ctx.lineTo(-.5*unit,1.5*unit);
        ctx.moveTo(.5*unit,-1.5*unit);ctx.lineTo(1.5*unit,0);ctx.lineTo(.5*unit,1.5*unit);ctx.stroke();
      },24,24);
      context.save();context.globalAlpha=.97;
      context.translate(p.x*w,p.y*h);context.rotate(p.phase+time*p.spin);
      context.scale(1,.70+Math.sin(time*1.7+p.phase)*.16);
      context.drawImage(cached,-cached.width/2,-cached.height/2,cached.width,cached.height);context.restore();
    }
    for(let i=effects.length-1;i>=0;i--){
      const e=effects[i],age=time-e.at;if(age>2.2){effects.splice(i,1);continue;}
      context.save();context.globalAlpha=Math.max(0,1-age/2.2)*.9;context.fillStyle='#b3ec57';
      for(let n=0;n<9;n++){
        context.beginPath();context.arc(e.x*w+Math.cos(e.angle)*age*(24+n*4)*unit,
          e.y*h+Math.sin(e.angle)*age*(24+n*4)*unit+age*age*18*unit+Math.sin(n*7)*age*8*unit,
          Math.max(.5,3.4-age)*unit,0,Math.PI*2);context.fill();
      }context.restore();
    }
  }
  let drawOrder=[];
  function population(value) {
    const count=Number.isFinite(Number(value))?Math.max(14,Math.min(90,Math.round(Number(value)))):60;
    if(fish.length===count)return false;
    while(fish.length<count)fish.push(addSchoolFish(fish.length-14));
    fish.length=count;
    drawOrder=[...fish].sort((a,b)=>a.depth-b.depth);return true;
  }
  population(60);
  function updateBackdrop() {
    if(!plate)return;
    const color=backdropId==='bioluminescent'?'#735aff4d':backdropId==='shipwreck'?'#cc915334':'#0894bd40';
    plate.style.backgroundImage=`radial-gradient(ellipse 38% 68% at 48% 54%,#020e2194,transparent),
      radial-gradient(ellipse 58% 72% at 34% -18%,#50ebf254,transparent),
      radial-gradient(ellipse 34% 41% at 98% 72%,${color},transparent),
      linear-gradient(180deg,#030d1b0a,#02081361),url(${JSON.stringify(backdropURL)})`;
  }
  const bubbles = Array.from({length:20}, (_, i) => ({
    x:[.07,.92,.76][i % 3] + Math.sin(i * 13) * .018,
    phase:(i * .173) % 1, speed:.011 + (i % 4) * .002,
    radius:.55 + (i % 4) * .32, sway:i * 2.3
  }));
  // Verified alpha bounds in the generated 1536 × 1024 atlas, with padding.
  const crops={arowana:[20,134,862,278,384],angel:[953,22,476,564,118],
    small:[58,611,620,346,80],whale:[768,621,760,324,760]};
  const reefCrops={clown:[99,1,515,287,88],tang:[887,5,528,287,96],
    butterfly:[131,289,513,317,96],betta:[888,296,562,380,152],
    lion:[68,606,564,411,140],manta:[715,646,794,343,536]};
  const exoticCrops={hammer:[12,8,780,324,312],moray:[798,18,718,282,262],
    puffer:[132,338,516,342,134],seahorse:[1052,291,295,398,92],
    mandarin:[116,684,616,333,116],anthias:[846,686,654,338,116]};
  function makeSprites() {
    const bubble=document.createElement('canvas');bubble.width=bubble.height=24;
    const ctx=bubble.getContext('2d');ctx.filter='blur(.65px)';
    ctx.strokeStyle='#7cbbd03b';ctx.lineWidth=.85;
    ctx.beginPath();ctx.arc(12,12,7,0,Math.PI*2);ctx.stroke();
    ctx.strokeStyle='#b9e4f0a0';ctx.beginPath();ctx.arc(12,12,5.5,3.7,4.8);ctx.stroke();
    ctx.filter='none';
    ctx.fillStyle='#cfecffba';ctx.beginPath();ctx.arc(9,7,1.5,0,cycleAngle);ctx.fill();
    ctx.strokeStyle='#95f7ed9c';ctx.beginPath();ctx.arc(12,12,6,1.04,2.1);ctx.stroke();
    // Bake shafts with feathered edges. Sweep two sets through each other slowly.
    const rays=document.createElement('canvas');rays.width=480;rays.height=256;
    const light=rays.getContext('2d');
    for(let i=0;i<44;i++){
      const x=32+((i*137)%396),slope=(x-180)*.66,spread=3+(i*37%27);
      const band=light.createLinearGradient(x,0,x+spread,-spread*slope/256);
      band.addColorStop(0,'#80f3ff00');
      band.addColorStop(.48,i%5?'#8be9ff16':'#bafaff35');
      band.addColorStop(1,'#73e4ff00');
      light.fillStyle=band;light.fillRect(0,0,480,256);
    }
    light.globalCompositeOperation='destination-in';
    const falloff=light.createLinearGradient(0,0,0,256);
    falloff.addColorStop(0,'#fff');falloff.addColorStop(.43,'#ffffff5a');falloff.addColorStop(1,'#ffffff00');
    light.fillStyle=falloff;light.fillRect(0,0,480,256);light.globalCompositeOperation='source-over';
    const mote=document.createElement('canvas');mote.width=mote.height=16;
    const m=mote.getContext('2d'),glow=m.createRadialGradient(8,8,0,8,8,8);
    glow.addColorStop(0,'#eefffe');glow.addColorStop(.18,'#93f7ffb0');glow.addColorStop(1,'#36b4ff00');
    m.fillStyle=glow;m.fillRect(0,0,16,16);
    return {bubble,rays,mote};
  }
  function drawWater(w,h,unit){
    const sweep=Math.sin(time*.23);
    context.globalAlpha=.62+.12*Math.sin(time*.37);
    context.drawImage(sprites.rays,0,0,480,256,w*(-.04+sweep*.024),0,w*.93,h*.81);
    context.globalAlpha=.33+.12*Math.sin(time*.41+1.4);
    context.drawImage(sprites.rays,0,0,480,256,w*(.086+Math.cos(time*.14)*.04),0,w*.69,h*.59);
    const luminous=backdropId==='bioluminescent';
    for(let i=0;i<30;i++){
      const p=(i*.618034+time*(.002+i%4*.0014))%1;
      const x=((i*.381965+i*i*.0567)%1+.013*Math.sin(i*2+time*.29))*w;
      const y=(1-p)*h,r=(i%5+3)*unit;
      context.globalAlpha=(luminous ? .82 : .46)*Math.min(1,p*12,(1-p)*12)*(.68+.31*Math.sin(i+time*.83));
      context.drawImage(sprites.mote,x,y,r,r);
    }
    context.globalAlpha=1;
  }
  function bakeFish(atlas,regions) {
    if(atlas.naturalWidth!==1536 || atlas.naturalHeight!==1024)throw Error('Unexpected fish atlas dimensions');
    for(const [kind,[sx,sy,sw,sh,width]] of Object.entries(regions)) {
      const profile=swimProfiles[kind]||swimProfiles.default;
      const height=Math.round(width*sh/sw),base=document.createElement('canvas');
      const padX=12,padY=12+Math.ceil(width*profile.bend*.48+(kind==='manta'?height*.065:0));
      base.width=width+2*padX;base.height=height+2*padY;
      const ctx=base.getContext('2d',{willReadFrequently:true});
      ctx.imageSmoothingQuality='high';
      ctx.filter='brightness('+profile.exposure+') saturate(.9)';
      ctx.save();
      // These two atlas rectangles overlap in empty space; exclude the neighbour's fin.
      if(kind==='betta'||kind==='manta'){
        const polygon=kind==='betta'?[[0,0],[1,0],[1,.91],[.60,.91],[.60,1],[0,1]]:[[0,.14],[.62,.14],[.62,0],[1,0],[1,1],[0,1]];
        ctx.beginPath();polygon.forEach(([x,y],i)=>ctx[i?'lineTo':'moveTo'](padX+x*width,padY+y*height));ctx.closePath();ctx.clip();
      }
      ctx.drawImage(atlas,sx,sy,sw,sh,padX,padY,width,height);
      ctx.restore();
      ctx.filter='none';
      // Baked backlight and belly shadow retain scale and fin detail without a filter per draw.
      ctx.globalCompositeOperation='source-atop';
      const light=ctx.createLinearGradient(0,padY,0,padY+height);
      light.addColorStop(0,'rgba(169,227,244,.19)');
      light.addColorStop(.45,'rgba(77,163,193,.025)');
      light.addColorStop(1,'rgba(5,27,51,.18)');
      ctx.fillStyle=light;ctx.fillRect(0,0,base.width,base.height);
      ctx.globalCompositeOperation='source-over';
      // Reinstate body coverage without flattening the alpha of the fins and outline.
      const pixels=ctx.getImageData(0,0,base.width,base.height);
      for(let i=3;i<pixels.data.length;i+=4)if(pixels.data[i]>=240)pixels.data[i]=255;
      ctx.putImageData(pixels,0,0);
      const frames=[];
      const count=profile.poses||usualPoses,ray=kind==='manta';
      const strip=width>=300?5:4,wavePower=kind==='moray'?1.25:2.3;
      const slices=[];
      for(let x=0;x<base.width;x+=strip){
        const sourceWidth=Math.min(strip,base.width-x);
        const edge=x+sourceWidth;
        const edgeRear=clamp(1-(edge-padX)/width,0,1);
        const rear=clamp(1-(x+sourceWidth*.5-padX)/width,0,1);
        const envelope=rear**wavePower;
        slices.push({
          x,sourceWidth,edge,tuck:width*.015*edgeRear**wavePower,
          edgeLag:edgeRear*2.4,bend:envelope*width*profile.bend,
          bendLag:rear*profile.finLag,roll:envelope*.095,rollLag:rear*2.4,
          finLag:x/base.width*1.5
        });
      }
      const center=padY+height*.55;
      for(let pose=0;pose<count;pose++){
        const frame=document.createElement('canvas');frame.width=base.width;frame.height=base.height;
        const out=frame.getContext('2d'),phase=pose*cycleAngle/count;
        let left=Math.round(width*.015*Math.sin(phase-2.4)**2);
        for(const slice of slices){
          const right=Math.round(slice.edge+slice.tuck*Math.sin(phase-slice.edgeLag)**2);
          const bend=slice.bend*Math.sin(phase-slice.bendLag);
          // Neighbouring strips share the same destination edge, including at full wag.
          if(right>left){
            if(ray){
              const flap=phase-slice.finLag;
              // Sculling opens both fins off the centreline with a slight delay between them.
              const topScale=1+Math.sin(flap)*.20,bottomScale=1+Math.sin(flap-.65)*.14;
              out.drawImage(base,slice.x,0,slice.sourceWidth,center,left,center-center*topScale+bend,right-left,center*topScale);
              out.drawImage(base,slice.x,center,slice.sourceWidth,base.height-center,left,center+bend,right-left,(base.height-center)*bottomScale);
            }else{
              const roll=1-slice.roll*Math.sin(phase-slice.rollLag)**2;
              out.drawImage(base,slice.x,0,slice.sourceWidth,base.height,left,bend+base.height*(1-roll)/2,right-left,base.height*roll);
            }
          }
          left=right;
        }
        frames.push(frame);
        spriteBytes+=frame.width*frame.height*4;
      }
      base.width=base.height=0;
      sprites[kind]=frames;
    }
  }
  function loadFish() {
    if(!fishURL)return;
    const sources=[[fishURL,crops],...(reefURL?[[reefURL,reefCrops]]:[]),...(exoticURL?[[exoticURL,exoticCrops]]:[])];
    for(const [url,regions] of sources){
      const atlas=new Image();atlasImages.add(atlas);
      const release=()=>{atlas.onload=null;atlas.onerror=null;atlasImages.delete(atlas);};
      atlas.onload=()=>{
        if(disposed)return;
        try{bakeFish(atlas,regions);loadedAtlases++;fishReady=loadedAtlases===sources.length;sync(true);}
        catch(error){fishError=error.message;}
        finally{release();}
      };
      atlas.onerror=()=>{if(disposed)return;fishError='Fish atlas could not be decoded';release();};
      atlas.src=url;
    }
  }
  function ensureBackdrop() {
    if (plate || !backdropURL) return;
    plate=document.createElement('div');plate.dataset.glassOcean='';
    plate.setAttribute('aria-hidden','true');
    plate.style.cssText='position:absolute;inset:0;pointer-events:none;background-size:cover;background-position:center;';
    updateBackdrop();
    if (canvas) canvas.before(plate);
    else container.append(plate);
    plate.hidden = !active;
  }
  function ensure() {
    if (canvas) return;
    ensureBackdrop();
    canvas = document.createElement('canvas');
    canvas.dataset.glassAquarium = ''; canvas.setAttribute('aria-hidden','true');
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;';
    container.append(canvas); context = canvas.getContext('2d');
    context.imageSmoothingQuality='high';
    sprites = makeSprites();
    loadFish();
    observer = new ResizeObserver(() => {
      if (!active || document.hidden || disposed || resuming) return;
      if (resize()) draw();
    });
    observer.observe(container);
  }
  function resize() {
    const {width, height} = container.getBoundingClientRect();
    const scale = Math.min(window.devicePixelRatio || 1, 2, maxWidth / Math.max(1,width), maxHeight / Math.max(1,height));
    const w = Math.max(1,Math.round(width * scale)), h = Math.max(1,Math.round(height * scale));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width=w;canvas.height=h;
      context.imageSmoothingQuality='high';
      return true;
    }
    return false;
  }
  // Nearby fish on similar depth planes adjust their lanes. Sample at 5 Hz,
  // integrate between samples and leave the mouth-targeting solver in charge during a chase.
  let nextLook=0;
  const neighbors=[];
  function lookAhead(unit,w){
    neighbors.length=0;
    for(const f of fish){
      f.avoid=0;
      if(!f.screen||f.forage||f.food||f.screen.x<0||f.screen.x>w)continue;
      f.span=(speciesSizes[f.kind]||f.size)*unit;
      if(f.span<110*unit)neighbors.push(f);
    }
    neighbors.sort((a,b)=>a.screen.x-b.screen.x);
    for(let i=0;i<neighbors.length;i++){
      const a=neighbors[i];
      for(let j=i+1;j<neighbors.length;j++){
        const b=neighbors[j],dx=b.screen.x-a.screen.x;
        if(dx>125*unit)break;
        const reach=(a.span+b.span)*.63;
        if(dx>=reach||Math.abs(a.depth-b.depth)>.15)continue;
        const dy=b.screen.y-a.screen.y,clearance=reach*.46;
        if(Math.abs(dy)>=clearance)continue;
        const force=(dy<0?-1:1)*(1-dx/reach)*(clearance-Math.abs(dy));
        a.avoid-=force;b.avoid+=force;
      }
    }
  }
  // The silver shoal lives in the water column, behind the individually fed fish.
  // Cache one small strip of tail poses. Lighting and foreshortening vary per fish.
  let sardinesEnabled=false, sardines, silverStrip, formation=0, shoalX=0, shoalY=0;
  const schoolSize=544;
  function makeSilverStrip(){
    const strip=document.createElement('canvas');
    strip.width=80*8;strip.height=32;
    const pen=strip.getContext('2d');
    const flank=pen.createLinearGradient(0,9,0,23);
    for(const [at,color] of [[0,'#164668'],[.28,'#558dad'],[.44,'#b5e3fa'],[.57,'#ffffff'],[.8,'#d5f1ff'],[1,'#72a8c2']])flank.addColorStop(at,color);
    for(let frame=0;frame<8;frame++){
      const bend=Math.sin(frame*cycleAngle/8)*4;
      pen.save();pen.translate(frame*80,0);
      pen.fillStyle='#97c8df';pen.beginPath();
      pen.moveTo(19,16+bend*.5);pen.lineTo(3,8+bend);pen.lineTo(9,16+bend);pen.lineTo(3,24+bend);pen.closePath();pen.fill();
      pen.fillStyle='#6695ae';pen.beginPath();
      pen.moveTo(35,12);pen.lineTo(32,5);pen.lineTo(47,11);pen.fill();
      pen.fillStyle=flank;pen.beginPath();pen.moveTo(16,14.8+bend*.55);
      pen.bezierCurveTo(32,13+bend*.24,55,1,77,16);
      pen.bezierCurveTo(60,29,32,18+bend*.24,16,17.2+bend*.55);
      pen.closePath();pen.fill();
      pen.fillStyle='#234c67';pen.beginPath();pen.arc(67,14,1.8,0,cycleAngle);pen.fill();
      pen.restore();
    }
    return strip;
  }
  function drawSardines(w,h,unit){
    if(!sardinesEnabled)return;
    if(!silverStrip){
      silverStrip=makeSilverStrip();
      // Low discrepancy lanes keep neighbours apart without a pairwise solver.
      sardines=Array.from({length:schoolSize},(_,i)=>{
        const r=(i*.754877666)%1,phi=i*2.39996323;
        return {phase:phi,band:r,depth:((i*.569840291)%1-.5)*2,
          rate:.46-.16*r+.025*Math.sin(i*27),size:10.5+5.5*((i*.381966)%1),x:0,y:0};
      }).sort((a,b)=>a.depth-b.depth);
    }
    const {sin,cos,sqrt}=Math;
    const t=time,cycle=t*cycleAngle/58;
    // The axis banks towards the viewer, opens into a hollow bait ball, then
    // turns edge-on again. A phase lag across the shoal carries the turn aft.
    formation=.5+.5*cos(cycle-.76);
    const curl=formation*formation*(3-2*formation);
    const scale=Math.min(unit,w/805);
    const cx=w*(.52+.245*cos(cycle*.5+.47)),cy=h*(.405+.115*sin(cycle*.89-1.1));
    shoalX=cx/w;shoalY=cy/h;
    const radius=(242-77*curl)*scale, tilt=.10+.69*curl;
    const bank=.19*sin(cycle+.7)-.30,bc=cos(bank),bs=sin(bank);
    const sweep=.66*t;
    let index=0;
    for(const s of sardines){
      const u=s.phase+t*s.rate;
      const a=u+.22*sin(u-sweep)+.085*sin(2*u+t*.21+s.depth);
      const ca=cos(a),sa=sin(a),z=s.depth;
      const swell=sin(a*2-t*.28+z*.55);
      const lane=.395+.64*s.band+.045*sin(s.phase*11+t*.37)+.082*swell;
      const radial=radius*lane;
      const along=radial*ca+scale*12*sin(3*a+t*.24);
      const across=radial*sa*tilt+scale*(z*(33+10*curl)+14*sin(a+t*.25+z)+12*swell);
      const x=cx+bc*along-bs*across;
      const y=cy+bs*along+bc*across;
      const dt=t-s.at;
      let dx,dy;
      if(dt>0 && dt<.25){
        dx=(x-s.x)/dt;dy=(y-s.y)/dt;
      }else if(dt===0){dx=s.dx;dy=s.dy}
      else{
        dx=(-bc*sa-bs*ca*tilt)*radial*s.rate;
        dy=(-bs*sa+bc*ca*tilt)*radial*s.rate;
      }
      s.x=x;s.y=y;s.dx=dx;s.dy=dy;s.at=t;
      const speed=sqrt(dx*dx+dy*dy+.001);
      const vz=radial*s.rate*ca*sqrt(1-tilt*tilt);
      const broadside=speed/sqrt(speed*speed+vz*vz);
      const near=.5+.5*(.6*z+.4*sa);
      const size=s.size*scale*(.78+.36*near);
      const length=size*(.26+.74*broadside);
      // Side scales glint in a passing band, never independently blink.
      const flash=Math.max(0,cos(2*a-t*1.04+z*.42+s.band*.94));
      const shine=flash**8;
      const yaw=.05*sin(s.phase*7+t*2.7);
      const nx=(dx-dy*yaw)/speed,ny=(dy+dx*yaw)/speed;
      const up=dx<0?-1:1;
      context.setTransform(nx,ny,-ny*up,nx*up,x,y);
      context.globalAlpha=(.29+.32*near+.39*shine)*(.56+.44*broadside);
      const pose=(Math.floor(t*(14+4*s.band)+index++*3.73)&7);
      context.drawImage(silverStrip,80*pose,0,80,32,-length*.5,-size*.20,length,size*.40);
    }
    context.setTransform(1,0,0,1,0,0);context.globalAlpha=1;
  }
  let splashPoint;
  function draw() {
    if (!context || !active || disposed) return;
    const started = performance.now(), w = canvas.width, h = canvas.height;
    const unit = Math.min(w / 1000, h / 600);
    context.clearRect(0,0,w,h);
    context.globalAlpha=1;
    const foodDt=Math.max(0,Math.min(.15,time-lastFoodTime));lastFoodTime=time;
    drawWater(w,h,unit);
    drawSardines(w,h,unit);
    if(time>=nextLook){lookAhead(unit,w);nextLook=time+.2;}
    updateFood(w,h,foodDt);
    let visibleFish=0;
    for (const f of drawOrder) {
      const slotWidth=Math.max(f.size,speciesSizes[f.kind]||0)*unit, margin=Math.max(.12,slotWidth/(2*w)+.03);
      const driveRate=.55+f.tailRate*.18,drivePhase=f.phase,driveAngle=time*driveRate+drivePhase;
      const stroke=Math.sin(driveAngle)-Math.sin(drivePhase);
      // Integrate the slow stroke/coast cycle so there is no speed reset at the next beat.
      const cruise=time+.16/driveRate*stroke;
      const drive=1+.16*Math.cos(driveAngle);
      const span=1+2*margin, travel=f.x+margin+f.direction*cruise*f.speed;
      const turn=Math.floor(travel/span), progress=((travel%(2*span)+2*span)%(2*span));
      // Turn outside the frame so a fish never flips while it is visible.
      const cycle=progress<=span?-margin+progress:1+margin-(progress-span);
      let heading=turn%2===0?f.direction:-f.direction;
      // Change species only during an unseen turn.
      if(f.turn!==undefined&&f.turn!==turn&&f.pool){
        const available=f.pool.filter(kind=>sprites[kind]);
        if(available.length)f.kind=f.accent?pickAccent(available):available[(available.indexOf(f.kind)+1)%available.length];
      }
      f.turn=turn;
      const kind=sprites[f.kind]?f.kind:'small';
      if(!sprites[kind])continue;
      const width=(speciesSizes[kind]||f.size)*unit;
      const poses=sprites[kind],profile=swimProfiles[kind]||swimProfiles.default;
      const beat=time*profile.hz*f.tailRate+f.phase/cycleAngle+.075*stroke;
      const pathRate=.28+f.tailRate*.06,pathPhase=time*pathRate+f.driftPhase;
      const schoolRate=.146,schoolAngle=time*schoolRate+f.schoolPhase;
      const arc=profile.arc;
      const schoolDrift=f.size<100 ? .013 : .004;
      const lane=f.lane||0;
      const laneSpeed=clamp(2.2*(clamp((f.avoid||0)/h,-.042,.042)-lane),-.017,.017);
      f.lane=lane+laneSpeed*foodDt;
      const depthOffset=arc*Math.sin(pathPhase)+schoolDrift*Math.sin(schoolAngle)+f.lane;
      let x=cycle*w,y=(f.y+depthOffset)*h;
      const verticalSpeed=h*(arc*pathRate*Math.cos(pathPhase)+schoolDrift*schoolRate*Math.cos(schoolAngle)+laneSpeed);
      let pitch=clamp(Math.atan2(verticalSpeed,w*f.speed*drive),-.14,.14);
      if(f.settleAt!==undefined&&time-f.settleAt<.65){
        const mix=clamp((time-f.settleAt)/.65,0,1);
        pitch=f.settlePitch+(pitch-f.settlePitch)*mix*mix*(3-2*mix);
      }
      let bodyRoll=1;
      const height=width*poses[0].height/poses[0].width;
      if(f.food&&!pellets.includes(f.food))f.food=null;
      if(f.food&&!f.forage&&time>=(f.noticeAt||0)){
        f.forage={x:f.screen?.x??x,y:f.screen?.y??y,angle:heading>0?pitch:Math.PI-pitch,
          speed:w*f.speed,stage:'approach',at:time,approachAt:time,homeY:f.y,w,h};
      }
      if(f.forage){
        const g=f.forage;
        if(g.w!==w||g.h!==h){g.x*=w/g.w;g.y*=h/g.h;g.w=w;g.h=h;}
        const nose=width*.40,cruiseSpeed=w*f.speed;
        let wantedAngle=g.angle,wantedSpeed=cruiseSpeed;
        if(f.food){
          const p=f.food;
          const mouthX=g.x+Math.cos(g.angle)*nose,mouthY=g.y+Math.sin(g.angle)*nose;
          const mouthDistance=Math.hypot(p.x*w-mouthX,p.y*h-mouthY);
          const targetAngle=Math.atan2(p.y*h-g.y,p.x*w-g.x);
          const alignment=Math.abs(wrapAngle(targetAngle-g.angle));
          wantedAngle=targetAngle;
          // Approach with bounded turning and acceleration. Brake before the
          // short suction strike, instead of swallowing food through the belly.
          wantedSpeed=clamp(mouthDistance*1.25,14*unit,(55+width/unit*.45)*unit)*Math.max(.18,1-alignment/Math.PI);
          if(g.stage==='approach'&&!p.winner&&mouthDistance<18*unit&&alignment<.30){p.winner=f;g.stage='strike';g.strikeAt=time;}
          if(g.stage==='strike'&&p.winner===f){
            wantedSpeed=8*unit;p.suction=true;
            const pull=1-Math.exp(-foodDt*15);
            p.x+=(mouthX/w-p.x)*pull;p.y+=(mouthY/h-p.y)*pull;
            if(time-g.strikeAt>.16&&mouthDistance<10*unit){
              lastCapture={mouthDistance:mouthDistance/unit,bodyLength:width/unit,kind,manual:p.manual};
              // Resolve once. Other contenders coast toward the now-empty spot,
              // pause in surprise, then leave with a disappointed expression.
              pellets.splice(pellets.indexOf(p),1);
              for(const other of [...p.contenders])if(other!==f)loseFood(other,true);
              p.contenders=[];f.food=null;p.winner=null;
              f.reaction={tier:p.tier,at:time};eaten[p.tier]++;f.foodCooldown=time+6;
              g.stage='depart';g.at=time;
            }
          }
          if(f.food&&g.stage==='approach'&&time-g.approachAt>11)loseFood(f,false);
        }else{
          if(g.stage!=='depart'&&g.stage!=='missed'){g.stage='depart';g.at=time;}
          const side=Math.cos(g.angle)>=0?1:-1;
          // Coast away and arc back into open water, then rebase the patrol at
          // the exact current position so there is no elastic snap home.
          const depthError=clamp(g.homeY,.16,.86)*h-g.y;
          wantedAngle=time-g.at<.65?(side>0?.25:Math.PI-.25):Math.atan2(depthError,side*w*.07);
          wantedSpeed=time-g.at<.35?cruiseSpeed*.4:cruiseSpeed+Math.min(70*unit,Math.abs(depthError)*.9);
          if(g.stage==='missed'&&time-g.at<.85){
            wantedAngle=g.angle;wantedSpeed=time-g.at<.25?g.speed*.65:0;
          }else if(g.stage==='missed'){g.stage='depart';g.at=time;}
        }
        // Long-bodied fish need a wider arc and more time to rotate.
        const turnRate=kind==='arowana'?1.15:kind==='seahorse'?1.5:2.1;
        const angleStep=clamp(wrapAngle(wantedAngle-g.angle),-foodDt*turnRate,foodDt*turnRate);
        g.angle+=angleStep;g.speed+=clamp(wantedSpeed-g.speed,-unit*(kind==='arowana'?85:130)*foodDt,unit*(kind==='arowana'?55:95)*foodDt);
        g.x+=Math.cos(g.angle)*g.speed*foodDt;g.y+=Math.sin(g.angle)*g.speed*foodDt;
        x=g.x;y=g.y;heading=Math.cos(g.angle)>=0?1:-1;
        const facing=Math.abs(Math.cos(g.angle));
        pitch=Math.atan2(Math.sin(g.angle),facing);
        // During a steep pivot the body rolls through a narrower silhouette; the
        // long axis and mouth still track the actual path of the fish.
        bodyRoll=.58+.42*Math.min(1,facing*2.15);
        if(!f.food&&time-g.at>1.8&&Math.abs(g.y-clamp(g.homeY,.16,.86)*h)<h*.035&&Math.abs(Math.sin(g.angle))<.20){
          f.direction=heading;f.x=x/w-heading*cruise*f.speed;
          f.y=y/h-depthOffset;
          f.settleAt=time;f.settlePitch=pitch;
          f.turn=0;f.forage=null;
        }
      }
      if(f.splash && time-f.splash.at<2.4 && !f.forage){
        const age=time-f.splash.at;
        const flee=Math.sin(Math.PI*Math.sqrt(age/2.4))*f.splash.strength*unit;
        y-=flee*42;
        x+=heading*flee*32;
      }
      const screen=f.screen||(f.screen={});screen.x=x;screen.y=y;screen.heading=heading;
      const reaction=f.reaction,age=reaction?time-reaction.at:99;
      if(reaction&&age<5){
        if(reaction.tier==='astra')y-=Math.sin(Math.min(1,age/5)*Math.PI)*h*.018;
        if(reaction.tier==='terra')y+=Math.sin(age*15)*unit*2;
        if(reaction.tier==='luna'){
          y+=Math.sin(age*11)*unit*4;
          if(age>.7&&!reaction.vomited){reaction.vomited=true;vomitBursts++;effects.push({x:(x+heading*Math.cos(pitch)*width*.4)/w,y:(y+Math.sin(pitch)*width*.4)/h,angle:heading>0?pitch:Math.PI-pitch,at:time});}
        }
      }
      // Paint opaque fish from far to near, skipping fully clipped bodies.
      const extent=Math.max(width,height)*.72;
      if(x+extent>=0&&x-extent<=w&&y+extent>=0&&y-extent<=h){
        const strokeAngle=beat*cycleAngle;
        const pitchWithStroke=pitch+Math.sin(strokeAngle)*(kind==='puffer'||kind==='seahorse'?.003:.010);
        const cos=Math.cos(pitchWithStroke),sin=Math.sin(pitchWithStroke);
        const tinted=age<5&&(reaction?.tier==='luna'||reaction?.tier==='astra');
        if(tinted)context.save();
        if(age<5&&reaction?.tier==='luna')context.filter='sepia(1) saturate(3) hue-rotate(45deg)';
        if(age<5&&reaction?.tier==='astra'){context.shadowColor='#ffe598';context.shadowBlur=18*unit;}
        context.setTransform(heading*cos,sin,-heading*sin*bodyRoll,cos*bodyRoll,x,y);
        const pose=Math.round((beat-Math.floor(beat))*poses.length)%poses.length;
        context.drawImage(poses[pose],-width/2,-height/2,width,height);
        if(tinted)context.restore();
        visibleFish++;
      }
      const disappointed=f.disappointment,disappointedAge=disappointed?time-disappointed.at:99;
      if(disappointedAge>=0&&disappointedAge<2.6){
        context.setTransform(1,0,0,1,0,0);context.save();context.globalAlpha=Math.min(1,(2.6-disappointedAge)*2)*.35;
        emoji('🥺💨',Math.max(40*unit,Math.min(w-40*unit,x)),Math.max(24*unit,y-height/2-12*unit),unit);context.restore();
      }
      if(age<5&&reaction){
        context.setTransform(1,0,0,1,0,0);context.save();context.globalAlpha=Math.min(1,(5-age)*2)*.35;
        emoji(reactionEmoji[reaction.tier],Math.max(75*unit,Math.min(w-75*unit,x)),Math.max(24*unit,y-height/2-12*unit),unit);context.restore();
      }
    }
    context.setTransform(1,0,0,1,0,0);
    bodiesDrawn=visibleFish;
    drawFood(w,h,unit);
    for (const b of bubbles) {
      const progress = (b.phase + time * b.speed) % 1;
      const x = (b.x + Math.sin(time * .55 + b.sway) * .008 + Math.sin(progress*11+b.sway)*.011) * w;
      const y = (1.06 - progress * 1.15) * h, size = b.radius * unit * (5+4*progress);
      context.globalAlpha = Math.min(1,progress * 5,(1-progress) * 5) * .73;
      context.drawImage(sprites.bubble,x-size/2,y-size/2,size,size);
    }
    context.globalAlpha = 1;
    frames++; drawTime += performance.now() - started;
  }
  let resuming=false, resumeFrame=null, slowFrames=0, easyUntil=0;
  function stop() {
    if(resumeFrame!==null)cancelAnimationFrame(resumeFrame);
    resumeFrame=null;
    clearTimeout(timer); timer = null; lastTick = 0; resuming=false;
  }
  function shouldRun() { return active && motion && !reduced.matches && !document.hidden && !disposed; }
  function cadence(){
    if(document.hasFocus?.()===false)return 6;
    if(lastTick<easyUntil)return 12;
    return pellets.length||effects.length||fish.some(f=>f.forage)?fps:20;
  }
  function tick() {
    timer = null;
    if (!shouldRun()) return;
    const now = performance.now();
    if (lastTick) {
      const delta=now-lastTick;
      time += Math.min(.15,delta/1000);
      // Back off briefly during sustained contention, not after a single slow frame.
      if (document.hasFocus?.()!==false && lastTick>=easyUntil) {
        slowFrames=delta>95 ? slowFrames+1 : 0;
        if(slowFrames>=3){easyUntil=now+2400;slowFrames=0}
      }
    }
    lastTick = now; draw();
    timer = setTimeout(tick,1000/cadence());
  }
  function sync(forceStill=false) {
    stop();
    if (!active || disposed) return;
    // Keep a complete still scene on first mount, even in a hidden window.
    if (document.hidden) { if (!frames || forceStill) { resize(); draw(); } return; }
    resize(); draw();
    if (shouldRun()) timer = setTimeout(tick,1000/cadence());
  }
  // Leave the previous canvas on screen through Alt+Tab. The very first paint
  // belongs to the conversation. Coalesce visibility/focus/resize into one resume.
  function visibility() {
    stop();
    slowFrames=0;
    if (!active || disposed || document.hidden) return;
    if (!shouldRun()) return;
    resuming=true;
    function afterPaint(){
      resumeFrame=null;
      timer=setTimeout(()=>{
        timer=null;resuming=false;
        if(!shouldRun())return;
        const changed=resize();
        lastTick=performance.now();
        easyUntil=lastTick+950;
        if(changed)draw();
        timer=setTimeout(tick,1000/cadence());
      },document.hasFocus?.()===false?380:240);
    }
    if(typeof requestAnimationFrame==='function')resumeFrame=requestAnimationFrame(afterPaint);
    else afterPaint();
  }
  document.addEventListener('visibilitychange',visibility);
  window.addEventListener?.('focus',visibility);
  window.addEventListener?.('blur',visibility);
  reduced.addEventListener('change',visibility);
  return {
    feed,previewFood,
    feedAt(x,y){
      splashPoint={x,y:clamp(y,.15,.82)};
      return spawnFood('astra',4,true,splashPoint);
    },
    splash(){
      if(!canvas || !splashPoint)return;
      for(const f of fish)if(f.screen){
        const d=Math.hypot(f.screen.x/canvas.width-splashPoint.x,f.screen.y/canvas.height-splashPoint.y);
        if(d<.35) f.splash={at:time,strength:1-d/.35};
      }
    },
    setAtlases(base,reef,exotic) {
      if(disposed||fishURL||!base)return;
      fishURL=base;reefURL=reef;exoticURL=exotic;
      // On the desktop the atlases arrive after the initial population is created.
      for(const f of fish)if(f.accent)Object.assign(f,accentSlot());
      if((reefURL||exoticURL)&&fish.length>14){
        const count=fish.length;fish.length=14;population(count);
      }
      if(canvas)loadFish();
    },
    setSardines(value) {
      if(disposed || sardinesEnabled===!!value)return;
      sardinesEnabled=!!value;
      if(!sardinesEnabled){silverStrip=null;sardines=null}
      if(active)sync(true);
    },
    setFishCount(value) { if(!disposed&&population(value)&&active)sync(true); },
    setBackdrop(url,id='original') {
      if(disposed||!url)return;
      backdropId=id;
      if(backdropURL===url)return;
      backdropURL=url;
      if(canvas)ensureBackdrop();
      updateBackdrop();
    },
    setActive(value, animate = true) {
      if (disposed) return;
      const changed = active !== value || motion !== animate;
      active = value; motion = animate;
      if (active) ensure();
      if (canvas) canvas.hidden = !active;
      if (plate) plate.hidden = !active;
      if (changed) sync();
    },
    getDiagnostics:() => ({active,running:timer !== null || resuming,motion,reducedMotion:reduced.matches,
      fpsLimit:fps,currentFpsLimit:timer===null?0:cadence(),poseCount:maxPoses,motionModel:'species-wave-and-coast',frames,bodiesDrawn,averageDrawMs:frames ? Number((drawTime/frames).toFixed(3)) : 0,
      canvasWidth:canvas?.width || 0,canvasHeight:canvas?.height || 0,fishCount:fish.length,bubbleCount:bubbles.length,hasBackdrop:!!plate,backdropId,fishReady,fishError,
      speciesCount:Object.values(sprites||{}).filter(Array.isArray).length,
      speciesInScene:[...new Set(fish.map(f=>f.kind))],
      sardines:{enabled:sardinesEnabled,count:sardines?.length||0,formation,x:shoalX,y:shoalY},
      blueFish:fish.filter(f=>f.kind==='small').length,accentFish:fish.filter(f=>f.accent).length,fishOcclusion:'opaque-far-to-near',
      feeding:{receivedTokens,droppedFood,manualPellets,vomitBursts,lastCapture,pellets:pellets.length,eaten:{...eaten},
        motionModel:'contest-strike-miss-retreat',competition:{maxContenders:3,contestedPellets,lostRaces,missedAttempts,expiredFood,
          chasing:pellets.map(p=>p.contenders.length),disappointed:fish.filter(f=>f.disappointment&&time>=f.disappointment.at&&time-f.disappointment.at<2.6).length},foodShape:'engraved-token-chip',reactionEmoji:{...reactionEmoji},
        foraging:fish.filter(f=>f.forage).length,
        reactions:fish.filter(f=>f.reaction&&time-f.reaction.at<5).map(f=>f.reaction.tier)},
      ornamentCache:{entries:ornamentCache.size,kiB:Number((ornamentBytes/1024).toFixed(1))},
      spriteMiB:Number((spriteBytes/1048576).toFixed(2))}),
    dispose() {
      disposed = true;for(const item of ornamentCache.values()){item.width=0;item.height=0;}ornamentCache.clear();ornamentBytes=0;pellets.length=0;effects.length=0;stop(); observer?.disconnect();
      document.removeEventListener('visibilitychange',visibility);
      window.removeEventListener?.('focus',visibility);
      window.removeEventListener?.('blur',visibility);
      reduced.removeEventListener('change',visibility);
      for(const atlas of atlasImages){atlas.onload=null;atlas.onerror=null;atlas.src='';}atlasImages.clear();
      canvas?.remove(); plate?.remove(); silverStrip=null;sardines=null; sprites = null; context = null;
    }
  };
}
