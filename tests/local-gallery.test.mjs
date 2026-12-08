import test from 'node:test';
import assert from 'node:assert/strict';
import {link, mkdir, mkdtemp, readFile, rename, rm, symlink, truncate, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import vm from 'node:vm';
import {createLocalGallery, parseGalleryRequest} from '../packaging/payload/theme/local-gallery.mjs';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==', 'base64');
const webp = Buffer.from('RIFF\x10\0\0\0WEBPVP8Xanimation');
async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'codex-gallery-'));
  t.after(() => rm(root, {recursive:true, force:true}));
  const install = join(root, 'install');
  const themes = join(install, 'themes');
  await mkdir(install);
  return {root, themes, gallery:createLocalGallery(install)};
}

test('lists supported top-level images and refresh invalidates earlier IDs', async t => {
  const {themes, gallery} = await fixture(t);
  assert.deepEqual(await gallery.list(), {images:[], limited:false, missing:true});
  await mkdir(themes);
  await mkdir(join(themes, 'nested.png'));
  await writeFile(join(themes, 'nested.png', 'ignored.png'), png);
  await writeFile(join(themes, 'notes.txt'), png);
  await writeFile(join(themes, 'Z.PNG'), png);
  await writeFile(join(themes, 'Ambient 🌟.WEBP'), webp);
  await writeFile(join(themes, 'Oversize.png'), png);
  await truncate(join(themes, 'Oversize.png'), 12 * 1024 * 1024 + 1);
  const {images} = await gallery.list();
  assert.deepEqual(images.map(image => image.name), ['Ambient 🌟.WEBP', 'Z.PNG']);
  assert.deepEqual(await gallery.read(images[0].id), {data:webp, type:'image/webp'});
  assert.deepEqual(await gallery.read(images[1].id), {data:png, type:'image/png'});
  await rm(join(themes, 'Z.PNG'));
  assert.deepEqual((await gallery.list()).images.map(image => image.name), ['Ambient 🌟.WEBP']);
  await assert.rejects(gallery.read(images[0].id), /Unknown theme/);
});

test('rejects replaced files, disguised images, hard links and redirected folders', async t => {
  const {root, themes, gallery} = await fixture(t);
  await mkdir(themes);
  await writeFile(join(root, 'outside.png'), png);
  await link(join(root, 'outside.png'), join(themes, 'hardlink.png'));
  await writeFile(join(themes, 'disguised.png'), '<svg>not an image</svg>');
  await writeFile(join(themes, 'replaced.png'), png);
  const {images} = await gallery.list();
  assert.deepEqual(images.map(image => image.name), ['disguised.png', 'replaced.png']);
  await assert.rejects(gallery.read(images[0].id), /Invalid theme image/);
  await rename(join(themes, 'replaced.png'), join(themes, 'old.png'));
  await writeFile(join(themes, 'replaced.png'), png);
  await assert.rejects(gallery.read(images[1].id), /Theme changed/);
  const target = join(root, 'moved');
  await rename(themes, target);
  await symlink(target, themes, process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(gallery.list(), /Invalid themes directory/);
});

test('limits gallery results and accepts only bounded list and opaque ID requests', async t => {
  const {themes, gallery} = await fixture(t);
  await mkdir(themes);
  await Promise.all(Array.from({length:205}, (_, index) => writeFile(join(themes, index + '.png'), png)));
  const {images, limited} = await gallery.list();
  assert.equal(images.length, 200);
  assert.equal(limited, true);
  const list = {action:'list', requestId:1};
  const read = {action:'read', requestId:2, id:images[0].id};
  for (const request of [list, read]) assert.deepEqual(parseGalleryRequest(JSON.stringify(request)), request);
  for (const request of [
    {...list, path:'anything'}, {...read, id:'../outside.png'}, {...read, path:'outside.png'},
    {...read, requestId:0}, {...read, requestId:0.5}, {...read, id:'a'.repeat(205)}, {...read, action:'write'},
  ]) assert.equal(parseGalleryRequest(JSON.stringify(request)), null);
});

test('host dispatch ignores requests outside the mounted context and keeps one gallery request in flight', async () => {
  const host = await readFile(new URL('../packaging/payload/theme/theme-host.mjs', import.meta.url), 'utf8');
  const queue = host.slice(host.indexOf('function queueGallery('), host.indexOf('let socket=null'));
  const delivered = [];
  let scans = 0;
  const context = vm.createContext({
    galleryContext:5, galleryPending:null, assetQueue:Promise.resolve(), assetEpoch:0, stopping:false,
    parseGalleryRequest, socket:{readyState:1},
    gallery:{list:async () => {scans++; return {images:[], limited:false};}},
    call:async (method, params) => delivered.push({method, ...params}),
  });
  const pending = vm.runInContext(`${queue}
    const payload = JSON.stringify({action:'list',requestId:1});
    queueGallery({payload,executionContextId:6});
    queueGallery({payload,executionContextId:5});
    queueGallery({payload,executionContextId:5});
    assetQueue;
  `, context);
  await pending;
  assert.equal(scans, 1);
  assert.equal(delivered.length, 1);
  assert.equal(delivered[0].contextId, 5);
  vm.runInContext('queueGallery({payload,executionContextId:5}); assetEpoch++;', context);
  await context.assetQueue;
  assert.equal(scans, 1);
});
