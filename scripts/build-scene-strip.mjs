// Package small picker tiles in one request. Run again when a backdrop changes.
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {aquariumBackdrops} from '../packaging/payload/theme/aquarium-backdrops.mjs';
const files=[...aquariumBackdrops.map(s=>s.file),'milky-way.png','orbit.png'];
const tiles=files.map((file,i)=>`[${i}:v]format=rgba,scale=224:88:force_original_aspect_ratio=${file==='orbit.png'?'decrease,pad=224:88:(ow-iw)/2:(oh-ih)/2:color=0x07132a':'increase,crop=224:88'},setsar=1[t${i}]`);
const layout=tiles.join(';')+';'+files.map((_,i)=>`[t${i}]`).join('')+'vstack=inputs='+files.length;
execFileSync('ffmpeg',['-v','error','-y',...files.flatMap(name=>['-i',name]),'-filter_complex',layout,'-frames:v','1','scene-strip.png'],
  {cwd:fileURLToPath(new URL('../packaging/payload/theme/assets/',import.meta.url)),windowsHide:true});
