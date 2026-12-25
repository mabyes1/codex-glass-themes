// Self-contained: the host serializes this factory into the renderer.
export function createCosmosLayer(container, galaxyURL = '',requestFallback=null) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const {sin,cos,exp,min,max,abs,PI}=Math;
  const tau=2*PI, stars=[], trails=new Set();
  let active=false,motion=true,disposed=false,scene='galaxy',planetURL='';
  let root,system,world,limb,observer,moon,outer,skyImage,planetImage;
  let gpu=null,materialMap=false,gpuFrames=0,gpuError=null;
  function useFallback(reason){
    gpuError=reason;gpu?.dispose();gpu=null;
    if(active&&scene==='orbit')requestFallback?.();
  }
  let imageReady=false,planetReady=false,imageError=null,planetError=null;
  let timer=null,lastTick=0,time=0,frames=0,drawTime=0,rate=0;
  let width=1,height=1,radius=1,px=0,py=0,tx=0,ty=0;
  let nextPass=6,bursts=0,seed=7193;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const focused=()=>document.hasFocus();
  const running=()=>active&&motion&&!reduced.matches&&!document.hidden&&!disposed;
  const fixed='position:absolute;pointer-events:none;';
  function element(parent,css) {
    const node=document.createElement('div');
    node.style.cssText=fixed+css;
    parent.append(node);
    return node;
  }
  // A static native-resolution sky. Only small, isolated sprites move above it.
  const wash='radial-gradient(ellipse 34% 73% at 49% 49%,#030815bd,transparent),'+
    'radial-gradient(ellipse 44% 56% at 0% 75%,#11629c57,transparent),'+
    'radial-gradient(ellipse 35% 56% at 93% 9%,#9c4c7547,transparent),'+
    'linear-gradient(95deg,#04071644,transparent 28%,transparent 82%,#01031144)';
  function backdrop(){
    root.style.background=wash+','+(imageReady?'url('+JSON.stringify(galaxyURL)+') center/cover no-repeat':'linear-gradient(145deg,#080e24,#030610)');
  }
  function decode(planet) {
    const url=planet?planetURL:galaxyURL;
    if(!url||!active||(planet?planetImage||scene!=='orbit':skyImage))return;
    const image=new Image();
    if(planet){planetImage=image;planetError=null;}else{skyImage=image;imageError=null;}
    const current=()=>active&&!disposed&&image===(planet?planetImage:skyImage);
    image.decoding='async';
    image.onload=()=>{
      if(!current())return;
      if(planet){
        if(materialMap){
          try{
            gpu=createOrbitRenderer(world,image);
            gpu.render(true);
            moon.style.display=outer.style.display=limb.style.display='none';
            world.style.background='none';
          }catch(e){useFallback(e.message);return;}
        }else{
          world.style.background='url('+JSON.stringify(url)+') center/contain no-repeat';
          moon.style.display=outer.style.display='';
        }
        planetReady=true;
        system.style.opacity='1';
      }else{imageReady=true;backdrop();}
    };
    image.onerror=()=>{
      if(!current())return;
      if(planet&&materialMap)useFallback('Material could not be decoded');
      else if(planet)planetError='Planet image could not be decoded';
      else imageError='Galaxy background could not be decoded';
    };
    image.src=url;
  }
  function unload(planet){
    const img=planet?planetImage:skyImage;
    if(img){img.onload=null;img.onerror=null;img.src='';}
    if(planet){gpu?.dispose();gpu=null;planetImage=null;planetReady=false;}
    else{skyImage=null;imageReady=false;}
  }
  // Orthographic analytic intersections. Local +z points at the observer,
  // +y down the image. All direct lighting and transmission is in linear RGB.
  function createOrbitRenderer(parent,map){
    const canvas=document.createElement('canvas');
    const gl=canvas.getContext('webgl2',{alpha:true,antialias:false,depth:false,stencil:false,
      premultipliedAlpha:true,powerPreference:'low-power',failIfMajorPerformanceCaveat:true});
    if(!gl)throw Error('WebGL2 unavailable');
    const program=gl.createProgram(),texture=gl.createTexture();
    function compile(type,source){
      const shader=gl.createShader(type);
      gl.shaderSource(shader,source);gl.compileShader(shader);gl.attachShader(program,shader);
      gl.deleteShader(shader);
    }
    function dispose(){
      canvas.removeEventListener('webglcontextlost',lost);
      gl.deleteTexture(texture);gl.deleteProgram(program);canvas.remove();
      if(!gl.isContextLost())gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
    function lost(){if(gpu?.canvas===canvas)useFallback('WebGL context lost');}
    compile(gl.VERTEX_SHADER,`#version 300 es
    void main(){
      vec2 pos=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
      gl_Position=vec4(pos*2.-1.,0.,1.);
    }`);
    compile(gl.FRAGMENT_SHADER,`#version 300 es
    precision highp float;
    uniform sampler2D atlas;
    uniform vec2 resolution;
    uniform float clock;
    uniform vec3 sun,axis;
    uniform vec4 satelliteA,satelliteB;
    out vec4 frag;
    const vec3 V=vec3(0.,0.,1.);
    const vec2 texel=1./vec2(1536.,896.);
    const float PI=3.14159265;
    float sat(float x){return clamp(x,0.,1.);}
    float sq(float a){return a*a;}
    float grain(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711,.005837))));}
    vec3 material(vec2 uv){return textureLod(atlas,uv,0.).rgb;}
    vec3 ring(float r){
      return material(vec2(clamp((r-1.)/1.5,.001,.999),776./896.));
    }
    // Area samples along the projected minor axis eliminate subpixel ring shimmer.
    vec3 ringBands(float r,float footprint){
      return (ring(r-.39*footprint)+ring(r-.13*footprint)+ring(r+.13*footprint)+ring(r+.39*footprint))*.25;
    }
    float eclipse(vec3 p,vec4 body){
      vec3 delta=body.xyz-p;
      float d=dot(delta,sun);
      if(d<=0.)return 1.;
      float edge=.009+d*.017;
      return smoothstep(body.w-edge,body.w+edge,length(delta-sun*d));
    }
    float transmittance(vec3 p){
      float t=-dot(p,axis)/dot(sun,axis);
      if(t<=0.)return 1.;
      float r=length(p+t*sun);
      if(r<1.09||r>2.49)return 1.;
      return exp(-1.6*ringBands(r,.012+t*.018).r/abs(dot(sun,axis)));
    }
    // Smith masking, GGX distribution, Schlick Fresnel for dielectrics.
    vec3 surface(vec3 base,vec3 n,float rough,float f0){
      vec3 h=normalize(sun+V);
      float nv=max(n.z,.001),nl=sat(dot(n,sun)),nh=sat(dot(n,h));
      float a2=sq(sq(rough));
      float D=a2/(PI*sq(nh*nh*(a2-1.)+1.));
      float G=.5/max(.001,nl*sqrt(nv*nv*(1.-a2)+a2)+nv*sqrt(nl*nl*(1.-a2)+a2));
      float F=f0+(1.-f0)*pow(1.-h.z,5.);
      return ((1.-F)*base+vec3(PI*D*G*F))*nl;
    }
    vec3 cloudDeck(vec3 n, out vec3 bumped){
      vec3 east=normalize(cross(axis,n)+vec3(.00001,0.,0.));
      vec3 north=cross(n,east);
      float lat=asin(clamp(-dot(n,axis),-1.,1.));
      float lon=atan(n.x,n.z*(-axis.y)+n.y*axis.z);
      // Differential rotation with bounded shear around high speed jet streams.
      lon+=clock*.018+.021*sin(clock*.079+lat*14.)+.007*sin(clock*.14+lat*32.);
      vec2 uv=vec2(.5+lon/(2.*PI),clamp((.5+lat/PI)*768.,1.,766.)/896.);
      // At the limb several texels project to a single pixel.
      float lod=clamp(log2(1536.*6.4/(2.*PI*resolution.x*max(n.z,.07))),0.,3.);
      vec3 cloud=textureLod(atlas,uv,lod).rgb;
      vec2 slope=vec2(material(uv+vec2(texel.x,0.)).r-material(uv-vec2(texel.x,0.)).r,
        material(uv+vec2(0.,texel.y)).r-material(uv-vec2(0.,texel.y)).r);
      bumped=normalize(n+(east*slope.x+north*slope.y)*.29*smoothstep(.02,.26,n.z));
      return cloud;
    }
    vec3 atmosphere(vec3 n,float direct){
      float mu=max(n.z,0.);
      float lit=smoothstep(-.26,.47,dot(n,sun));
      vec3 sky=vec3(.059,.255,.57);
      float distanceFactor=inversesqrt(.007+mu*mu);
      return sky*(.012+lit*(.72+.28*direct))*(exp(-mu*6.)*1.15+.021*distanceFactor);
    }
    vec3 planet(vec3 n){
      vec3 normal;
      vec3 c=cloudDeck(n,normal);
      vec3 gas=mix(vec3(.009,.033,.087),vec3(.068,.272,.485),smoothstep(.04,.72,c.r));
      gas=mix(gas,vec3(.78,.9,.98),smoothstep(.54,.95,c.r));
      gas*=.66+.48*c.b;
      vec3 dust=mix(vec3(.17,.061,.034),vec3(.95,.61,.32),c.r);
      vec3 albedo=mix(gas,dust,c.g*.94);
      float incident=dot(n,sun);
      float direct=transmittance(n)*eclipse(n,satelliteA)*eclipse(n,satelliteB);
      vec3 key=surface(albedo,normal,.52+.32*c.b,.014)*vec3(1.2,1.054,.95)*direct;
      // Light scattered through high cloud softens the terminator.
      vec3 diffuse=albedo*vec3(.28,.34,.45)*pow(sat((incident+.19)/1.19),.65)*sqrt(direct);
      float belt=dot(n,axis);
      float bounce=.009*exp(-sq((abs(belt)-.27)*3.4))*sat(.7-.57*n.x);
      vec3 indirect=vec3(.00048,.0011,.003)+albedo*(vec3(.001,.002,.0048)+bounce*vec3(.77,.69,.53));
      return key+diffuse+indirect+atmosphere(n,direct);
    }
    vec3 moonLight(vec3 n,vec4 body){
      vec3 p=body.xyz+n*body.w;
      vec2 uv=(vec2(56.,840.)+50.*n.xy)*texel;
      vec3 m=material(uv);
      vec2 slope=vec2(material(uv+vec2(texel.x,0.)).r-material(uv-vec2(texel.x,0.)).r,
        material(uv+vec2(0.,texel.y)).r-material(uv-vec2(0.,texel.y)).r);
      vec3 normal=normalize(n-vec3(slope,.0)*1.42);
      float direct=eclipse(p,vec4(0.,0.,0.,1.))*transmittance(p);
      vec3 rock=(body.w>.08?vec3(.6,.58,.52):vec3(.52,.65,.74))*(.37+1.13*m.g);
      vec3 bounce=vec3(.009,.026,.048)*sat(dot(n,-normalize(body.xyz)));
      return surface(rock,normal,.88,.026)*direct+rock*(bounce+.009);
    }
    void testMoon(vec4 body,vec2 q,inout vec3 col,inout float alpha,inout float z,float aa){
      vec2 local=q-body.xy;
      float d=length(local);
      if(d>body.w+aa)return;
      vec3 n=normalize(vec3(local,sqrt(max(.0,sq(body.w)-sq(d)))));
      float depth=body.z+n.z*body.w;
      if(depth<z)return;
      float mask=1.-smoothstep(body.w-aa,body.w+aa,d);
      col=mix(col,moonLight(n,body),mask);
      alpha=mix(alpha,1.,mask);z=depth;
    }
    void main(){
      vec2 screen=(vec2(gl_FragCoord.x,resolution.y-gl_FragCoord.y)-resolution*.5)*6.4/resolution.x;
      vec2 q=mat2(.90432,.42686,-.42686,.90432)*screen;
      float r=length(q),aa=3.9/resolution.x;
      float ringZ=q.y*(-axis.y)/axis.z;
      float rr=length(vec3(q,ringZ));
      if(r>1.21&&rr>2.49&&distance(q,satelliteA.xy)>.13&&distance(q,satelliteB.xy)>.09){frag=vec4(0.);return;}
      vec3 col=vec3(0.);
      float alpha=0.,z=-20.;
      if(r<1.21){
        vec3 n=normalize(vec3(q,sqrt(max(0.,1.-r*r))));
        float arc=smoothstep(-.24,.95,dot(n,sun));
        float dist=max(r-1.,0.);
        float air=(.88*exp(-dist*147.)+.18*exp(-dist*37.)+.055*exp(-dist*14.))*(.06+.94*arc);
        air*=1.-smoothstep(.14,.21,dist);
        col=vec3(.17,.54,1.1)*air;
        alpha=sat(air);
        if(r<1.+aa){
          float mask=1.-smoothstep(1.-aa,1.+aa,r);
          col=mix(col,planet(n),mask);alpha=mix(alpha,1.,mask);
          z=n.z;
        }
      }
      testMoon(satelliteA,q,col,alpha,z,aa);
      testMoon(satelliteB,q,col,alpha,z,aa);
      if(rr>1.09&&rr<2.49&&ringZ>z){
        vec3 p=vec3(q,ringZ);
        float footprint=(6.4/resolution.x)*max(1.,abs(q.y)/(rr*axis.z*axis.z));
        vec3 grains=ringBands(rr,footprint);
        float tau=grains.r;
        float opacity=1.-exp(-tau*.75/axis.z);
        float light=eclipse(p,vec4(0.,0.,0.,1.))*eclipse(p,satelliteA)*eclipse(p,satelliteB);
        vec3 ice=mix(vec3(.56,.292,.114),vec3(.52,.64,.79),grains.g);
        float scatter=(1.-exp(-tau*(1./axis.z+1./dot(sun,axis))))/max(.001,opacity);
        // Finer translucent bands are darker than optically thick, reflective ice.
        vec3 dust=ice*(.19+.7*grains.b)*scatter*(.012+light*(.18+.84*tau*tau));
        dust*=.88+.24*grain(floor(gl_FragCoord.xy));
        col=mix(col,dust,opacity);alpha=mix(alpha,1.,opacity);
      }
      if(alpha<.002){frag=vec4(0.);return;}
      vec3 rgb=max(col/alpha,vec3(0.));
      rgb=rgb*1.26/(1.+rgb*.78);
      rgb=mix(12.92*rgb,1.055*pow(rgb,vec3(1./2.4))-.055,step(vec3(.0031308),rgb));
      frag=vec4(clamp(rgb,0.,1.)*alpha,alpha);
    }`);
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS)){
      const log=gl.getProgramInfoLog(program);
      dispose();throw Error('Orbit shader: '+log);
    }
    gl.useProgram(program);
    gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,gl.NONE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,map);
    gl.generateMipmap(gl.TEXTURE_2D);
    const uniform=name=>gl.getUniformLocation(program,name);
    const resolution=uniform('resolution'),clock=uniform('clock'),axis=uniform('axis');
    const satA=uniform('satelliteA'),satB=uniform('satelliteB');
    const light=[-.838,-.47,-.278],len=Math.hypot(...light);
    gl.uniform3f(uniform('sun'),...light.map(x=>x/len));
    canvas.style.cssText=fixed+'width:122%;height:122%;top:-11%;left:-11%;';
    canvas.dataset.orbitPbr='';
    canvas.addEventListener('webglcontextlost',lost);
    parent.append(canvas);
    function satellite(loc,phase,d,tilt,azimuth,r){
      const x=d*cos(phase),y=d*sin(phase)*sin(tilt);
      gl.uniform4f(loc,x*cos(azimuth)-y*sin(azimuth),x*sin(azimuth)+y*cos(azimuth),d*sin(phase)*cos(tilt),r);
    }
    let last=-1;
    function render(force){
      if(!force&&time-last<.125)return;
      last=time;
      const w=min(1280,max(320,Math.round(radius*6.4*min(1.55,(window.devicePixelRatio||1)*1.2)/10)*10));
      if(canvas.width!==w){canvas.width=w;canvas.height=w*.6;gl.viewport(0,0,w,canvas.height);gl.uniform2f(resolution,w,canvas.height);}
      const tilt=.243+.009*py;
      gl.uniform3f(axis,0,-cos(tilt),sin(tilt));
      gl.uniform1f(clock,time);
      satellite(satA,2.87+time*tau/231,2.67,.27,.07,.094);
      satellite(satB,4.81+time*tau/280,3.02,.31,-.07,.052);
      gl.drawArrays(gl.TRIANGLES,0,3);gpuFrames++;
    }
    return {canvas,render,dispose};
  }

  function satellite(size,lit){
    return element(system,`left:50%;top:50%;width:${size}%;aspect-ratio:1;border-radius:50%;
      background:radial-gradient(circle at 71% 65%,#070d1e 37%,#253352 53%,${lit} 75%,#fff);
      box-shadow:inset 1px 1px 2px #c1edff88,0 0 10px #708ab72b;will-change:transform;`);
  }
  function buildSystem(){
    if(system){unload(true);system.remove();system=world=limb=moon=outer=null;}
    if(scene!=='orbit')return;
    system=element(root,'opacity:0;aspect-ratio:5/3;will-change:transform;');
    world=element(system,'inset:0;z-index:1;');
    limb=element(world,`left:34%;top:32%;width:34%;aspect-ratio:1;transform:translate(-50%,-50%);
      background:radial-gradient(ellipse 50% 1% at center,#fffdf2cc,#ffcd9166 20%,transparent),
      radial-gradient(circle closest-side,#fff 0%,#ffe4ad 2%,#ffba7d80 8%,#8ec9ff44 28%,transparent);
      will-change:opacity;`);
    moon=satellite(3.7,'#9acaf5');outer=satellite(1.75,'#ffdcac');
    decode(true);
  }
  function resize(){
    const box=container.getBoundingClientRect();
    width=max(1,box.width);height=max(1,box.height);
    const size=min(width*.427,height*.88,1120);
    radius=size*244/1280;
    if(system){
      system.style.width=size+'px';
      system.style.left=(width*(width<1100 ? .94 : .86)-size/2)+'px';
      system.style.top=height*.64-size*.3+'px';
      system.style.filter=width<1100?'brightness(.53)':'';
    }
  }
  function ensure(){
    if(root)return;
    root=element(container,'inset:0;overflow:hidden;contain:strict;');
    root.dataset.glassCosmos='';
    root.setAttribute('aria-hidden','true');
    backdrop();decode(false);
    seed=7193;
    for(let i=0;i<14;i++){
      // Leave a dark lane for the transcript. Only a few stars have diffraction spikes.
      const x=i%2 ? .02+rand()*.29 : .705+rand()*.29;
      const y=rand()*.9+.05,big=i<6,size=big?22+rand()*27:4+rand()*7;
      const hue=['#a6cbff','#ffce99','#95efff','#ded1ff'][i%4];
      const spikes=big?`linear-gradient(90deg,transparent,${hue}aa,transparent) center/100% 1px no-repeat,
        linear-gradient(0deg,transparent,${hue}ba,transparent) center/1px 72% no-repeat,`:'';
      const node=element(root,`left:${100*x}%;top:${100*y}%;width:${size}px;height:${size}px;
        background:${spikes}radial-gradient(circle closest-side,white 0 1px,${hue}88 1.5px,${hue}26 23%,transparent);
        will-change:opacity;`);
      stars.push({node,phase:rand()*tau,speed:.48+rand()*.78,near:big});
    }
    buildSystem();resize();
    observer=new ResizeObserver(()=>{if(active&&!document.hidden){resize();draw(0);}});
    observer.observe(container);
    document.addEventListener('pointermove',track,{passive:true});
  }
  function track(e){
    if(!running()||e.pointerType==='touch')return;
    tx=1-2*e.clientX/width;ty=1-2*e.clientY/height;
  }
  function orbit(node,phase,distance,inclination,angle) {
    const x=distance*cos(phase),y=distance*sin(phase)*inclination;
    const dx=radius*(x*cos(angle)-y*sin(angle)),dy=radius*(y*cos(angle)+x*sin(angle));
    const z=sin(phase)>0?'2':'0';
    if(node.style.zIndex!==z)node.style.zIndex=z;
    node.style.transform=`translate3d(${dx.toFixed(2)}px,${dy.toFixed(2)}px,0) translate(-50%,-50%)`;
  }
  // The token feed reports deltas for all sessions in a poll. Keep each
  // family's fractional credit, and measure intensity across families.
  const styles={
    astra:{color:'#ffb438',size:1.25,count:4},
    sol:{color:'#58bbff',size:1.03,count:3},
    terra:{color:'#4becc2',size:.84,count:2},
    luna:{color:'#ce99ff',size:.68,count:1},
    unknown:{color:'#c2d4ee',size:.73,count:1}
  };
  const tiers=Object.keys(styles);
  const zeros=()=>Object.fromEntries(tiers.map(t=>[t,0]));
  const credit=zeros(),pending=zeros(),emitted=zeros();
  const maxTrails=18, unit=10000;
  const recent=[];
  let recentTokens=0,nextDrop=0,turn=0,feedEnabled=true;
  const wallSeconds=()=>performance.now()/1000;
  function expire(now){
    while(recent.length&&recent[0].at<=now-20)recentTokens-=recent.shift().tokens;
  }
  function intensity(){
    return recentTokens>=600000?3:recentTokens>=250000?2:recentTokens>=80000?1:0;
  }
  function resetRain(){
    recent.length=0;recentTokens=0;nextDrop=0;
    for(const tier of tiers)pending[tier]=0;
  }
  // One narrow raster per path. Column i is a fixed position in the sky,
  // with its own passage time, light curve and cooling history. Only the
  // small strips animate at display cadence. No full-screen clears.
  const half=13,rows=half*2+1, spectra=new Map();
  let raf=null,pausedAt=null,lastExposure=-Infinity;
  const bell=x=>exp(-x*x);
  function spectrum(color){
    if(spectra.has(color))return spectra.get(color);
    // Lookup table for the white hot core and the much fainter coloured
    // envelope. Store bytes once, then copy whole RGBA pixels per exposure.
    const tint=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16));
    const bytes=new Uint8ClampedArray(512*(half+1)*4);
    for(let y=0;y<=half;y++){
      for(let i=1;i<512;i++){
        const energy=(i/116)**2;
        const signal=energy*(1.8*bell(y/.76)+.193*bell(y/2.05)+.038*bell(y/5.5)+.006*bell(y/10));
        const white=1-exp(-signal*.75),k=4*(i+512*y);
        for(let c=0;c<3;c++)bytes[k+c]=tint[c]+(255-tint[c])*white;
        bytes[k+3]=255*(1-exp(-signal*1.42));
      }
    }
    const pixels=new Uint32Array(bytes.buffer);
    spectra.set(color,pixels);
    return pixels;
  }
  function meteor(tier,level,delay=0,lead=false){
    const {color,size}=styles[tier];
    const bright=lead||rand()<.12;
    const peak=.44+rand()*.33,flare=bright&&rand()<.82;
    const power=(bright?2.5+rand()*1.65:.61+rand()**2*1.28)*size;
    // Perspective projection of a common radiant outside the upper right.
    // Near the radiant both path length and apparent speed decrease.
    const x=width*(.24+rand()*.79),y=height*(.02+rand()*(level>=2 ? .56 : .37));
    const dx=x-width*1.35,dy=y+height*.47;
    const distance=Math.hypot(dx,dy),scale=min(width,1.72*height,2200);
    const angle=Math.atan2(dy,dx)+(rand()-.5)*.032;
    const duration=bright?645+rand()*220:245+rand()*328;
    const speed=scale*(.29+.27*min(1.4,distance/width))*(.79+rand()*.32);
    const length=max(48,min(820,speed*duration/1000*(.78+size*.19)));
    const n=Math.ceil(length)+2*half;
    const born=new Float32Array(n),energy=new Float32Array(n),residue=new Float32Array(n);
    const drag=bright ? .085 : .032,phase=rand()*tau;
    const narrow=flare ? .030+rand()*.034:.09;
    const rise=.21+rand()*.22,fall=.11+rand()*.18;
    const haze=bright ? .115:.032;
    // A thin asymmetric leading edge, with an occasional later flare. The
    // apparent flare position never follows the head after it has passed.
    for(let i=0;i<n;i++){
      const s=(i-half)/length;
      born[i]=duration*s*(1-drag+drag*s);
      if(s<=0||s>=1)continue;
      const body=bell((s-peak)/(s<peak?rise:fall));
      const pulse=flare?1.82*bell((s-peak)/narrow)+.62*bell((s-peak-.113)/.028):0;
      const ripple=1+.075*sin(phase+s*35)+.036*sin(s*114)+.055*(rand()-.5);
      const envelope=min(1,s*8,(1-s)*12);
      energy[i]=power*(body+pulse)*ripple*envelope;
      residue[i]=energy[i]*haze*(.82+.18*sin(i*.16+phase));
    }
    const node=document.createElement('canvas');
    node.width=n;node.height=rows;node.dataset.meteor=tier;
    node.style.cssText=fixed+`left:${x-half}px;top:${y-half-.5}px;width:${n}px;height:${rows}px;
      transform-origin:${half}px 50%;transform:rotate(${angle}rad);will-change:transform;`;
    const ctx=node.getContext('2d',{willReadFrequently:true});
    const strip=ctx.createImageData(n,rows),pixels=new Uint32Array(strip.data.buffer);
    root.append(node);
    trails.add({node,ctx,strip,pixels,n,born,energy,residue,palette:spectrum(color),
      start:performance.now()+delay,duration,length,drag,peak,flare,bright,
      life:duration+(bright?710:160),cool:bright?149:49,decay:bright?39:19+rand()*14});
    animateTrails();
  }
  function expose(m,t){
    const {n,pixels,born,energy,residue,palette,duration,length,peak,drag,flare}=m;
    const u=t/duration,b=1-drag;
    const head=half+length*2*u/(b+Math.sqrt(b*b+4*drag*u));
    const leader=energy[Math.round(head)]||0;
    const split=max(0,u-peak);
    const lag=length*split*split;
    const fragments=flare&&split>0&&split<.38;
    const lim=min(n,Math.ceil(head)+half);
    pixels.fill(0);
    // Short exposure integrates light over the last few pixels. Fragments
    // shed velocity along the trajectory instead of fanning out sideways.
    for(let i=0;i<lim;i++){
      const age=t-born[i],d=head-i;
      let light=0;
      if(age>=0){
        light=energy[i]*exp(-max(0,age-14)/m.decay)+residue[i]*exp(-age/m.cool);
      }
      if(abs(d)<half)light+=leader*(1.52*bell(d/2.54)+.074*bell(d/5.2));
      if(fragments&&d>0&&d<lag*1.85+7){
        light+=exp(-split*7)*(1.92*bell((d-lag*.81)/2.4)+1.25*bell((d-lag*1.73)/1.75));
      }
      const index=min(511,Math.round(116*Math.sqrt(light)));
      if(!index)continue;
      let a=half*n+i,z=a;
      pixels[a]=palette[index];
      const reach=index<20?1:index<50?3:index<100?6:half;
      for(let j=1;j<=reach;j++){
        a-=n;z+=n;pixels[a]=pixels[z]=palette[index+512*j];
      }
    }
    m.ctx.putImageData(m.strip,0,0);
  }
  function animateTrails(){
    if(raf===null&&trails.size&&running())raf=requestAnimationFrame(exposeTrails);
  }
  function exposeTrails(now){
    raf=null;
    if(!running())return;
    if(now-lastExposure>=(focused()?15:31)){
      lastExposure=now;
      for(const m of trails){
        const elapsed=now-m.start;
        if(elapsed<0)continue;
        if(elapsed>=m.life){m.node.remove();trails.delete(m);continue;}
        expose(m,elapsed);
      }
    }
    animateTrails();
  }
  function syncTrails(run){
    if(!run){
      if(raf!==null)cancelAnimationFrame(raf);
      raf=null;pausedAt??=performance.now();
    }else{
      if(pausedAt!==null){
        const gap=performance.now()-pausedAt;
        for(const m of trails)m.start+=gap;
        pausedAt=null;
      }
      animateTrails();
    }
  }
  function markPass(){
    nextPass=time+25+rand()*24;bursts++;
  }
  function preview(tier){
    if(!running()||!focused()||trails.size>=maxTrails)return false;
    const mix=['astra','sol','terra','astra','luna','sol','astra','terra'];
    const single=Object.hasOwn(styles,tier);
    const count=min(maxTrails-trails.size,single?styles[tier].count:16);
    let delay=0;
    for(let i=0;i<count;i++){
      meteor(single?tier:mix[i%mix.length],single?0:3,delay,i===(single?0:6));
      delay+=single?140+rand()*242:32+rand()**2*264;
    }
    markPass();
    return true;
  }
  function rain(){
    if(!feedEnabled||!recent.length)return;
    expire(wallSeconds());
    if(!recent.length){resetRain();return;}
    if(time<nextDrop||trails.size>=maxTrails)return;
    const level=intensity();
    const drops=level===3&&focused()?2:1;
    for(let n=0;n<drops&&trails.size<maxTrails;n++)drop(level,15+rand()*(n?119:51));
    nextDrop=time+[.48,.28,.155,.097][level]*(.76+.48*rand());
  }
  function drop(level,delay){
    // Round-robin lets a single Luna event show up during a long Astra burst.
    for(let i=0;i<tiers.length;i++){
      const tier=tiers[turn];turn=(turn+1)%tiers.length;
      if(!pending[tier])continue;
      meteor(tier,level,delay,pending[tier]%9===0);
      pending[tier]--;emitted[tier]++;
      return;
    }
  }
  function feed(events){
    if(!feedEnabled||!running()||!events?.length)return;
    const batch=zeros();
    let total=0;
    for(const e of events){
      if(!Number.isSafeInteger(e?.tokens)||e.tokens<=0)continue;
      const tier=Object.hasOwn(styles,e.tier)?e.tier:'unknown';
      batch[tier]+=e.tokens;total+=e.tokens;
    }
    if(!total)return;
    const now=wallSeconds();
    expire(now);recent.push({at:now,tokens:total});recentTokens+=total;
    const level=intensity();
    let added=false;
    for(const tier of tiers){
      credit[tier]+=batch[tier];
      const units=Math.floor(credit[tier]/unit);
      if(!units)continue;
      credit[tier]%=unit;
      // Compress large context jumps. Sustained work produces overlapping waves,
      // not a minutes-long replay of every 10k in a single tool call.
      const count=styles[tier].count+Math.floor(Math.log2(units));
      pending[tier]=min(30,pending[tier]+Math.round(count*[1,1.2,2,3][level]));
      added=true;
    }
    if(added){
      // Trim the longest queue first, preserving small contributions.
      let excess=tiers.reduce((sum,t)=>sum+pending[t],0)-36;
      while(excess>0){
        const largest=tiers.reduce((a,b)=>pending[a]/styles[a].count>=pending[b]/styles[b].count?a:b);
        pending[largest]--;excess--;
      }
      markPass();rain();
    }
    return added;
  }
  function draw(dt){
    const start=performance.now();
    const ease=1-exp(-dt*3.4);
    px+=(tx-px)*ease;py+=(ty-py)*ease;
    // Slow scintillation does not need to invalidate every sprite on every tick.
    for(let i=0;i<stars.length;i++){
      const s=stars[i];
      if(dt && !s.near && (i+frames)%4)continue;
      const phase=s.phase+time*s.speed;
      s.node.style.opacity=(.41+.24*sin(phase)+.15*sin(phase*.42)).toFixed(2);
      if(s.near){
        const dx=px*2.4+sin(phase*.071)*3,dy=py*1.8+cos(phase*.113)*2;
        s.node.style.transform=`translate3d(${dx.toFixed(2)}px,${dy.toFixed(2)}px,0)`;
      }
    }
    if(system){
      const x=px*9+sin(time*.081)*radius*.078,y=py*6+sin(time*.119)*radius*.047;
      system.style.transform=`translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0)`;
      if(gpu)gpu.render(dt===0);
      else{
        limb.style.opacity='0';
        orbit(moon,2.31+time*tau/205,2.07,.32,-.16);
        orbit(outer,3.59+time*tau/341,2.83,.22,-.49);
      }
    }
    if(running()){
      rain();
      if(focused()&&time>=nextPass&&!trails.size){meteor('unknown',0);markPass();}
    }
    frames++;drawTime+=performance.now()-start;
  }
  function stop(){clearTimeout(timer);timer=null;lastTick=0;rate=0;}
  function schedule(){
    rate=!focused()?3:abs(tx-px)+abs(ty-py)>.03?18:7;
    timer=setTimeout(tick,1000/rate);
  }
  function tick(){
    timer=null;if(!running())return;
    const now=performance.now(),dt=min(.4,(now-lastTick)/1000);
    lastTick=now;time+=dt;draw(dt);schedule();
  }
  function sync(){
    stop();
    if(!active||disposed)return;
    const run=running();
    if(!run)resetRain();
    syncTrails(run);
    if(document.hidden)return;
    resize();draw(0);
    if(run){lastTick=performance.now();schedule();}
  }
  function release(){
    stop();resetRain();observer?.disconnect();observer=null;
    syncTrails(false);pausedAt=null;
    for(const m of trails)m.node.remove();
    trails.clear();stars.length=0;
    unload(false);unload(true);
    document.removeEventListener('pointermove',track);
    root?.remove();root=system=world=limb=moon=outer=null;
    px=py=tx=ty=0;
  }
  function blur(){tx=ty=0;}
  document.addEventListener('visibilitychange',sync);
  window.addEventListener('blur',blur);
  reduced.addEventListener('change',sync);
  return {
    setImage(url){
      if(disposed||!url||galaxyURL===url)return;
      galaxyURL=url;unload(false);decode(false);
    },
    setPlanet(url,isMaterial=false){
      if(disposed||!url||planetURL===url)return;
      materialMap=isMaterial;planetURL=url;unload(true);decode(true);
    },
    setActive(value,animate=true,view='galaxy'){
      if(disposed)return;
      const changed=active!==value||motion!==animate||scene!==view;
      if(!changed)return;
      active=value;motion=animate;
      const replace=scene!==view;
      scene=view;
      if(!active){release();return;}
      if(!root)ensure();else if(replace)buildSystem();
      sync();
    },
    preview,feed,
    setFeed(value){
      feedEnabled=value;
      if(!value)resetRain();
    },
    getDiagnostics:()=>({active,scene,motion,running:timer!==null,reducedMotion:reduced.matches,fpsLimit:rate,frames,
      averageDrawMs:frames?Number((drawTime/frames).toFixed(3)):0,stars:stars.length,trails:trails.size,bursts,
      rain:{level:intensity(),recentTokens,pending:{...pending},credit:{...credit},emitted:{...emitted},maxTrails},
      imageReady,imageError,planetReady,planetError,pbr:!!gpu,gpuFrames,gpuError,raster:gpu?[gpu.canvas.width,gpu.canvas.height]:null}),
    dispose(){
      disposed=true;active=false;release();
      document.removeEventListener('visibilitychange',sync);window.removeEventListener('blur',blur);
      reduced.removeEventListener('change',sync);
    }
  };
}
