// Tileable cylindrical cloud material + ice-ring radial profile + lunar relief.
// Linear data in RGB. No colour-space metadata, and no textures fetched at run time.
import {writeFileSync} from 'node:fs';
import {deflateSync,crc32} from 'node:zlib';
const W=1536,H=896, sky=768, tau=2*Math.PI;
const {cos,sin,exp,abs,floor,max,min,hypot}=Math;
const mix=(a,b,t)=>a+(b-a)*t, sat=x=>min(1,max(0,x));
const ease=x=>x*x*(3-2*x), bell=x=>exp(-x*x);
let seed=31345;
const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
const table=Float32Array.from({length:65536},()=>random()-.5);
const hash=(x,y)=>table[(x&255)+((y&255)<<8)];
function noise(x,y){
  const i=floor(x),j=floor(y),u=ease(x-i),v=ease(y-j);
  return mix(mix(hash(i,j),hash(i+1,j),u),mix(hash(i,j+1),hash(i+1,j+1),u),v);
}
function fractal(x,y,octaves=6){
  let sum=0,amp=1;
  for(let i=0;i<octaves;i++){sum+=amp*noise(x,y);x=x*2.012+19;y=y*2.035-11;amp*=.55;}
  return sum;
}
const vortices=[[-.82,-.135,.135,5.6],[-.41,-.53,.075,-4],[-1.32,.375,.077,3.8],
  [.45,.21,.105,-5.8],[.91,-.35,.16,4.4],[1.25,.12,.082,4],[2.15,.55,.122,4.8],
  [2.8,.24,.07,-5],[-2.65,-.22,.124,5],[-1.88,.51,.115,-4.6]];
for(let i=0;i<76;i++)vortices.push([(random()-.5)*5.7,(random()-.5)*2.32,.016+random()*.056,(random()-.5)*11]);
function cloud(u,v,near){
  const jet=v+.014*sin(5*u+v*17)+.022*fractal(3*u,9*v,4);
  let x=u,y=jet,eye=0;
  for(const [s,t,r,spin] of near){
    if(abs(x-s)>5*r)continue;
    const dx=(x-s)*.53,dy=y-t,d=hypot(dx,dy)/r;
    if(d>2.6)continue;
    const twist=spin*exp(-1.05*d*d),a=cos(twist),b=sin(twist);
    x=s+(a*dx-b*dy)/.53;y=t+b*dx+a*dy;
    eye+=.26*bell((d-.8)*5)-.23*bell(d*3);
  }
  const curl=fractal(x*9,y*18),p=y+curl*.035;
  const ripple=fractal(x*37+2*curl,p*72,4);
  const lat=p+ripple*.006;
  const cloud=.47+.39*fractal(.45*x,lat*9)+.23*fractal(4*x,lat*36,5)+.14*fractal(6*x,lat*133,3)
      +.18*ripple+eye+.16*bell((lat+.18)*10);
  const metalFreeDust=.88*bell((lat-.19)*12)+.57*bell((lat+.51)*20)+.48*bell((lat+.032)*46)+.33*bell((lat-.69)*17);
  return [cloud,metalFreeDust*(.89+.52*ripple)+.06*curl, .58+.31*curl+.25*ripple+.21*eye];
}
const buf=Buffer.alloc((W*3+1)*H);
function put(i,j,r,g,b){
  const k=j*(W*3+1)+1+i*3;
  buf[k]=Math.round(255*sat(r));buf[k+1]=Math.round(255*sat(g));buf[k+2]=Math.round(255*sat(b));
}
for(let j=0;j<sky;j++){
  const v=((j+.5)/sky-.5)*Math.PI;
  const near=vortices.filter(([,t,r])=>abs(v-t)<r*3+.12);
  for(let i=0;i<W;i++){
    const u=((i+.5)/W-.5)*tau;
    const c=cloud(u,v,near);
    if(i<80){
      const alt=cloud(u+tau,v,near);
      for(let n=0;n<3;n++)c[n]=mix(alt[n],c[n],ease(i/80));
    }
    put(i,j,...c);
  }
}
// Optical depth and grain composition. The same gaps appear in the projected shadow.
const rings=[[1.105,1.382,.075],[1.324,1.573,.36],[1.579,1.895,1.05],[1.909,1.922,.39],
  [1.946,2.181,.54],[2.192,2.236,.46],[2.242,2.295,.25],[2.327,2.331,.83],[2.35,2.47,.046]];
for(let i=0;i<W;i++){
  const r=1+(i+.5)/W*1.5;
  let density=0;
  for(const [a,b,q] of rings) density+=q*ease(sat((r-a)/min(.017,(b-a)/4)))*ease(sat((b-r)/.003));
  density*=.82+.35*fractal(11,r*34)+.65*noise(4,r*391)+.14*sin(1792*r);
  const ice=.45+.31*cos(r*14)+.31*noise(0,r*90);
  for(let j=768;j<784;j++)put(i,j,density,ice,.58+.45*noise(19,r*109));
}
const pits=Array.from({length:90},()=>[random(),random(),.009+random()**3*.16]);
for(let j=0;j<112;j++)for(let i=0;i<112;i++){
  const x=i/112,y=j/112;
  let h=.49+.32*fractal(x*9,y*9),rim=0;
  for(const [u,v,r] of pits){
    const d=hypot(x-u,y-v)/r;
    if(d>1.6)continue;
    h+=.16*bell((d-1)*9)-.22*bell(d*1.29);rim+=.2*bell((d-1)*6);
  }
  put(i,784+j,h,.48+rim+.29*fractal(x*18,y*18),.83);
}
// Sub filter cuts transfer size for the long, smooth bands.
for(let j=0;j<H;j++){
  const k=j*(1+W*3);
  for(let i=W*3;i>3;i--)buf[k+i]=(buf[k+i]-buf[k+i-3])&255;
  buf[k]=1;
}
const uint=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b;};
const chunk=(name,bytes)=>{const data=Buffer.concat([Buffer.from(name),bytes]);return Buffer.concat([uint(bytes.length),data,uint(crc32(data))]);};
const png=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),
  chunk('IHDR',Buffer.concat([uint(W),uint(H),Buffer.from([8,2,0,0,0])])),
  chunk('IDAT',deflateSync(buf,{level:9})),chunk('IEND',Buffer.alloc(0))]);
writeFileSync(new URL('../packaging/payload/theme/assets/orbit-material.png',import.meta.url),png);
console.log('orbit-material.png',png.length);
