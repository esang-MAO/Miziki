import { S, current } from '../state.js';
import { $, el } from '../util/dom.js';
import {
  trackTier, albumKey, trackIdentityKey, selectVariant, selectRareVariant,
  selectZoetropeVariant, getVariantDef, variantBackground, albumPressingTrack, pressingKey,
} from './tiers.js';
import { albumMetalFor, trackMetalFor, metalPlatterBackground, metalLightOverlay, metalLabelKind, METAL_COLORS, setDiscBackground } from './metals.js';
// BD19: persistAlbumLookPref lives in library/thumbs.js, not history/
// sessions.js -- it used to, which made this a real circular import
// (sessions.js imports applyDiscVariant from here); thumbs.js already
// hosts the same-shaped persistAlbumDisplay and already imports
// everything persistAlbumLookPref needs (meta, touchBackupKey), so moving
// it there drops the cycle without duplicating anything.
import { persistAlbumLookPref } from '../library/thumbs.js';
import { openLayer, closeLayer } from '../shell/nav-stack.js';
import { RPM_45 } from './format.js';
import { albumSigns, albumKongo } from './signs.js';
import { isTestPressing } from '../pressing/test-pressing.js';

/* ================= look switching =================
   Once an album has more than one available "look" — the rare variant, an
   earned metal, or a genuine format variant (tier 2/3 only; tier 1's plain
   black is not itself a selectable look) — the user can switch between
   them, silently and immediately, and the choice persists per album. Rare
   is the default the moment it unlocks; anything else is the opt-back. See
   METAL spec §5. */
// PS2 (docs/59_PRESSINGS_250.md): an album's earned signs, each its own
// look kind, named by the sign's group: 'constellation', 'animal' or 'tao'
// (Yin Yang or the Bagua). A dated album can hold two at once.
export const SIGN_LOOKS = ['constellation', 'animal', 'tao'];
function signIdFor(t, kind){
  return albumSigns(t).find(id => getVariantDef(id).group === kind) || null;
}
function availableLooks(t){
  const albumId = albumKey(t);
  // The album's own pressing, not whichever side happens to be loaded —
  // see albumPressingTrack()'s own comment (record-art/tiers.js) for why
  // trackTier(t) on the literal playing track isn't safe here.
  const pressingTrack = albumPressingTrack(albumId) || t;
  const tier = trackTier(pressingTrack);
  const looks = [];
  // PRESSINGS_110 PR7 (docs/PRESSINGS_110.md §5/§8): an earned zoetrope is
  // a genuine look like rare/metal — the user can still opt back to
  // another look via the picker (S.albumLookPref), it's just the default
  // once unlocked (resolveLook() below checks it ahead of rare, per §8's
  // explicit "the zoetrope wins on display" precedence rule).
  // Follow-up to PR7 (Ken, 2026-10-26): the Settings "Zoetropes earned"
  // switch — off stops offering an earned zoetrope as a candidate look at
  // all, falling through this same precedence chain to rare/metal/variant
  // with no further change needed below. Earned state itself (S.
  // zoetropeUnlocked/zoetropeDayProgress) is untouched either way.
  if(S.zoetropesEnabled && S.zoetropeUnlocked[albumId]) looks.push('zoetrope');
  if(S.rareUnlocked[albumId] && t.art) looks.push('rare');
  for(const id of albumSigns(t)) looks.push(getVariantDef(id).group);
  if(albumKongo(t)) looks.push('kongo');   // PS3
  // PRESSING_DRAW (docs/31_PRESSINGS_AND_LOOKS.md, PR B.3.1 point 5): album
  // first, then the specific track — a record's look is an album-level
  // choice, and this is the order the gatefold's own pressing track (the
  // album's first track, not necessarily the one with the metal) needs to
  // still offer a metal earned on a different track. discLook()'s own
  // metal lookup below uses the same order, so the swatch, the chosen
  // look and the painted disc never disagree.
  const metal = albumMetalFor(albumId) || trackMetalFor(trackIdentityKey(t));
  if(metal) looks.push('metal');
  // tier 1 with nothing earned has no real alternative to fall back to, so
  // the plain format variant only counts as a genuine "look" once there's
  // either something else to switch away from, or the tier itself carries
  // real variance (2/3). Bug fix (diagnosed during UN18's final sweep): this
  // used to read `tier !== 1 || looks.length === 0`, which only added
  // 'variant' for tier 1 when *nothing* else was earned -- a tier-1 record
  // with exactly one other earned look (zoetrope/rare/metal) then had
  // looks.length===1, so hasLookChoice() (length > 1) wrongly said there was
  // no choice, even though variant-vs-that-one-look is a real choice. The
  // rule is the same either way: variant only drops out when it would be
  // the *sole* option with nothing to switch between.
  // PC2: a lossy record in a Color is real variance too, so it's always offered.
  if(tier !== 1 || looks.length <= 1 || selectVariant(pressingTrack).variant !== 'jet') looks.push('variant');
  return looks;
}

// PRESSING_DRAW (docs/31_PRESSINGS_AND_LOOKS.md, PR B.3.1 point 2): the
// gatefold's "···" menu uses this to decide whether "Record look…" even
// has anything to offer — "discovered naturally, no placeholders" means
// the row only shows once there's a real choice, same cheap check
// applyDiscVariant() makes for the player's own pressing name.
export function hasLookChoice(t){ return availableLooks(t).length > 1; }

export function resolveLook(t, forceLook){
  if(forceLook) return forceLook;
  const looks = availableLooks(t);
  const pref = S.albumLookPref[albumKey(t)];
  if(pref && looks.includes(pref)) return pref;
  // PRESSINGS_110 PR7 (§8): "the zoetrope wins on display" over rare —
  // the rare unlock stays earned/counted either way (checkRareUnlock and
  // checkZoetropeUnlock are entirely independent counters), this is only
  // about which one actually paints the disc by default.
  if(looks.includes('zoetrope')) return 'zoetrope';
  if(looks.includes('rare')) return 'rare';
  // PS2: a sign comes ahead of a metal, as the rare does; the constellation
  // first where an album has both signs
  for(const kind of SIGN_LOOKS) if(looks.includes(kind)) return kind;
  if(looks.includes('kongo')) return 'kongo';
  if(looks.includes('metal')) return 'metal';
  return 'variant';
}

function setLookPref(albumId, look){
  S.albumLookPref[albumId] = look;
  persistAlbumLookPref(albumId);
  const t = current();
  if(t && albumKey(t) === albumId) applyDiscVariant(t, true);
}

// CR7 point 6: each row reads like a pressing plant's chart — a family/
// group eyebrow, the pressing's own name, its collector sub-name (if any),
// and the one-sentence note straight from the catalogue. Rare and metal
// each resolve to one specific pressing/tier per album (same deterministic
// hashing as the file-driven tiers), so there's always exactly one def to
// describe, never a list to choose a colour from.
function familyGroupLabel(def){
  if(!def || !def.family || def.family === 'jet') return '';
  if(def.family === 'effects') return 'Effects';
  if(def.family === 'rare') return 'Rare';
  return def.family[0].toUpperCase() + def.family.slice(1);
}

function buildLookOptionContent(kind, t){
  if(kind === 'zoetrope'){
    const def = getVariantDef(selectZoetropeVariant(t));
    return { group: 'Zoetrope', name: def.name, sub: def.sub, note: def.note };
  }
  if(kind === 'rare'){
    const def = getVariantDef(selectRareVariant(t));
    return { group: 'Rare', name: def.name, sub: def.sub, note: def.note };
  }
  if(SIGN_LOOKS.includes(kind)){
    const def = getVariantDef(signIdFor(t, kind));
    return { group: 'Signs', name: def.name, sub: def.sub, note: def.note };
  }
  if(kind === 'kongo'){
    const def = getVariantDef(albumKongo(t));
    return { group: 'Kongo', name: def.name, sub: def.sub, note: def.note };
  }
  if(kind === 'metal'){
    const m = albumMetalFor(albumKey(t)) || trackMetalFor(trackIdentityKey(t));
    const name = m ? (m[0].toUpperCase() + m.slice(1) + ' Metal') : 'Metal';
    return { group: 'Metal', name, sub: null, note: 'Earned by a full, in-order play-through.' };
  }
  const pressingTrack = albumPressingTrack(albumKey(t)) || t;
  const { variant } = selectVariant(pressingTrack);
  const def = getVariantDef(variant);
  // CO3 (docs/37_COLOUR.md, recommendation 3): Jet's own note ("how
  // most lossy files press") is only true at tier 1. A tier-2/3
  // record that happens to draw Jet gets a note that doesn't claim that.
  const note = (variant === 'jet' && trackTier(pressingTrack) !== 1)
    ? 'Plain and warm-black — this one simply drew black, same as any other colour on the shelf.'
    : def.note;
  return { group: familyGroupLabel(def), name: def.name, sub: def.sub, note };
}

// PRESSING_DRAW (docs/31_PRESSINGS_AND_LOOKS.md, PR B.3.1 point 4): a
// still, un-saved preview of what `kind` would look like for `t` — the
// same disc art discLook() would return if that look were actually
// chosen, via its forceLook argument. Nothing is written to
// S.albumLookPref; metal shows static (no light overlay) and a zoetrope
// shows its still art (no strobe ring), the same "painted, not animated"
// swatch every other row already gets.
export function lookPreview(t, kind){ return discLook(t, kind); }

// PRESSING_DRAW (docs/31_PRESSINGS_AND_LOOKS.md, PR B.3.1 point 1): `t` is
// now whichever album's picker is opening — the full player's own
// #trackSpecPhase still passes nothing (current() by default); the gatefold
// passes its own album's pressing track. `onPicked` lets the caller react
// to the pick (the gatefold crossfades its pocket disc) without this
// function needing to know who's calling.
export function openLookPicker(t = current(), { onPicked } = {}){
  if(!t) return;
  const albumId = albumKey(t);
  const looks = availableLooks(t);
  const current_ = resolveLook(t);
  const host = $('#lookOptions');
  host.innerHTML = '';
  looks.forEach(kind => {
    const content = buildLookOptionContent(kind, t);
    const b = el('button', 'cta look-option' + (kind === current_ ? '' : ' ghost'));
    b.type = 'button';
    // Reuses the real .disc/.label classes (scoped down by .look-option-disc,
    // src/styles/16-edit-sheet.css) so paintDiscLook()'s rare/paper-label/
    // metal-invert/metal-silver toggles — each a compound selector keyed to
    // those base classes — paint exactly as they do on a real disc, just at
    // swatch size. No rotation/drag listeners live on these, so there's
    // nothing to disable.
    const swatchWrap = el('span', 'look-option-disc');
    const swatchDisc = el('span', 'disc');
    const swatchLabel = el('span', 'label');
    swatchWrap.appendChild(swatchDisc);
    swatchWrap.appendChild(swatchLabel);
    const preview = lookPreview(t, kind);
    paintDiscLook(swatchDisc, swatchLabel, preview);
    swatchDisc.style.background = preview.bg || '';
    b.appendChild(swatchWrap);
    const text = el('span', 'look-option-text');
    if(content.group) text.appendChild(el('span', 'look-option-group', content.group));
    text.appendChild(el('span', 'look-option-name', content.name));
    if(content.sub) text.appendChild(el('span', 'look-option-sub', content.sub));
    if(content.note) text.appendChild(el('span', 'look-option-note', content.note));
    b.appendChild(text);
    // silent and immediate — no confirmation, no animation (see METAL spec §5)
    b.addEventListener('click', () => { setLookPref(albumId, kind); onPicked?.(kind); closeLayer('look'); });
    host.appendChild(b);
  });
  // CR7 point 6: a lossy record that pressed Jet says why each time the
  // picker opens for one. PC2: one that pressed in a Color needs no hint.
  const pressed = selectVariant(albumPressingTrack(albumId) || t);
  if(pressed.tier === 1 && pressed.variant === 'jet'){
    host.appendChild(el('p', 'note look-lossy-hint', 'A lossless copy nearly always presses in colour.'));
  }
  $('#lookOverlay').classList.add('open');
  $('#lookOverlay').setAttribute('aria-hidden', 'false');
  // Was a plain classList toggle with no Back/Escape/tap-outside support —
  // an accepted NV2 gap (src/wiring/overlays.js's own comment), closed now
  // per Ken's "easily close any menu" request.
  openLayer('look', closeLookPicker, { container: $('#lookOverlay') });
}
export function closeLookPicker(){
  $('#lookOverlay').classList.remove('open');
  $('#lookOverlay').setAttribute('aria-hidden', 'true');
}

// The disc's resolved surface for a track, with no DOM side effects: the
// same look precedence (zoetrope > rare > sign > metal > file variant, unless a
// saved look preference says otherwise — PR7, docs/PRESSINGS_110.md §8)
// the platter uses. Shared by applyDiscVariant()
// below and record-art/peek.js, so the record that peeks out of a sleeve
// (launch intro, crate pull) is always the same pressing the platter shows.
// `forceLook` (PRESSING_DRAW, PR B.3.1 point 4): resolves the disc art for
// a specific look kind without touching S.albumLookPref — the one thing
// lookPreview() below needs to paint a swatch of a look the user hasn't
// actually picked yet.
// UN11 (docs/36_UNIFORMITY.md point 2): the player's own line-two name
// for a worn look -- "Gold" -- null for the ordinary default ('variant',
// every track's plain pressing color, never itself announced as "a
// look"). Takes the already-resolved discLook() result so a caller that
// needs the rest of it too (the swatch color, etc.) computes it once.
export function discLookDisplayName(result){
  if(!result) return null;
  if(result.look === 'zoetrope') return 'Zoetrope';
  if(result.look === 'rare') return getVariantDef(result.rareId).name;
  if(result.signId) return getVariantDef(result.signId).name;
  if(result.look === 'metal' && result.metal) return result.metal.charAt(0).toUpperCase() + result.metal.slice(1);
  return null;
}

// The player's line under the title. `choice`: there are looks to pick
// from, so the plain pressing is named too -- the name is what opens the
// picker, and has to be there to change back.
export function discPressingName(result, choice){
  const look = discLookDisplayName(result);
  if(look || !choice || !result || !result.variant) return look;
  const def = getVariantDef(result.variant);
  return (def && def.name) || null;
}

// PX2 (docs/48_PRESSINGS_REDESIGN.md, decision 9): `size` is 'large' (the
// default: the platter, the gatefold, the crate's pull) or 'small' (the
// artist page's and storefront's rows of little discs), the size a
// painted pressing (a splatter) is drawn at.
export function discLook(t, forceLook, size){
  const look = resolveLook(t, forceLook);
  const albumId = albumKey(t);
  // PRESSINGS_110 PR7 (§5/§8): resolved once per call so both the
  // 'zoetrope' look itself and the "metal lays over a zoetrope" case
  // below can share it without drawing the variant twice.
  const zoetropeId = (S.zoetropesEnabled && S.zoetropeUnlocked[albumId]) ? selectZoetropeVariant(t) : null;
  const zoetropeDef = zoetropeId ? getVariantDef(zoetropeId) : null;
  // The record's own real format (LP/45) only matters visually for
  // whichever album is actually on the platter right now — S.recordFormat
  // is set at load() for that one record (player/transport.js). A peek at
  // a different, not-currently-loaded album (the crate, a friend's shelf)
  // falls back to the LP art, the format table's own unremarkable
  // default, the same way every other format-unaware caller here already
  // does.
  const curT = current();
  const format = (curT && albumKey(curT) === albumId) ? S.recordFormat : null;
  if(look === 'zoetrope'){
    // The frame count the live strobe ring (player/clock.js's frame(),
    // via record-art/zoetrope-motion.js) quantizes against — the same
    // LP/45 split variantBackground() above uses to pick disc_lp vs
    // disc_45, since a 45's extra frames are what keeps its faster loop
    // smooth (§5: "the extra frames keep it smooth").
    const frameCount = (format && format.speed === RPM_45) ? zoetropeDef.frames45 : zoetropeDef.framesLp;
    return { look, rare: false, rareId: null, tier: null, variant: zoetropeId, metal: null,
      bg: variantBackground(zoetropeDef, format), lightOverlay: null, labelKind: 'amber', paperLabel: false,
      frameCount };
  }
  const rare = look === 'rare';
  if(rare){
    // CR7: four rare pressings now, not one — Ultra clear/Picture disc keep
    // the original "continuous material, no paper seam" art-backed render
    // (the same artwork the label shows extends across the whole disc);
    // Glow/Liquid filled are patterns, same as any solid/effect, since
    // neither needs the track's own art to render.
    const rareId = selectRareVariant(t);
    let bg;
    if(rareId === 'ultra-clear' || rareId === 'picture-disc'){
      bg = 'radial-gradient(circle at 50% 50%,rgba(0,0,0,.12),rgba(0,0,0,.55) 88%,rgba(0,0,0,.78) 100%),'
        + 'url("' + t.art + '") center/cover';
    } else {
      // PX3 (docs/48, decision 8): Moonstone's swirl is seeded from the
      // album, the same key the rare draw itself hashes
      bg = variantBackground(getVariantDef(rareId), null, albumId, size);
    }
    return { look, rare: true, rareId, tier: null, variant: null, metal: null, bg, lightOverlay: null, labelKind: 'amber', paperLabel: false };
  }
  // PS2: a sign paints the way a patterned rare does, seeded from the album
  if(SIGN_LOOKS.includes(look) || look === 'kongo'){
    const signId = look === 'kongo' ? albumKongo(t) : signIdFor(t, look);
    if(signId){
      return { look, rare: false, rareId: null, signId, tier: null, variant: signId, metal: null,
        bg: variantBackground(getVariantDef(signId), null, albumId, size), lightOverlay: null, labelKind: 'amber', paperLabel: false };
    }
  }
  // The album's own pressing, not whichever side is loaded — see
  // albumPressingTrack()'s comment (record-art/tiers.js).
  const {tier, variant} = selectVariant(albumPressingTrack(albumId) || t);
  // track wins over album — see METAL spec §4. Grandfathered metals are
  // no longer gated to tier===1 here: a metal earned pre-upgrade stays
  // selectable regardless of the track's current tier, since it's the
  // resolveLook() call above (via availableLooks()) that decides whether
  // 'metal' is even a candidate in the first place.
  const metal = look === 'metal' ? (albumMetalFor(albumKey(t)) || trackMetalFor(trackIdentityKey(t))) : null;
  if(metal){
    // PRESSINGS_110 PR4 (docs/PRESSINGS_110.md §6): "the pressing still
    // shows" — the metal's rotating layer reads its rim/underglow off the
    // pressing underneath it, not a fixed per-metal swatch. tier/variant
    // are already resolved above regardless of the metal look, so the
    // underlying def's own colours (ring/body/rim, see tiers.js's F())
    // are always in hand with no extra lookup.
    //
    // PR7 (§8): "Metals can still lay over a zoetrope" — once a zoetrope
    // is earned it's replaced this album's pressing everywhere for this
    // user (§8's own precedence rule), so the metal's rim/underglow reads
    // the zoetrope's own colours instead of the file-drawn variant's —
    // "a gold Verdigris has a green edge; two gold records differ" holds
    // the same way for a zoetrope-replaced pressing. Metal's own visual
    // (the synthesized brushed-ring/radial texture) still fully covers
    // the disc either way, same as it already does over every other
    // tier — nothing in this app composites a pressing's own art under
    // the metal layer, zoetrope included.
    const def = zoetropeDef || getVariantDef(variant);
    const pressingRim = def.rim || (def.colors && def.colors[2]);
    const pressingBody = def.body || (def.colors && def.colors[1]);
    return { look, rare: false, rareId: null, tier, variant, metal,
      bg: metalPlatterBackground(metal, pressingRim, pressingBody),
      lightOverlay: metalLightOverlay(metal),
      labelKind: metalLabelKind(metal), paperLabel: false };
  }
  // "Decided" (docs/13_CRATE.md, CR7): tier-1 Jet gets the paper label
  // behind a Settings switch, off by default — amber everywhere else.
  // PX2 (decision 8): the pattern is seeded from the same artist-and-album
  // key that picked the pressing, so every album gets its own splatter,
  // the same on every device.
  const seedT = albumPressingTrack(albumId) || t;
  return { look, rare: false, rareId: null, tier, variant, metal: null,
    bg: variantBackground(getVariantDef(variant), null, pressingKey(seedT), size), lightOverlay: null, labelKind: 'amber', paperLabel: tier === 1 && S.paperLabelOnLossy };
}

// The class/dataset/background work discLook()'s result paints onto any
// disc+label pair — shared by the full player's own #disc/#label
// (applyDiscVariant() below), the gatefold's sleeve-pocket disc
// (gatefold/view.js), and the gatefold-to-player hand-off's flying ghost
// disc (shell/handoff.js), so the pressing a record shows never differs
// across those three surfaces. Caller still owns setting disc's own
// background (plain assignment or setDiscBackground()'s crossfade) since
// only the full player ever crossfades.
export function paintDiscLook(disc, label, d){
  disc.classList.toggle('rare', d.rare);
  label.classList.toggle('rare', d.rare);
  if(d.rare){
    disc.dataset.variant = d.rareId;
    delete disc.dataset.tier;
  } else if(d.look === 'zoetrope'){
    // PR7: discLook() returns tier:null for a zoetrope, the same as rare —
    // there's no tier-1/2/3 distinction once a pressing's been replaced by
    // an earned zoetrope, so this mirrors the rare branch's own
    // "delete, don't stringify null" handling instead of falling into the
    // metal/variant branch below.
    disc.dataset.variant = d.variant;
    delete disc.dataset.tier;
  } else {
    disc.dataset.tier = d.tier;
    disc.dataset.variant = d.metal ? 'metal-' + d.metal : d.variant;
    // gold/platinum each invert to the same aubergine disc/amber mark,
    // but with their own ring colour (the metal's own shadow stop) —
    // one class can't carry two different colours, so it rides inline.
    if(d.metal && d.labelKind === 'invert') label.style.setProperty('--metal-ring', METAL_COLORS[d.metal].shadow);
  }
  label.classList.toggle('paper-label', d.paperLabel);
  label.classList.toggle('metal-invert', d.labelKind === 'invert');
  label.classList.toggle('metal-silver', d.labelKind === 'silver-ring');
}

// Outside the full player the artwork travels as a plain circular label; the disc's
// tier-derived surface is scoped to this renderer only (see spec §1).
// `crossfade` should be true only for a same-album change with no sleeve
// animation to cover it — see updateShellAlbum()'s sameAlbum flag.
// TP2: the test pressing's own disc -- Jet, the plain black pressing, with
// no rare, metal, zoetrope or paper-label variation. Same result shape as
// discLook() so paintDiscLook() takes it unchanged.
export function testPressingLook(){
  return { look: 'test', rare: false, rareId: null, tier: 1, variant: 'jet', metal: null,
    bg: variantBackground(getVariantDef('jet')), lightOverlay: null, labelKind: 'amber', paperLabel: false };
}

// PX5 (docs/48_PRESSINGS_REDESIGN.md decision 14): the zoetrope ring and
// its still finish layer go on and off together. A non-empty bg turns both
// on (the ring shows bg; the finish draws its own grooves and sheen), an
// empty one turns both off. Either element may be missing.
export function setZoetropeRing(ring, finish, bg){
  const on = !!bg;
  if(ring){ ring.style.background = bg; ring.classList.toggle('on', on); }
  if(finish) finish.classList.toggle('on', on);
}

export function applyDiscVariant(t, crossfade){
  const disc = $('#disc'), label = $('#label');
  // PRESSINGS_110 PR4 (docs/PRESSINGS_110.md §6): the screen-fixed light
  // layer — a sibling of #disc inside #platterBox, never a part of #disc
  // itself, so it never inherits the rotation transform player/clock.js's
  // frame loop writes onto #disc every tick. Shown only while a metal
  // look is active; hidden (and its background cleared) otherwise.
  const light = $('#discMetalLight');
  // Follow-up to PR7 (strobe-animation wiring): the zoetrope frame-ring
  // overlay — a sibling of #disc, same reasoning as #discMetalLight just
  // above. Shown only while the active look is 'zoetrope' (the one case
  // #disc's own background is actually the zoetrope art rather than a
  // metal/variant texture); S.zoetropeFrameCount is the one thing
  // player/clock.js's frame() needs each tick to drive it, so it's
  // cleared here right alongside the DOM.
  const ring = $('#discZoetropeRing');
  // PX5 (docs/48_PRESSINGS_REDESIGN.md decision 14): the still grooves and
  // sheen over the ring, on exactly when the ring is.
  const finish = $('#discZoetropeFinish');
  if(!t){
    disc.classList.remove('rare');
    label.classList.remove('rare', 'paper-label', 'metal-invert', 'metal-silver', 'test-label');
    setDiscBackground(disc, '', false);
    if(light){ light.style.background = ''; light.classList.remove('on'); }
    setZoetropeRing(ring, finish, '');
    S.zoetropeFrameCount = null;
    $('#trackSpecPhase').disabled = true;
    return;
  }
  // TP2 (docs/44_TEST_PRESSINGS.md): a test pressing is plain black vinyl
  // with a white label, whatever its songs' albums wear (decision 2), and
  // has no look to pick (decision 12).
  const pressing = isTestPressing(S.index);
  $('#trackSpecPhase').disabled = pressing || !hasLookChoice(t);
  const d = pressing ? testPressingLook() : discLook(t);
  paintDiscLook(disc, label, d);
  label.classList.toggle('test-label', pressing);
  const bg = d.bg;
  setDiscBackground(disc, bg, crossfade);
  if(light){
    if(d.lightOverlay){ light.style.background = d.lightOverlay; light.classList.add('on'); }
    else { light.style.background = ''; light.classList.remove('on'); }
  }
  if(d.look === 'zoetrope' && d.frameCount){
    setZoetropeRing(ring, finish, bg);
    S.zoetropeFrameCount = d.frameCount;
  } else {
    setZoetropeRing(ring, finish, '');
    S.zoetropeFrameCount = null;
  }
}
