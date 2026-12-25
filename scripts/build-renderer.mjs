import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {baseVersion,bundle} from '../packaging/payload/theme/theme-update.mjs';
import {createCompanion} from '../packaging/payload/theme/companion.mjs';
const dist=new URL('../dist/',import.meta.url);
const read=(name,encoding='utf8')=>readFile(new URL('../packaging/payload/theme/'+name,import.meta.url),encoding);
const {bytes,manifest}=bundle(process.argv[2]||baseVersion,{
 css:await read('glass.css'),panelCss:await read('theme-panel.css'),panel:await read('theme-panel.js'),
 companion:createCompanion.toString(),astra:await read('assets/astra.png','base64')
});
await mkdir(dist,{recursive:true});
await writeFile(new URL('glass-renderer.json',dist),bytes);
await writeFile(new URL('manifest.json',dist),JSON.stringify(manifest,null,2));
console.log(manifest.version,bytes.length);