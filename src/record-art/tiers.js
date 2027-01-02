import { normKey, nameKey } from '../util/text.js';
import { albumKey, albumBaseKey } from '../library/album-key.js';
// PRESSINGS_110 PR3: Nychthemeron (the one rare pressing that isn't a
// fixed draw — it shifts Powder Blue/Indigo with the day arc) reuses the
// exact same clock ui/theme.js's effectiveTheme() already reads for the
// Nychthemeron *appearance* choice, so the sky and this one pressing are
// never out of sync with each other. `S` and arc.js/solar.js are both
// safe, acyclic imports here — neither imports anything from this file.
import { S } from '../state.js';
import { nowClock } from '../sundown/solar.js';
import { phaseAt } from '../sundown/arc.js';
import { RPM_45 } from './format.js';
import { pressingImage } from './pressing-paint.js';
// PRESSINGS_110 PR5 (docs/PRESSINGS_110.md §5): the zoetrope's own disc
// art, format-aware (LP vs 45) — RPM_45 is the same constant
// record-art/format.js already exports for every other RPM check in the
// app, and that module is a pure, zero-import leaf, so importing it here
// adds no circularity. `new URL('./x', import.meta.url)` is the same
// asset-reference shape audio/engine.js's LIMITER_WORKLET_URL and
// player/scrub.js's SCRATCH_WORKLET_URL already use — Vite statically
// detects it and bundles/hashes the file as a real, same-origin asset
// under either MIZIKI_BASE build target (no path logic of its own needed,
// and it satisfies the existing CSP's `img-src 'self'` with no policy
// change) — and, unlike the `?url` import-suffix form, it's plain ESM
// that plain Node (tests/unit/tiers.test.js's own node:test runner, no
// Vite involved) can evaluate with no special loader, so these stay
// .href strings rather than module imports.
// SZ2 (docs/26_SIZES_AND_ZOETROPES.md): nine mandala zoetropes, each with
// its own LP (12″, 33⅓), 45 (10″/12″ at 45) and 7″ art — disc7in fits
// outside the 7″'s own larger label (SZ1), so it's a third asset, not a
// re-fit of disc45.
const lotusDiscLp = new URL('./zoetropes/lotus_disc_lp.svg', import.meta.url).href;
const lotusDisc45 = new URL('./zoetropes/lotus_disc_45.svg', import.meta.url).href;
const lotusDisc7in = new URL('./zoetropes/lotus_disc_7in.svg', import.meta.url).href;
const sunwheelDiscLp = new URL('./zoetropes/sunwheel_disc_lp.svg', import.meta.url).href;
const sunwheelDisc45 = new URL('./zoetropes/sunwheel_disc_45.svg', import.meta.url).href;
const sunwheelDisc7in = new URL('./zoetropes/sunwheel_disc_7in.svg', import.meta.url).href;
const tidepoolDiscLp = new URL('./zoetropes/tidepool_disc_lp.svg', import.meta.url).href;
const tidepoolDisc45 = new URL('./zoetropes/tidepool_disc_45.svg', import.meta.url).href;
const tidepoolDisc7in = new URL('./zoetropes/tidepool_disc_7in.svg', import.meta.url).href;
const lanternDiscLp = new URL('./zoetropes/lantern_disc_lp.svg', import.meta.url).href;
const lanternDisc45 = new URL('./zoetropes/lantern_disc_45.svg', import.meta.url).href;
const lanternDisc7in = new URL('./zoetropes/lantern_disc_7in.svg', import.meta.url).href;
const starseedDiscLp = new URL('./zoetropes/starseed_disc_lp.svg', import.meta.url).href;
const starseedDisc45 = new URL('./zoetropes/starseed_disc_45.svg', import.meta.url).href;
const starseedDisc7in = new URL('./zoetropes/starseed_disc_7in.svg', import.meta.url).href;
const kaleidoDiscLp = new URL('./zoetropes/kaleido_disc_lp.svg', import.meta.url).href;
const kaleidoDisc45 = new URL('./zoetropes/kaleido_disc_45.svg', import.meta.url).href;
const kaleidoDisc7in = new URL('./zoetropes/kaleido_disc_7in.svg', import.meta.url).href;
const unfurlDiscLp = new URL('./zoetropes/unfurl_disc_lp.svg', import.meta.url).href;
const unfurlDisc45 = new URL('./zoetropes/unfurl_disc_45.svg', import.meta.url).href;
const unfurlDisc7in = new URL('./zoetropes/unfurl_disc_7in.svg', import.meta.url).href;
const emberDiscLp = new URL('./zoetropes/ember_disc_lp.svg', import.meta.url).href;
const emberDisc45 = new URL('./zoetropes/ember_disc_45.svg', import.meta.url).href;
const emberDisc7in = new URL('./zoetropes/ember_disc_7in.svg', import.meta.url).href;
const moonwheelDiscLp = new URL('./zoetropes/moonwheel_disc_lp.svg', import.meta.url).href;
const moonwheelDisc45 = new URL('./zoetropes/moonwheel_disc_45.svg', import.meta.url).href;
const moonwheelDisc7in = new URL('./zoetropes/moonwheel_disc_7in.svg', import.meta.url).href;

/* ================= record art: quality tiers + variant selection =================
   Tier read from the decoder's own bit depth / sample rate, never file extension.
   Boundary rule: either dimension over the standard qualifies as hi-res, not both —
   ambiguous or missing metadata simply never crosses that threshold, which is the
   spec's "fall back a tier" behavior for free. */
export function trackTier(t){
  const m = t.meta || {};
  if(!m.lossless) return 1;
  if((m.bits || 0) > 16 || (m.rate || 0) > 44100) return 3;
  return 2;
}

function hash32(str){
  let h = 2166136261;
  for(let i=0;i<str.length;i++){ h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
// The album key lives in library/album-key.js, a leaf other modules can
// import without this file's own imports; session tracking, the rare-variant
// unlock and variant selection below all use it.
export { albumKey };
// normalized artist+album+title, independent of the file itself — lets a
// track's play-count stats (and the metal ladder they drive) survive a
// delete + re-import of a different file for the same song (see LIBRARY spec §1)
// The album part is always the plain title key, never a split one: the artist
// is already part of this key, so splitting an album moves no song's count.
export function trackIdentityKey(t){
  return normKey(t.tags.artist) + '|' + normKey(t.tags.album) + '|' + nameKey(t.tags.title);
}
// hash input is the album identity, not the individual track — a real pressing
// is one physical disc per release, not a different one per song, so every
// track on the same body of work lands on the same index into its tier's
// array. Never the file id/path, which changes when a library is reorganized.
function variantHashKey(t){ return albumKey(t); }
// CC6 (docs/34_CARE_AND_CONTROL.md): the file-drawn pressing's own hash
// input — artist+album, not album alone, so two different artists' albums
// that happen to share a title draw independently instead of colliding on
// the same pressing. Album artist when the tag carries one, else the track
// artist (the same fallback library/tags/index.js's own parser already
// applies when it fills tags.albumArtist). Only selectVariant() uses this —
// selectRareVariant()/selectZoetropeVariant() keep variantHashKey() so an
// already-earned rare/zoetrope never changes kind.
export function pressingKey(t){ return normKey(t.tags.albumArtist || t.tags.artist) + '|' + albumBaseKey(t); }

// A pressing is one physical disc: trackTier() reads a single track's own
// bit depth/sample rate, so two sides mastered at different rates (one
// resampled hi-res, one not, say) can read as two different tiers even
// though they're the same release — and since selectVariant() draws from a
// tier-sized pool, that flips which *family* (solid vs. effect) the whole
// album draws from depending on which side happens to be loaded. Every
// caller that resolves "the album's own pressing" (as opposed to a track's
// own playback quality, which stays genuinely per-track — surface noise,
// the metal ladder, library search) needs one fixed track to read tier/
// variant off of, not whichever side is actually on the platter. This is
// the same "first occurrence in S.tracks" convention crate/model.js's
// crateVariantJumpTarget() and history/sessions.js's migrateChartVersion()
// already use for the same reason — named and exported here so every
// other caller (record-art/looks.js, history/achievements.js, the share
// cards) can share it instead of re-deriving it.
export function albumPressingTrack(albumId){
  for(const t of S.tracks){ if(albumKey(t) === albumId) return t; }
  return null;
}

/* ================= CR7: pressings and finishes (docs/13_CRATE.md) =================
   The catalogue: 120 solids in nine families, 250 effects across 21
   techniques, the pressings earned by listening (rares, zoetropes, signs
   and Kongo), plus the one tier-1 pressing, Jet. Three stops are label ring /
   body / rim — kept as a flat `colors` 3-tuple so every existing consumer
   that reads def.colors positionally (shareSwatchGradient, the plain
   radial fallback below) keeps working unchanged; pattern-specific
   fields (inks/veins/tones/drift/rim/etc.) carry whatever each richer
   pattern needs beyond that 3-stop summary. `band` is 'common' |
   'uncommon' | 'scarce' for the solids (60/42/18) and effects (108/100/42).
   `since` is the CHART_VERSION a pressing arrived with, on those added
   from version 8 on: the draw below reads it to leave older records
   where they are. Jet and the rares aren't banded — Jet is the only
   tier-1 pressing, and rares come from the session unlock, not the file.

   PRESSINGS_110 (docs/PRESSINGS_110.md, data/pressings.json): grew effects
   from 32 to 54 across 7 new techniques (tri-split, pinwheel, target, core,
   galaxy, burst, cloud — target/core are both the existing "ring & core"
   family's own sub-patterns, not new families) and rare from 4 to 8. See
   that doc's own "chartVersion: 2" decision, implemented in
   history/sessions.js's restoreSessions(), for the one-time re-draw this
   growth triggers for hi-res albums' already-discovered Collection entries.
   variantBackground() below has real rendering for every one of the seven
   new effect `pattern` keys (PR2) — see that function's own entry. The rare
   pool growing from 4 to 8 (PR3, below) needs no equivalent migration at
   all: unlike a Collection record's stamped solid/effect draw, a rare
   pressing is never cached — selectRareVariant() re-picks fresh from
   RARE_IDS every time looks.js reads it, so a bigger pool is already
   "the next draw," the same mechanism a pool-size change has always used
   here, no special-casing needed. */

const F = (ring, body, rim) => [ring, body, rim];

// PRESSINGS_110 (docs/PRESSINGS_110.md §8, point 1): bumped 1 -> 2 when the
// effects shelf grew 32 -> 54, which moves where `hash % shelfSize` lands
// for some already-discovered hi-res (tier 3) albums. A Collection record
// (history/achievements.js's upsertCollectionEntry) stamps the version it
// was drawn under; history/sessions.js's restoreSessions() re-draws any
// tier-3 record still stamped below this (or never stamped at all, i.e.
// from before this field existed) once on first launch after the upgrade.
// Lossy/lossless draws (Jet, the 40 solids) are untouched by this bump —
// nothing about their own pools changed — so only tier 3 is ever re-drawn.
//
// PRESSING_DRAW (docs/31_PRESSINGS_AND_LOOKS.md, PR A): bumped 2 -> 3
// because frac32()'s fix below moves every draw, not just the tier-3
// shelf — a tier-2 record's band/colour was just as correlated as tier
// 3's, so this version re-draws tier 2 as well (migrateChartVersion()'s
// own `rec.tier === 1` guard, not `rec.tier !== 3`).
//
// CC6 (docs/34_CARE_AND_CONTROL.md): bumped 3 -> 4 for two independent
// reasons that both move every tier-2/tier-3 draw at once: the hash input
// is now pressingKey() (artist+album) instead of the album title alone,
// and the odds themselves changed (tier-3 mix 70/25/5 -> 55/40/5 effect/
// solid/Jet, pickBand() 60/30/10 -> 50/35/15). Same `rec.tier === 1` guard
// as before — lossy stays Jet-only regardless of key or odds, so it's
// still the one tier this redraw skips.
//
// CO3 (docs/37_COLOUR.md): bumped 4 -> 5 — tier-2 odds move from 85/15
// solid/Jet to 75/10/15 solid/effect/Jet. Only the 0.15-0.25 slice of
// mixFrac moves from solid to effect; the solid draw above 0.25 keeps its
// own salt, so which solid a tier-2 record would have drawn is unchanged
// for every key that stays a solid. Same `rec.tier === 1` guard as always.
//
// PX3 (docs/48_PRESSINGS_REDESIGN.md, decision 12): bumped 5 -> 6 — four
// new marbles join the effects shelf (two uncommon, two scarce), and a
// pressing is picked by its place in its band's list, so some uncommon
// and scarce effect records move to a different pressing. Lossy and solid
// records don't change. migrateChartVersion() re-draws once at launch and
// moves the found log with it, as before.
//
// PS1 (docs/59_PRESSINGS_250.md): bumped 6 -> 7 — the effects shelf grows
// 58 -> 142, tier 2 and tier 3 get new mixes, and a band's share now
// follows its size (BAND_WEIGHT below), so lossless and hi-res records
// re-draw once. Lossy records are still always Jet.
//
// PC1 (docs/76_PRESSINGS_388.md): bumped 7 -> 8 — 80 new solids and 58 new
// effects. The draw first asks whether an album moves to the new
// pressings at all (drawFromShelf() below); one that doesn't keeps the
// pressing version 7 gave it, so only the records that move change.
//
// DP1 (docs/84_DYED_AND_POURED.md): bumped 8 -> 9 — 50 more effects, 25
// pours and 25 tie dyes, on the same terms: a record only changes if its
// album moves to one of them. Solids are as version 8 left them.
export const CHART_VERSION = 9;

export const VARIANT_DEFS = {
  // ---- tier 1: the one lossy pressing ----
  jet: {
    family: 'jet', finish: 'opaque', band: null, pattern: 'solid',
    colors: F('#2B2622', '#1A1716', '#0C0B0A'),
    name: 'Jet', sub: null,
    note: 'Plain and warm-black, how most lossy files press.',
  },

  // ---- tier 2: 120 solids, nine families. The 80 marked since:8 came with
  // PC1 (docs/76_PRESSINGS_388.md), after their family's older ones. ----
  oxblood:     {family:'reds', finish:'opaque', band:'common', pattern:'solid', colors:F('#8A2E2A','#6B1F1C','#3E1210'), name:'Oxblood', sub:null, note:'A deep, dried-blood red — the common red of the shelf.'},
  madder:      {family:'reds', finish:'opaque', band:'common', pattern:'solid', colors:F('#B5433A','#9A3328','#5C1A14'), name:'Madder', sub:null, note:'Warmer and brighter than Oxblood, named for the root it comes from.'},
  vermilion:   {family:'reds', finish:'opaque', band:'common', pattern:'solid', colors:F('#D94A32','#C4302B','#6E1712'), name:'Vermilion', sub:null, note:'A hot, orange-leaning red that reads loud on the shelf.'},
  terracotta:  {family:'reds', finish:'opaque', band:'uncommon', pattern:'solid', colors:F('#D3694A','#C05131','#7E3119'), name:'Terracotta', sub:null, note:'Fired-clay orange-red, a little less common than its red cousins.'},
  carmine: {family:'reds', finish:'opaque', band:'uncommon', since:8, pattern:'solid', colors:F('#A42145','#8D0034','#58031E'), name:'Carmine', sub:null, note:'A cool, deep red, the kind once made from cochineal.'},
  garnet: {family:'reds', finish:'opaque', band:'common', since:8, pattern:'solid', colors:F('#5C1522','#470113','#310409'), name:'Garnet', sub:null, note:'A dark wine red, like the stone.'},
  raspberry: {family:'reds', finish:'translucent', band:'scarce', since:8, pattern:'solid', colors:F('#AD2E48','#CE455D','#711B2C'), name:'Raspberry', sub:null, note:'A bright berry red with the light coming through it.'},
  brick: {family:'reds', finish:'opaque', band:'common', since:8, pattern:'solid', colors:F('#BA756F','#A4625D','#603633'), name:'Brick', sub:null, note:'A worn, chalky red, like an old wall in the sun.'},
  tangerine: {family:'reds', finish:'opaque', band:'uncommon', since:8, pattern:'solid', colors:F('#FF8C53','#F87841','#8F3F1C'), name:'Tangerine', sub:null, note:'A bright orange with the red still in it.'},
  salmon: {family:'reds', finish:'opaque', band:'uncommon', since:8, pattern:'solid', colors:F('#FFB0A8','#FD9C94','#90534E'), name:'Salmon', sub:null, note:'A soft red gone most of the way to pink.'},
  rosewood: {family:'reds', finish:'opaque', band:'common', since:8, pattern:'solid', colors:F('#71474B','#5D363A','#392023'), name:'Rosewood', sub:null, note:'A brown-red, dark and close-grained.'},
  coral:       {family:'pinks', finish:'opaque', band:'common', pattern:'solid', colors:F('#E8806A','#D4674F','#8A3A2A'), name:'Coral', sub:null, note:'A warm, living pink-orange — the common pink of the shelf.'},
  rose:        {family:'pinks', finish:'translucent', band:'uncommon', pattern:'solid', colors:F('#C45C7A','#D97A96','#7A2E48'), name:'Rose', sub:null, note:'A see-through pink with real depth — the light moves through it.'},
  blush:       {family:'pinks', finish:'opaque', band:'common', pattern:'solid', colors:F('#F0D0C8','#E3B8AE','#B48A80'), name:'Blush', sub:null, note:'A pale, dusty pink, a little warm.'},
  fuchsia:     {family:'pinks', finish:'opaque', band:'scarce', pattern:'solid', colors:F('#B03A78','#9A2B66','#5E1A3E'), name:'Fuchsia', sub:null, note:'A bright, hot pink — one of the rarer solids to turn up.'},
  carnation: {family:'pinks', finish:'opaque', band:'common', since:8, pattern:'solid', colors:F('#FFD0E0','#FFBBCB','#8F646E'), name:'Carnation', sub:null, note:'A clean, sweet pink, paler than Rose.'},
  peony: {family:'pinks', finish:'opaque', band:'uncommon', since:8, pattern:'solid', colors:F('#FF5BA7','#EE4593','#8C1F53'), name:'Peony', sub:null, note:'A full, showy pink.'},
  magenta: {family:'pinks', finish:'translucent', band:'scarce', since:8, pattern:'solid', colors:F('#A93B9F','#C851BC','#6B2165'), name:'Magenta', sub:null, note:'A vivid purple-pink, see-through to the label.'},
  orchid: {family:'pinks', finish:'translucent', band:'scarce', since:8, pattern:'solid', colors:F('#DE62C2','#FF79E0','#853273'), name:'Orchid', sub:null, note:'A light, bright purple-pink.'},
  cyclamen: {family:'pinks', finish:'opaque', band:'uncommon', since:8, pattern:'solid', colors:F('#D05C98','#B94884','#6E264C'), name:'Cyclamen', sub:null, note:'A muted pink with some purple in it.'},
  ashesofrose: {family:'pinks', finish:'opaque', band:'common', since:8, pattern:'solid', colors:F('#BF9DAA','#AA8996','#604C54'), name:'Ashes of rose', sub:null, note:'A pink with the brightness taken out.'},
  heather: {family:'pinks', finish:'opaque', band:'common', since:8, pattern:'solid', colors:F('#9A8391','#86707D','#4D3F47'), name:'Heather', sub:null, note:'A dusty pink-purple, like a hillside in September.'},
  shell: {family:'pinks', finish:'opaque', band:'common', since:8, pattern:'solid', colors:F('#FFF0EA','#FFE3DD','#8B7A76'), name:'Shell', sub:null, note:'The inside of a seashell, barely pink.'},
  flamingo: {family:'pinks', finish:'opaque', band:'uncommon', since:8, pattern:'solid', colors:F('#FF7D80','#FF696D','#943539'), name:'Flamingo', sub:null, note:"A warm pink that doesn't hide."},
  ochre:       {family:'earths', finish:'opaque', band:'common', pattern:'solid', colors:F('#B8862E','#9A6E22','#5E4212'), name:'Ochre', sub:null, note:'An earthy gold-brown, more earth than yellow.'},
  sienna:      {family:'earths', finish:'opaque', band:'common', pattern:'solid', colors:F('#A0522D','#8B4426','#4F2412'), name:'Sienna', sub:null, note:'Burnt-orange brown, named for the earth pigment of the same name.'},
  caramel:     {family:'earths', finish:'translucent', band:'scarce', pattern:'solid', colors:F('#B07A45','#C99458','#6B4522'), name:'Caramel', sub:null, note:'A honeyed, see-through brown — one of the harder solids to find.'},
  umber:       {family:'earths', finish:'translucent', band:'uncommon', pattern:'solid', colors:F('#6B4A2E','#8A6238','#3E2A18'), name:'Umber', sub:'Root beer', note:'A warm, translucent brown collectors call Root beer.'},
  sepia:       {family:'earths', finish:'opaque', band:'common', pattern:'solid', colors:F('#6A4F3A','#4E3728','#2A1D14'), name:'Sepia', sub:null, note:'Old-photograph brown, flat and even.'},
  puce:        {family:'earths', finish:'opaque', band:'common', pattern:'solid', colors:F('#9C6E72','#7E555A','#4F3337'), name:'Puce', sub:null, note:'A dusty brown-pink that sits between the earths and the pinks.'},
  peach: {family:'earths', finish:'opaque', band:'common', since:8, pattern:'solid', colors:F('#FFE2BA','#FFCDA6','#8D6E56'), name:'Peach', sub:null, note:'A soft orange, close to skin and stone fruit.'},
  persimmon: {family:'earths', finish:'opaque', band:'uncommon', since:8, pattern:'solid', colors:F('#FFB98C','#FFA479','#90583D'), name:'Persimmon', sub:null, note:'A ripe orange, softer than Tangerine.'},
  copper: {family:'earths', finish:'translucent', band:'scarce', since:8, pattern:'solid', colors:F('#B65C00','#D67217','#713500'), name:'Copper', sub:null, note:'The orange-brown of a new pipe.'},
  rust: {family:'earths', finish:'opaque', band:'uncommon', since:8, pattern:'solid', colors:F('#A25C15','#8B4A00','#542A00'), name:'Rust', sub:null, note:"What copper's neighbour, iron, turns into."},
  chestnut: {family:'earths', finish:'opaque', band:'uncommon', since:8, pattern:'solid', colors:F('#784317','#633206','#3E1E00'), name:'Chestnut', sub:null, note:'A glossy, dark orange-brown.'},
  clay: {family:'earths', finish:'opaque', band:'common', since:8, pattern:'solid', colors:F('#DD9F90','#C68B7D','#714C43'), name:'Clay', sub:null, note:'Unfired pink-brown, straight off the wheel.'},
  fawn: {family:'earths', finish:'opaque', band:'common', since:8, pattern:'solid', colors:F('#C8AF9F','#B39B8B','#64554B'), name:'Fawn', sub:null, note:'A pale, quiet brown.'},
  camel: {family:'earths', finish:'opaque', band:'common', since:8, pattern:'solid', colors:F('#C48364','#AE7052','#653E2B'), name:'Camel', sub:null, note:'A plain tan, like a good coat.'},
  taupe: {family:'earths', finish:'opaque', band:'common', since:8, pattern:'solid', colors:F('#AC9087','#977C74','#564540'), name:'Taupe', sub:null, note:'Half brown, half grey.'},
  cocoa: {family:'earths', finish:'opaque', band:'common', since:8, pattern:'solid', colors:F('#79655E','#66534C','#3C302C'), name:'Cocoa', sub:null, note:'A soft, powdery brown.'},
  bracken: {family:'earths', finish:'opaque', band:'uncommon', since:8, pattern:'solid', colors:F('#6E5C14','#5A4A00','#372C00'), name:'Bracken', sub:null, note:'The gold-brown of ferns in winter.'},
  flax: {family:'earths', finish:'opaque', band:'uncommon', since:8, pattern:'solid', colors:F('#FAE091','#E3CB7E','#7D6E3E'), name:'Flax', sub:null, note:'A pale straw gold.'},
  khaki: {family:'earths', finish:'opaque', band:'uncommon', since:8, pattern:'solid', colors:F('#AE9B4E','#99873C','#574C1C'), name:'Khaki', sub:null, note:'A dry, dusty yellow-brown.'},
  walnut: {family:'earths', finish:'opaque', band:'common', since:8, pattern:'solid', colors:F('#766F57','#635C45','#3A3527'), name:'Walnut', sub:null, note:'A grey-brown, like the shell and not the wood.'},
  biscuit: {family:'earths', finish:'opaque', band:'common', since:8, pattern:'solid', colors:F('#C7BC8E','#B2A77B','#635C40'), name:'Biscuit', sub:null, note:'A baked, sandy beige.'},
  isabelline:  {family:'whites', finish:'opaque', band:'common', pattern:'solid', colors:F('#EDE3CF','#DCCDB0','#B8A684'), name:'Isabelline', sub:null, note:'A warm off-white, the most common of the whites.'},
  bone:        {family:'whites', finish:'translucent', band:'uncommon', pattern:'solid', colors:F('#F1EDE3','#DED7C7','#A9A69B'), name:'Bone', sub:null, note:'A pale, see-through white with a cool edge at the rim.'},
  chalk:       {family:'whites', finish:'opaque', band:'common', pattern:'solid', colors:F('#F4F1EA','#E6E2DA','#B9B5AC'), name:'Chalk', sub:null, note:'The flattest, chalkiest white on the shelf.'},
  celadon:     {family:'whites', finish:'opaque', band:'uncommon', pattern:'solid', colors:F('#9FB8A4','#86A28C','#5D7564'), name:'Celadon', sub:null, note:'A pale glaze-green, named for the old Chinese pottery colour.'},
  sulphur: {family:'whites', finish:'opaque', band:'common', since:8, pattern:'solid', colors:F('#FCF9C1','#FFFCC4','#898865'), name:'Sulphur', sub:null, note:'A pale yellow, close to the Sulphur the Effects use as an ink.'},
  pearl: {family:'whites', finish:'translucent', band:'uncommon', since:8, pattern:'solid', colors:F('#E2C7E2','#FFE1FF','#7B697C'), name:'Pearl', sub:null, note:'A white that leans pink when it turns.'},
  mushroom: {family:'whites', finish:'opaque', band:'common', since:8, pattern:'solid', colors:F('#C9BCC1','#B4A7AC','#645C5F'), name:'Mushroom', sub:null, note:'A soft pale grey with a little pink in it.'},
  lichen: {family:'whites', finish:'opaque', band:'common', since:8, pattern:'solid', colors:F('#C3CFB4','#AEBAA0','#5F6656'), name:'Lichen', sub:null, note:'A grey-white with a little green in it.'},
  frost: {family:'whites', finish:'translucent', band:'uncommon', since:8, pattern:'solid', colors:F('#B2B5D0','#CCCFED','#616375'), name:'Frost', sub:null, note:'A cold white with some violet in it.'},
  olive:       {family:'greens', finish:'opaque', band:'common', pattern:'solid', colors:F('#6E7A3A','#4A5527','#2B3115'), name:'Olive', sub:null, note:'A dusty green-brown, the common green of the shelf.'},
  pine:        {family:'greens', finish:'opaque', band:'uncommon', pattern:'solid', colors:F('#1E4D3A','#2A6A4F','#102A20'), name:'Pine', sub:null, note:'A deep, cool evergreen.'},
  verdigris:   {family:'greens', finish:'translucent', band:'uncommon', pattern:'solid', colors:F('#3F8C7E','#5BAA99','#2A5E54'), name:'Verdigris', sub:'Sea glass', note:'The green that grows on copper — collectors call it Sea glass.'},
  viridian:    {family:'greens', finish:'translucent', band:'uncommon', pattern:'solid', colors:F('#1F6B5A','#2E8A74','#133F35'), name:'Viridian', sub:null, note:'A bright, see-through blue-green.'},
  emerald:     {family:'greens', finish:'translucent', band:'scarce', pattern:'solid', colors:F('#2E8B57','#3FA873','#1B5A38'), name:'Emerald', sub:null, note:'A rich, see-through jewel green — one of the rarer solids.'},
  reseda: {family:'greens', finish:'opaque', band:'common', since:8, pattern:'solid', colors:F('#898852','#757540','#434321'), name:'Reseda', sub:null, note:'A grey-green named for the flower.'},
  pear: {family:'greens', finish:'opaque', band:'uncommon', since:8, pattern:'solid', colors:F('#C1C554','#ABB041','#5E611A'), name:'Pear', sub:null, note:'A ripe yellow-green.'},
  cypress: {family:'greens', finish:'opaque', band:'common', since:8, pattern:'solid', colors:F('#4B4529','#393419','#24200E'), name:'Cypress', sub:null, note:'A green so dark it could pass for brown.'},
  sap: {family:'greens', finish:'translucent', band:'scarce', since:8, pattern:'solid', colors:F('#4B6700','#628000','#2F4200'), name:'Sap', sub:null, note:'A clear leaf green with the sun behind it.'},
  apple: {family:'greens', finish:'opaque', band:'uncommon', since:8, pattern:'solid', colors:F('#76C247','#62AD34','#316113'), name:'Apple', sub:null, note:'A crisp, plain green.'},
  absinthe: {family:'greens', finish:'translucent', band:'scarce', since:8, pattern:'solid', colors:F('#91DD73','#A8F987','#467933'), name:'Absinthe', sub:null, note:'A pale, see-through green with a kick.'},
  pistachio: {family:'greens', finish:'opaque', band:'common', since:8, pattern:'solid', colors:F('#D8E7A6','#C3D192','#69724B'), name:'Pistachio', sub:null, note:'A soft, nutty pale green.'},
  fern: {family:'greens', finish:'opaque', band:'common', since:8, pattern:'solid', colors:F('#84A871','#71945F','#3D5332'), name:'Fern', sub:null, note:'A mid green, a little faded.'},
  bottle: {family:'greens', finish:'opaque', band:'uncommon', since:8, pattern:'solid', colors:F('#256F26','#0C5C14','#063708'), name:'Bottle', sub:null, note:'Old wine-bottle green.'},
  juniper: {family:'greens', finish:'opaque', band:'common', since:8, pattern:'solid', colors:F('#245026','#123E16','#0C270B'), name:'Juniper', sub:null, note:'A dark green with no blue in it.'},
  loden: {family:'greens', finish:'opaque', band:'common', since:8, pattern:'solid', colors:F('#566256','#445044','#282F28'), name:'Loden', sub:null, note:'The grey-green of a wool coat.'},
  clover: {family:'greens', finish:'opaque', band:'uncommon', since:8, pattern:'solid', colors:F('#429040','#2E7C2F','#154817'), name:'Clover', sub:null, note:'A plain, even field green.'},
  spearmint: {family:'greens', finish:'translucent', band:'scarce', since:8, pattern:'solid', colors:F('#3CBF72','#51DB87','#0A6C39'), name:'Spearmint', sub:null, note:'A bright, cool green.'},
  nile: {family:'greens', finish:'opaque', band:'common', since:8, pattern:'solid', colors:F('#C4FFDE','#BFFFD9','#628B73'), name:'Nile', sub:null, note:'A pale mint green, close to the Nile the Effects use as an ink.'},
  spruce: {family:'greens', finish:'opaque', band:'common', since:8, pattern:'solid', colors:F('#71867D','#5E736A','#34423C'), name:'Spruce', sub:null, note:'A grey blue-green.'},
  hemlock: {family:'greens', finish:'opaque', band:'common', since:8, pattern:'solid', colors:F('#2B4C43','#1A3A32','#10241F'), name:'Hemlock', sub:null, note:'Nearly black, with green underneath.'},
  jade: {family:'greens', finish:'translucent', band:'scarce', since:8, pattern:'solid', colors:F('#00B190','#00CDA8','#006550'), name:'Jade', sub:null, note:'A clear, polished green.'},
  teal:        {family:'teals', finish:'opaque', band:'common', pattern:'solid', colors:F('#1F6F73','#28868B','#123F42'), name:'Teal', sub:null, note:'An even blue-green, the common teal of the shelf.'},
  turquoise:   {family:'teals', finish:'translucent', band:'uncommon', pattern:'solid', colors:F('#2F9BA8','#49B8C4','#1E6670'), name:'Turquoise', sub:null, note:'A brighter, see-through blue-green.'},
  aquamarine:  {family:'teals', finish:'translucent', band:'scarce', pattern:'solid', colors:F('#8FD3CF','#A9E0DC','#5E9D99'), name:'Aquamarine', sub:null, note:'A pale sea-glass blue — one of the rarer solids to find.'},
  petrol:      {family:'teals', finish:'opaque', band:'common', pattern:'solid', colors:F('#204A52','#2C5E68','#13303A'), name:'Petrol', sub:null, note:'A dark, inky blue-green.'},
  seafoam: {family:'teals', finish:'translucent', band:'uncommon', since:8, pattern:'solid', colors:F('#40E2CD','#55FFE8','#007C6E'), name:'Seafoam', sub:null, note:'The lightest, brightest teal.'},
  lagoon: {family:'teals', finish:'translucent', band:'uncommon', since:8, pattern:'solid', colors:F('#00D1E1','#17EDFF','#00737F'), name:'Lagoon', sub:null, note:'Shallow water over white sand.'},
  abyss: {family:'teals', finish:'opaque', band:'common', since:8, pattern:'solid', colors:F('#1C4E5C','#043C4A','#05252E'), name:'Abyss', sub:null, note:'The blue-green where the light stops.'},
  eucalyptus: {family:'teals', finish:'opaque', band:'common', since:8, pattern:'solid', colors:F('#BECCD1','#A9B7BC','#5C6568'), name:'Eucalyptus', sub:null, note:'A silvery blue-grey, like the underside of the leaf.'},
  slate: {family:'teals', finish:'opaque', band:'common', since:8, pattern:'solid', colors:F('#89A19F','#768D8B','#414F4E'), name:'Slate', sub:null, note:'A wet, blue-grey stone.'},
  peacock: {family:'teals', finish:'translucent', band:'uncommon', since:8, pattern:'solid', colors:F('#0084AC','#009EC9','#004F6A'), name:'Peacock', sub:null, note:'A strong, clean blue-green.'},
  prussian:    {family:'blues', finish:'translucent', band:'common', pattern:'solid', colors:F('#1F3F66','#2B5586','#122540'), name:'Prussian', sub:null, note:'A deep, see-through blue named for the old pigment.'},
  cobalt:      {family:'blues', finish:'translucent', band:'scarce', pattern:'solid', colors:F('#2A4FA0','#3660BE','#172B5C'), name:'Cobalt', sub:null, note:'A bright, see-through blue — one of the rarer solids.'},
  woad:        {family:'blues', finish:'opaque', band:'common', pattern:'solid', colors:F('#2B4A7A','#3B6192','#1A2E4A'), name:'Woad', sub:null, note:'A muted, dusty blue, named for the old dye plant.'},
  ultramarine: {family:'blues', finish:'opaque', band:'common', pattern:'solid', colors:F('#1E3A8A','#2949A6','#101F4A'), name:'Ultramarine', sub:null, note:'A rich, saturated blue.'},
  indigo:      {family:'blues', finish:'opaque', band:'common', pattern:'solid', colors:F('#2C2F5E','#3B4080','#1A1C3A'), name:'Indigo', sub:null, note:'A dark blue-violet, close to black at the rim.'},
  powderblue:  {family:'blues', finish:'opaque', band:'uncommon', pattern:'solid', colors:F('#CFE4F2','#B9D9EB','#8FB0C4'), name:'Powder blue', sub:null, note:'A pale, chalky blue.'},
  kingfisher: {family:'blues', finish:'opaque', band:'common', since:8, pattern:'solid', colors:F('#277CA1','#00698C','#003D53'), name:'Kingfisher', sub:null, note:'A deep blue with a flash of green.'},
  cerulean: {family:'blues', finish:'translucent', band:'uncommon', since:8, pattern:'solid', colors:F('#20ACE0','#3DC7FF','#006284'), name:'Cerulean', sub:null, note:'Clear midday sky.'},
  azurite: {family:'blues', finish:'opaque', band:'uncommon', since:8, pattern:'solid', colors:F('#349BF1','#0087DA','#004C81'), name:'Azurite', sub:null, note:'The bright blue mineral found beside malachite.'},
  smalt: {family:'blues', finish:'opaque', band:'common', since:8, pattern:'solid', colors:F('#8393A2','#707F8E','#3E4851'), name:'Smalt', sub:null, note:'A soft blue, once ground from glass.'},
  mist: {family:'blues', finish:'opaque', band:'common', since:8, pattern:'solid', colors:F('#93B2C5','#7F9DB0','#445763'), name:'Mist', sub:null, note:'A pale, grey-leaning blue.'},
  cornflower: {family:'blues', finish:'opaque', band:'uncommon', since:8, pattern:'solid', colors:F('#83C9FF','#6DB4FF','#346392'), name:'Cornflower', sub:null, note:'A light, even blue.'},
  periwinkle: {family:'blues', finish:'opaque', band:'uncommon', since:8, pattern:'solid', colors:F('#BED1FF','#A9BCFF','#5A6791'), name:'Periwinkle', sub:null, note:'A pale blue leaning to purple.'},
  larkspur: {family:'blues', finish:'translucent', band:'scarce', since:8, pattern:'solid', colors:F('#4670DD','#6088FF','#24438B'), name:'Larkspur', sub:null, note:'A clear violet-blue.'},
  heliotrope:  {family:'purples', finish:'opaque', band:'uncommon', pattern:'solid', colors:F('#8A63A8','#6C4A8A','#44305A'), name:'Heliotrope', sub:null, note:'A soft purple named for the flower that turns toward the sun.'},
  tyrian:      {family:'purples', finish:'opaque', band:'scarce', pattern:'solid', colors:F('#6E2448','#5B1A3C','#3A0F26'), name:'Tyrian', sub:null, note:'A deep purple-red once reserved for royalty — one of the rarer solids.'},
  mauve:       {family:'purples', finish:'opaque', band:'uncommon', pattern:'solid', colors:F('#9B6B9E','#7E5280','#4E3250'), name:'Mauve', sub:null, note:'A soft, dusty purple.'},
  grape:       {family:'purples', finish:'opaque', band:'uncommon', pattern:'solid', colors:F('#6D4198','#582C83','#361A52'), name:'Grape', sub:null, note:'A deep, saturated purple.'},
  iris: {family:'purples', finish:'translucent', band:'scarce', since:8, pattern:'solid', colors:F('#6557C0','#7F6DE0','#3E347B'), name:'Iris', sub:null, note:'A clear blue-purple.'},
  wisteria: {family:'purples', finish:'translucent', band:'scarce', since:8, pattern:'solid', colors:F('#A362D1','#C079F1','#623781'), name:'Wisteria', sub:null, note:'A bright, hanging-flower purple.'},
  lilac: {family:'purples', finish:'translucent', band:'uncommon', since:8, pattern:'solid', colors:F('#AA92DC','#C5ABFB','#605181'), name:'Lilac', sub:null, note:'A light, see-through purple.'},
  aubergine: {family:'purples', finish:'opaque', band:'common', since:8, pattern:'solid', colors:F('#4E3F5A','#3C2E48','#261C2D'), name:'Aubergine', sub:null, note:'A purple close to black.'},
  foxglove: {family:'purples', finish:'opaque', band:'common', since:8, pattern:'solid', colors:F('#D8A8D5','#C294BF','#6D516C'), name:'Foxglove', sub:null, note:'A dusty pink-purple.'},
  damson: {family:'purples', finish:'opaque', band:'common', since:8, pattern:'solid', colors:F('#AD88B7','#9875A2','#57415D'), name:'Damson', sub:null, note:'A plum with the bloom still on it.'},
  byzantium: {family:'purples', finish:'opaque', band:'uncommon', since:8, pattern:'solid', colors:F('#721B6D','#5D005A','#3C0439'), name:'Byzantium', sub:null, note:'A rich, dark magenta-purple.'},
  aster: {family:'purples', finish:'translucent', band:'scarce', since:8, pattern:'solid', colors:F('#831783','#A130A0','#591159'), name:'Aster', sub:null, note:'A strong, clear purple.'},
  sweetpea: {family:'purples', finish:'opaque', band:'uncommon', since:8, pattern:'solid', colors:F('#FFD1FF','#FEBCFB','#8D648C'), name:'Sweet pea', sub:null, note:'The palest purple on the shelf.'},
  smoke:       {family:'greys', finish:'translucent', band:'uncommon', pattern:'solid', colors:F('#A9A7A4','#6E6C69','#2E2D2C'), name:'Smoke', sub:null, note:'A pale, see-through grey.'},
  paynesgrey:  {family:'greys', finish:'opaque', band:'common', pattern:'solid', colors:F('#4A5565','#3C4654','#232A33'), name:"Payne's grey", sub:null, note:'A cool, blue-leaning grey.'},
  graphite:    {family:'greys', finish:'opaque', band:'common', pattern:'solid', colors:F('#55585C','#3F4245','#222426'), name:'Graphite', sub:null, note:'A flat, even grey, the plainest of the family.'},
  dove: {family:'greys', finish:'opaque', band:'common', since:8, pattern:'solid', colors:F('#A3A0B0','#8F8C9B','#504E57'), name:'Dove', sub:null, note:'A cool, soft grey.'},
  pewter: {family:'greys', finish:'opaque', band:'common', since:8, pattern:'solid', colors:F('#9EA084','#8A8C71','#4D4E3D'), name:'Pewter', sub:null, note:'A grey with some green in it.'},
  steel: {family:'greys', finish:'opaque', band:'common', since:8, pattern:'solid', colors:F('#8A89AF','#76769A','#424259'), name:'Steel', sub:null, note:'A blue-grey that leans violet.'},
  iron: {family:'greys', finish:'opaque', band:'common', since:8, pattern:'solid', colors:F('#6B6377','#585164','#342F3B'), name:'Iron', sub:null, note:'A dark grey, faintly purple.'},

  // ---- tier 3: 58 effects across 11 techniques (PRESSINGS_110; PX3 added four marbles) ----
  'woad-madder':       {family:'effects', finish:'opaque', band:'common', pattern:'swirl', inks:['#2B4A7A','#B5433A'], rim:'#1A1A22', colors:F('#2B4A7A','#B5433A','#1A1A22'), name:'Woad & Madder', sub:null, note:'Two streaks of dusty blue and warm red, feathered through each other.'},
  'minium-vermilion':  {family:'effects', finish:'opaque', band:'uncommon', pattern:'swirl', inks:['#E0552A','#C4302B'], rim:'#5C1512', colors:F('#E0552A','#C4302B','#5C1512'), name:'Minium & Vermilion', sub:null, note:'Two close reds, swirled so they barely separate.'},
  'prussian-bone':     {family:'effects', finish:'opaque', band:'common', pattern:'swirl', inks:['#2B5586','#F5F5B8'], rim:'#122540', colors:F('#2B5586','#F5F5B8','#122540'), name:'Prussian & Sulphur', sub:null, note:'Deep blue streaked through a pale sulphur yellow.'},
  'viridian-ochre':    {family:'effects', finish:'opaque', band:'uncommon', pattern:'swirl', inks:['#2E8A74','#9A6E22'], rim:'#133F35', colors:F('#2E8A74','#9A6E22','#133F35'), name:'Viridian & Ochre', sub:null, note:'Blue-green swirled against earthy gold.'},
  'oxblood-split':     {family:'effects', finish:'opaque', band:'common', pattern:'split', inks:['#6B1F1C','#EBD999'], rim:'color-mix(in srgb,#6B1F1C 60%,black 40%)', colors:F('#6B1F1C','#EBD999','#3E1210'), name:'Oxblood & Ivory Buff', sub:null, note:'Deep red frayed into a pale ivory buff.'},
  'tyrian-split':      {family:'effects', finish:'opaque', band:'uncommon', pattern:'split', inks:['#5B1A3C','#FFCFC4'], rim:'color-mix(in srgb,#5B1A3C 60%,black 40%)', colors:F('#5B1A3C','#FFCFC4','#3A0F26'), name:'Tyrian & Shell', sub:null, note:'A seam of royal purple against a pale seashell pink.'},
  'jet-bone':          {family:'effects', finish:'opaque', band:'common', pattern:'split', inks:['#1A1716','#DED7C7'], rim:'#0C0B0A', colors:F('#1A1716','#DED7C7','#0C0B0A'), name:'Jet & Bone', sub:null, note:'Half black, half pale bone, run together along the press.'},
  lapis:               {family:'effects', finish:'opaque', band:'scarce', pattern:'marble', swirl:'vein', body:'#1E3A8A', veins:'#E9E4D6', flecks:'#C9A24A', rim:'#101F4A', colors:F('#1E3A8A','#E9E4D6','#101F4A'), name:'Lapis', sub:null, note:'Deep blue marbled with pale veins and small gold flecks.'},
  malachite:           {family:'effects', finish:'opaque', band:'scarce', pattern:'marble', swirl:'vein', body:'#2E8A74', veins:'#133F35', rim:'#0E2E27', colors:F('#2E8A74','#133F35','#0E2E27'), name:'Malachite', sub:null, note:'Banded green marble, like the stone it is named for.'},
  serpentine:          {family:'effects', finish:'opaque', band:'uncommon', pattern:'marble', swirl:'cloud', body:'#4A5527','veins':'#9FB8A4', rim:'#2B3115', colors:F('#4A5527','#9FB8A4','#2B3115'), name:'Serpentine', sub:null, note:'Mottled olive-green marble.'},
  'mauve-measles':     {family:'effects', finish:'opaque', band:'common', pattern:'splatter', base:'#DCCDB0', ink:'#9B6B9E', rim:'#B8A684', colors:F('#DCCDB0','#9B6B9E','#B8A684'), name:'Mauve Measles', sub:null, note:'Purple streaks fanning out across a pale field.'},
  soot:                {family:'effects', finish:'opaque', band:'common', pattern:'splatter', base:'#E6E2DA', ink:'#1A1716', rim:'#B9B5AC', colors:F('#E6E2DA','#1A1716','#B9B5AC'), name:'Soot', sub:null, note:'Black streaks fanning out across chalk.'},
  'verdigris-jet':      {family:'effects', finish:'opaque', band:'common', pattern:'splatter', base:'#1A1716', ink:'#5BAA99', rim:'#0C0B0A', colors:F('#1A1716','#5BAA99','#0C0B0A'), name:'Verdigris on Jet', sub:null, note:'Sea-glass green streaks fanning out across jet.'},
  'paynes-smoke':      {family:'effects', finish:'translucent', band:'common', pattern:'smoke', tones:['#2E333D','#5A6372','#1E2229'], drift:'#8A93A0', rim:'#1E2229', colors:F('#2E333D','#5A6372','#1E2229'), name:"Payne's Smoke", sub:null, note:'A cool grey haze, always slowly drifting.'},
  'tobacco-smoke':     {family:'effects', finish:'translucent', band:'uncommon', pattern:'smoke', tones:['#4E3728','#8A6238','#2A1D14'], drift:'#B8862E', rim:'#2A1D14', colors:F('#4E3728','#8A6238','#2A1D14'), name:'Tobacco Smoke', sub:null, note:'A warm brown haze, like smoke in a lit room.'},
  'heliotrope-ring':   {family:'effects', finish:'opaque', band:'uncommon', pattern:'ring', inner:'#6C4A8A', outer:'#9A6E22', rim:'#5E4212', colors:F('#6C4A8A','#9A6E22','#5E4212'), name:'Heliotrope ring', sub:null, note:'A purple ring set inside earthy gold.'},
  'teal-coral':        {family:'effects', finish:'opaque', band:'common', pattern:'swirl', inks:['#28868B','#D4674F'], rim:'#123F42', colors:F('#28868B','#D4674F','#123F42'), name:'Teal & Coral', sub:null, note:'Blue-green streaked through warm coral.'},
  'grape-chalk':       {family:'effects', finish:'opaque', band:'common', pattern:'swirl', inks:['#582C83','#BFFFE6'], rim:'#361A52', colors:F('#582C83','#BFFFE6','#361A52'), name:'Grape & Nile', sub:null, note:'Deep purple swirled through a pale sea-green.'},
  'olive-terracotta':  {family:'effects', finish:'opaque', band:'common', pattern:'swirl', inks:['#4A5527','#C05131'], rim:'#2B3115', colors:F('#4A5527','#C05131','#2B3115'), name:'Olive & Terracotta', sub:null, note:'Dusty green streaked through fired clay.'},
  'ultramarine-verdigris':{family:'effects', finish:'opaque', band:'common', pattern:'swirl', inks:['#2949A6','#5BAA99'], rim:'#101F4A', colors:F('#2949A6','#5BAA99','#101F4A'), name:'Ultramarine & Verdigris', sub:null, note:'Rich blue swirled with sea-glass green.'},
  'pine-split':        {family:'effects', finish:'opaque', band:'common', pattern:'split', inks:['#2A6A4F','#EBD999'], rim:'color-mix(in srgb,#2A6A4F 60%,black 40%)', colors:F('#2A6A4F','#EBD999','#102A20'), name:'Pine & Ivory Buff', sub:null, note:'A seam of deep evergreen against a pale ivory buff.'},
  'rose-split':        {family:'effects', finish:'opaque', band:'common', pattern:'split', inks:['#D97A96','#B5D1CC'], rim:'color-mix(in srgb,#D97A96 60%,black 40%)', colors:F('#D97A96','#B5D1CC','#7A2E48'), name:'Rose & Neutral Grey', sub:null, note:'A seam of soft pink against a pale neutral grey.'},
  'prussian-ochre':    {family:'effects', finish:'opaque', band:'common', pattern:'split', inks:['#2B5586','#9A6E22'], rim:'color-mix(in srgb,#2B5586 60%,black 40%)', colors:F('#2B5586','#9A6E22','#122540'), name:'Prussian & Ochre', sub:null, note:'A seam of deep blue against earthy gold.'},
  rhodonite:           {family:'effects', finish:'opaque', band:'scarce', pattern:'marble', swirl:'vein', body:'#D97A96', veins:'#3C4654', rim:'#7A2E48', colors:F('#D97A96','#3C4654','#7A2E48'), name:'Rhodonite', sub:null, note:'Pink marble veined with cool grey, named for the stone.'},
  jasper:              {family:'effects', finish:'opaque', band:'uncommon', pattern:'marble', swirl:'vein', body:'#8B4426', veins:'#B8862E', rim:'#4F2412', colors:F('#8B4426','#B8862E','#4F2412'), name:'Jasper', sub:null, note:'Brown marble veined with gold.'},
  sodalite:            {family:'effects', finish:'opaque', band:'uncommon', pattern:'marble', swirl:'vein', body:'#3B6192', veins:'#E6E2DA', rim:'#1A2E4A', colors:F('#3B6192','#E6E2DA','#1A2E4A'), name:'Sodalite', sub:null, note:'Blue marble veined with chalk, named for the stone.'},
  'coral-teal':        {family:'effects', finish:'opaque', band:'common', pattern:'splatter', base:'#28868B', ink:'#E8806A', rim:'#123F42', colors:F('#28868B','#E8806A','#123F42'), name:'Coral on Teal', sub:null, note:'Warm coral streaks fanning out across blue-green.'},
  ember:               {family:'effects', finish:'opaque', band:'scarce', pattern:'splatter', base:'#6B1F1C', ink:'#B8862E', rim:'#3E1210', colors:F('#6B1F1C','#B8862E','#3E1210'), name:'Ember', sub:null, note:'Gold streaks fanning out across deep red, like sparks from coal.'},
  'rose-smoke':        {family:'effects', finish:'translucent', band:'uncommon', pattern:'smoke', tones:['#8A4A60','#B8678A','#5A2E40'], drift:'#E3B8AE', rim:'#5A2E40', colors:F('#8A4A60','#B8678A','#5A2E40'), name:'Rose Smoke', sub:null, note:'A warm pink haze, drifting slowly.'},
  'sea-smoke':         {family:'effects', finish:'translucent', band:'scarce', pattern:'smoke', tones:['#1F5A62','#3A8A94','#123F42'], drift:'#A9E0DC', rim:'#123F42', colors:F('#1F5A62','#3A8A94','#123F42'), name:'Sea Smoke', sub:null, note:'A cool sea-green haze — one of the rarer effects.'},
  'teal-ring':         {family:'effects', finish:'opaque', band:'uncommon', pattern:'ring', inner:'#28868B', outer:'#D4674F', rim:'#8A3A2A', colors:F('#28868B','#D4674F','#8A3A2A'), name:'Teal ring', sub:null, note:'A blue-green ring set inside warm coral.'},
  'oxblood-ring':      {family:'effects', finish:'opaque', band:'common', pattern:'ring', inner:'#6B1F1C', outer:'#DED7C7', rim:'#A9A69B', colors:F('#6B1F1C','#DED7C7','#A9A69B'), name:'Oxblood ring', sub:null, note:'A deep red ring set inside pale bone.'},

  // ---- PRESSINGS_110: 22 new effects across 7 new techniques (tri-split,
  // pinwheel, target, core, galaxy, burst, cloud), bringing the shelf from
  // 32 to 54. Colours/bands are ported verbatim from data/pressings.json;
  // variantBackground() below has a real switch branch for each of these
  // seven `pattern` keys (PRESSINGS_110 PR2), adapted from that file's own
  // css_layers hints into the same gradient-only vocabulary every other
  // pattern here already uses — see that function's own entry for why
  // filter/mask/opacity aren't used even where the reference art does. ----
  'vermilion-chalk-pine': {family:'effects', finish:'opaque', band:'uncommon', pattern:'tri-split', inks:['#C4302B','#BFFFE6','#2A6A4F'], rim:'#B9B5AC', colors:F('#F4F1EA','#BFFFE6','#B9B5AC'), name:'Vermilion Nile Pine', sub:null, note:'Three vertical bands — vermilion, pale sea-green, and pine — side by side and bleeding at the edges.'},
  'cobalt-bone-madder':   {family:'effects', finish:'opaque', band:'uncommon', pattern:'tri-split', inks:['#3660BE','#F5F5B8','#9A3328'], rim:'#A9A69B', colors:F('#F1EDE3','#F5F5B8','#A9A69B'), name:'Cobalt Sulphur Madder', sub:null, note:'Cobalt and madder squared off on either side of a plain sulphur band.'},
  'ochre-jet-terracotta': {family:'effects', finish:'opaque', band:'common', pattern:'tri-split', inks:['#9A6E22','#1C1A1E','#C05131'], rim:'#0A090B', colors:F('#2A272C','#1C1A1E','#0A090B'), name:'Ochre Jet Terracotta', sub:null, note:'Gold and clay bracket a black middle band — the common tri-split of the shelf.'},
  'madder-pinwheel':   {family:'effects', finish:'opaque', band:'common', pattern:'pinwheel', inks:['#9A3328','#EBD999'], rim:'#5C1A14', colors:F('#B5433A','#9A3328','#5C1A14'), name:'Madder Pinwheel', sub:null, note:'Six wedges of madder and pale ivory buff, torn at the edges and spun off the label like a pinwheel.'},
  'teal-pinwheel':     {family:'effects', finish:'opaque', band:'common', pattern:'pinwheel', inks:['#28868B','#FFF59E'], rim:'#123F42', colors:F('#1F6F73','#28868B','#123F42'), name:'Teal Pinwheel', sub:null, note:'Six wedges of blue-green and pale lemon, the same pinwheel cut as Madder.'},
  'grape-pinwheel':    {family:'effects', finish:'opaque', band:'uncommon', pattern:'pinwheel', inks:['#582C83','#BFFFE6'], rim:'#361A52', colors:F('#6D419B','#582C83','#361A52'), name:'Grape Pinwheel', sub:null, note:'Deep purple and pale sea-green in six alternating wedges — one of the scarcer pinwheels.'},
  'sienna-pinwheel':   {family:'effects', finish:'opaque', band:'common', pattern:'pinwheel', inks:['#8B4426','#FFF59E'], rim:'#4F2412', colors:F('#A0522D','#8B4426','#4F2412'), name:'Sienna Pinwheel', sub:null, note:'Burnt-orange brown and pale lemon, cut into the same six-wedge pinwheel.'},
  'tyrian-target':     {family:'effects', finish:'opaque', band:'uncommon', pattern:'target', base:'#DCCDB0', ink:'#5B1A3C', rim:'#B8A684', colors:F('#EDE3CF','#DCCDB0','#B8A684'), name:'Tyrian Target', sub:null, note:'Three concentric bands of royal purple on pale isabelline — a target, not a ring.'},
  'ochre-in-jet':      {family:'effects', finish:'opaque', band:'common', pattern:'core', inner:'#9A6E22', outer:'#1C1A1E', rim:'#5E4212', colors:F('#B8862E','#9A6E22','#5E4212'), name:'Ochre in Jet', sub:null, note:'A gold core set inside a plain jet rim — no blend between the two.'},
  'coral-in-prussian': {family:'effects', finish:'opaque', band:'uncommon', pattern:'core', inner:'#D4674F', outer:'#2B5586', rim:'#8A3A2A', colors:F('#E8806A','#D4674F','#8A3A2A'), name:'Coral in Prussian', sub:null, note:'A warm coral core set inside a deep Prussian rim, the two meeting with a clean edge.'},
  'petrol-galaxy':  {family:'effects', finish:'opaque', band:'uncommon', pattern:'galaxy', tones:['#2C5E68','#28868B'], specks:'#E6E2DA', rim:'#13303A', colors:F('#204A52','#2C5E68','#13303A'), name:'Petrol Galaxy', sub:null, note:'A petrol-teal swirl flecked with small chalk specks, like stars caught in deep water.'},
  'oxblood-galaxy': {family:'effects', finish:'opaque', band:'uncommon', pattern:'galaxy', tones:['#6B1F1C','#9A3328'], specks:'#DED7C7', rim:'#3E1210', colors:F('#8A2E2A','#6B1F1C','#3E1210'), name:'Oxblood Galaxy', sub:null, note:'A dried-blood red swirl with pale bone specks scattered through it.'},
  'indigo-galaxy':  {family:'effects', finish:'opaque', band:'scarce', pattern:'galaxy', tones:['#3B4080','#2949A6'], specks:'#B9D9EB', rim:'#1A1C3A', colors:F('#2C2F5E','#3B4080','#1A1C3A'), name:'Indigo Galaxy', sub:null, note:'A deep blue-violet swirl flecked with powder blue — one of the rarer galaxies.'},
  'jet-galaxy':     {family:'effects', finish:'opaque', band:'scarce', pattern:'galaxy', tones:['#1C1A1E','#3C4654'], specks:['#E6E2DA','#D4674F'], rim:'#0A090B', colors:F('#2A272C','#1C1A1E','#0A090B'), name:'Jet Galaxy', sub:null, note:'Black swirled with grey, flecked with both chalk and coral — the busiest galaxy on the shelf.'},
  'vermilion-burst': {family:'effects', finish:'opaque', band:'uncommon', pattern:'burst', base:'#E6E2DA', ink:'#C4302B', rim:'#B9B5AC', colors:F('#F4F1EA','#E6E2DA','#B9B5AC'), name:'Vermilion Burst', sub:null, note:'Vermilion rays fan out from the label and fade into chalk at the rim.'},
  'cobalt-burst':    {family:'effects', finish:'opaque', band:'uncommon', pattern:'burst', base:'#DED7C7', ink:'#3660BE', rim:'#A9A69B', colors:F('#F1EDE3','#DED7C7','#A9A69B'), name:'Cobalt Burst', sub:null, note:'Cobalt rays radiating from the label, softening into bone toward the edge.'},
  'emerald-burst':   {family:'effects', finish:'opaque', band:'scarce', pattern:'burst', base:'#DCCDB0', ink:'#3FA873', rim:'#B8A684', colors:F('#EDE3CF','#DCCDB0','#B8A684'), name:'Emerald Burst', sub:null, note:'A jewel-green starburst over isabelline — one of the rarer bursts.'},
  'tyrian-burst':    {family:'effects', finish:'opaque', band:'uncommon', pattern:'burst', base:'#E3B8AE', ink:'#5B1A3C', rim:'#B48A80', colors:F('#F0D0C8','#E3B8AE','#B48A80'), name:'Tyrian Burst', sub:null, note:'Royal-purple rays fanning out across a soft blush field.'},
  'chalk-cloud':  {family:'effects', finish:'translucent', band:'common', pattern:'cloud', base:'#2C5E68', ink:'#E6E2DA', rim:'#13303A', colors:F('#204A52','#2C5E68','#13303A'), name:'Chalk Cloud', sub:null, note:'Soft chalk islands drifting in translucent petrol — the sky shows through at the edges.'},
  'blush-cloud':  {family:'effects', finish:'translucent', band:'uncommon', pattern:'cloud', base:'#6E6C69', ink:'#E3B8AE', rim:'#2E2D2C', colors:F('#A9A7A4','#6E6C69','#2E2D2C'), name:'Blush Cloud', sub:null, note:'Pale blush islands adrift in a translucent smoke-grey field.'},
  'olive-cloud':  {family:'effects', finish:'translucent', band:'uncommon', pattern:'cloud', base:'#A9E0DC', ink:'#4A5527', rim:'#5E9D99', colors:F('#8FD3CF','#A9E0DC','#5E9D99'), name:'Olive Cloud', sub:null, note:'Dusty olive islands floating in a translucent sea-glass aquamarine.'},
  'powder-cloud': {family:'effects', finish:'translucent', band:'common', pattern:'cloud', base:'#2B5586', ink:'#B9D9EB', rim:'#122540', colors:F('#1F3F66','#2B5586','#122540'), name:'Powder Cloud', sub:null, note:'Pale powder-blue islands drifting through a translucent deep Prussian field.'},

  // ---- PX3 (docs/48_PRESSINGS_REDESIGN.md, decisions 2 and 11): four new
  // marbles from Ken's photos, ordinary effect pressings. Each lists its
  // own inks for pressing-paint.js's paintMarble(), as the Dec 16 mockup
  // inked them; body/veins/rim still drive the striped CSS fallback. ----
  'lavender-marble':   {family:'effects', finish:'opaque', band:'uncommon', pattern:'marble', swirl:'vein', body:'#9583E0', veins:'#F4F1FF', rim:'#5E4FA6',
    swirlInks:[{color:'#7A67CC', mode:'cloud', at:.5, soft:.15, alpha:.55, scale:1}, {color:'#F4F1FF', mode:'vein', sharp:9, alpha:.85, scale:1.4}, {color:'#FFFFFF', mode:'cloud', at:.66, soft:.08, alpha:.45, scale:1.8}],
    colors:F('#9583E0','#F4F1FF','#5E4FA6'), name:'Lavender Marble', sub:null, note:'Lilac marble with soft white veins.'},
  creamsicle:          {family:'effects', finish:'opaque', band:'uncommon', pattern:'marble', swirl:'cloud', body:'#F5E1CC', veins:'#EA6A2C', rim:'#B9876A',
    swirlInks:[{color:'#EA6A2C', mode:'cloud', at:.55, soft:.1, alpha:.85, scale:1.2}, {color:'#2E7E8E', mode:'vein', sharp:14, alpha:.8, scale:1.5}, {color:'#5A2E1E', mode:'vein', sharp:22, alpha:.45, scale:2.2}],
    colors:F('#F5E1CC','#EA6A2C','#B9876A'), name:'Creamsicle', sub:null, note:'Cream marble with orange clouds and thin teal wisps.'},
  'oxblood-smoke':     {family:'effects', finish:'opaque', band:'scarce', pattern:'marble', swirl:'cloud', body:'#7C5A61', veins:'#1F1518', flecks:'#D2303C', rim:'#3E2A2F',
    swirlInks:[{color:'#5E3E46', mode:'cloud', at:.5, soft:.14, alpha:.6, scale:1}, {color:'#1F1518', mode:'vein', sharp:12, alpha:.7, scale:1.6}, {color:'#D2303C', mode:'cloud', at:.72, soft:.05, alpha:.75, scale:2.6}],
    colors:F('#7C5A61','#1F1518','#3E2A2F'), name:'Oxblood Smoke', sub:null, note:'Dusky rose marble with dark streaks and red flecks.'},
  'storm-grey':        {family:'effects', finish:'opaque', band:'scarce', pattern:'marble', swirl:'cloud', body:'#B4B7BE', veins:'#2A2C33', rim:'#5C5F66',
    swirlInks:[{color:'#2A2C33', mode:'cloud', at:.52, soft:.16, alpha:.8, scale:1}, {color:'#111216', mode:'vein', sharp:12, alpha:.6, scale:1.5}, {color:'#EEF0F4', mode:'cloud', at:.62, soft:.1, alpha:.5, scale:1.8}],
    colors:F('#B4B7BE','#2A2C33','#5C5F66'), name:'Storm Grey', sub:null, note:'Pale smoky marble with black storm clouds.'},

  // ---- PS1 (docs/59_PRESSINGS_250.md, Ken Dec 20): 84 new effects, bringing
  // the shelf from 58 to 142. 52 are new colourways of the eleven existing
  // techniques; the rest use six new ones, each with its own painter in
  // pressing-paint.js: quad (four quarters), butterfly (a mirrored blot),
  // haze (a fade from label to rim, two of them see-through), spiral,
  // corona (a core with a sprayed edge) and speckle-split (a split with
  // flecks). Colours from the shelf's own pigment palette; no name repeats. ----
  'madder-saffron': {family:'effects', finish:'opaque', band:'common', pattern:'swirl', inks:['#9A3328', '#E8A33A'], rim:'#4E1712', colors:F('#9A3328','#E8A33A','#4E1712'), name:'Madder & Saffron', sub:null, note:'Warm red streaked through saffron gold.'},
  'indigo-chalk': {family:'effects', finish:'opaque', band:'common', pattern:'swirl', inks:['#3B4080', '#E6E2DA'], rim:'#1A1C3A', colors:F('#3B4080','#E6E2DA','#1A1C3A'), name:'Indigo & Chalk', sub:null, note:'Deep blue-violet feathered through chalk white.'},
  'moss-rose': {family:'effects', finish:'opaque', band:'uncommon', pattern:'swirl', inks:['#4A5527', '#D97A96'], rim:'#2B3115', colors:F('#4A5527','#D97A96','#2B3115'), name:'Moss & Rose', sub:null, note:'Dusty green swirled with soft pink.'},
  'cobalt-lemon': {family:'effects', finish:'opaque', band:'common', pattern:'swirl', inks:['#3660BE', '#FFF59E'], rim:'#1A2E5E', colors:F('#3660BE','#FFF59E','#1A2E5E'), name:'Cobalt & Lemon', sub:null, note:'Bright blue streaked through pale lemon.'},
  'plum-copper': {family:'effects', finish:'opaque', band:'scarce', pattern:'swirl', inks:['#5B1A3C', '#B8662E'], rim:'#2E0D1E', colors:F('#5B1A3C','#B8662E','#2E0D1E'), name:'Plum & Copper', sub:null, note:'Dark plum swirled with burnished copper.'},
  'teal-saffron': {family:'effects', finish:'opaque', band:'common', pattern:'swirl', inks:['#28868B', '#E8A33A'], rim:'#123F42', colors:F('#28868B','#E8A33A','#123F42'), name:'Teal & Saffron', sub:null, note:'Teal streaked through warm saffron.'},
  'jet-rose': {family:'effects', finish:'opaque', band:'uncommon', pattern:'swirl', inks:['#1A1716', '#D97A96'], rim:'#0C0B0A', colors:F('#1A1716','#D97A96','#0C0B0A'), name:'Jet & Rose', sub:null, note:'Black feathered through soft pink.'},
  'cobalt-coral-split': {family:'effects', finish:'opaque', band:'common', pattern:'split', inks:['#3660BE', '#E8806A'], rim:'#1A2E5E', colors:F('#3660BE','#E8806A','#1A2E5E'), name:'Cobalt & Coral', sub:null, note:'A seam of bright blue against warm coral.'},
  'jet-vermilion-split': {family:'effects', finish:'opaque', band:'uncommon', pattern:'split', inks:['#1A1716', '#C4302B'], rim:'#0C0B0A', colors:F('#1A1716','#C4302B','#0C0B0A'), name:'Jet & Vermilion', sub:null, note:'Half black, half vermilion, frayed where they meet.'},
  'sage-plum-split': {family:'effects', finish:'opaque', band:'common', pattern:'split', inks:['#9FB8A4', '#5B1A3C'], rim:'#3A0F26', colors:F('#9FB8A4','#5B1A3C','#3A0F26'), name:'Sage & Plum', sub:null, note:'A seam of pale sage against deep plum.'},
  'saffron-indigo-split': {family:'effects', finish:'opaque', band:'common', pattern:'split', inks:['#E8A33A', '#3B4080'], rim:'#1A1C3A', colors:F('#E8A33A','#3B4080','#1A1C3A'), name:'Saffron & Indigo', sub:null, note:'A seam of saffron against indigo.'},
  'indigo-bone-ochre': {family:'effects', finish:'opaque', band:'uncommon', pattern:'tri-split', inks:['#3B4080', '#DED7C7', '#9A6E22'], rim:'#A9A69B', colors:F('#3B4080','#DED7C7','#A9A69B'), name:'Indigo Bone Ochre', sub:null, note:'Indigo and ochre either side of a pale bone band.'},
  'rose-jet-nile': {family:'effects', finish:'opaque', band:'scarce', pattern:'tri-split', inks:['#D97A96', '#1C1A1E', '#BFFFE6'], rim:'#0A090B', colors:F('#D97A96','#1C1A1E','#0A090B'), name:'Rose Jet Nile', sub:null, note:'Pink and sea-green bracketing a black middle band.'},
  'teal-sulphur-madder': {family:'effects', finish:'opaque', band:'common', pattern:'tri-split', inks:['#28868B', '#F5F5B8', '#9A3328'], rim:'#A9A69B', colors:F('#28868B','#F5F5B8','#A9A69B'), name:'Teal Sulphur Madder', sub:null, note:'Teal and madder squared off around a sulphur band.'},
  'coral-chalk-cobalt': {family:'effects', finish:'opaque', band:'common', pattern:'tri-split', inks:['#E8806A', '#E6E2DA', '#3660BE'], rim:'#A9A69B', colors:F('#E8806A','#E6E2DA','#A9A69B'), name:'Coral Chalk Cobalt', sub:null, note:'Coral and cobalt either side of a chalk band.'},
  'pine-saffron-plum': {family:'effects', finish:'opaque', band:'uncommon', pattern:'tri-split', inks:['#2A6A4F', '#E8A33A', '#5B1A3C'], rim:'#2E0D1E', colors:F('#2A6A4F','#E8A33A','#2E0D1E'), name:'Pine Saffron Plum', sub:null, note:'Pine and plum around a saffron middle band.'},
  'cobalt-pinwheel': {family:'effects', finish:'opaque', band:'common', pattern:'pinwheel', inks:['#3660BE', '#E6E2DA'], rim:'#1A2E5E', colors:F('#3660BE','#E6E2DA','#1A2E5E'), name:'Cobalt Pinwheel', sub:null, note:'Six wedges of bright blue and chalk.'},
  'jet-pinwheel': {family:'effects', finish:'opaque', band:'uncommon', pattern:'pinwheel', inks:['#1A1716', '#E8A33A'], rim:'#0C0B0A', colors:F('#1A1716','#E8A33A','#0C0B0A'), name:'Jet Pinwheel', sub:null, note:'Black and saffron in six alternating wedges.'},
  'rose-pinwheel': {family:'effects', finish:'opaque', band:'common', pattern:'pinwheel', inks:['#D97A96', '#2A6A4F'], rim:'#7A2E48', colors:F('#D97A96','#2A6A4F','#7A2E48'), name:'Rose Pinwheel', sub:null, note:'Pink and deep pine, cut into six wedges.'},
  'saffron-pinwheel': {family:'effects', finish:'opaque', band:'uncommon', pattern:'pinwheel', inks:['#E8A33A', '#5B1A3C'], rim:'#2E0D1E', colors:F('#E8A33A','#5B1A3C','#2E0D1E'), name:'Saffron Pinwheel', sub:null, note:'Saffron and plum in six wedges.'},
  'madder-quad': {family:'effects', finish:'opaque', band:'common', pattern:'quad', inks:['#9A3328', '#EBD999'], rim:'#5C1A14', colors:F('#9A3328','#EBD999','#5C1A14'), name:'Madder Quad', sub:null, note:'Four quarters, madder and ivory buff in turn.'},
  'prussian-quad': {family:'effects', finish:'opaque', band:'common', pattern:'quad', inks:['#2B5586', '#E6E2DA'], rim:'#122540', colors:F('#2B5586','#E6E2DA','#122540'), name:'Prussian Quad', sub:null, note:'Four quarters of deep blue and chalk.'},
  'four-seasons': {family:'effects', finish:'opaque', band:'scarce', pattern:'quad', inks:['#2A6A4F', '#E8A33A', '#C4302B', '#B9D9EB'], rim:'#2E2D2C', colors:F('#2A6A4F','#E8A33A','#2E2D2C'), name:'Four Seasons', sub:null, note:'A quarter each of pine, saffron, vermilion and frost blue.'},
  'jet-rose-quad': {family:'effects', finish:'opaque', band:'uncommon', pattern:'quad', inks:['#1A1716', '#D97A96'], rim:'#0C0B0A', colors:F('#1A1716','#D97A96','#0C0B0A'), name:'Jet & Rose Quad', sub:null, note:'Black and pink in four quarters.'},
  'teal-quad': {family:'effects', finish:'opaque', band:'common', pattern:'quad', inks:['#28868B', '#F5F5B8'], rim:'#123F42', colors:F('#28868B','#F5F5B8','#123F42'), name:'Teal Quad', sub:null, note:'Four quarters of teal and sulphur.'},
  harlequin: {family:'effects', finish:'opaque', band:'scarce', pattern:'quad', inks:['#C4302B', '#1A1716', '#E8A33A', '#3660BE'], rim:'#0C0B0A', colors:F('#C4302B','#1A1716','#0C0B0A'), name:'Harlequin', sub:null, note:'A quarter each of red, black, saffron and cobalt.'},
  'spiderweb-turquoise': {family:'effects', finish:'opaque', band:'uncommon', pattern:'marble', swirl:'vein', body:'#3FB8B0', veins:'#3B2E22', rim:'#1F6B66', swirlInks:[{color:'#2E9E97', mode:'cloud', at:0.5, soft:0.14, alpha:0.6, scale:1}, {color:'#3B2E22', mode:'vein', sharp:16, alpha:0.8, scale:1.7}, {color:'#8FE0D8', mode:'cloud', at:0.66, soft:0.1, alpha:0.45, scale:1.5}], colors:F('#3FB8B0','#3B2E22','#1F6B66'), name:'Spiderweb Turquoise', sub:null, note:'Sky-blue stone webbed with thin brown veins.'},
  'snowflake-obsidian': {family:'effects', finish:'opaque', band:'scarce', pattern:'marble', swirl:'cloud', body:'#1C1A1E', veins:'#E6E2DA', rim:'#0A090B', swirlInks:[{color:'#2E2B31', mode:'cloud', at:0.5, soft:0.15, alpha:0.7, scale:1}, {color:'#E6E2DA', mode:'cloud', at:0.74, soft:0.05, alpha:0.85, scale:3}, {color:'#5A5660', mode:'vein', sharp:14, alpha:0.35, scale:1.5}], colors:F('#1C1A1E','#E6E2DA','#0A090B'), name:'Snowflake Obsidian', sub:null, note:'Black glass with soft white blooms scattered through it.'},
  'rose-quartz': {family:'effects', finish:'opaque', band:'uncommon', pattern:'marble', swirl:'cloud', body:'#E9B8C0', veins:'#FFFFFF', rim:'#B47A86', swirlInks:[{color:'#D9939F', mode:'cloud', at:0.52, soft:0.18, alpha:0.55, scale:1}, {color:'#FFFFFF', mode:'cloud', at:0.62, soft:0.12, alpha:0.6, scale:1.6}, {color:'#FFF4F6', mode:'vein', sharp:10, alpha:0.5, scale:1.3}], colors:F('#E9B8C0','#FFFFFF','#B47A86'), name:'Rose Quartz', sub:null, note:'Milky pink stone with white clouds.'},
  'tigers-eye': {family:'effects', finish:'opaque', band:'scarce', pattern:'marble', swirl:'vein', body:'#7A4A1C', veins:'#D9A441', rim:'#3E240C', swirlInks:[{color:'#D9A441', mode:'vein', sharp:6, alpha:0.85, scale:0.9}, {color:'#3E240C', mode:'vein', sharp:10, alpha:0.6, scale:1.3}, {color:'#F0C870', mode:'vein', sharp:18, alpha:0.5, scale:2}], colors:F('#7A4A1C','#D9A441','#3E240C'), name:'Tiger\'s Eye', sub:null, note:'Banded brown and gold, like the stone.'},
  'moss-agate': {family:'effects', finish:'opaque', band:'uncommon', pattern:'marble', swirl:'cloud', body:'#DDE3D2', veins:'#3F6B3A', rim:'#8FA083', swirlInks:[{color:'#3F6B3A', mode:'cloud', at:0.62, soft:0.06, alpha:0.85, scale:1.6}, {color:'#6E8F5A', mode:'cloud', at:0.56, soft:0.1, alpha:0.5, scale:2.4}, {color:'#2A4426', mode:'vein', sharp:16, alpha:0.45, scale:2}], colors:F('#DDE3D2','#3F6B3A','#8FA083'), name:'Moss Agate', sub:null, note:'Pale stone with green moss-like growth inside.'},
  carnelian: {family:'effects', finish:'opaque', band:'uncommon', pattern:'marble', swirl:'cloud', body:'#C4562A', veins:'#F0C8A0', rim:'#6E2A10', swirlInks:[{color:'#A03E1A', mode:'cloud', at:0.5, soft:0.16, alpha:0.6, scale:1}, {color:'#F0C8A0', mode:'cloud', at:0.64, soft:0.1, alpha:0.55, scale:1.6}, {color:'#7A2A10', mode:'vein', sharp:12, alpha:0.4, scale:1.4}], colors:F('#C4562A','#F0C8A0','#6E2A10'), name:'Carnelian', sub:null, note:'Glowing orange stone with paler clouds.'},
  labradorite: {family:'effects', finish:'opaque', band:'scarce', pattern:'marble', swirl:'vein', body:'#3A4650', veins:'#6FB8D8', rim:'#1C2228', swirlInks:[{color:'#2A333B', mode:'cloud', at:0.5, soft:0.15, alpha:0.7, scale:1}, {color:'#6FB8D8', mode:'cloud', at:0.68, soft:0.06, alpha:0.75, scale:1.4}, {color:'#A8E0C0', mode:'vein', sharp:14, alpha:0.4, scale:1.8}], colors:F('#3A4650','#6FB8D8','#1C2228'), name:'Labradorite', sub:null, note:'Dark grey stone with flashes of blue.'},
  amethyst: {family:'effects', finish:'opaque', band:'uncommon', pattern:'marble', swirl:'vein', body:'#7A5AA8', veins:'#E8DDF4', rim:'#3E2A60', swirlInks:[{color:'#5E3E8E', mode:'cloud', at:0.5, soft:0.16, alpha:0.6, scale:1}, {color:'#E8DDF4', mode:'vein', sharp:10, alpha:0.7, scale:1.4}, {color:'#B9A0DA', mode:'cloud', at:0.64, soft:0.1, alpha:0.45, scale:1.8}], colors:F('#7A5AA8','#E8DDF4','#3E2A60'), name:'Amethyst', sub:null, note:'Violet stone with pale crystal veins.'},
  'ink-bone': {family:'effects', finish:'opaque', band:'common', pattern:'splatter', base:'#DED7C7', ink:'#2B4A7A', rim:'#A9A69B', colors:F('#DED7C7','#2B4A7A','#A9A69B'), name:'Ink on Bone', sub:null, note:'Dusty blue streaks fanning out across pale bone.'},
  'saffron-jet': {family:'effects', finish:'opaque', band:'common', pattern:'splatter', base:'#1A1716', ink:'#E8A33A', rim:'#0C0B0A', colors:F('#1A1716','#E8A33A','#0C0B0A'), name:'Saffron on Jet', sub:null, note:'Saffron gold streaks fanning out across black.'},
  'vermilion-chalk': {family:'effects', finish:'opaque', band:'uncommon', pattern:'splatter', base:'#E6E2DA', ink:'#C4302B', rim:'#B9B5AC', colors:F('#E6E2DA','#C4302B','#B9B5AC'), name:'Vermilion on Chalk', sub:null, note:'Bright red streaks fanning out across chalk.'},
  'rose-petrol': {family:'effects', finish:'opaque', band:'uncommon', pattern:'splatter', base:'#2C5E68', ink:'#F0A3B8', rim:'#13303A', colors:F('#2C5E68','#F0A3B8','#13303A'), name:'Rose on Petrol', sub:null, note:'Pink streaks fanning out across petrol teal.'},
  'pine-chalk': {family:'effects', finish:'opaque', band:'common', pattern:'splatter', base:'#E6E2DA', ink:'#2A6A4F', rim:'#B9B5AC', colors:F('#E6E2DA','#2A6A4F','#B9B5AC'), name:'Pine on Chalk', sub:null, note:'Deep green streaks fanning out across chalk.'},
  'chalk-indigo': {family:'effects', finish:'opaque', band:'uncommon', pattern:'splatter', base:'#3B4080', ink:'#E6E2DA', rim:'#1A1C3A', colors:F('#3B4080','#E6E2DA','#1A1C3A'), name:'Chalk on Indigo', sub:null, note:'White streaks fanning out across indigo.'},
  'amber-smoke': {family:'effects', finish:'translucent', band:'uncommon', pattern:'smoke', tones:['#8A5A1C', '#C48A3A', '#4E3010'], drift:'#F0C27A', rim:'#4E3010', colors:F('#8A5A1C','#C48A3A','#4E3010'), name:'Amber Smoke', sub:null, note:'A see-through honey haze.'},
  'violet-smoke': {family:'effects', finish:'translucent', band:'scarce', pattern:'smoke', tones:['#4A3A6B', '#7A62A0', '#2A1E40'], drift:'#C9B8E8', rim:'#2A1E40', colors:F('#4A3A6B','#7A62A0','#2A1E40'), name:'Violet Smoke', sub:null, note:'A see-through violet haze, drifting slowly.'},
  'ember-smoke': {family:'effects', finish:'translucent', band:'uncommon', pattern:'smoke', tones:['#6B1F1C', '#A8402A', '#3E1210'], drift:'#F0A070', rim:'#3E1210', colors:F('#6B1F1C','#A8402A','#3E1210'), name:'Ember Smoke', sub:null, note:'A see-through red haze, like smoke over coals.'},
  'cobalt-ring': {family:'effects', finish:'opaque', band:'common', pattern:'ring', inner:'#3660BE', outer:'#E8A33A', rim:'#8A5A1C', colors:F('#3660BE','#E8A33A','#8A5A1C'), name:'Cobalt ring', sub:null, note:'A bright blue ring set inside saffron.'},
  'pine-ring': {family:'effects', finish:'opaque', band:'common', pattern:'ring', inner:'#2A6A4F', outer:'#EBD999', rim:'#9A8A5A', colors:F('#2A6A4F','#EBD999','#9A8A5A'), name:'Pine ring', sub:null, note:'A deep green ring set inside ivory buff.'},
  'sulphur-in-plum': {family:'effects', finish:'opaque', band:'uncommon', pattern:'core', inner:'#F5F5B8', outer:'#5B1A3C', rim:'#3A0F26', colors:F('#F5F5B8','#5B1A3C','#3A0F26'), name:'Sulphur in Plum', sub:null, note:'A pale sulphur core inside a deep plum rim.'},
  'jet-in-saffron': {family:'effects', finish:'opaque', band:'uncommon', pattern:'core', inner:'#1A1716', outer:'#E8A33A', rim:'#8A5A1C', colors:F('#1A1716','#E8A33A','#8A5A1C'), name:'Jet in Saffron', sub:null, note:'A black core inside a saffron rim.'},
  'jet-target': {family:'effects', finish:'opaque', band:'common', pattern:'target', base:'#E6E2DA', ink:'#1A1716', rim:'#B9B5AC', colors:F('#1A1716','#E6E2DA','#B9B5AC'), name:'Jet Target', sub:null, note:'Three black bands on chalk.'},
  'cobalt-target': {family:'effects', finish:'opaque', band:'uncommon', pattern:'target', base:'#F5F5B8', ink:'#3660BE', rim:'#B8B07A', colors:F('#3660BE','#F5F5B8','#B8B07A'), name:'Cobalt Target', sub:null, note:'Three bright blue bands on pale sulphur.'},
  'plum-galaxy': {family:'effects', finish:'opaque', band:'uncommon', pattern:'galaxy', tones:['#3A1530', '#5B1A3C'], specks:['#F0C27A'], rim:'#1E0A18', colors:F('#3A1530','#5B1A3C','#1E0A18'), name:'Plum Galaxy', sub:null, note:'A dark plum swirl with gold specks.'},
  'moss-galaxy': {family:'effects', finish:'opaque', band:'scarce', pattern:'galaxy', tones:['#1E2A16', '#4A5527'], specks:['#E6E2DA', '#BFFFE6'], rim:'#10160B', colors:F('#1E2A16','#4A5527','#10160B'), name:'Moss Galaxy', sub:null, note:'A deep green swirl flecked with chalk and sea-green.'},
  'teal-galaxy': {family:'effects', finish:'opaque', band:'uncommon', pattern:'galaxy', tones:['#0E2A2C', '#1F5A62'], specks:['#F5F5B8', '#E8806A'], rim:'#081A1C', colors:F('#0E2A2C','#1F5A62','#081A1C'), name:'Teal Galaxy', sub:null, note:'A deep teal swirl flecked with lemon and coral.'},
  'saffron-burst': {family:'effects', finish:'opaque', band:'uncommon', pattern:'burst', base:'#1A1716', ink:'#E8A33A', rim:'#0C0B0A', colors:F('#1A1716','#1A1716','#0C0B0A'), name:'Saffron Burst', sub:null, note:'Gold rays fanning out across black.'},
  'rose-burst': {family:'effects', finish:'opaque', band:'common', pattern:'burst', base:'#E6E2DA', ink:'#D97A96', rim:'#B9B5AC', colors:F('#E6E2DA','#E6E2DA','#B9B5AC'), name:'Rose Burst', sub:null, note:'Pink rays fanning out across chalk.'},
  'indigo-burst': {family:'effects', finish:'opaque', band:'common', pattern:'burst', base:'#F5F5B8', ink:'#3B4080', rim:'#B8B07A', colors:F('#F5F5B8','#F5F5B8','#B8B07A'), name:'Indigo Burst', sub:null, note:'Indigo rays fanning out across pale sulphur.'},
  'sulphur-cloud': {family:'effects', finish:'translucent', band:'common', pattern:'cloud', base:'#3B4080', ink:'#F5F5B8', rim:'#1A1C3A', colors:F('#3B4080','#3B4080','#1A1C3A'), name:'Sulphur Cloud', sub:null, note:'Pale yellow islands in see-through indigo.'},
  'coral-cloud': {family:'effects', finish:'translucent', band:'uncommon', pattern:'cloud', base:'#9FB8A4', ink:'#E8806A', rim:'#5E7A66', colors:F('#9FB8A4','#9FB8A4','#5E7A66'), name:'Coral Cloud', sub:null, note:'Coral islands in see-through sage.'},
  'jet-cloud': {family:'effects', finish:'translucent', band:'scarce', pattern:'cloud', base:'#E9B8C0', ink:'#1A1716', rim:'#B47A86', colors:F('#E9B8C0','#E9B8C0','#B47A86'), name:'Jet Cloud', sub:null, note:'Black islands in see-through rose.'},
  'teal-butterfly': {family:'effects', finish:'opaque', band:'uncommon', pattern:'butterfly', inks:['#28868B', '#EBD999'], rim:'#123F42', colors:F('#28868B','#EBD999','#123F42'), name:'Teal Butterfly', sub:null, note:'Teal and ivory mirrored across a swirled seam.'},
  'oxblood-butterfly': {family:'effects', finish:'opaque', band:'common', pattern:'butterfly', inks:['#6B1F1C', '#E3B8AE'], rim:'#3E1210', colors:F('#6B1F1C','#E3B8AE','#3E1210'), name:'Oxblood Butterfly', sub:null, note:'Deep red and blush, mirrored like wings.'},
  'indigo-butterfly': {family:'effects', finish:'opaque', band:'uncommon', pattern:'butterfly', inks:['#3B4080', '#E8A33A'], rim:'#1A1C3A', colors:F('#3B4080','#E8A33A','#1A1C3A'), name:'Indigo Butterfly', sub:null, note:'Indigo and saffron, mirrored across the middle.'},
  'moss-butterfly': {family:'effects', finish:'opaque', band:'common', pattern:'butterfly', inks:['#4A5527', '#F5F5B8'], rim:'#2B3115', colors:F('#4A5527','#F5F5B8','#2B3115'), name:'Moss Butterfly', sub:null, note:'Olive and sulphur, mirrored like wings.'},
  'cobalt-butterfly': {family:'effects', finish:'opaque', band:'common', pattern:'butterfly', inks:['#3660BE', '#E6E2DA'], rim:'#1A2E5E', colors:F('#3660BE','#E6E2DA','#1A2E5E'), name:'Cobalt Butterfly', sub:null, note:'A bright blue blot mirrored across chalk.'},
  'plum-butterfly': {family:'effects', finish:'opaque', band:'uncommon', pattern:'butterfly', inks:['#5B1A3C', '#E8A33A'], rim:'#2E0D1E', colors:F('#5B1A3C','#E8A33A','#2E0D1E'), name:'Plum Butterfly', sub:null, note:'A plum blot mirrored across saffron.'},
  'dusk-haze': {family:'effects', finish:'opaque', band:'common', pattern:'haze', inner:'#E8806A', outer:'#3B4080', rim:'#1A1C3A', colors:F('#E8806A','#3B4080','#1A1C3A'), name:'Dusk Haze', sub:null, note:'Coral near the label fading out to indigo at the edge.'},
  'lagoon-haze': {family:'effects', finish:'translucent', band:'uncommon', pattern:'haze', inner:'#BFFFE6', outer:'#28868B', rim:'#123F42', colors:F('#BFFFE6','#28868B','#123F42'), name:'Lagoon Haze', sub:null, note:'See-through sea-green deepening to teal at the edge.'},
  'ember-haze': {family:'effects', finish:'opaque', band:'uncommon', pattern:'haze', inner:'#E8A33A', outer:'#6B1F1C', rim:'#3E1210', colors:F('#E8A33A','#6B1F1C','#3E1210'), name:'Ember Haze', sub:null, note:'Gold at the label glowing out to deep red.'},
  'lilac-haze': {family:'effects', finish:'translucent', band:'scarce', pattern:'haze', inner:'#F4F1FF', outer:'#7A62A0', rim:'#4A3A6B', colors:F('#F4F1FF','#7A62A0','#4A3A6B'), name:'Lilac Haze', sub:null, note:'See-through white fading out to lilac.'},
  'sunrise-haze': {family:'effects', finish:'opaque', band:'uncommon', pattern:'haze', inner:'#FFF59E', outer:'#C4302B', rim:'#5C1512', colors:F('#FFF59E','#C4302B','#5C1512'), name:'Sunrise Haze', sub:null, note:'Pale lemon at the label warming to red at the edge.'},
  'tide-haze': {family:'effects', finish:'translucent', band:'common', pattern:'haze', inner:'#E6E2DA', outer:'#2B5586', rim:'#122540', colors:F('#E6E2DA','#2B5586','#122540'), name:'Tide Haze', sub:null, note:'See-through chalk deepening to Prussian blue.'},
  'madder-spiral': {family:'effects', finish:'opaque', band:'common', pattern:'spiral', inks:['#9A3328', '#EBD999'], rim:'#5C1A14', colors:F('#9A3328','#EBD999','#5C1A14'), name:'Madder Spiral', sub:null, note:'Two arms of madder and ivory buff winding out from the label.'},
  'teal-spiral': {family:'effects', finish:'opaque', band:'uncommon', pattern:'spiral', inks:['#28868B', '#1A1716'], rim:'#0C0B0A', colors:F('#28868B','#1A1716','#0C0B0A'), name:'Teal Spiral', sub:null, note:'Teal and black, wound into a spiral.'},
  'rose-spiral': {family:'effects', finish:'opaque', band:'common', pattern:'spiral', inks:['#D97A96', '#E6E2DA'], rim:'#7A2E48', colors:F('#D97A96','#E6E2DA','#7A2E48'), name:'Rose Spiral', sub:null, note:'Pink and chalk turning out to the edge.'},
  'saffron-spiral': {family:'effects', finish:'opaque', band:'scarce', pattern:'spiral', inks:['#E8A33A', '#3B4080'], rim:'#1A1C3A', colors:F('#E8A33A','#3B4080','#1A1C3A'), name:'Saffron Spiral', sub:null, note:'Saffron and indigo, wound tight from the label.'},
  'coral-corona': {family:'effects', finish:'opaque', band:'common', pattern:'corona', ink:'#F5F5B8', inner:'#E8806A', outer:'#1A1716', rim:'#0C0B0A', colors:F('#E8806A','#1A1716','#0C0B0A'), name:'Coral Corona', sub:null, note:'A coral core in black, its edge sprayed with sulphur.'},
  'cobalt-corona': {family:'effects', finish:'opaque', band:'uncommon', pattern:'corona', ink:'#C4302B', inner:'#3660BE', outer:'#E6E2DA', rim:'#B9B5AC', colors:F('#3660BE','#E6E2DA','#B9B5AC'), name:'Cobalt Corona', sub:null, note:'A blue core in chalk, its edge sprayed with red.'},
  'verdigris-corona': {family:'effects', finish:'opaque', band:'uncommon', pattern:'corona', ink:'#E6E2DA', inner:'#5BAA99', outer:'#1E2229', rim:'#0C0D10', colors:F('#5BAA99','#1E2229','#0C0D10'), name:'Verdigris Corona', sub:null, note:'A sea-glass core in slate, its edge sprayed with chalk.'},
  'saffron-corona': {family:'effects', finish:'opaque', band:'scarce', pattern:'corona', ink:'#E6E2DA', inner:'#E8A33A', outer:'#5B1A3C', rim:'#2E0D1E', colors:F('#E8A33A','#5B1A3C','#2E0D1E'), name:'Saffron Corona', sub:null, note:'A gold core in plum, its edge sprayed with chalk.'},
  'rose-corona': {family:'effects', finish:'opaque', band:'common', pattern:'corona', ink:'#E6E2DA', inner:'#D97A96', outer:'#1A1716', rim:'#0C0B0A', colors:F('#D97A96','#1A1716','#0C0B0A'), name:'Rose Corona', sub:null, note:'A pink core in black, its edge sprayed with chalk.'},
  'sulphur-corona': {family:'effects', finish:'opaque', band:'uncommon', pattern:'corona', ink:'#C4302B', inner:'#F5F5B8', outer:'#2A6A4F', rim:'#102A20', colors:F('#F5F5B8','#2A6A4F','#102A20'), name:'Sulphur Corona', sub:null, note:'A pale yellow core in pine, its edge sprayed with red.'},
  'jet-bone-speckle': {family:'effects', finish:'opaque', band:'common', pattern:'speckle-split', inks:['#1A1716', '#DED7C7'], ink:'#C4302B', rim:'#0C0B0A', colors:F('#1A1716','#DED7C7','#0C0B0A'), name:'Jet & Bone Speckle', sub:null, note:'Black and bone split down the middle, flecked all over with red.'},
  'cobalt-sulphur-speckle': {family:'effects', finish:'opaque', band:'uncommon', pattern:'speckle-split', inks:['#3660BE', '#F5F5B8'], ink:'#1A1716', rim:'#1A2E5E', colors:F('#3660BE','#F5F5B8','#1A2E5E'), name:'Cobalt & Sulphur Speckle', sub:null, note:'Blue and pale yellow halves, flecked with black.'},
  'pine-coral-speckle': {family:'effects', finish:'opaque', band:'common', pattern:'speckle-split', inks:['#2A6A4F', '#E8806A'], ink:'#F4F1EA', rim:'#102A20', colors:F('#2A6A4F','#E8806A','#102A20'), name:'Pine & Coral Speckle', sub:null, note:'Evergreen and coral halves, flecked with white.'},
  'plum-rose-speckle': {family:'effects', finish:'opaque', band:'scarce', pattern:'speckle-split', inks:['#5B1A3C', '#E9B8C0'], ink:'#E8A33A', rim:'#2E0D1E', colors:F('#5B1A3C','#E9B8C0','#2E0D1E'), name:'Plum & Rose Speckle', sub:null, note:'Plum and soft pink halves, flecked with gold.'},

  // ---- PC1 (docs/76_PRESSINGS_388.md, Ken Dec 29): 58 more effects,
  // bringing the shelf from 142 to 200, most of them in the techniques
  // with the fewest. Most of their inks are the chart's own solids. ----
  'carmine-target': {family:'effects', finish:'opaque', band:'common', since:8, pattern:'target', base:'#CCCFED', ink:'#8D0034', rim:'#999BB2', colors:F('#8D0034','#CCCFED','#999BB2'), name:'Carmine Target', sub:null, note:'Three deep red bands on icy blue-white.'},
  'bottle-target': {family:'effects', finish:'opaque', band:'common', since:8, pattern:'target', base:'#E3CB7E', ink:'#0C5C14', rim:'#AA985F', colors:F('#0C5C14','#E3CB7E','#AA985F'), name:'Bottle Target', sub:null, note:'Three bottle-green bands on soft straw yellow.'},
  'chalk-target': {family:'effects', finish:'opaque', band:'common', since:8, pattern:'target', base:'#1A1716', ink:'#E6E2DA', rim:'#141111', colors:F('#E6E2DA','#1A1716','#141111'), name:'Chalk Target', sub:null, note:'Three white bands on black.'},
  'rust-target': {family:'effects', finish:'opaque', band:'common', since:8, pattern:'target', base:'#7F9DB0', ink:'#8B4A00', rim:'#5F7684', colors:F('#8B4A00','#7F9DB0','#5F7684'), name:'Rust Target', sub:null, note:'Three rust-brown bands on misty blue.'},
  'azurite-target': {family:'effects', finish:'opaque', band:'uncommon', since:8, pattern:'target', base:'#FFCDA6', ink:'#0087DA', rim:'#BF9A7D', colors:F('#0087DA','#FFCDA6','#BF9A7D'), name:'Azurite Target', sub:null, note:'Three clear blue bands on peach.'},
  'flamingo-target': {family:'effects', finish:'opaque', band:'uncommon', since:8, pattern:'target', base:'#00698C', ink:'#FF696D', rim:'#004F69', colors:F('#FF696D','#00698C','#004F69'), name:'Flamingo Target', sub:null, note:'Three hot pink bands on deep river blue.'},
  'absinthe-target': {family:'effects', finish:'opaque', band:'scarce', since:8, pattern:'target', base:'#5D005A', ink:'#A8F987', rim:'#460044', colors:F('#A8F987','#5D005A','#460044'), name:'Absinthe Target', sub:null, note:'Three pale green bands on dark purple.'},
  'peach-in-aubergine': {family:'effects', finish:'opaque', band:'common', since:8, pattern:'core', inner:'#FFCDA6', outer:'#3C2E48', rim:'#271E2F', colors:F('#FFCDA6','#3C2E48','#271E2F'), name:'Peach in Aubergine', sub:null, note:'A soft peach core inside a near-black purple rim.'},
  'turquoise-in-chestnut': {family:'effects', finish:'opaque', band:'common', since:8, pattern:'core', inner:'#49B8C4', outer:'#633206', rim:'#402104', colors:F('#49B8C4','#633206','#402104'), name:'Turquoise in Chestnut', sub:null, note:'A bright turquoise core inside a chestnut-brown rim.'},
  'chalk-in-vermilion': {family:'effects', finish:'opaque', band:'common', since:8, pattern:'core', inner:'#E6E2DA', outer:'#C4302B', rim:'#7F1F1C', colors:F('#E6E2DA','#C4302B','#7F1F1C'), name:'Chalk in Vermilion', sub:null, note:'A white core inside a bright red rim.'},
  'peony-in-bottle': {family:'effects', finish:'opaque', band:'uncommon', since:8, pattern:'core', inner:'#EE4593', outer:'#0C5C14', rim:'#083C0D', colors:F('#EE4593','#0C5C14','#083C0D'), name:'Peony in Bottle', sub:null, note:'A strong pink core inside a bottle-green rim.'},
  'flax-in-kingfisher': {family:'effects', finish:'opaque', band:'uncommon', since:8, pattern:'core', inner:'#E3CB7E', outer:'#00698C', rim:'#00445B', colors:F('#E3CB7E','#00698C','#00445B'), name:'Flax in Kingfisher', sub:null, note:'A straw-yellow core inside a deep river-blue rim.'},
  'byzantium-in-pistachio': {family:'effects', finish:'opaque', band:'scarce', since:8, pattern:'core', inner:'#5D005A', outer:'#C3D192', rim:'#7F885F', colors:F('#5D005A','#C3D192','#7F885F'), name:'Byzantium in Pistachio', sub:null, note:'A dark purple core inside a pale green rim.'},
  'jet-spiral': {family:'effects', finish:'opaque', band:'common', since:8, pattern:'spiral', inks:['#1A1716', '#E6E2DA'], rim:'#0E0D0C', colors:F('#1A1716','#E6E2DA','#0E0D0C'), name:'Jet Spiral', sub:null, note:'Black and white winding out from the label.'},
  'kingfisher-spiral': {family:'effects', finish:'opaque', band:'common', since:8, pattern:'spiral', inks:['#00698C', '#FFCDA6'], rim:'#003A4D', colors:F('#00698C','#FFCDA6','#003A4D'), name:'Kingfisher Spiral', sub:null, note:'Deep river blue and peach, turning together to the edge.'},
  'juniper-spiral': {family:'effects', finish:'opaque', band:'common', since:8, pattern:'spiral', inks:['#123E16', '#C3D192'], rim:'#0A220C', colors:F('#123E16','#C3D192','#0A220C'), name:'Juniper Spiral', sub:null, note:'Dark and pale green wound into one another.'},
  'carmine-spiral': {family:'effects', finish:'opaque', band:'uncommon', since:8, pattern:'spiral', inks:['#8D0034', '#FFBBCB'], rim:'#4E001D', colors:F('#8D0034','#FFBBCB','#4E001D'), name:'Carmine Spiral', sub:null, note:'Deep red and light pink arms, wound like a sweet.'},
  'larkspur-spiral': {family:'effects', finish:'opaque', band:'uncommon', since:8, pattern:'spiral', inks:['#6088FF', '#FFFCC4'], rim:'#354B8C', colors:F('#6088FF','#FFFCC4','#354B8C'), name:'Larkspur Spiral', sub:null, note:'Bright violet-blue and pale yellow, turning out from the label.'},
  'copper-spiral': {family:'effects', finish:'opaque', band:'scarce', since:8, pattern:'spiral', inks:['#D67217', '#043C4A'], rim:'#763F0D', colors:F('#D67217','#043C4A','#763F0D'), name:'Copper Spiral', sub:null, note:'Copper wound through very dark sea blue.'},
  'azurite-and-carnation-speckle': {family:'effects', finish:'opaque', band:'common', since:8, pattern:'speckle-split', inks:['#0087DA', '#FFBBCB'], ink:'#1A1716', rim:'#004A78', colors:F('#0087DA','#FFBBCB','#004A78'), name:'Azurite & Carnation Speckle', sub:null, note:'Clear blue and light pink halves, flecked with black.'},
  'juniper-and-flax-speckle': {family:'effects', finish:'opaque', band:'common', since:8, pattern:'speckle-split', inks:['#123E16', '#E3CB7E'], ink:'#F87841', rim:'#0A220C', colors:F('#123E16','#E3CB7E','#0A220C'), name:'Juniper & Flax Speckle', sub:null, note:'Dark green and straw halves, flecked with orange.'},
  'abyss-and-peach-speckle': {family:'effects', finish:'opaque', band:'common', since:8, pattern:'speckle-split', inks:['#043C4A', '#FFCDA6'], ink:'#FF696D', rim:'#022129', colors:F('#043C4A','#FFCDA6','#022129'), name:'Abyss & Peach Speckle', sub:null, note:'Dark sea blue and peach halves, flecked with hot pink.'},
  'iris-and-shell-speckle': {family:'effects', finish:'opaque', band:'uncommon', since:8, pattern:'speckle-split', inks:['#7F6DE0', '#FFE3DD'], ink:'#1A1716', rim:'#463C7B', colors:F('#7F6DE0','#FFE3DD','#463C7B'), name:'Iris & Shell Speckle', sub:null, note:'Violet and the palest pink, flecked with black.'},
  'chestnut-and-turquoise-speckle': {family:'effects', finish:'opaque', band:'uncommon', since:8, pattern:'speckle-split', inks:['#633206', '#49B8C4'], ink:'#E6E2DA', rim:'#361C03', colors:F('#633206','#49B8C4','#361C03'), name:'Chestnut & Turquoise Speckle', sub:null, note:'Brown and turquoise halves, flecked with white.'},
  'byzantium-and-spearmint-speckle': {family:'effects', finish:'opaque', band:'scarce', since:8, pattern:'speckle-split', inks:['#5D005A', '#51DB87'], ink:'#FFFCC4', rim:'#330032', colors:F('#5D005A','#51DB87','#330032'), name:'Byzantium & Spearmint Speckle', sub:null, note:'Dark purple and bright mint, flecked with pale yellow.'},
  'vermilion-ring': {family:'effects', finish:'opaque', band:'common', since:8, pattern:'ring', inner:'#C4302B', outer:'#A9B7BC', rim:'#6E777A', colors:F('#C4302B','#A9B7BC','#6E777A'), name:'Vermilion ring', sub:null, note:'A bright red ring set inside grey-green.'},
  'jet-ring': {family:'effects', finish:'opaque', band:'common', since:8, pattern:'ring', inner:'#1A1716', outer:'#FFBBCB', rim:'#A67A84', colors:F('#1A1716','#FFBBCB','#A67A84'), name:'Jet ring', sub:null, note:'A black ring set inside light pink.'},
  'kingfisher-ring': {family:'effects', finish:'opaque', band:'uncommon', since:8, pattern:'ring', inner:'#00698C', outer:'#B2A77B', rim:'#746D50', colors:F('#00698C','#B2A77B','#746D50'), name:'Kingfisher ring', sub:null, note:'A deep river-blue ring set inside biscuit.'},
  'absinthe-ring': {family:'effects', finish:'opaque', band:'uncommon', since:8, pattern:'ring', inner:'#A8F987', outer:'#3C2E48', rim:'#271E2F', colors:F('#A8F987','#3C2E48','#271E2F'), name:'Absinthe ring', sub:null, note:'A pale green ring set inside near-black purple.'},
  'tangerine-ring': {family:'effects', finish:'opaque', band:'scarce', since:8, pattern:'ring', inner:'#F87841', outer:'#6DB4FF', rim:'#4775A6', colors:F('#F87841','#6DB4FF','#4775A6'), name:'Tangerine ring', sub:null, note:'An orange ring set inside clear sky blue.'},
  'bottle-quad': {family:'effects', finish:'opaque', band:'common', since:8, pattern:'quad', inks:['#0C5C14', '#FFBBCB'], rim:'#07330B', colors:F('#0C5C14','#FFBBCB','#07330B'), name:'Bottle Quad', sub:null, note:'Four quarters of bottle green and light pink.'},
  'rust-quad': {family:'effects', finish:'opaque', band:'common', since:8, pattern:'quad', inks:['#8B4A00', '#7F9DB0'], rim:'#4C2900', colors:F('#8B4A00','#7F9DB0','#4C2900'), name:'Rust Quad', sub:null, note:'Rust brown and misty blue in four quarters.'},
  orchard: {family:'effects', finish:'opaque', band:'uncommon', since:8, pattern:'quad', inks:['#62AD34', '#8D0034', '#E3CB7E', '#633206'], rim:'#2E1803', colors:F('#62AD34','#8D0034','#2E1803'), name:'Orchard', sub:null, note:'A quarter each of apple green, deep red, straw and chestnut.'},
  sweetshop: {family:'effects', finish:'opaque', band:'scarce', since:8, pattern:'quad', inks:['#FFBBCB', '#BFFFD9', '#FFFCC4', '#C5ABFB'], rim:'#9C86C4', colors:F('#FFBBCB','#BFFFD9','#9C86C4'), name:'Sweetshop', sub:null, note:'A quarter each of light pink, pale mint, pale yellow and lilac.'},
  'jet-butterfly': {family:'effects', finish:'opaque', band:'common', since:8, pattern:'butterfly', inks:['#1A1716', '#DED7C7'], rim:'#0E0D0C', colors:F('#1A1716','#DED7C7','#0E0D0C'), name:'Jet Butterfly', sub:null, note:'A black ink blot mirrored across pale bone.'},
  'raspberry-butterfly': {family:'effects', finish:'opaque', band:'common', since:8, pattern:'butterfly', inks:['#CE455D', '#FFCDA6'], rim:'#712633', colors:F('#CE455D','#FFCDA6','#712633'), name:'Raspberry Butterfly', sub:null, note:'A raspberry blot, the same on both sides, on peach.'},
  'kingfisher-butterfly': {family:'effects', finish:'opaque', band:'uncommon', since:8, pattern:'butterfly', inks:['#00698C', '#BFFFD9'], rim:'#003A4D', colors:F('#00698C','#BFFFD9','#003A4D'), name:'Kingfisher Butterfly', sub:null, note:'Deep river blue mirrored across pale mint.'},
  'byzantium-butterfly': {family:'effects', finish:'opaque', band:'scarce', since:8, pattern:'butterfly', inks:['#5D005A', '#A9BCFF'], rim:'#330032', colors:F('#5D005A','#A9BCFF','#330032'), name:'Byzantium Butterfly', sub:null, note:'Dark purple wings on soft blue-violet.'},
  'meadow-haze': {family:'effects', finish:'opaque', band:'common', since:8, pattern:'haze', inner:'#E3CB7E', outer:'#0C5C14', rim:'#083C0D', colors:F('#E3CB7E','#0C5C14','#083C0D'), name:'Meadow Haze', sub:null, note:'Straw yellow at the label deepening to bottle green.'},
  'cyclamen-haze': {family:'effects', finish:'opaque', band:'common', since:8, pattern:'haze', inner:'#FFE3DD', outer:'#B94884', rim:'#782F56', colors:F('#FFE3DD','#B94884','#782F56'), name:'Cyclamen Haze', sub:null, note:'The palest pink at the label deepening to cyclamen.'},
  'nectar-haze': {family:'effects', finish:'translucent', band:'uncommon', since:8, pattern:'haze', inner:'#FFCDA6', outer:'#CE455D', rim:'#862D3C', colors:F('#FFCDA6','#CE455D','#862D3C'), name:'Nectar Haze', sub:null, note:'See-through peach deepening to raspberry.'},
  'midnight-haze': {family:'effects', finish:'opaque', band:'scarce', since:8, pattern:'haze', inner:'#6088FF', outer:'#1A1716', rim:'#110F0E', colors:F('#6088FF','#1A1716','#110F0E'), name:'Midnight Haze', sub:null, note:'Bright violet-blue at the label going out to black.'},
  'carmine-corona': {family:'effects', finish:'opaque', band:'common', since:8, pattern:'corona', ink:'#1A1716', inner:'#8D0034', outer:'#B2A77B', rim:'#746D50', colors:F('#8D0034','#B2A77B','#746D50'), name:'Carmine Corona', sub:null, note:'A deep red core in biscuit, its edge sprayed with black.'},
  'flax-corona': {family:'effects', finish:'opaque', band:'common', since:8, pattern:'corona', ink:'#F87841', inner:'#E3CB7E', outer:'#585164', rim:'#393541', colors:F('#E3CB7E','#585164','#393541'), name:'Flax Corona', sub:null, note:'A straw core in dark violet-grey, its edge sprayed with orange.'},
  'kingfisher-corona': {family:'effects', finish:'opaque', band:'uncommon', since:8, pattern:'corona', ink:'#5D005A', inner:'#00698C', outer:'#FFBBCB', rim:'#A67A84', colors:F('#00698C','#FFBBCB','#A67A84'), name:'Kingfisher Corona', sub:null, note:'A river-blue core in light pink, its edge sprayed with purple.'},
  'lilac-corona': {family:'effects', finish:'opaque', band:'scarce', since:8, pattern:'corona', ink:'#FFFCC4', inner:'#C5ABFB', outer:'#123E16', rim:'#0C280E', colors:F('#C5ABFB','#123E16','#0C280E'), name:'Lilac Corona', sub:null, note:'A lilac core in dark green, its edge sprayed with pale yellow.'},
  'fern-smoke': {family:'effects', finish:'translucent', band:'common', since:8, pattern:'smoke', tones:['#4A6A3C', '#71945F', '#26381E'], drift:'#C3D192', rim:'#26381E', colors:F('#4A6A3C','#71945F','#26381E'), name:'Fern Smoke', sub:null, note:'A see-through green haze, like mist under trees.'},
  'cerulean-smoke': {family:'effects', finish:'translucent', band:'uncommon', since:8, pattern:'smoke', tones:['#1F6E9C', '#3DA9DA', '#0F3A56'], drift:'#C4EAFF', rim:'#0F3A56', colors:F('#1F6E9C','#3DA9DA','#0F3A56'), name:'Cerulean Smoke', sub:null, note:'A see-through sky-blue haze.'},
  'copper-galaxy': {family:'effects', finish:'opaque', band:'uncommon', since:8, pattern:'galaxy', tones:['#5A2C08', '#A8580F'], specks:['#FFFCC4', '#55FFE8'], rim:'#2E1604', colors:F('#5A2C08','#A8580F','#2E1604'), name:'Copper Galaxy', sub:null, note:'A dark copper swirl flecked with pale yellow and sea-green.'},
  'shell-galaxy': {family:'effects', finish:'opaque', band:'scarce', since:8, pattern:'galaxy', tones:['#FFE3DD', '#FFBBCB'], specks:['#8D0034', '#1A1716'], rim:'#D99AA8', colors:F('#FFE3DD','#FFBBCB','#D99AA8'), name:'Shell Galaxy', sub:null, note:'A pale pink swirl with red and black specks, the only light galaxy.'},
  'pear-burst': {family:'effects', finish:'opaque', band:'common', since:8, pattern:'burst', base:'#123E16', ink:'#ABB041', rim:'#0E2F11', colors:F('#123E16','#123E16','#0E2F11'), name:'Pear Burst', sub:null, note:'Yellow-green rays fanning out across dark green.'},
  'seafoam-burst': {family:'effects', finish:'opaque', band:'uncommon', since:8, pattern:'burst', base:'#043C4A', ink:'#55FFE8', rim:'#032D38', colors:F('#043C4A','#043C4A','#032D38'), name:'Seafoam Burst', sub:null, note:'Bright sea-green rays fanning out across dark sea blue.'},
  'shell-cloud': {family:'effects', finish:'translucent', band:'common', since:8, pattern:'cloud', base:'#CE455D', ink:'#FFE3DD', rim:'#9B3446', colors:F('#CE455D','#CE455D','#9B3446'), name:'Shell Cloud', sub:null, note:'The palest pink islands in see-through raspberry.'},
  'juniper-cloud': {family:'effects', finish:'translucent', band:'uncommon', since:8, pattern:'cloud', base:'#A8F987', ink:'#123E16', rim:'#7EBB65', colors:F('#A8F987','#A8F987','#7EBB65'), name:'Juniper Cloud', sub:null, note:'Dark green islands in see-through pale green.'},
  'kingfisher-shell-flamingo': {family:'effects', finish:'opaque', band:'common', since:8, pattern:'tri-split', inks:['#00698C', '#FFE3DD', '#FF696D'], rim:'#003A4D', colors:F('#00698C','#FFE3DD','#003A4D'), name:'Kingfisher Shell Flamingo', sub:null, note:'River blue and hot pink either side of the palest pink band.'},
  'byzantium-peach-juniper': {family:'effects', finish:'opaque', band:'uncommon', since:8, pattern:'tri-split', inks:['#5D005A', '#FFCDA6', '#123E16'], rim:'#330032', colors:F('#5D005A','#FFCDA6','#330032'), name:'Byzantium Peach Juniper', sub:null, note:'Dark purple and dark green around a peach middle band.'},
  'iris-pinwheel': {family:'effects', finish:'opaque', band:'common', since:8, pattern:'pinwheel', inks:['#7F6DE0', '#FFFCC4'], rim:'#463C7B', colors:F('#7F6DE0','#FFFCC4','#463C7B'), name:'Iris Pinwheel', sub:null, note:'Violet and pale yellow in six wedges.'},
  'peony-pinwheel': {family:'effects', finish:'opaque', band:'uncommon', since:8, pattern:'pinwheel', inks:['#EE4593', '#1A1716'], rim:'#832651', colors:F('#EE4593','#1A1716','#832651'), name:'Peony Pinwheel', sub:null, note:'Strong pink and black, cut into six wedges.'},

  // ---- DP1 (docs/84_DYED_AND_POURED.md, Ken Jan 2): 25 pours and 25 tie
  // dyes, two new techniques, painted in pressing-dye.js. A pour is `base`
  // with `inks` lying in it; a tie dye is `inks` in the order the cloth took
  // them, by how it was folded (`fold`). ----
  'magenta-yellow': {family:'effects', finish:'opaque', band:'common', since:9, pattern:'pour', base:'#C2356F', inks:['#E3CF5C'], rim:'#6B1D3D', colors:F('#E3CF5C','#C2356F','#6B1D3D'), name:'Magenta & Yellow', sub:null, note:'Soft yellow poured into deep pink, torn where it reached the rim.'},
  'cobalt-coral-pour': {family:'effects', finish:'opaque', band:'common', since:9, pattern:'pour', base:'#3660BE', inks:['#E8806A'], rim:'#1E3569', colors:F('#E8806A','#3660BE','#1E3569'), name:'Cobalt & Coral Pour', sub:null, note:'Coral run out across strong blue.'},
  'black-bone': {family:'effects', finish:'opaque', band:'common', since:9, pattern:'pour', base:'#1A1716', inks:['#DED7C7'], rim:'#0E0D0C', colors:F('#DED7C7','#1A1716','#0E0D0C'), name:'Black & Bone', sub:null, note:'Off-white pooled on black, its edges thinning to grey.'},
  'indigo-saffron': {family:'effects', finish:'opaque', band:'uncommon', since:9, pattern:'pour', base:'#3B4080', inks:['#E8A33A'], rim:'#202346', colors:F('#E8A33A','#3B4080','#202346'), name:'Indigo & Saffron', sub:null, note:'Gold poured over a dusky blue.'},
  'pine-pink': {family:'effects', finish:'opaque', band:'uncommon', since:9, pattern:'pour', base:'#2A6A4F', inks:['#F0A9BE'], rim:'#173A2B', colors:F('#F0A9BE','#2A6A4F','#173A2B'), name:'Pine & Pink', sub:null, note:'Soft pink lying in forest green.'},
  'terracotta-sea-green': {family:'effects', finish:'opaque', band:'uncommon', since:9, pattern:'pour', base:'#A8452B', inks:['#7CC6BE'], rim:'#5C2618', colors:F('#7CC6BE','#A8452B','#5C2618'), name:'Terracotta & Sea Green', sub:null, note:'Pale sea green on baked clay.'},
  'pale-yellow-teal-red': {family:'effects', finish:'opaque', band:'scarce', since:9, pattern:'pour', base:'#F5F5B8', inks:['#28868B', '#C4302B'], rim:'#878765', colors:F('#28868B','#F5F5B8','#878765'), name:'Pale Yellow, Teal & Red', sub:null, note:'Teal and red, each in its own pools on the palest yellow.'},
  'plum-saffron-sage': {family:'effects', finish:'opaque', band:'scarce', since:9, pattern:'pour', base:'#5B1A3C', inks:['#E8A33A', '#9FB8A4'], rim:'#320E21', colors:F('#E8A33A','#5B1A3C','#320E21'), name:'Plum, Saffron & Sage', sub:null, note:'Gold and grey-green poured into dark plum.'},
  'olive-lilac': {family:'effects', finish:'opaque', band:'common', since:9, pattern:'pour', base:'#6B7433', inks:['#D3C2F5'], rim:'#3B401C', colors:F('#D3C2F5','#6B7433','#3B401C'), name:'Olive & Lilac', sub:null, note:'Pale violet spilled on olive.'},
  'aquamarine-carmine-indigo': {family:'effects', finish:'opaque', band:'scarce', since:9, pattern:'pour', base:'#8FD3CF', inks:['#A42145', '#2C2F5E'], rim:'#4F7472', colors:F('#A42145','#8FD3CF','#4F7472'), name:'Aquamarine, Carmine & Indigo', sub:null, note:'Deep red and dark blue, adrift in pale sea green.'},
  'bottle-peony': {family:'effects', finish:'opaque', band:'common', since:9, pattern:'pour', base:'#256F26', inks:['#FF5BA7'], rim:'#143D15', colors:F('#FF5BA7','#256F26','#143D15'), name:'Bottle & Peony', sub:null, note:'Strong pink poured into bottle green.'},
  'larkspur-tangerine': {family:'effects', finish:'opaque', band:'common', since:9, pattern:'pour', base:'#4670DD', inks:['#FF8C53'], rim:'#263E7A', colors:F('#FF8C53','#4670DD','#263E7A'), name:'Larkspur & Tangerine', sub:null, note:'Bright orange on flower blue.'},
  'aubergine-absinthe': {family:'effects', finish:'opaque', band:'uncommon', since:9, pattern:'pour', base:'#3F2C50', inks:['#91DD73'], rim:'#23182C', colors:F('#91DD73','#3F2C50','#23182C'), name:'Aubergine & Absinthe', sub:null, note:'A sharp green loose in near-black purple.'},
  'rust-lagoon': {family:'effects', finish:'opaque', band:'uncommon', since:9, pattern:'pour', base:'#A25C15', inks:['#00D1E1'], rim:'#59330C', colors:F('#00D1E1','#A25C15','#59330C'), name:'Rust & Lagoon', sub:null, note:'Bright water blue on rusted iron.'},
  'raspberry-powder-blue': {family:'effects', finish:'opaque', band:'common', since:9, pattern:'pour', base:'#AD2E48', inks:['#CFE4F2'], rim:'#5F1928', colors:F('#CFE4F2','#AD2E48','#5F1928'), name:'Raspberry & Powder Blue', sub:null, note:'The palest blue poured into berry red.'},
  'jade-shell': {family:'effects', finish:'opaque', band:'common', since:9, pattern:'pour', base:'#008E75', inks:['#FFF0EA'], rim:'#004E40', colors:F('#FFF0EA','#008E75','#004E40'), name:'Jade & Shell', sub:null, note:'Shell white washed over jade.'},
  'cerulean-flax': {family:'effects', finish:'opaque', band:'common', since:9, pattern:'pour', base:'#20ACE0', inks:['#FAE091'], rim:'#125F7B', colors:F('#FAE091','#20ACE0','#125F7B'), name:'Cerulean & Flax', sub:null, note:'Straw yellow run into sky blue.'},
  'wisteria-chalk': {family:'effects', finish:'opaque', band:'uncommon', since:9, pattern:'pour', base:'#9352C4', inks:['#F4F1EA'], rim:'#512D6C', colors:F('#F4F1EA','#9352C4','#512D6C'), name:'Wisteria & Chalk', sub:null, note:'Chalk white settling in violet.'},
  'umber-peach': {family:'effects', finish:'opaque', band:'common', since:9, pattern:'pour', base:'#5E3E25', inks:['#FFD2A4'], rim:'#342214', colors:F('#FFD2A4','#5E3E25','#342214'), name:'Umber & Peach', sub:null, note:'Peach pooled on dark brown earth.'},
  'petrol-persimmon': {family:'effects', finish:'opaque', band:'uncommon', since:9, pattern:'pour', base:'#204A52', inks:['#FFB98C'], rim:'#12292D', colors:F('#FFB98C','#204A52','#12292D'), name:'Petrol & Persimmon', sub:null, note:'Soft orange on deep blue-green.'},
  'garnet-carnation': {family:'effects', finish:'opaque', band:'uncommon', since:9, pattern:'pour', base:'#5C1522', inks:['#FFB9D2'], rim:'#330C13', colors:F('#FFB9D2','#5C1522','#330C13'), name:'Garnet & Carnation', sub:null, note:'Pale pink in the darkest red.'},
  'abyss-seafoam-coral': {family:'effects', finish:'opaque', band:'scarce', since:9, pattern:'pour', base:'#1C4E5C', inks:['#40E2CD', '#E8806A'], rim:'#0F2B33', colors:F('#40E2CD','#1C4E5C','#0F2B33'), name:'Abyss, Seafoam & Coral', sub:null, note:'Bright foam green and coral over deep water.'},
  'bone-jet-vermilion': {family:'effects', finish:'opaque', band:'uncommon', since:9, pattern:'pour', base:'#F1EDE3', inks:['#1A1716', '#D94A32'], rim:'#85827D', colors:F('#1A1716','#F1EDE3','#85827D'), name:'Bone, Jet & Vermilion', sub:null, note:'Black and bright red spilled on bone white.'},
  'lilac-indigo-pear': {family:'effects', finish:'opaque', band:'uncommon', since:9, pattern:'pour', base:'#AA92DC', inks:['#2C2F5E', '#D3D760'], rim:'#5E5079', colors:F('#2C2F5E','#AA92DC','#5E5079'), name:'Lilac, Indigo & Pear', sub:null, note:'Dark blue and yellow-green poured on lilac.'},
  'peach-magenta-cobalt': {family:'effects', finish:'opaque', band:'scarce', since:9, pattern:'pour', base:'#FFE2BA', inks:['#A93B9F', '#2A4FA0'], rim:'#8C7C66', colors:F('#A93B9F','#FFE2BA','#8C7C66'), name:'Peach, Magenta & Cobalt', sub:null, note:'Magenta and blue run together on pale peach.'},
  'sunday-rainbow': {family:'effects', finish:'opaque', band:'common', since:9, pattern:'dye', fold:'spiral', inks:['#C4302B', '#E8A33A', '#F0DE4F', '#2A8F5C', '#2F5DC0', '#6B2F8F'], rim:'#2A2120', colors:F('#E8A33A','#C4302B','#6C1A18'), name:'Sunday Rainbow', sub:null, note:'Six colors wound out from the middle, the one everybody made first.'},
  'sherbet-twist': {family:'effects', finish:'opaque', band:'common', since:9, pattern:'dye', fold:'spiral', inks:['#FF8C53', '#FFB0A8', '#FAE091', '#FF5BA7'], twist:6.5, rim:'#2A2120', colors:F('#FFB0A8','#FF8C53','#8C4D2E'), name:'Sherbet Twist', sub:null, note:'Orange, pink and lemon, twisted tight.'},
  'deep-pool': {family:'effects', finish:'opaque', band:'common', since:9, pattern:'dye', fold:'spiral', inks:['#1E3A8A', '#0084AC', '#40E2CD', '#C4FFDE'], twist:4, rim:'#2A2120', colors:F('#0084AC','#1E3A8A','#10204C'), name:'Deep Pool', sub:null, note:'Blue at its darkest to the palest green, wound slowly.'},
  'campfire-twist': {family:'effects', finish:'opaque', band:'uncommon', since:9, pattern:'dye', fold:'spiral', inks:['#5C1522', '#D94A32', '#FF8C53', '#FAE091'], arms:2, twist:4.4, rim:'#2A2120', colors:F('#D94A32','#5C1522','#330C13'), name:'Campfire Twist', sub:null, note:'Two arms of ember red and flame, turning together.'},
  'grape-soda': {family:'effects', finish:'opaque', band:'common', since:9, pattern:'dye', fold:'spiral', inks:['#6D4198', '#FF5BA7', '#349BF1'], off:0.46, rim:'#2A2120', colors:F('#FF5BA7','#6D4198','#3C2454'), name:'Grape Soda', sub:null, note:'Purple, pink and blue, twisted around a point off the middle.'},
  creekside: {family:'effects', finish:'opaque', band:'uncommon', since:9, pattern:'dye', fold:'spiral', inks:['#1E4D3A', '#91DD73', '#2F9BA8', '#D8E7A6'], off:0.46, twist:7, rim:'#2A2120', colors:F('#91DD73','#1E4D3A','#102A20'), name:'Creekside', sub:null, note:'Greens and creek blue, wound about a point near the edge.'},
  'sunrise-rings': {family:'effects', finish:'opaque', band:'common', since:9, pattern:'dye', fold:'rings', inks:['#FAE091', '#FF8C53', '#D94A32', '#831783'], rim:'#2A2120', colors:F('#FF8C53','#FAE091','#8A7B50'), name:'Sunrise Rings', sub:null, note:'Yellow through orange and red to purple, ring after ring.'},
  'rain-barrel': {family:'effects', finish:'opaque', band:'common', since:9, pattern:'dye', fold:'rings', inks:['#CFE4F2', '#349BF1', '#1E3A8A'], rings:6.5, rim:'#2A2120', colors:F('#349BF1','#CFE4F2','#727D85'), name:'Rain Barrel', sub:null, note:'Close rings of blue, as if something had just dropped in.'},
  'melon-rings': {family:'effects', finish:'opaque', band:'uncommon', since:9, pattern:'dye', fold:'rings', inks:['#FF7D80', '#FFF0EA', '#3CBF72', '#256F26'], rings:4.4, rim:'#2A2120', colors:F('#FFF0EA','#FF7D80','#8C4546'), name:'Melon Rings', sub:null, note:'Red flesh, white rind and green skin, over again.'},
  planetarium: {family:'effects', finish:'opaque', band:'uncommon', since:9, pattern:'dye', fold:'rings', inks:['#2C2F5E', '#A362D1', '#FFD1FF'], rings:7, pleats:36, rim:'#2A2120', colors:F('#A362D1','#2C2F5E','#181A34'), name:'Planetarium', sub:null, note:'Dark blue, violet and pale pink in narrow rings.'},
  fairground: {family:'effects', finish:'opaque', band:'common', since:9, pattern:'dye', fold:'rays', inks:['#C4302B', '#F0DE4F', '#20ACE0'], rays:9, rim:'#2A2120', colors:F('#F0DE4F','#C4302B','#6C1A18'), name:'Fairground', sub:null, note:'Red, yellow and blue fanned out from the label.'},
  'sunflower-field': {family:'effects', finish:'opaque', band:'common', since:9, pattern:'dye', fold:'rays', inks:['#E8A33A', '#784317', '#FAE091'], rays:12, rim:'#2A2120', colors:F('#784317','#E8A33A','#805A20'), name:'Sunflower Field', sub:null, note:'Gold and seed brown in a dozen rays.'},
  'peacock-fan': {family:'effects', finish:'opaque', band:'uncommon', since:9, pattern:'dye', fold:'rays', inks:['#0084AC', '#00B190', '#6557C0'], rays:6, rim:'#2A2120', colors:F('#00B190','#0084AC','#00495F'), name:'Peacock Fan', sub:null, note:'Broad rays of teal, green and violet.'},
  'garden-star': {family:'effects', finish:'opaque', band:'common', since:9, pattern:'dye', fold:'star', inks:['#F0DE4F', '#2E8B57', '#2F5DC0', '#831783'], points:6, rim:'#2A2120', colors:F('#2E8B57','#F0DE4F','#847A2B'), name:'Garden Star', sub:null, note:'A six-pointed star in four garden colors.'},
  hibiscus: {family:'effects', finish:'opaque', band:'uncommon', since:9, pattern:'dye', fold:'star', inks:['#FAE091', '#FF5BA7', '#A42145', '#1E4D3A'], points:5, petal:2, rim:'#2A2120', colors:F('#FF5BA7','#FAE091','#8A7B50'), name:'Hibiscus', sub:null, note:'Five long petals, pink and deep red, on green.'},
  'church-window': {family:'effects', finish:'opaque', band:'scarce', since:9, pattern:'dye', fold:'star', inks:['#E8A33A', '#A42145', '#1E3A8A', '#2E8B57'], points:8, rings:5, rim:'#2A2120', colors:F('#A42145','#E8A33A','#805A20'), name:'Church Window', sub:null, note:'Eight points of gold, red, blue and green, like leaded glass.'},
  'frost-flower': {family:'effects', finish:'opaque', band:'uncommon', since:9, pattern:'dye', fold:'star', inks:['#CFE4F2', '#8A7BD8', '#2A4FA0'], points:6, white:0.75, rim:'#2A2120', colors:F('#8A7BD8','#CFE4F2','#727D85'), name:'Frost Flower', sub:null, note:'A pale star left mostly bare, edged in cold blue.'},
  'porch-awning': {family:'effects', finish:'opaque', band:'common', since:9, pattern:'dye', fold:'rows', inks:['#D94A32', '#FFF0EA', '#2B4A7A'], bands:3.6, rim:'#2A2120', colors:F('#FFF0EA','#D94A32','#77291C'), name:'Porch Awning', sub:null, note:'Red, cream and navy, pleated in rows.'},
  'sea-wall': {family:'effects', finish:'opaque', band:'uncommon', since:9, pattern:'dye', fold:'rows', inks:['#1C4E5C', '#8FD3CF', '#FFE2BA'], bands:4.4, jag:0.9, rim:'#2A2120', colors:F('#8FD3CF','#1C4E5C','#0F2B33'), name:'Sea Wall', sub:null, note:'Rows of deep and pale water against sand.'},
  'tiger-lily': {family:'effects', finish:'opaque', band:'uncommon', since:9, pattern:'dye', fold:'rows', inks:['#FF8C53', '#7A3010', '#FAE091'], bands:5, jag:1.1, rim:'#2A2120', colors:F('#7A3010','#FF8C53','#8C4D2E'), name:'Tiger Lily', sub:null, note:'Orange and dark brown in ragged rows.'},
  'indigo-knots': {family:'effects', finish:'opaque', band:'common', since:9, pattern:'dye', fold:'knots', inks:['#26357E', '#4C6FB8'], white:0.75, rim:'#2A2120', colors:F('#4C6FB8','#26357E','#151D45'), name:'Indigo Knots', sub:null, note:'White rings where the string held, in two blues.'},
  'madder-knots': {family:'effects', finish:'opaque', band:'uncommon', since:9, pattern:'dye', fold:'knots', inks:['#8A2E2A', '#D3694A'], knots:10, white:0.75, rim:'#2A2120', colors:F('#D3694A','#8A2E2A','#4C1917'), name:'Madder Knots', sub:null, note:'Ten tied knots in root red and clay.'},
  'crumpled-meadow': {family:'effects', finish:'opaque', band:'common', since:9, pattern:'dye', fold:'scrunch', inks:['#76C247', '#FAE091', '#FF5BA7'], rim:'#2A2120', colors:F('#FAE091','#76C247','#416B27'), name:'Crumpled Meadow', sub:null, note:'Grass green, straw and pink, scrunched up by hand.'},
  'storm-glass': {family:'effects', finish:'opaque', band:'scarce', since:9, pattern:'dye', fold:'scrunch', inks:['#3E4A5C', '#93B2C5', '#6557C0'], white:0.7, rim:'#2A2120', colors:F('#93B2C5','#3E4A5C','#222933'), name:'Storm Glass', sub:null, note:'Grey, pale blue and violet, scrunched and barely dyed.'},
  'bleached-black': {family:'effects', finish:'opaque', band:'scarce', since:9, pattern:'dye', fold:'scrunch', inks:['#1A1716', '#1F1A18', '#B8703C'], cloth:'#E5B58A', white:0.7, rim:'#2A2120', colors:F('#B8703C','#1A1716','#0E0D0C'), name:'Bleached Black', sub:null, note:'Black cloth with the color taken out of it, down to rust and tan.'},

  // ---- PS2 (docs/59_PRESSINGS_250.md, Ken Dec 20): the 26 signs, earned
  // by listening, never drawn from the file. Twelve full play-throughs earn
  // an album its signs from its release date (record-art/signs.js): its
  // Chinese animal from the year, its constellation when the tags carry the
  // month and day, and Yin Yang or the Bagua when there's no date at all.
  // Painted in pressing-paint.js (constellation, seal, taijitu, bagua). ----
  'sign-aries': {family:'sign', group:'constellation', finish:'opaque', band:null, pattern:'constellation', figure:'aries', element:'fire', sky:['#3A1812','#140806'], tint:'#F0A070', rim:'#140806', colors:F('#3A1812','#F0A070','#140806'), name:'Aries', sub:'Mar 21 to Apr 19', note:'The ram: four stars in a hook, Hamal the brightest.'},
  'sign-taurus': {family:'sign', group:'constellation', finish:'opaque', band:null, pattern:'constellation', figure:'taurus', element:'earth', sky:['#22301C','#0A1008'], tint:'#C9D48A', rim:'#0A1008', colors:F('#22301C','#C9D48A','#0A1008'), name:'Taurus', sub:'Apr 20 to May 20', note:'The bull: the Hyades V, red Aldebaran and the Pleiades.'},
  'sign-gemini': {family:'sign', group:'constellation', finish:'opaque', band:null, pattern:'constellation', figure:'gemini', element:'air', sky:['#2A3560','#0C1024'], tint:'#B9D9EB', rim:'#0C1024', colors:F('#2A3560','#B9D9EB','#0C1024'), name:'Gemini', sub:'May 21 to Jun 20', note:'The twins: Castor and Pollux side by side.'},
  'sign-cancer': {family:'sign', group:'constellation', finish:'opaque', band:null, pattern:'constellation', figure:'cancer', element:'water', sky:['#123A44','#06141A'], tint:'#8FE0D8', rim:'#06141A', colors:F('#123A44','#8FE0D8','#06141A'), name:'Cancer', sub:'Jun 21 to Jul 22', note:'The crab: a faint upside-down Y.'},
  'sign-leo': {family:'sign', group:'constellation', finish:'opaque', band:null, pattern:'constellation', figure:'leo', element:'fire', sky:['#3A1812','#140806'], tint:'#F0A070', rim:'#140806', colors:F('#3A1812','#F0A070','#140806'), name:'Leo', sub:'Jul 23 to Aug 22', note:'The lion: the sickle and Regulus, Denebola at the tail.'},
  'sign-virgo': {family:'sign', group:'constellation', finish:'opaque', band:null, pattern:'constellation', figure:'virgo', element:'earth', sky:['#22301C','#0A1008'], tint:'#C9D48A', rim:'#0A1008', colors:F('#22301C','#C9D48A','#0A1008'), name:'Virgo', sub:'Aug 23 to Sep 22', note:'The maiden, with Spica at her hand.'},
  'sign-libra': {family:'sign', group:'constellation', finish:'opaque', band:null, pattern:'constellation', figure:'libra', element:'air', sky:['#2A3560','#0C1024'], tint:'#B9D9EB', rim:'#0C1024', colors:F('#2A3560','#B9D9EB','#0C1024'), name:'Libra', sub:'Sep 23 to Oct 22', note:'The scales.'},
  'sign-scorpius': {family:'sign', group:'constellation', finish:'opaque', band:null, pattern:'constellation', figure:'scorpius', element:'water', sky:['#123A44','#06141A'], tint:'#8FE0D8', rim:'#06141A', colors:F('#123A44','#8FE0D8','#06141A'), name:'Scorpio', sub:'Oct 23 to Nov 21', note:'The scorpion, its curled tail and red Antares.'},
  'sign-sagittarius': {family:'sign', group:'constellation', finish:'opaque', band:null, pattern:'constellation', figure:'sagittarius', element:'fire', sky:['#3A1812','#140806'], tint:'#F0A070', rim:'#140806', colors:F('#3A1812','#F0A070','#140806'), name:'Sagittarius', sub:'Nov 22 to Dec 21', note:'The archer, drawn as the teapot.'},
  'sign-capricornus': {family:'sign', group:'constellation', finish:'opaque', band:null, pattern:'constellation', figure:'capricornus', element:'earth', sky:['#22301C','#0A1008'], tint:'#C9D48A', rim:'#0A1008', colors:F('#22301C','#C9D48A','#0A1008'), name:'Capricorn', sub:'Dec 22 to Jan 19', note:'The sea-goat.'},
  'sign-aquarius': {family:'sign', group:'constellation', finish:'opaque', band:null, pattern:'constellation', figure:'aquarius', element:'air', sky:['#2A3560','#0C1024'], tint:'#B9D9EB', rim:'#0C1024', colors:F('#2A3560','#B9D9EB','#0C1024'), name:'Aquarius', sub:'Jan 20 to Feb 18', note:'The water-bearer and his stream.'},
  'sign-pisces': {family:'sign', group:'constellation', finish:'opaque', band:null, pattern:'constellation', figure:'pisces', element:'water', sky:['#123A44','#06141A'], tint:'#8FE0D8', rim:'#06141A', colors:F('#123A44','#8FE0D8','#06141A'), name:'Pisces', sub:'Feb 19 to Mar 20', note:'The two fish, tied at the cord.'},
  'year-rat': {family:'sign', group:'animal', finish:'opaque', band:null, pattern:'seal', glyph:'鼠', element:'water', body:'#1C2A44', deep:'#0E1628', ink:'#D9B45A', ring:'#D9B45A', rim:'#0E1628', colors:F('#1C2A44','#D9B45A','#0E1628'), name:'Rat', sub:null, note:"鼠, in water lacquer, water being the rat's fixed element."},
  'year-ox': {family:'sign', group:'animal', finish:'opaque', band:null, pattern:'seal', glyph:'牛', element:'earth', body:'#B8862E', deep:'#6E4A14', ink:'#3A2408', ring:'#4A2E0C', rim:'#6E4A14', colors:F('#B8862E','#3A2408','#6E4A14'), name:'Ox', sub:null, note:"牛, in earth lacquer, earth being the ox's fixed element."},
  'year-tiger': {family:'sign', group:'animal', finish:'opaque', band:null, pattern:'seal', glyph:'虎', element:'wood', body:'#2A6A4F', deep:'#123A2A', ink:'#D9B45A', ring:'#D9B45A', rim:'#123A2A', colors:F('#2A6A4F','#D9B45A','#123A2A'), name:'Tiger', sub:null, note:"虎, in wood lacquer, wood being the tiger's fixed element."},
  'year-rabbit': {family:'sign', group:'animal', finish:'opaque', band:null, pattern:'seal', glyph:'兔', element:'wood', body:'#2A6A4F', deep:'#123A2A', ink:'#D9B45A', ring:'#D9B45A', rim:'#123A2A', colors:F('#2A6A4F','#D9B45A','#123A2A'), name:'Rabbit', sub:null, note:"兔, in wood lacquer, wood being the rabbit's fixed element."},
  'year-dragon': {family:'sign', group:'animal', finish:'opaque', band:null, pattern:'seal', glyph:'龍', element:'earth', body:'#9A6E22', deep:'#4E3008', ink:'#3A2408', ring:'#4A2E0C', rim:'#4E3008', colors:F('#9A6E22','#3A2408','#4E3008'), name:'Dragon', sub:null, note:"龍, in earth lacquer, earth being the dragon's fixed element."},
  'year-snake': {family:'sign', group:'animal', finish:'opaque', band:null, pattern:'seal', glyph:'蛇', element:'fire', body:'#B5332A', deep:'#5C1512', ink:'#D9B45A', ring:'#D9B45A', rim:'#5C1512', colors:F('#B5332A','#D9B45A','#5C1512'), name:'Snake', sub:null, note:"蛇, in fire lacquer, fire being the snake's fixed element."},
  'year-horse': {family:'sign', group:'animal', finish:'opaque', band:null, pattern:'seal', glyph:'馬', element:'fire', body:'#B5332A', deep:'#5C1512', ink:'#D9B45A', ring:'#D9B45A', rim:'#5C1512', colors:F('#B5332A','#D9B45A','#5C1512'), name:'Horse', sub:null, note:"馬, in fire lacquer, fire being the horse's fixed element."},
  'year-goat': {family:'sign', group:'animal', finish:'opaque', band:null, pattern:'seal', glyph:'羊', element:'earth', body:'#C9A24A', deep:'#7A5A1C', ink:'#3A2408', ring:'#4A2E0C', rim:'#7A5A1C', colors:F('#C9A24A','#3A2408','#7A5A1C'), name:'Goat', sub:null, note:"羊, in earth lacquer, earth being the goat's fixed element."},
  'year-monkey': {family:'sign', group:'animal', finish:'opaque', band:null, pattern:'seal', glyph:'猴', element:'metal', body:'#E6E2DA', deep:'#A9A69B', ink:'#9A3328', ring:'#B8862E', rim:'#A9A69B', colors:F('#E6E2DA','#9A3328','#A9A69B'), name:'Monkey', sub:null, note:"猴, in metal lacquer, metal being the monkey's fixed element."},
  'year-rooster': {family:'sign', group:'animal', finish:'opaque', band:null, pattern:'seal', glyph:'雞', element:'metal', body:'#E6E2DA', deep:'#A9A69B', ink:'#9A3328', ring:'#B8862E', rim:'#A9A69B', colors:F('#E6E2DA','#9A3328','#A9A69B'), name:'Rooster', sub:null, note:"雞, in metal lacquer, metal being the rooster's fixed element."},
  'year-dog': {family:'sign', group:'animal', finish:'opaque', band:null, pattern:'seal', glyph:'狗', element:'earth', body:'#8B6A3A', deep:'#4A3418', ink:'#3A2408', ring:'#4A2E0C', rim:'#4A3418', colors:F('#8B6A3A','#3A2408','#4A3418'), name:'Dog', sub:null, note:"狗, in earth lacquer, earth being the dog's fixed element."},
  'year-pig': {family:'sign', group:'animal', finish:'opaque', band:null, pattern:'seal', glyph:'豬', element:'water', body:'#1C2A44', deep:'#0E1628', ink:'#D9B45A', ring:'#D9B45A', rim:'#0E1628', colors:F('#1C2A44','#D9B45A','#0E1628'), name:'Pig', sub:null, note:"豬, in water lacquer, water being the pig's fixed element."},
  'yin-yang': {family:'sign', group:'tao', finish:'opaque', band:null, pattern:'taijitu', yin:'#1A1716', yang:'#EDE7DA', rim:'#1A1716', colors:F('#1A1716','#EDE7DA','#0C0B0A'), name:'Yin Yang', sub:null, note:'The taijitu: black and white turning into each other, a dot of each in the other.'},
  bagua: {family:'sign', group:'tao', finish:'opaque', band:null, pattern:'bagua', body:'#6B1F1C', deep:'#2E0A08', ink:'#D9B45A', rim:'#2E0A08', colors:F('#6B1F1C','#D9B45A','#2E0A08'), name:'Bagua', sub:null, note:'The eight trigrams in gold round red lacquer, in the Earlier Heaven order.'},

  // ---- PS3 (docs/59_PRESSINGS_250.md, Ken Dec 20): 24 pressings drawn
  // from Fu-Kiau's African Cosmology of the Bantu-Kongo, under the book's
  // own Kikongo names. Earned by listening, never drawn from the file:
  // twelve full play-throughs earn an album one, the same in every crate
  // (record-art/signs.js). One painter, paintKongo() in pressing-paint.js,
  // draws each by its `kongo` name. ----
  'kongo-dikenga': {family:'kongo', group:'cosmogram', finish:'opaque', band:null, pattern:'kongo', kongo:'dikenga', rim:'#16232E', colors:F('#6E3A22','#EDE3CF','#16232E'), name:"Dikenga dia Kongo", sub:null, note:"The cosmogram: the Kalunga line between the living world above and the spiritual world below, and the four moments of the sun."},
  'kongo-musoni': {family:'kongo', group:'cosmogram', finish:'opaque', band:null, pattern:'kongo', kongo:'musoni', rim:'#7A5A10', colors:F('#C9961E','#FFE07A','#7A5A10'), name:"Musoni", sub:null, note:"The yellow sun at midnight: the beginning, the go order to all formation."},
  'kongo-kala': {family:'kongo', group:'cosmogram', finish:'opaque', band:null, pattern:'kongo', kongo:'kala', rim:'#0E0C0B', colors:F('#2A2420','#FF9650','#0E0C0B'), name:"Kala", sub:null, note:"The black sun of rising and birth: to be, to become, to light fire."},
  'kongo-tukula': {family:'kongo', group:'cosmogram', finish:'opaque', band:null, pattern:'kongo', kongo:'tukula', rim:'#7A1A12', colors:F('#B5332A','#FFB070','#7A1A12'), name:"Tukula", sub:null, note:"The red sun at noon: maturity, leadership and great deeds."},
  'kongo-luvemba': {family:'kongo', group:'cosmogram', finish:'opaque', band:null, pattern:'kongo', kongo:'luvemba', rim:'#D9D2C2', colors:F('#EEE9DE','#FFFFFF','#D9D2C2'), name:"Luvemba", sub:null, note:"The white chalk sun of setting: the great change, death and passing on."},
  'kongo-mbungi': {family:'kongo', group:'creation', finish:'opaque', band:null, pattern:'kongo', kongo:'mbungi', rim:'#08090B', colors:F('#1E1F24','#B9B5AC','#08090B'), name:"Mbungi", sub:null, note:"The emptiness the world began as: a skyline with an empty circle, full of unseen forces."},
  'kongo-kalunga': {family:'kongo', group:'creation', finish:'opaque', band:null, pattern:'kongo', kongo:'kalunga', rim:'#0E0807', colors:F('#FFB040','#D2401E','#0E0807'), name:"Kalunga", sub:null, note:"The fire-force, complete by itself, that emerged in the emptiness and became the source of life."},
  'kongo-kimbwandende': {family:'kongo', group:'creation', finish:'opaque', band:null, pattern:'kongo', kongo:'kimbwandende', rim:'#0A0403', colors:F('#140806','#FF7A2A','#0A0403'), name:"Kimbwandende", sub:null, note:"The storm of projectiles: the first great blast of fire."},
  'kongo-luku': {family:'kongo', group:'creation', finish:'opaque', band:null, pattern:'kongo', kongo:'luku', rim:'#1A0603', colors:F('#3A0E06','#FF9A3A','#1A0603'), name:"Luku lwalamba Nzambi", sub:null, note:"\"God's cooked dough\": the mass in fusion that cooled into the earth."},
  'kongo-nza': {family:'kongo', group:'creation', finish:'opaque', band:null, pattern:'kongo', kongo:'nza', rim:'#0A2238', colors:F('#4A5527','#123A5A','#0A2238'), name:"Nza", sub:null, note:"The world floating in the Kalunga waters, half above for life on land, half below for the spiritual world."},
  'kongo-yankunzu': {family:'kongo', group:'planets', finish:'opaque', band:null, pattern:'kongo', kongo:'yankunzu', rim:'#1E4A2A', colors:F('#2E6A3A','#5BAA6A','#1E4A2A'), name:"Nza yankunzu", sub:null, note:"The green, breathing planet that gives and sustains life."},
  'kongo-yavemba': {family:'kongo', group:'planets', finish:'opaque', band:null, pattern:'kongo', kongo:'yavemba', rim:'#4E4A44', colors:F('#8A8680','#B9B5AC','#4E4A44'), name:"Nza yavemba", sub:null, note:"The gray planet, dry and dusty, still cooling."},
  'kongo-mbengelele': {family:'kongo', group:'planets', finish:'opaque', band:null, pattern:'kongo', kongo:'mbengelele', rim:'#3A0806', colors:F('#B5241A','#FF8A2A','#3A0806'), name:"Nza ya mbengelele", sub:null, note:"The red planet, still burning, matter in fusion."},
  'kongo-vangama': {family:'kongo', group:'vees', finish:'opaque', band:null, pattern:'kongo', kongo:'vangama', rim:'#1A1208', colors:F('#3A2A10','#E2B23A','#1A1208'), name:"Vangama", sub:null, note:"V1, the Musoni Vee: formation and conception, the seed of breath."},
  'kongo-vaika': {family:'kongo', group:'vees', finish:'opaque', band:null, pattern:'kongo', kongo:'vaika', rim:'#C2B08A', colors:F('#D8C8A8','#141210','#C2B08A'), name:"Vaika", sub:null, note:"V2, the Kala Vee: birth into the physical world and the power of speech."},
  'kongo-vanga': {family:'kongo', group:'vees', finish:'opaque', band:null, pattern:'kongo', kongo:'vanga', rim:'#0E0606', colors:F('#241010','#D2402E','#0E0606'), name:"Vanga", sub:null, note:"V3, the Tukula Vee: creativity and great deeds, standing vertically inside one's V."},
  'kongo-vunda': {family:'kongo', group:'vees', finish:'opaque', band:null, pattern:'kongo', kongo:'vunda', rim:'#08121C', colors:F('#1A2A3A','#EEE9DE','#08121C'), name:"Vunda", sub:null, note:"V4, the Luvemba Vee: rest and the greatest change, re-entering the world of living energy."},
  'kongo-makuku': {family:'kongo', group:'living', finish:'opaque', band:null, pattern:'kongo', kongo:'makuku', rim:'#141008', colors:F('#B5401A','#8A847C','#141008'), name:"Makuku Matatu", sub:null, note:"The three firestones that hold up the community: its youth, its leaders and its specialists."},
  'kongo-nkisi': {family:'kongo', group:'living', finish:'opaque', band:null, pattern:'kongo', kongo:'nkisi', rim:'#4A3018', colors:F('#5A3E24','#C4401A','#4A3018'), name:"N'kisi", sub:null, note:"The healing compound of minerals, plants and animals: matadi, bimbenina and bulu."},
  'kongo-nkata': {family:'kongo', group:'living', finish:'opaque', band:null, pattern:'kongo', kongo:'nkata', rim:'#1A2E1A', colors:F('#2A4A2A','#C9A86A','#1A2E1A'), name:"Nkata", sub:null, note:"The spiral coil in the forest: the past, the time of the ancestors."},
  'kongo-didi': {family:'kongo', group:'living', finish:'opaque', band:null, pattern:'kongo', kongo:'didi', rim:'#0C0E22', colors:F('#2A2F5A','#D9B45A','#0C0E22'), name:"Didi", sub:null, note:"The center: the seventh direction, inward, the key to self-knowing and self-healing."},
  'kongo-meeting': {family:'kongo', group:'living', finish:'opaque', band:null, pattern:'kongo', kongo:'meeting', rim:'#1A1210', colors:F('#C9A86A','#8B2A1A','#1A1210'), name:"Meeting Vees", sub:null, note:"Two Vees meet as a diamond, the core of vitality from which new lives and works are born."},
  'kongo-ndozi': {family:'kongo', group:'living', finish:'opaque', band:null, pattern:'kongo', kongo:'ndozi', rim:'#14102A', colors:F('#2A2350','#B9A0DA','#14102A'), name:"Ndozi", sub:null, note:"Dreams: of those departing and those entering, of ancestors, elders and children."},
  'kongo-dikanda': {family:'kongo', group:'living', finish:'opaque', band:null, pattern:'kongo', kongo:'dikanda', rim:'#141210', colors:F('#8B4A22','#C9A86A','#141210'), name:"N'kangi-dikanda", sub:null, note:"The clan's pattern: muntu, buta, moyo, mwelo-nzo, kanda, nsi and nza, each held within the next."},

  // ---- rare: session unlock only, never from the file ----
  'ultra-clear': {family:'rare', finish:'translucent', band:null, pattern:'clear',
    colors:F('rgba(244,241,234,.9)','rgba(230,226,218,.55)','rgba(169,164,154,.9)'),
    name:'Ultra clear', sub:null, note:'Continuous material, no paper seam — the art extends across the whole disc.'},
  'picture-disc': {family:'rare', finish:'opaque', band:null, pattern:'picture',
    colors:F('#1A1716','#1A1716','#0C0B0A'),
    name:'Picture disc', sub:null, note:'The cover art itself, pressed onto the disc with real grooves.'},
  glow: {family:'rare', finish:'translucent', band:null, pattern:'glow',
    colors:F('#D6F2D0','#B8E8B0','#7FAE78'),
    name:'Glow', sub:null, note:'Phosphor green-white that reads brightest in the dark.'},
  'liquid-filled': {family:'rare', finish:'translucent', band:null, pattern:'liquid',
    colors:F('rgba(244,241,234,.9)','rgba(91,170,153,.9)','rgba(169,164,154,.9)'),
    drift:['rgba(63,140,126,.85)','rgba(91,170,153,.9)'],
    name:'Liquid filled', sub:null, note:'A band of green liquid that slides as the disc spins.'},

  // ---- PRESSINGS_110 PR3: four new rares, all clear- or sky-driven
  // (docs/PRESSINGS_110.md §4) — same session-unlock-only pool as the
  // original four above, just four entries bigger. ----
  moonstone: {family:'rare', finish:'translucent', band:null, pattern:'marble', swirl:'vein',
    body:'rgba(236,240,244,.10)', veins:'#E6E2DA', rim:'rgba(255,255,255,.35)',
    colors:F('rgba(236,240,244,.10)','#E6E2DA','rgba(255,255,255,.35)'),
    name:'Moonstone', sub:null, note:'Chalk marble veins adrift in a clear body.'},
  aurora: {family:'rare', finish:'translucent', band:null, pattern:'aurora',
    colors:F('rgba(169,224,220,.75)','rgba(108,74,138,.75)','rgba(255,255,255,.35)'),
    name:'Aurora', sub:null, note:'Aquamarine and heliotrope swirling through a clear body.'},
  'black-ice': {family:'rare', finish:'translucent', band:null, pattern:'black-ice',
    colors:F('rgba(236,240,244,.10)','rgba(230,226,218,.55)','rgba(169,164,154,.9)'),
    jet:'#1C1A1E',
    name:'Black ice', sub:null, note:'A Jet core under a clear outer band.'},
  nychthemeron: {family:'rare', finish:'translucent', band:null, pattern:'nychthemeron',
    colors:F('#CFE4F2','#B9D9EB','#8FB0C4'),
    night:['#5862C4','#3B4080','#1A1C3A'],
    name:'Nychthemeron', sub:null, note:"Powder blue by day, indigo after sundown — it follows wherever the sun actually is, not a session clock."},

  // ---- Tier 5, zoetropes — session-earned only, same as rare (see this
  // file's own "static rendering" header comment below for what renders
  // at rest vs. live). SZ2 (docs/26_SIZES_AND_ZOETROPES.md): nine mandalas,
  // replacing the eight figurative ids outright (nobody had earned one
  // yet, so no OLD_VARIANT_ID_MAP entry). `colors` keeps the existing
  // positional F(ink, body, accent) tuple, read by every generic consumer
  // (chip swatches, shareSwatchGradient) — even though the disc's own
  // real art is the `discLp`/`disc45`/`disc7in` imports above, not a CSS
  // gradient built from these three colours. `framesLp`/`frames45` are
  // PR6's strobe frame counts, the same for every id now (12/16) —
  // rainfall's old 24/32 special case is gone along with rainfall itself.
  // disc7in reuses the frames45 count (SZ1: every 45 — 7″, 10″, 12″ —
  // shares one frame count; only the art differs per size). ----
  lotus: {family:'zoetrope', finish:'opaque', band:null, pattern:'zoetrope',
    colors:F('#C2566F','#E8DCC4','#3F8C7E'),
    discLp:lotusDiscLp, disc45:lotusDisc45, disc7in:lotusDisc7in, framesLp:12, frames45:16,
    name:'Lotus', sub:null, note:'Rose and verdigris on isabelline — three rings of petals open and close.'},
  sunwheel: {family:'zoetrope', finish:'opaque', band:null, pattern:'zoetrope',
    colors:F('#E6DCC8','#6E2925','#D9A441'),
    discLp:sunwheelDiscLp, disc45:sunwheelDisc45, disc7in:sunwheelDisc7in, framesLp:12, frames45:16,
    name:'Sunwheel', sub:null, note:'Bone and ochre on oxblood — the rays turn one way, the chevrons the other.'},
  tidepool: {family:'zoetrope', finish:'opaque', band:null, pattern:'zoetrope',
    colors:F('#8FD3CC','#1F4A55','#EFE9DF'),
    discLp:tidepoolDiscLp, disc45:tidepoolDisc45, disc7in:tidepoolDisc7in, framesLp:12, frames45:16,
    name:'Tidepool', sub:null, note:'Aquamarine and chalk on petrol — scalloped rings swell like ripples.'},
  lantern: {family:'zoetrope', finish:'opaque', band:null, pattern:'zoetrope',
    colors:F('#D19A5B','#2B2A2E','#B9D9EB'),
    discLp:lanternDiscLp, disc45:lanternDisc45, disc7in:lanternDisc7in, framesLp:12, frames45:16,
    name:'Lantern', sub:null, note:'Caramel and powder blue on graphite — lights stream out along spiral arms.'},
  starseed: {family:'zoetrope', finish:'opaque', band:null, pattern:'zoetrope',
    colors:F('#EFE9DF','#262B5C','#D2493A'),
    discLp:starseedDiscLp, disc45:starseedDisc45, disc7in:starseedDisc7in, framesLp:12, frames45:16,
    name:'Starseed', sub:null, note:'Chalk and vermilion on indigo — the star breathes; the stars twinkle.'},
  kaleido: {family:'zoetrope', finish:'opaque', band:null, pattern:'zoetrope',
    colors:F('#2B5586','#E6DCC8','#C4302B'),
    discLp:kaleidoDiscLp, disc45:kaleidoDisc45, disc7in:kaleidoDisc7in, framesLp:12, frames45:16,
    name:'Kaleido', sub:null, note:'Prussian and vermilion on bone — triangles and diamonds twist in place.'},
  unfurl: {family:'zoetrope', finish:'opaque', band:null, pattern:'zoetrope',
    colors:F('#CFE3B5','#23463F','#E07A5F'),
    discLp:unfurlDiscLp, disc45:unfurlDisc45, disc7in:unfurlDisc7in, framesLp:12, frames45:16,
    name:'Unfurl', sub:null, note:'Sage and coral on deep verdigris — fronds sway and curl.'},
  // 'ember' is already a Tier-3 effect id (line 211 above) — this mandala
  // keeps the plan's own "Ember" display name but needs its own, distinct
  // catalogue key, since VARIANT_DEFS is one flat id space.
  'ember-zoetrope': {family:'zoetrope', finish:'opaque', band:null, pattern:'zoetrope',
    colors:F('#E0563F','#1C1A1E','#E3B04B'),
    discLp:emberDiscLp, disc45:emberDisc45, disc7in:emberDisc7in, framesLp:12, frames45:16,
    name:'Ember', sub:null, note:'Vermilion and ochre on jet — flames flicker; sparks drift off the edge.'},
  moonwheel: {family:'zoetrope', finish:'opaque', band:null, pattern:'zoetrope',
    colors:F('#DED7C7','#3B4080','#E6E2DA'),
    discLp:moonwheelDiscLp, disc45:moonwheelDisc45, disc7in:moonwheelDisc7in, framesLp:12, frames45:16,
    name:'Moonwheel', sub:null, note:'Bone moons and chalk stars on indigo — one full lunation; the tide rises toward full.'},
};

// Old ids (pre-CR7) mapped onto the new catalogue, so a saved Collection
// record (the one place an old variant id is actually persisted —
// S.collection[albumId].variant, see history/achievements.js) keeps
// resolving instead of throwing once the old entries are gone. The hash
// itself is unchanged, so this is a lookup fix, not a re-draw: an album
// that drew a solid before CR7 may land on a different solid (or even
// Jet) the next time selectVariant() actually runs for it, per the
// README's own "it may change colour once, on upgrade" note — this map
// only keeps *already-persisted* ids readable, it doesn't try to
// reproduce the exact old draw.
export const OLD_VARIANT_ID_MAP = {
  'classic-black': 'jet',
  'solid-white': 'bone',
  'solid-red': 'oxblood',
  'solid-blue': 'prussian',
  'solid-yellow': 'ochre',
  'solid-green': 'olive',
  'solid-purple': 'grape',
  'effect-swirl-a': 'woad-madder',
  'effect-swirl-b': 'teal-coral',
  'effect-split-ab': 'oxblood-split',
  'effect-splatter-a': 'mauve-measles',
  'effect-splatter-b': 'soot',
};

// Resolves a variant id through the migration map when it isn't (or isn't
// any more) a key of VARIANT_DEFS — the one thing every call site that
// might read a *persisted* id (rather than one just produced by
// selectVariant() below) needs, instead of indexing VARIANT_DEFS raw.
// Falls back to 'jet' for a truly unrecognized id, so a corrupted or
// future-schema id can never throw.
export function resolveVariantId(id){
  if(VARIANT_DEFS[id]) return id;
  const mapped = OLD_VARIANT_ID_MAP[id];
  if(mapped && VARIANT_DEFS[mapped]) return mapped;
  return 'jet';
}
export function getVariantDef(id){ return VARIANT_DEFS[resolveVariantId(id)]; }

// Exported (CR11, docs/13_CRATE.md point 3) so the profile's pressing
// chart can lay out its paint-chip strip "in family order" without a
// second copy of this filter — catalogue literal order already groups
// the solids by pigment family (reds, pinks, earths, …) and the
// effects by their own neighbouring pattern, since VARIANT_DEFS itself
// is written in that order.
export const SOLID_IDS = Object.keys(VARIANT_DEFS).filter(id => VARIANT_DEFS[id].family !== 'effects' && VARIANT_DEFS[id].family !== 'rare' && VARIANT_DEFS[id].family !== 'zoetrope' && VARIANT_DEFS[id].family !== 'sign' && VARIANT_DEFS[id].family !== 'kongo' && id !== 'jet');
export const EFFECT_IDS = Object.keys(VARIANT_DEFS).filter(id => VARIANT_DEFS[id].family === 'effects');
// PRESSINGS_110 PR8 (§7): exported alongside SOLID_IDS/EFFECT_IDS above so
// the profile chart card can count/list the 8 rare pressings the same
// "fresh from the id list" way, with no second filter of its own.
export const RARE_IDS = Object.keys(VARIANT_DEFS).filter(id => VARIANT_DEFS[id].family === 'rare');
// PRESSINGS_110 PR5: the zoetrope pool — same "never cached, re-picked
// fresh from the id list every time" shape as RARE_IDS/selectRareVariant
// above. looks.js's live rendering (discLook()/availableLooks()) gates
// this on S.zoetropeUnlocked — never on the album hash alone, since the
// spec's own "session, never the file" rule forbids a zoetrope appearing
// with no session earned.
export const ZOETROPE_IDS = Object.keys(VARIANT_DEFS).filter(id => VARIANT_DEFS[id].family === 'zoetrope');
// PS2 (docs/59_PRESSINGS_250.md): the 26 signs, constellations first, then
// the twelve animals, then Yin Yang and the Bagua. Earned by listening
// only (record-art/signs.js), never drawn from the file.
export const SIGN_IDS = Object.keys(VARIANT_DEFS).filter(id => VARIANT_DEFS[id].family === 'sign');
// PS3: the 24 Kongo cosmology pressings, in the book's order
export const KONGO_IDS = Object.keys(VARIANT_DEFS).filter(id => VARIANT_DEFS[id].family === 'kongo');

const BAND_NAMES = ['common', 'uncommon', 'scarce'];
function poolByBand(ids, band){ return ids.filter(id => VARIANT_DEFS[id].band === band); }
const bandPools = ids => Object.fromEntries(BAND_NAMES.map(b => [b, poolByBand(ids, b)]));

// 60/30/10 light banding (README's own split) — two independent 32-bit
// hash slices, one for the band, one for the colour inside it, so adding
// a colour to one band never reshuffles another (and the same album
// always draws the same band+colour, since both slices are pure
// functions of the album's own identity key) — true only after the
// PRESSING_DRAW fix below; before it, the band and colour draws were
// nearly the same number (see frac32()'s own comment).
// CC6 (decision 5): 60/30/10 -> 50/35/15 — pickBand() is shared across
// every tier, so lossless solids get the gentler bands too.
// PS1 (docs/59_PRESSINGS_250.md): the bands' shares now follow how many
// pressings each holds, each weighted, so a scarce pressing stays about
// 0.7 times as likely as a common one (and an uncommon about 0.85) however
// big a shelf grows. The fixed 50/35/15 split made each scarce effect more
// likely than each common one once the common band outgrew the others.
export const BAND_WEIGHT = { common: 1, uncommon: 0.85, scarce: 0.7 };
export function bandShares(byBand){
  const w = BAND_NAMES.map(b => byBand[b].length * BAND_WEIGHT[b]);
  const total = w.reduce((a, b) => a + b, 0);
  return Object.fromEntries(BAND_NAMES.map((b, i) => [b, w[i] / total]));
}
function pickBand(frac, byBand){
  const share = bandShares(byBand);
  if(frac < share.common) return 'common';
  if(frac < share.common + share.uncommon) return 'uncommon';
  return 'scarce';
}
function pickFromPool(pool, frac){ return pool[Math.min(pool.length - 1, Math.floor(frac * pool.length))]; }
// PRESSING_DRAW (docs/31_PRESSINGS_AND_LOOKS.md): FNV-1a alone barely moves
// when only the last character changes, so `key + salt` gave five
// near-identical draws — all five salts are one byte, appended to the end
// of the same key, and hash32's last step is `(h ^ c) * 16777619`, so the
// finished hash for two inputs differing only in that final byte lands
// within about 1% of each other. Putting the salt in front changes the
// whole running hash state from the very first byte, and running the
// result through murmur3's fmix32 avalanche finishes the job, so every
// salt is now a genuinely independent draw.
function fmix32(h){
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16; return h >>> 0;
}
function frac32(key, salt){ return fmix32(hash32(salt + key)) / 4294967296; }

function drawFromCatalogue(key, byBand){
  const band = pickBand(frac32(key, '\u0001'), byBand);
  const pool = byBand[band];
  return pickFromPool(pool, frac32(key, '\u0002'));
}

// PC1 (docs/76_PRESSINGS_388.md): a shelf that grows without reshuffling.
// Its pressings are split into the ones it had before version 8 and one
// batch for each version that added some (`since`). Newest batch first, an
// independent slice of the album's hash sends it to that batch as often as
// the batch's share of the shelf as it stood then; an album none of them
// takes draws from the older ones exactly as it did before, so its record
// doesn't change. The odds come out the same as one draw over the whole
// shelf: every pressing's chance is its band's weight over the shelf's total.
// A batch's slice has its own salt byte, never reused or changed.
const BATCH_SALT = { 8: '\u0007', 9: '\u0009' };
const poolWeight = byBand => BAND_NAMES.reduce((sum, b) => sum + byBand[b].length * BAND_WEIGHT[b], 0);
function shelfOf(ids){
  const from = since => bandPools(ids.filter(id => VARIANT_DEFS[id].since === since));
  const first = from(undefined), batches = [];
  let weight = poolWeight(first);
  for(const [since, salt] of Object.entries(BATCH_SALT)){
    const pool = from(Number(since)), added = poolWeight(pool);
    if(!added) continue;
    weight += added;
    batches.unshift({ pool, salt, share: added / weight });
  }
  return { first, batches };
}
const SOLID_SHELF = shelfOf(SOLID_IDS), EFFECT_SHELF = shelfOf(EFFECT_IDS);
function drawFromShelf(key, { first, batches }){
  const batch = batches.find(b => frac32(key, b.salt) < b.share);
  return drawFromCatalogue(key, batch ? batch.pool : first);
}

// Tier mixes (README): lossy = Jet, with a chance of a solid on your own
// copy (PC2, lossyVariant() below); lossless = 55% solid / 35% effect
// / 10% Jet (PS1 — was 75/10/15, CO3); hi-res = 77% effect / 20% solid /
// 3% Jet (PS1 — was 55/40/5, CC6). A third, independent hash slice decides the mix so it
// never correlates with the band/colour draw.
export const TIER_MIX = {
  2: { jet: 0.10, effect: 0.35, solid: 0.55 },
  3: { jet: 0.03, solid: 0.20, effect: 0.77 },
};
//
// Split out of selectVariant() (CR11, docs/13_CRATE.md point 1) so a
// pressing can be drawn from a bare tier + identity key, not just from a
// real track object — exactly what's needed to show a *friend's* own
// copy of a shared album: the server knows their quality_tier
// (crate_items.quality_tier, already synced), but there's no file to
// call trackTier()/variantHashKey() on. selectVariant(t) below is now a
// thin wrapper that keeps its exact prior behavior byte-for-byte.
function selectVariantForTierKey(tier, key){
  if(tier === 1) return {tier, variant: 'jet'};
  const mixFrac = frac32(key, '\u0000');
  if(tier === 2){
    const m = TIER_MIX[2];
    if(mixFrac < m.jet) return {tier, variant: 'jet'};
    if(mixFrac < m.jet + m.effect) return {tier, variant: drawFromShelf(key, EFFECT_SHELF)};
    return {tier, variant: drawFromShelf(key, SOLID_SHELF)};
  }
  // tier 3
  const m = TIER_MIX[3];
  if(mixFrac < m.jet) return {tier, variant: 'jet'};
  if(mixFrac < m.jet + m.solid) return {tier, variant: drawFromShelf(key, SOLID_SHELF)};
  return {tier, variant: drawFromShelf(key, EFFECT_SHELF)};
}
// CC6: draws from pressingKey() (artist+album), not variantHashKey()
// (album title alone) — two different artists' albums that happen to
// share a title now draw independently instead of colliding on the same
// pressing. selectRareVariant()/selectZoetropeVariant() below are
// unaffected: they still use variantHashKey(), so an already-earned rare
// pressing or zoetrope never changes kind.
export function selectVariant(t){
  const tier = trackTier(t);
  if(tier === 1) return {tier, variant: lossyVariant(t)};
  return selectVariantForTierKey(tier, pressingKey(t));
}

// PC2 (docs/76_PRESSINGS_388.md): a lossy album has one chance at a Color,
// settled by S.pressingLuck, a private random number each listener has
// (history/sessions.js makes it, the account backup carries it), together
// with the album's own key. So one person's copy can be in a Color while
// another's is Jet, but the same person gets the same answer every time,
// also after deleting the album and adding it again. Which Color never
// depends on the listener: it's the one the album draws from the solids,
// so it's the same in every crate. Never lowered after release.
export const LOSSY_COLOUR_CHANCE = 0.3;
export function isPressingLuck(v){
  return !!v && typeof v === 'object' && Number.isInteger(v.seed) && v.seed >= 0 && v.seed <= 0xffffffff
    && Number.isInteger(v.at) && v.at >= 0;
}
function lossyVariant(t){
  const key = pressingKey(t), luck = S.pressingLuck;
  // A Color already found stays, even if another device's number takes over
  const found = S.collection[albumKey(t)];
  const kept = !!found && found.tier === 1 && found.variant !== 'jet';
  if(!kept && !(luck && frac32(key, '\u0008' + luck.seed + '\u0000') < LOSSY_COLOUR_CHANCE)) return 'jet';
  return drawFromShelf(key, SOLID_SHELF);
}
// CR11 point 1: "the pressing is derived locally from the shared album
// key, so no new column" — albumTitle is the same string both sides'
// clients already agree on (what sync_crate stores as releases.title,
// itself a local track's own t.tags.album), normalized the same way
// albumKey() always has been. CC6: now takes the artist too (releases.
// artist, already synced), normalized and joined the same way
// pressingKey() does, so a friend's copy draws from the exact same key
// selectVariant() would compute locally for that album — differing only
// when the two quality_tier values actually differ.
//
// PC2: for a lossy copy this can only say Jet, since the chance of a Color
// rests on that listener's own private number. A screen naming someone's
// lossy pressing says nothing rather than guess (social/screens/friend-store.js).
export function selectVariantForAlbum(artist, albumTitle, tier){
  return selectVariantForTierKey(tier, normKey(artist) + '|' + nameKey(albumTitle));
}

// Rare pressings draw among the four session-unlock-only kinds, same
// deterministic-per-album hashing as the file-driven tiers above — "a
// record presses the same in every crate that holds it" per the README,
// now true of a rare pressing too, not just a solid/effect one.
export function selectRareVariant(t){
  return pickFromPool(RARE_IDS, frac32(variantHashKey(t), '\u0003'));
}

// PRESSINGS_110 PR5: same deterministic-per-album draw as the rare pool
// above, its own unused hash-salt byte ('\u0004') so neither draw ever
// correlates with the other or with the tier-mix/band/colour draws. "A
// record presses the same zoetrope in every crate that holds it" per the
// README's own rule, carried over to this fifth tier.
export function selectZoetropeVariant(t){
  return pickFromPool(ZOETROPE_IDS, frac32(variantHashKey(t), '\u0004'));
}

// PS2 (docs/59_PRESSINGS_250.md): an album with no release date earns Yin
// Yang or the Bagua, half and half, the same one in every crate. Its own
// salt byte ('\u0005'), so it never follows the other draws.
export function selectTaoVariant(t){
  return pickFromPool(['yin-yang', 'bagua'], frac32(variantHashKey(t), '\u0005'));
}

// PS3 (docs/59_PRESSINGS_250.md): the Kongo pressing an album earns, the
// same in every crate, on its own salt byte ('\u0006')
export function selectKongoVariant(t){
  return pickFromPool(KONGO_IDS, frac32(variantHashKey(t), '\u0006'));
}

// PRESSINGS_110 PR5: `format` is new, optional and additive — every
// existing call site (profile/storefront.js,
// profile/records.js, record-art/peek.js, record-art/looks.js, plus every
// test call site) passes none at all and is unaffected; it exists solely
// so the one new 'zoetrope' case below can pick disc_45 over disc_lp for
// a 45. `format.speed === 45` matches record-art/format.js's own
// {size, speed} shape (the same check S.recordFormat.speed === RPM_45
// already uses elsewhere) — anything else, including no format at all,
// reads as the LP art, the format table's own unremarkable default.
// SZ2 (docs/26_SIZES_AND_ZOETROPES.md): `format.size === '7"'` picks
// disc7in ahead of the speed check, since a 7″ is always a 45 but needs
// its own art (fitted outside the 7″'s own larger label, SZ1) rather
// than the 10″/12″-at-45 art.
// PX2 (docs/48_PRESSINGS_REDESIGN.md, decisions 8 and 9): `seed` and
// `size` are optional. A splatter is painted once to a canvas per seed
// (the album's pressingKey() where one is known, the pressing's own name
// otherwise) and size ('large' or 'small'), by record-art/pressing-
// paint.js, and used as an image; with no canvas it falls back to the
// CSS below.
export function variantBackground(def, format, seed, size){
  if(!def) return '';
  const [a, b, c] = def.colors;
  switch(def.pattern){
    case 'zoetrope': {
      // the disc SVG is the complete, pre-assembled zoetrope disc at rest
      // — body, grooves and every frame of the ring already drawn in
      // place (see docs/PRESSINGS_110.md §5's own "at rest" description)
      // — so this is a background-image, not a built gradient; no
      // animation logic belongs here (PR6's own job, a DOM-level rotation
      // of a separate ring layer, not a different value this function
      // returns).
      const url = (format && format.size === '7"') ? def.disc7in
        : (format && format.speed === RPM_45) ? def.disc45 : def.discLp;
      return 'url("' + url + '") center/cover';
    }
    case 'split': {
      // plan 49 RP3: painted seams; this CSS is the no-canvas fallback
      const painted = pressingImage(def, seed, size);
      if(painted) return 'url("' + painted + '") center/cover';
      const [i1, i2] = def.inks || [a, b];
      const rim = def.rim || c;
      return 'conic-gradient(from 0deg,' + i1 + ' 0deg 179deg,' + rim + ' 179deg 180deg,'
        + i2 + ' 180deg 359deg,' + rim + ' 359deg 360deg)';
    }
    case 'swirl': {
      // plan 49 RP1: painted on the marble painter; this CSS is the no-canvas fallback
      const painted = pressingImage(def, seed, size);
      if(painted) return 'url("' + painted + '") center/cover';
      // feathered streaks, not a conic wheel: two or three soft bands of
      // each ink laid across the disc at a shallow angle
      const [i1, i2] = def.inks || [a, b];
      const rim = def.rim || c;
      return 'repeating-linear-gradient(118deg,' + i1 + ' 0 18%,' + i2 + ' 18% 36%,' + i1 + ' 36% 54%,' + i2 + ' 54% 72%),'
        + 'radial-gradient(circle at 50% 50%,transparent 0 78%,' + rim + ' 92% 100%)';
    }
    case 'splatter': {
      const painted = pressingImage(def, seed, size);
      if(painted) return 'url("' + painted + '") center/cover';
      const base = def.base || a, ink = def.ink || b, rim = def.rim || c;
      // small, dense, one-ink spots over a flat base — denser and smaller
      // than the old splatter's eight big dots
      const spots = [[18,22],[42,14],[66,20],[84,36],[30,44],[54,52],[78,58],[12,62],[36,72],[60,80],[82,78],[20,88],[46,30],[70,68],[8,40],[90,50]];
      const layers = spots.map(([x,y]) =>
        'radial-gradient(circle at ' + x + '% ' + y + '%,' + ink + ' 0 3%,transparent 4%)');
      layers.push('radial-gradient(circle at 50% 50%,' + base + ' 0 90%,' + rim + ' 90% 100%)');
      return layers.join(',');
    }
    case 'marble': {
      // PX3 (docs/48_PRESSINGS_REDESIGN.md): the painted swirl, as the
      // splatter above; the stripes stay only where there's no canvas
      const painted = pressingImage(def, seed, size);
      if(painted) return 'url("' + painted + '") center/cover';
      const body = def.body || a, veins = def.veins || b, rim = def.rim || c;
      const flecks = def.flecks;
      const veinLayer = 'repeating-linear-gradient(62deg,transparent 0 9%,' + veins + ' 9% 10.5%,transparent 10.5% 22%)';
      const layers = [veinLayer, 'radial-gradient(circle at 50% 50%,' + body + ' 0 82%,' + rim + ' 92% 100%)'];
      if(flecks) layers.unshift('radial-gradient(circle at 28% 64%,' + flecks + ' 0 2%,transparent 3%),'
        + 'radial-gradient(circle at 70% 30%,' + flecks + ' 0 2%,transparent 3%)');
      return layers.join(',');
    }
    case 'ring': {
      // plan 49 RP3: painted seams; this CSS is the no-canvas fallback
      const painted = pressingImage(def, seed, size);
      if(painted) return 'url("' + painted + '") center/cover';
      const inner = def.inner || a, outer = def.outer || b, rim = def.rim || c;
      return 'radial-gradient(circle at 50% 50%,' + inner + ' 0 34%,' + outer + ' 34% 90%,' + rim + ' 90% 100%)';
    }
    case 'smoke': {
      // plan 49 RP1: painted on the marble painter; this CSS is the no-canvas fallback
      const painted = pressingImage(def, seed, size);
      if(painted) return 'url("' + painted + '") center/cover';
      const [t1, t2, t3] = def.tones || [a, b, c];
      const drift = def.drift || t2;
      // soft drifting bands, translucent throughout
      return 'repeating-linear-gradient(140deg,' + t1 + ' 0 20%,' + drift + ' 20% 40%,' + t2 + ' 40% 60%,' + t3 + ' 60% 80%),'
        + 'radial-gradient(circle at 50% 50%,transparent 0 80%,' + t3 + ' 95% 100%)';
    }
    case 'clear':
      // ultra clear's own flat translucent body — the art-backed render
      // (continuous cover art across the disc) lives in looks.js, since
      // it needs the track's own art; this is the fallback with none.
      return 'radial-gradient(circle at 50% 50%,' + a + ' 0 60%,' + b + ' 60% 92%,' + c + ' 92% 100%)';
    case 'picture':
      return 'repeating-radial-gradient(circle at 50% 50%,' + b + ' 0 1px,' + a + ' 1px 3px),'
        + 'radial-gradient(circle at 50% 50%,transparent 0 94%,' + c + ' 94% 100%)';
    case 'glow': {
      // plan 49 RP5: painted; this CSS is the no-canvas fallback
      const painted = pressingImage(def, seed, size);
      if(painted) return 'url("' + painted + '") center/cover';
      return 'radial-gradient(circle at 50% 50%,' + a + ' 0 40%,' + b + ' 40% 85%,' + c + ' 85% 100%)';
    }
    case 'liquid': {
      // plan 49 RP5: painted; this CSS is the no-canvas fallback
      const painted = pressingImage(def, seed, size);
      if(painted) return 'url("' + painted + '") center/cover';
      const drift = def.drift || [a, b];
      // the tinted band's own angle is baked into the disc's background,
      // so it rotates with the platter rather than tracking the light —
      // the "angle follows the platter" rule from the README
      return 'conic-gradient(from 40deg,' + a + ' 0deg 150deg,' + drift[0] + ' 150deg 175deg,' + drift[1] + ' 175deg 200deg,' + a + ' 200deg 360deg),'
        + 'radial-gradient(circle at 50% 50%,transparent 0 88%,' + c + ' 94% 100%)';
    }
    // ---- PRESSINGS_110: the seven new effect techniques. Every caller
    // assigns the return value straight to `.style.background`, a plain
    // CSS property — not `filter`/`mask`/`opacity` — so each case below
    // is adapted from data/pressings.json's own css_layers (which do use
    // filter/mask) into gradient-only layers that read the same way, the
    // same house style every pattern above already follows. ----
    case 'tri-split': {
      // plan 49 RP3: painted seams; this CSS is the no-canvas fallback
      const painted = pressingImage(def, seed, size);
      if(painted) return 'url("' + painted + '") center/cover';
      // three vertical bands, no blend between them
      const [i1, i2, i3] = def.inks || [a, b, c];
      return 'linear-gradient(90deg,' + i1 + ' 0 33.4%,' + i2 + ' 33.4% 66.7%,' + i3 + ' 66.7% 100%)';
    }
    case 'pinwheel': {
      // plan 49 RP3: painted seams; this CSS is the no-canvas fallback
      const painted = pressingImage(def, seed, size);
      if(painted) return 'url("' + painted + '") center/cover';
      // six hard wedges spun off the label — a conic wheel, distinct from
      // swirl's soft feathered streaks
      const [i1, i2] = def.inks || [a, b];
      return 'conic-gradient(from 12deg,' + i1 + ' 0deg 60deg,' + i2 + ' 60deg 120deg,'
        + i1 + ' 120deg 180deg,' + i2 + ' 180deg 240deg,' + i1 + ' 240deg 300deg,' + i2 + ' 300deg 360deg)';
    }
    case 'target': {
      // plan 49 RP3: painted seams; this CSS is the no-canvas fallback
      const painted = pressingImage(def, seed, size);
      if(painted) return 'url("' + painted + '") center/cover';
      // three concentric bands with hard transparent gaps between them —
      // a target, not a smooth ring — over the base colour
      const base = def.base || a, ink = def.ink || b, rim = def.rim || c;
      return 'radial-gradient(circle at 50% 50%,transparent 0 36%,' + ink + ' 36% 42%,'
        + 'transparent 42% 54%,' + ink + ' 54% 60%,transparent 60% 72%,' + ink + ' 72% 78%,'
        + 'transparent 78% 92%,' + rim + ' 92% 100%),'
        + 'radial-gradient(circle at 50% 50%,' + base + ' 0 100%)';
    }
    case 'core': {
      // plan 49 RP3: painted seams; this CSS is the no-canvas fallback
      const painted = pressingImage(def, seed, size);
      if(painted) return 'url("' + painted + '") center/cover';
      // a clean, hard edge between core and rim — "no blend between the
      // two," per the spec — so a single two-stop radial is enough
      const inner = def.inner || a, outer = def.outer || b;
      return 'radial-gradient(circle at 50% 50%,' + inner + ' 0 58%,' + outer + ' 58% 100%)';
    }
    case 'galaxy': {
      // plan 49 RP1: painted on the marble painter; this CSS is the no-canvas fallback
      const painted = pressingImage(def, seed, size);
      if(painted) return 'url("' + painted + '") center/cover';
      // a soft two-tone swirl flecked with small specks of a third ink —
      // def.specks may be one colour or (for the busiest galaxy) an
      // alternating pair, same seven fixed points the reference art uses
      const [t1, t2] = def.tones || [a, b];
      const rim = def.rim || c;
      const specks = def.specks;
      const speckAt = (i) => Array.isArray(specks) ? specks[i % specks.length] : (specks || c);
      const points = [[30,30],[72,62],[58,22],[26,70],[80,34],[46,84],[68,80]];
      const speckLayers = points.map(([x, y], i) =>
        'radial-gradient(circle at ' + x + '% ' + y + '%,' + speckAt(i) + ' 0 2%,transparent 3%)');
      return speckLayers.join(',') + ','
        + 'conic-gradient(from -40deg,' + t1 + ' 0deg 79.2deg,' + t2 + ' 79.2deg 136.8deg,'
        + t1 + ' 136.8deg 208.8deg,' + t2 + ' 208.8deg 273.6deg,' + t1 + ' 273.6deg 360deg),'
        + 'radial-gradient(circle at 50% 50%,transparent 0 88%,' + rim + ' 94% 100%)';
    }
    case 'burst': {
      // plan 49 RP2: painted rays; this CSS is the no-canvas fallback
      const painted = pressingImage(def, seed, size);
      if(painted) return 'url("' + painted + '") center/cover';
      // starburst rays fanning from the label, fading out before the rim —
      // the fade is a radial layer on top with a transparent band, standing
      // in for the reference art's own CSS mask
      const base = def.base || a, ink = def.ink || b, rim = def.rim || c;
      return 'radial-gradient(circle at 50% 50%,' + base + ' 0 22%,transparent 26% 74%,' + rim + ' 92% 100%),'
        + 'repeating-conic-gradient(from 3deg,' + ink + ' 0deg 5deg,transparent 5deg 15deg)';
    }
    case 'cloud': {
      // plan 49 RP1: painted on the marble painter; this CSS is the no-canvas fallback
      const painted = pressingImage(def, seed, size);
      if(painted) return 'url("' + painted + '") center/cover';
      // soft islands of the second ink adrift in the base — the same four
      // fixed spots the reference art uses, each a feathered blob rather
      // than a hard dot
      const base = def.base || a, ink = def.ink || b, rim = def.rim || c;
      return 'radial-gradient(circle at 30% 34%,' + ink + ' 0 10%,transparent 26%),'
        + 'radial-gradient(circle at 70% 40%,' + ink + ' 0 7%,transparent 20%),'
        + 'radial-gradient(circle at 52% 74%,' + ink + ' 0 9%,transparent 23%),'
        + 'radial-gradient(circle at 24% 66%,' + ink + ' 0 5%,transparent 15%),'
        + 'radial-gradient(circle at 50% 50%,' + base + ' 0 90%,' + rim + ' 92% 100%)';
    }
    // ---- PS1 (docs/59_PRESSINGS_250.md): the six new techniques, painted
    // in pressing-paint.js; each CSS below is only the no-canvas fallback ----
    case 'quad': {
      const painted = pressingImage(def, seed, size);
      if(painted) return 'url("' + painted + '") center/cover';
      const inks = def.inks || [a, b];
      const q = i => inks[i % inks.length];
      return 'conic-gradient(from 20deg,' + q(0) + ' 0deg 90deg,' + q(1) + ' 90deg 180deg,' + q(2) + ' 180deg 270deg,' + q(3) + ' 270deg 360deg)';
    }
    case 'butterfly': {
      const painted = pressingImage(def, seed, size);
      if(painted) return 'url("' + painted + '") center/cover';
      const [i1, i2] = def.inks || [a, b];
      return 'radial-gradient(ellipse 22% 40% at 38% 50%,' + i1 + ' 0 70%,transparent 72%),'
        + 'radial-gradient(ellipse 22% 40% at 62% 50%,' + i1 + ' 0 70%,transparent 72%),'
        + 'radial-gradient(circle at 50% 50%,' + i2 + ' 0 90%,' + (def.rim || c) + ' 92% 100%)';
    }
    case 'haze': {
      const painted = pressingImage(def, seed, size);
      if(painted) return 'url("' + painted + '") center/cover';
      const inner = def.inner || a, outer = def.outer || b;
      return 'radial-gradient(circle at 50% 50%,' + inner + ' 0 34%,' + outer + ' 92%,' + (def.rim || c) + ' 100%)';
    }
    case 'spiral': {
      const painted = pressingImage(def, seed, size);
      if(painted) return 'url("' + painted + '") center/cover';
      const [i1, i2] = def.inks || [a, b];
      return 'repeating-conic-gradient(from 0deg,' + i1 + ' 0deg 45deg,' + i2 + ' 45deg 90deg)';
    }
    case 'corona': {
      const painted = pressingImage(def, seed, size);
      if(painted) return 'url("' + painted + '") center/cover';
      const inner = def.inner || a, outer = def.outer || b, ink = def.ink || c;
      return 'radial-gradient(circle at 50% 50%,' + inner + ' 0 62%,' + ink + ' 62% 66%,' + outer + ' 66% 100%)';
    }
    case 'speckle-split': {
      const painted = pressingImage(def, seed, size);
      if(painted) return 'url("' + painted + '") center/cover';
      const [i1, i2] = def.inks || [a, b];
      const ink = def.ink || c, dots = [[22,30],[64,18],[78,62],[36,74],[54,44],[18,58],[70,84]];
      return dots.map(([x, y]) => 'radial-gradient(circle at ' + x + '% ' + y + '%,' + ink + ' 0 1.5%,transparent 2.5%)').join(',')
        + ',conic-gradient(from 0deg,' + i1 + ' 0deg 180deg,' + i2 + ' 180deg 360deg)';
    }
    // ---- DP1 (docs/84_DYED_AND_POURED.md): pours and tie dyes, painted in
    // pressing-dye.js; each CSS below is only the no-canvas fallback ----
    case 'pour': {
      const painted = pressingImage(def, seed, size);
      if(painted) return 'url("' + painted + '") center/cover';
      const ink = i => def.inks[i % def.inks.length];
      return 'radial-gradient(ellipse 26% 20% at 28% 30%,' + ink(0) + ' 0 70%,transparent),'
        + 'radial-gradient(ellipse 20% 28% at 74% 62%,' + ink(1) + ' 0 70%,transparent),'
        + 'radial-gradient(circle at 50% 50%,' + def.base + ' 0 90%,' + (def.rim || c) + ' 100%)';
    }
    case 'dye': {
      const painted = pressingImage(def, seed, size);
      if(painted) return 'url("' + painted + '") center/cover';
      const inks = def.inks, all = [...inks, inks[0]].join(',');
      return def.fold === 'rings' || def.fold === 'star' || def.fold === 'knots'
        ? 'radial-gradient(circle at 50% 50%,' + all + ')' : 'conic-gradient(from 0deg,' + all + ')';
    }
    // ---- PS2 (docs/59_PRESSINGS_250.md): the 26 signs, painted in
    // pressing-paint.js; each CSS below is only the no-canvas fallback ----
    case 'constellation': {
      const painted = pressingImage(def, seed, size);
      if(painted) return 'url("' + painted + '") center/cover';
      const [top, bot] = def.sky;
      return 'radial-gradient(circle at 50% 18%,#FFFDF6 0 0.8%,transparent 1.4%),'
        + 'radial-gradient(circle at 50% 50%,' + top + ' 0 30%,' + bot + ' 100%)';
    }
    case 'seal': {
      const painted = pressingImage(def, seed, size);
      if(painted) return 'url("' + painted + '") center/cover';
      return 'radial-gradient(circle at 50% 50%,' + def.body + ' 0 86%,' + def.ring + ' 86.5% 87.5%,' + def.body + ' 88% 89.5%,'
        + def.ring + ' 90% 91%,' + def.deep + ' 92% 100%)';
    }
    case 'taijitu': {
      const painted = pressingImage(def, seed, size);
      if(painted) return 'url("' + painted + '") center/cover';
      return 'linear-gradient(90deg,' + def.yin + ' 0 50%,' + def.yang + ' 50% 100%)';
    }
    case 'kongo': {
      // PS3: painted in pressing-paint.js; this is only the no-canvas fallback
      const painted = pressingImage(def, seed, size);
      if(painted) return 'url("' + painted + '") center/cover';
      return 'radial-gradient(circle at 50% 50%,' + a + ' 0 40%,' + b + ' 62%,' + c + ' 100%)';
    }
    case 'bagua': {
      const painted = pressingImage(def, seed, size);
      if(painted) return 'url("' + painted + '") center/cover';
      return 'repeating-conic-gradient(from -11.25deg,' + def.ink + ' 0deg 22.5deg,' + def.body + ' 22.5deg 45deg)';
    }
    // ---- PRESSINGS_110 PR3: the four new rares. Moonstone reuses the
    // existing 'marble' case outright (its def sets body/veins/rim
    // directly) — chalk veins in a clear body is exactly that case's own
    // shape, just translucent, so it needs no case of its own. ----
    case 'aurora': {
      // plan 49 RP1: painted on the marble painter; this CSS is the no-canvas fallback
      const painted = pressingImage(def, seed, size);
      if(painted) return 'url("' + painted + '") center/cover';
      // a swirl of two translucent inks adrift in a clear body, with
      // transparent gaps between them rather than a full conic wheel —
      // the gaps are what let the clear body actually read as clear
      const [t1, t2, rim] = def.colors;
      return 'conic-gradient(from -30deg,transparent 0deg 64.8deg,' + t1 + ' 64.8deg 122.4deg,'
        + 'transparent 122.4deg 201.6deg,' + t2 + ' 201.6deg 259.2deg,transparent 259.2deg 360deg),'
        + 'radial-gradient(circle at 50% 50%,transparent 0 88%,' + rim + ' 94% 100%)';
    }
    case 'black-ice': {
      // plan 49 RP5: painted; this CSS is the no-canvas fallback
      const painted = pressingImage(def, seed, size);
      if(painted) return 'url("' + painted + '") center/cover';
      // a Jet core under a clear outer band — the core is a hard-edged
      // opaque circle, not a soft radial fade, since there's no blend
      // between "the record" and "the clear band around it"
      const jet = def.jet || '#1C1A1E';
      return 'radial-gradient(circle at 50% 50%,' + jet + ' 0 56%,transparent 56% 100%),'
        + 'radial-gradient(circle at 34% 28%,rgba(255,255,255,.34),rgba(255,255,255,0) 46%),'
        + 'radial-gradient(circle at 72% 78%,rgba(255,255,255,.14),rgba(255,255,255,0) 36%)';
    }
    case 'nychthemeron': {
      // the one rare that isn't a fixed draw: Powder Blue by day, Indigo
      // after sundown, read off the exact same day-arc phase
      // ui/theme.js's effectiveTheme() uses for the Nychthemeron
      // *appearance* choice (arc.js's 4-phase DAWN/DAY/DUSK/NIGHT model),
      // so the sky and this one pressing never disagree about which it is
      const day = phaseAt(nowClock(), S.sun) === 'day';
      // plan 49 RP4: painted see-through; this CSS is the no-canvas fallback
      const painted = pressingImage(def, seed, size, { night: !day });
      if(painted) return 'url("' + painted + '") center/cover';
      const [hi, body, rim] = day ? def.colors : (def.night || def.colors);
      return 'radial-gradient(circle at 50% 50%,' + hi + ' 0 34%,' + body + ' 34% 90%,' + rim + ' 90% 100%)';
    }
    default: { // 'solid'
      // plan 49 RP4: a see-through solid is painted; an opaque one, and
      // any solid with no canvas, keeps this flat fill
      const painted = pressingImage(def, seed, size);
      if(painted) return 'url("' + painted + '") center/cover';
      return 'radial-gradient(circle at 50% 50%,' + a + ' 0 27%,' + b + ' 27% 90%,' + c + ' 90% 100%)';
    }
  }
}

export { BAND_NAMES };
