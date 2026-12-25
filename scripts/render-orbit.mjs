// Offline orthographic render. No graphics dependencies or noise generation at startup.
import {writeFileSync} from 'node:fs';
import {deflateSync,crc32} from 'node:zlib';
const W=1280,H=768,R=244;
const {abs,sin,cos,sqrt,hypot,exp,floor,asin,atan2,max,min}=Math;
const sat=x=>min(1,max(x,0)), mix=(a,b,t)=>a+(b-a)*t;
const ease=t=>t*t*(3-2*t), smooth=(a,b,x)=>ease(sat((x-a)/(b-a)));
const gauss=x=>exp(-x*x);
let seed=992;
const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
const values=Float32Array.from({length:65536},()=>rand()-.5);
const field=(x,y)=>values[(x&255)+((y&255)<<8)];
function noise(x,y){
  const i=floor(x),j=floor(y),u=ease(x-i),v=ease(y-j);
  return mix(mix(field(i,j),field(i+1,j),u),mix(field(i,j+1),field(i+1,j+1),u),v);
}
function fbm(x,y){
  let sum=0,a=1;
  for(let i=0;i<6;i++){sum+=a*noise(x,y);x=x*2.07+16;y=y*2.03+31;a*=.54;}
  return sum;
}
// Frozen zonal winds, small-scale turbulence and two counter-rotating vortices.
function clouds(u,v){
  for(const [s,t,r,spin] of storms){
    const x=(u-s)*.55,y=v-t,d=hypot(x,y)/r;
    if(d<2.5){
      const theta=spin*exp(-d*d);
      u+=((cos(theta)-1)*x-sin(theta)*y)/.55;
      v+=sin(theta)*x+(cos(theta)-1)*y;
    }
  }
  const flow=fbm(7*u,17*v), lat=v+.022*flow+.012*sin(4*u+v*13);
  const eddies=fbm(24*u+flow*2,56*lat);
  const a=lat+eddies*.009;
  const band=.44+.42*fbm(.6*u,a*9)+.24*noise(u,a*62)+.16*fbm(3*u,220*a)+.25*eddies;
  const haze=gauss((a-.29)/.087)+.68*gauss((a+.52)/.042)+.55*gauss((a-.7)/.023);
  const warm=sat(haze*(.85+.5*eddies)),ice=smooth(.39,.89,band);
  return [mix(13+band*55+ice*140,235,warm),mix(39+band*157+ice*41,156,warm),mix(80+band*156,99,warm)];
}
const storms=[[-.86,.282,.062,4],[-.38,-.14,.048,-3.4],[-1.3,.72,.052,4],[-.73,.12,.025,3]];
const bands=[[1.15,1.44,.15],[1.36,1.61,.34],[1.62,1.92,.87],[1.935,1.951,.6],[1.986,2.27,.64],[2.287,2.33,.44],[2.37,2.379,.83],[2.42,2.59,.08]];
function density(r){
  if(r<1.15||r>2.6)return 0;
  let alpha=0;
  for(const [a,b,q] of bands)alpha+=q*smooth(a,a+min(.018,(b-a)*.4),r)*smooth(b,b-.006,r);
  return sat(alpha*(.94+.38*fbm(9,r*68)+.5*noise(1,r*414)+.11*sin(790*r)));
}
const tilt=.245, axis=cos(tilt), opening=sin(tilt),angle=.441;
const lx=-.682,ly=-.685,lz=-sqrt(1-lx*lx-ly*ly);
function ray(X,Y){
  const x=X*cos(angle)-Y*sin(angle),y=X*sin(angle)+Y*cos(angle);
  const radius=hypot(x,y),edge=radius-1;
  const skyLight=sat((-x*.64-y*.78)/radius+.1);
  let alpha=0,r=0,g=0,b=0;
  if(radius<=1){
    const z=sqrt(1-radius*radius),lat=axis*y-opening*z;
    const light=lx*x+ly*y+lz*z;
    const [cr,cg,cb]=clouds(atan2(x,axis*z+opening*y),asin(lat));
    // Trace towards the sun through the ring plane to shade the lower hemisphere.
    const k=lat/(opening*lz-axis*ly);
    const shadow=k>0?density(hypot(x+k*lx,(y+k*ly)/opening))*.85:0;
    const sun=Math.pow(sat(light+.035),.61)*(1-shadow),blue=.055+.055*(1-z);
    const rim=(.3+skyLight)*exp(edge*33)+.9*exp(edge*130);
    const dusk=gauss((light-.06)*5)*.25;
    r=4+cr*(sun*1.21+blue)+rim*(28+skyLight*84)+dusk*36;
    g=9+cg*(sun*1.05+blue)+rim*(44+skyLight*102)+dusk*47;
    b=23+cb*(sun+blue)+rim*(69+skyLight*106)+dusk*68;
    alpha=1;
  }else if(edge<.55){
    alpha=min(1,(.22+.9*skyLight)*(exp(-edge*109)*.91+.26*exp(-edge*18)+.1*exp(-edge*6)))*smooth(.55,.25,edge);
    r=107+142*skyLight;g=177+63*skyLight;b=255;
  }
  const ringR=hypot(x,y/opening);
  if((y>0||radius>1)&&ringR<2.6){
    const d=density(ringR);
    if(d>0){
      const l=x*lx+y*ly+y*axis/opening*lz;
      const lit=l>0?smooth(.91,1.04,sqrt(max(0,ringR*ringR-l*l))):1;
      const bright=(.14+.86*lit)*(.89-.13*x+.14*noise(3,ringR*35)+.16*(rand()-.5));
      const warm=smooth(1.31,1.9,ringR)*smooth(2.36,2.06,ringR);
      const out=alpha+(1-alpha)*d;
      r=mix(r,(143+111*warm)*bright,d/out);
      g=mix(g,(185+24*warm)*bright,d/out);
      b=mix(b,(245-77*warm)*bright,d/out);
      alpha=out;
    }
  }
  return [r*alpha,g*alpha,b*alpha,alpha];
}
const raw=Buffer.alloc((1+4*W)*H);
for(let j=0;j<H;j++){
  let offset=j*(1+4*W)+1;
  for(let i=0;i<W;i++){
    let r=0,g=0,b=0,a=0;
    for(let sy=0;sy<2;sy++)for(let sx=0;sx<2;sx++){
      const sample=ray((i+.25+.5*sx-W/2)/R,(j+.25+.5*sy-H/2)/R);
      r+=sample[0];g+=sample[1];b+=sample[2];a+=sample[3];
    }
    if(a>.009){
      const grain=(rand()-.5)*2.5;
      raw[offset]=min(255,r/a+grain);raw[offset+1]=min(255,g/a+grain);raw[offset+2]=min(255,b/a+grain);
      raw[offset+3]=Math.round(255*a/4);
    }
    offset+=4;
  }
}
const uint=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b;};
const chunk=(name,bytes)=>{const data=Buffer.concat([Buffer.from(name),bytes]);return Buffer.concat([uint(bytes.length),data,uint(crc32(data))]);};
const png=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),
  chunk('IHDR',Buffer.concat([uint(W),uint(H),Buffer.from([8,6,0,0,0])])),
  chunk('IDAT',deflateSync(raw,{level:9})),chunk('IEND',Buffer.alloc(0))]);
writeFileSync(new URL('../packaging/payload/theme/assets/orbit.png',import.meta.url),png);
console.log('orbit.png',png.length);
