import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {createCosmosLayer} from '../packaging/payload/theme/cosmos.mjs';

function fixture(){
  const events=new Map(),mediaEvents=new Map(),timers=new Map(),images=[],children=[];
  let now=1,id=0,observers=0,paint=null;
  const strips=[];
  const ctx={createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData:image=>strips.push(image.data.slice())};
  const createElement=()=>({dataset:{},style:{},setAttribute(){},append(node){node.parent=this;},remove(){if(children.includes(this))children.splice(children.indexOf(this),1);},
    getContext:()=>ctx});
  const media={matches:false,addEventListener:(n,f)=>mediaEvents.set(n,f),removeEventListener:n=>mediaEvents.delete(n)};
  const document={hidden:false,addEventListener:(n,f)=>events.set(n,f),removeEventListener:n=>events.delete(n),hasFocus:()=>true,createElement};
  const scope=vm.createContext({window:{matchMedia:()=>media,addEventListener(){},removeEventListener(){}},document,
    Image:class{constructor(){this.naturalWidth=1672;this.naturalHeight=941;images.push(this);}},
    ResizeObserver:class{observe(){observers++;}disconnect(){observers--; }},performance:{now:()=>now},
    requestAnimationFrame:fn=>{paint=fn;return ++id;},cancelAnimationFrame:()=>{paint=null;},
    setTimeout:(fn,delay)=>{timers.set(++id,{fn,delay});return id;},clearTimeout:key=>timers.delete(key)});
  const layer=vm.runInContext(`(${createCosmosLayer.toString()})`,scope)({append:c=>children.push(c),getBoundingClientRect:()=>({width:7680,height:4320})},'galaxy-fixture');
  return {layer,document,media,events,mediaEvents,timers,images,children,observers:()=>observers,
    strips,animating:()=>!!paint,expose(ms){now+=ms;const fn=paint;paint=null;fn?.(now);},
    tick(){const [key,timer]=timers.entries().next().value;timers.delete(key);now+=timer.delay;timer.fn();}};
}
test('repeated activation keeps one bounded star field and one timer even on an 8K display',()=>{
  const s=fixture();assert.equal(s.children.length,0);
  for(let i=0;i<4;i++){
    s.layer.setActive(true,true);const d=s.layer.getDiagnostics();
    assert.equal(d.scene,'galaxy');assert.equal(s.children.length,1);assert.equal(s.timers.size,1);
    assert.ok(d.stars>0&&d.stars<=24);
    for(let i=0;i<10;i++)s.tick();assert.equal(s.timers.size,1);
    assert.ok(s.timers.values().next().value.delay>=1000/18);
  }
  s.layer.setActive(false);assert.equal(s.timers.size,0);assert.equal(s.children.length,0);
  assert.equal(s.layer.getDiagnostics().stars,0);assert.equal(s.observers(),0);
  s.layer.dispose();assert.equal(s.events.size,0);assert.equal(s.mediaEvents.size,0);
});
test('pause, hidden document, and reduced motion stop the clock without duplicate loops',()=>{
  const s=fixture();s.layer.setActive(true);s.layer.setActive(true,false);
  const still=s.layer.getDiagnostics().frames;s.layer.setActive(true,false);
  assert.equal(s.layer.getDiagnostics().frames,still);assert.equal(s.timers.size,0);
  s.layer.setActive(true);s.document.hidden=true;s.events.get('visibilitychange')();assert.equal(s.timers.size,0);
  s.document.hidden=false;s.events.get('visibilitychange')();assert.equal(s.timers.size,1);
  s.media.matches=true;s.mediaEvents.get('change')();assert.equal(s.timers.size,0);
  s.media.matches=false;s.mediaEvents.get('change')();assert.equal(s.timers.size,1);
  s.layer.dispose();assert.equal(s.timers.size,0);
});
test('late galaxy decodes cannot repaint an inactive scene or restart a disposed layer',()=>{
  const s=fixture();s.layer.setActive(true);const old=s.images[0],loaded=old.onload;
  s.layer.setActive(false);const frames=s.layer.getDiagnostics().frames;loaded();
  assert.equal(s.layer.getDiagnostics().frames,frames);assert.equal(s.layer.getDiagnostics().imageReady,false);assert.equal(old.src,'');
  s.layer.setActive(true);const final=s.images.at(-1).onload;s.layer.dispose();final();
  assert.equal(s.timers.size,0);assert.equal(s.layer.getDiagnostics().imageReady,false);
});
test('orbit, usage meteors and manual preview share a bounded scene and stop on release',()=>{
  const s=fixture(),layer=s.layer,d=layer.getDiagnostics;
  layer.setPlanet('render');layer.setActive(true,true,'orbit');
  for(const image of s.images)image.onload();
  assert.ok(d().planetReady&&d().imageReady);
  for(let i=0;i<6;i++)layer.feed([{tier:'astra',tokens:20000}]);
  assert.equal(d().trails,1);assert.equal(d().rain.level,1);
  assert.ok(d().rain.pending.astra>4);
  assert.equal(d().bursts,6);
  layer.setActive(true,false,'orbit');assert.equal(layer.preview(),false);
  layer.setActive(true,true,'galaxy');assert.equal(d().planetReady,false);
  layer.setActive(false);assert.equal(d().trails,0);
  layer.setActive(true);assert.equal(layer.preview(),true);assert.equal(d().trails,16);
  layer.dispose();assert.equal(d().trails,0);assert.equal(s.timers.size,0);
});

test('model credits cross 10k separately and share the sky without discarding the smaller events',()=>{
  const s=fixture(),layer=s.layer,d=layer.getDiagnostics;
  layer.setActive(true);
  const tiers=['astra','sol','terra','luna'];
  layer.feed(tiers.map(tier=>({tier,tokens:9999})));
  assert.equal(d().trails,0);
  layer.feed(tiers.map(tier=>({tier,tokens:1})));
  for(let i=0;i<45;i++)s.tick();
  assert.deepEqual({...d().rain.emitted},{astra:4,sol:3,terra:2,luna:1,unknown:0});
  assert.equal(d().rain.credit.astra,0);
  layer.dispose();
});
test('sustained usage escalates, expires and never replays hidden work',()=>{
  const s=fixture(),layer=s.layer,d=layer.getDiagnostics;
  layer.setActive(true);
  const batch=[{tier:'astra',tokens:150000}];
  for(const expected of [1,2,2,3]){layer.feed(batch);assert.equal(d().rain.level,expected);}
  for(let i=0;i<50;i++)layer.feed([{tier:'luna',tokens:10000},...batch]);
  assert.ok(Object.values(d().rain.pending).reduce((a,b)=>a+b,0)<=36);
  for(let i=0;i<80;i++)s.tick();
  assert.equal(d().trails,18);assert.ok(d().rain.emitted.luna);
  for(let i=0;i<72;i++)s.tick();
  assert.equal(d().rain.level,0);assert.equal(d().rain.pending.astra,0);
  layer.setFeed(false);layer.feed(batch);assert.equal(d().rain.recentTokens,0);
  layer.setFeed(true);s.document.hidden=true;s.events.get('visibilitychange')();
  layer.feed(batch);assert.equal(d().rain.recentTokens,0);
  layer.dispose();
});

test('the exposed path stays fixed while cooling, freezes on pause and releases its frame callback',()=>{
  const s=fixture(),layer=s.layer;
  layer.setActive(true);
  assert.equal(s.animating(),false);
  layer.preview('luna');
  assert.equal(s.animating(),true);
  s.expose(360);
  const strip=s.strips.at(-1);
  const width=strip.length/(27*4);
  const alpha=(pixels,x)=>pixels[4*(13*width+x)+3];
  let brightest=0;
  for(let x=1;x<width;x++)if(alpha(strip,x)>alpha(strip,brightest))brightest=x;
  assert.ok(alpha(strip,brightest)>0);
  layer.setActive(true,false);
  assert.equal(s.animating(),false);
  s.expose(8000);
  layer.setActive(true,true);
  s.expose(120);
  const next=s.strips.at(-1);
  assert.ok(alpha(next,brightest)<alpha(strip,brightest));
  assert.ok(next.some((v,i)=>i%4===3&&v>0&&Math.floor(i/4)%width>brightest+12));
  s.expose(2000);
  assert.equal(s.animating(),false);
  assert.equal(layer.getDiagnostics().trails,0);
  layer.dispose();
});
