import {constants} from 'node:fs';
import {lstat, open, opendir, realpath} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {extname, join, relative} from 'node:path';

const types = new Map([
  ['.png', 'image/png'], ['.jpg', 'image/jpeg'], ['.jpeg', 'image/jpeg'],
  ['.webp', 'image/webp'], ['.avif', 'image/avif'],
]);
const maxBytes = 12 * 1024 * 1024;
const maxEntries = 200;
const sameFile = (left, right) => left.dev === right.dev && left.ino === right.ino;
const eligible = file => file.isFile() && file.nlink === 1 && file.size > 0 && file.size <= maxBytes;

function matchesType(data, type) {
  switch (type) {
    case 'image/png': return data.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'));
    case 'image/jpeg': return data.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'));
    case 'image/webp': return data.length >= 12 && data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP';
    case 'image/avif': {
      const end = Math.min(data.readUInt32BE(0), data.length, 4096);
      if (end < 16 || data.toString('ascii', 4, 8) !== 'ftyp') return false;
      const isAvif = offset => ['avif', 'avis'].includes(data.toString('ascii', offset, offset + 4));
      if (isAvif(8)) return true;
      for (let offset = 16; offset + 4 <= end; offset += 4) if (isAvif(offset)) return true;
      return false;
    }
  }
}

export function parseGalleryRequest(payload) {
  if (typeof payload !== 'string' || payload.length > 200) return null;
  try {
    const request = JSON.parse(payload);
    if (!Number.isSafeInteger(request?.requestId) || request.requestId < 1) return null;
    const keys = Object.keys(request).length;
    if (request.action === 'list' && keys === 2) return request;
    if (request.action === 'read' && keys === 3 && typeof request.id === 'string' &&
        /^[0-9a-f-]{36}$/.test(request.id)) return request;
  } catch {}
  return null;
}

export function createLocalGallery(installRoot) {
  let entries = new Map();
  let directoryIdentity;

  async function directory() {
    const root = await realpath(installRoot);
    const path = join(root, 'themes');
    const stat = await lstat(path);
    if (!stat.isDirectory() || relative(path, await realpath(path))) throw Error('Invalid themes directory');
    return {path, stat};
  }

  return {
    async list() {
      entries = new Map();
      const folder = await directory().catch(error => {
        if (error.code !== 'ENOENT') throw error;
        return null;
      });
      if (!folder) return {images: [], limited: false, missing: true};
      const found = [];
      let scanned = 0;
      const stream = await opendir(folder.path);
      for await (const entry of stream) {
        if (++scanned > 4096 || found.length > maxEntries) break;
        const type = types.get(extname(entry.name).toLowerCase());
        if (!type || !entry.isFile() || /[:\\/]/.test(entry.name)) continue;
        const stat = await lstat(join(folder.path, entry.name)).catch(() => null);
        if (stat && eligible(stat)) found.push({name: entry.name, type, stat});
      }
      if (!sameFile(folder.stat, (await directory()).stat)) throw Error('Themes directory changed');
      found.sort((left, right) => left.name.localeCompare(right.name));
      directoryIdentity = folder.stat;
      return {
        images: found.slice(0, maxEntries).map(entry => {
          const id = randomUUID();
          entries.set(id, entry);
          return {id, name: entry.name};
        }),
        limited: scanned > 4096 || found.length > maxEntries,
      };
    },
    async read(id) {
      const entry = entries.get(id);
      if (!entry) throw Error('Unknown theme');
      const folder = await directory();
      if (!sameFile(directoryIdentity, folder.stat)) throw Error('Themes directory changed');
      const path = join(folder.path, entry.name);
      const before = await lstat(path);
      if (!eligible(before) || !sameFile(entry.stat, before) || relative(path, await realpath(path))) {
        throw Error('Theme changed');
      }
      const handle = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
      try {
        const stat = await handle.stat();
        if (!eligible(stat) || !sameFile(before, stat) || !sameFile(folder.stat, (await directory()).stat)) {
          throw Error('Theme changed');
        }
        const data = Buffer.alloc(stat.size + 1);
        let bytesRead = 0;
        while (bytesRead < data.length) {
          const chunk = await handle.read(data, bytesRead, data.length - bytesRead, bytesRead);
          if (!chunk.bytesRead) break;
          bytesRead += chunk.bytesRead;
        }
        const image = data.subarray(0, bytesRead);
        if (bytesRead !== stat.size || bytesRead < 12 || !matchesType(image, entry.type)) {
          throw Error('Invalid theme image');
        }
        return {data: image, type: entry.type};
      } finally {
        await handle.close();
      }
    },
  };
}
