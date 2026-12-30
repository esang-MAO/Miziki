/* VQ1 (docs/79_VIDEO_QUALITY.md): writes an MP4 from pictures and sound that
   are already encoded (share/video-file.js), H.264 and AAC. Pure: bytes in,
   bytes out, tested under Node. The index goes first, so a video starts
   playing before all of it has arrived.

   Sizes and names follow ISO/IEC 14496-12 (the file), -14 (AAC in it) and
   -15 (H.264 in it). */

const VIDEO_CLOCK = 90000, MOVIE_CLOCK = 1000;
const u8 = (...v) => v, u16 = v => [v >> 8 & 255, v & 255], u32 = v => [v >>> 24, v >>> 16 & 255, v >>> 8 & 255, v & 255];
const ascii = s => [...s].map(c => c.charCodeAt(0));
const MATRIX = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].flatMap(u32);

function box(name, ...parts){
  const body = parts.flat(), out = new Array(8 + body.length);
  [...u32(out.length), ...ascii(name)].forEach((b, i) => { out[i] = b; });
  for(let i = 0; i < body.length; i++) out[8 + i] = body[i];
  return out;
}
const full = (name, flags, ...parts) => box(name, u32(flags), ...parts);
// a table of 32-bit rows, after its count
const table = (name, rows, ...head) => full(name, 0, ...head, u32(rows.length), rows.flatMap(r => r.flatMap(u32)));

// neighbours that are the same, counted: [1,1,3] -> [[2,1],[1,3]]
function runs(values){
  const out = [];
  values.forEach(v => { const last = out.at(-1); if(last && last[1] === v) last[0]++; else out.push([1, v]); });
  return out;
}

// ISO 23091-2's numbers for the names WebCodecs uses; BT.709 for the rest
const PRIMARIES = { bt709: 1, bt470bg: 5, smpte170m: 6, bt2020: 9, smpte432: 12 };
const TRANSFER = { bt709: 1, smpte170m: 6, 'iec61966-2-1': 13 };
const COEFFICIENTS = { bt709: 1, bt470bg: 5, smpte170m: 6, 'bt2020-ncl': 9 };
function colr(c = {}){
  return box('colr', ascii('nclx'), u16(PRIMARIES[c.primaries] || 1), u16(TRANSFER[c.transfer] || 1), u16(COEFFICIENTS[c.matrix] || 1), u8(c.fullRange ? 128 : 0));
}

// What a player needs to know to decode the sound: AAC-LC, its rate and its
// channels (ISO/IEC 14496-3's AudioSpecificConfig). Written here and never
// taken from the encoder: Safari's gives its answer already wrapped in the
// box below (WebKit bug 302253), and wrapped twice a video plays silent.
const AAC_RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000];
const soundConfig = (rate, channels) => u16(2 << 11 | AAC_RATES.indexOf(rate) << 7 | channels << 3);

function esds({ rate, channels, bitrate }){
  const tag = (id, body) => [id, body.length, ...body];
  return full('esds', 0, tag(3, [...u16(1), 0,
    ...tag(4, [0x40, 0x15, 0, 0, 0, ...u32(bitrate), ...u32(bitrate), ...tag(5, soundConfig(rate, channels))]),
    ...tag(6, [2])]));
}

function track({ id, kind, clock, lasts, late, width = 0, height = 0, entry, times, offsets, keys, sizes, chunks }){
  const movie = Math.round(lasts / clock * MOVIE_CLOCK), sound = kind === 'soun';
  return box('trak',
    full('tkhd', 3, u32(0), u32(0), u32(id), u32(0), u32(movie), u32(0), u32(0), u16(0), u16(0), u16(sound ? 0x100 : 0), u16(0), MATRIX, u32(width * 65536), u32(height * 65536)),
    // pictures that come out of order start late by a frame or two; skip that
    late ? box('edts', table('elst', [[movie, late, 0x10000]])) : [],
    box('mdia',
      full('mdhd', 0, u32(0), u32(0), u32(clock), u32(lasts), u16(0x55C4), u16(0)),
      full('hdlr', 0, u32(0), ascii(kind), u32(0), u32(0), u32(0), ascii(sound ? 'Sound' : 'Video'), u8(0)),
      box('minf',
        sound ? full('smhd', 0, u32(0)) : full('vmhd', 1, u32(0), u32(0)),
        box('dinf', full('dref', 0, u32(1), full('url ', 1))),
        box('stbl',
          full('stsd', 0, u32(1), entry),
          table('stts', runs(times)),
          offsets && offsets.some(Boolean) ? table('ctts', runs(offsets)) : [],
          keys ? table('stss', keys.map(k => [k])) : [],
          table('stsc', chunks.map((c, i) => [i + 1, c.count, 1]).filter((c, i, all) => !i || c[1] !== all[i - 1][1])),
          full('stsz', 0, u32(0), u32(sizes.length), sizes.flatMap(u32)),
          table('stco', chunks.map(c => [c.at]))))));
}

/* video: {description (the avcC), color, fps, samples: [{data, at, key}]} in
   the order they were encoded, `at` in microseconds.
   audio, or null: {rate, channels, bitrate, samples: [{data}]}, AAC-LC,
   1024 frames of sound to a sample.
   -> an array of Uint8Arrays, the file from start to end */
export function writeMp4({ width, height, video, audio }){
  const step = Math.round(VIDEO_CLOCK / video.fps), n = video.samples.length;
  const shown = video.samples.map((s, i) => Math.round(s.at * VIDEO_CLOCK / 1e6) - i * step);
  const late = Math.max(0, -Math.min(...shown));

  // half a second of pictures, then the sound that goes with them
  const order = [], groups = Math.ceil(n / video.fps * 2);
  const share = (list, perGroup, g) => list.slice(Math.round(g * perGroup), g === groups - 1 ? undefined : Math.round((g + 1) * perGroup));
  for(let g = 0; g < groups; g++){
    order.push({ of: 0, samples: share(video.samples, video.fps / 2, g) });
    if(audio) order.push({ of: 1, samples: share(audio.samples, audio.rate / 2048, g) });
  }
  const sizeOf = samples => samples.reduce((sum, s) => sum + s.data.byteLength, 0);

  const ftyp = box('ftyp', ascii('isom'), u32(512), ascii('isomiso2avc1mp41'));
  const moov = start => {
    const chunks = [[], []];
    let at = start;
    order.forEach(({ of, samples }) => { if(samples.length) chunks[of].push({ at, count: samples.length }); at += sizeOf(samples); });
    const lasts = n / video.fps;
    return box('moov',
      full('mvhd', 0, u32(0), u32(0), u32(MOVIE_CLOCK), u32(Math.round(lasts * MOVIE_CLOCK)), u32(0x10000), u16(0x100), u16(0), u32(0), u32(0), MATRIX, new Array(24).fill(0), u32(3)),
      track({ id: 1, kind: 'vide', clock: VIDEO_CLOCK, lasts: n * step, late, width, height, chunks: chunks[0],
        times: video.samples.map(() => step), offsets: shown.map(o => o + late),
        keys: video.samples.flatMap((s, i) => s.key ? [i + 1] : []), sizes: video.samples.map(s => s.data.byteLength),
        entry: box('avc1', u32(0), u16(0), u16(1), new Array(16).fill(0), u16(width), u16(height), u32(0x480000), u32(0x480000), u32(0), u16(1), new Array(32).fill(0), u16(24), u16(0xFFFF),
          box('avcC', [...video.description]), colr(video.color)) }),
      audio ? track({ id: 2, kind: 'soun', clock: audio.rate, lasts: audio.samples.length * 1024, chunks: chunks[1],
        times: audio.samples.map(() => 1024), sizes: audio.samples.map(s => s.data.byteLength),
        entry: box('mp4a', u32(0), u16(0), u16(1), u32(0), u32(0), u16(audio.channels), u16(16), u32(0), u32(audio.rate * 65536),
          esds(audio)) }) : []);
  };
  // the index holds where everything is, and is as long wherever that is
  const start = ftyp.length + moov(0).length + 8, data = order.flatMap(o => o.samples);
  return [Uint8Array.from([...ftyp, ...moov(start), ...u32(sizeOf(data) + 8), ...ascii('mdat')]), ...data.map(s => s.data)];
}
