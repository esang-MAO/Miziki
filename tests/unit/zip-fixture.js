// Builds small zips for the zip tests: stored or squashed files, with a
// song's bytes broken, a password flag, or zip64 sizes when asked for.
import zlib from 'node:zlib';

const enc = new TextEncoder();
export function buildZip(files, { squash = false, locked = false, zip64 = false, breakFile = null, lieAbout = null } = {}){
  const parts = [], dir = [];
  let at = 0;
  for(const [path, content] of files){
    const data = typeof content === 'string' ? enc.encode(content) : content, name = enc.encode(path);
    const packed = squash ? zlib.deflateRawSync(data) : Buffer.from(data);
    const size = lieAbout === path ? 3 : data.length;
    const crc = zlib.crc32(data);
    const loc = Buffer.alloc(30), extra = Buffer.alloc(zip64 ? 28 : 0), cen = Buffer.alloc(46);
    loc.writeUInt32LE(0x04034b50, 0); loc.writeUInt16LE(squash ? 8 : 0, 8); loc.writeUInt16LE(name.length, 26);
    cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(locked ? 1 : 0, 8); cen.writeUInt16LE(squash ? 8 : 0, 10);
    cen.writeUInt16LE((12 << 11) | (30 << 5), 12); cen.writeUInt16LE(((2026 - 1980) << 9) | (12 << 5) | 27, 14);
    cen.writeUInt32LE(crc, 16); cen.writeUInt32LE(zip64 ? 0xffffffff : packed.length, 20); cen.writeUInt32LE(zip64 ? 0xffffffff : size, 24);
    cen.writeUInt16LE(name.length, 28); cen.writeUInt16LE(extra.length, 30); cen.writeUInt32LE(zip64 ? 0xffffffff : at, 42);
    if(zip64){
      extra.writeUInt16LE(1, 0); extra.writeUInt16LE(24, 2);
      extra.writeBigUInt64LE(BigInt(size), 4); extra.writeBigUInt64LE(BigInt(packed.length), 12); extra.writeBigUInt64LE(BigInt(at), 20);
    }
    if(breakFile === path) packed[packed.length >> 1] ^= 0x55;
    dir.push(cen, name, extra);
    parts.push(loc, name, packed);
    at += 30 + name.length + packed.length;
  }
  const cd = Buffer.concat(dir.map(d => Buffer.from(d))), end = Buffer.alloc(22), tail = [cd];
  if(zip64){
    const z = Buffer.alloc(56), l = Buffer.alloc(20);
    z.writeUInt32LE(0x06064b50, 0); z.writeBigUInt64LE(BigInt(files.length), 32); z.writeBigUInt64LE(BigInt(cd.length), 40); z.writeBigUInt64LE(BigInt(at), 48);
    l.writeUInt32LE(0x07064b50, 0); l.writeBigUInt64LE(BigInt(at + cd.length), 8);
    tail.push(z, l);
  }
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(zip64 ? 0xffff : files.length, 10);
  end.writeUInt32LE(zip64 ? 0xffffffff : cd.length, 12); end.writeUInt32LE(zip64 ? 0xffffffff : at, 16);
  return Buffer.concat([...parts.map(p => Buffer.from(p)), ...tail, end]);
}
export const zipFile = (name, files, opts) => new File([buildZip(files, opts)], name, { type: 'application/zip' });
