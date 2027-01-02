/* ================= crate: the sections either side (MO1, docs/85_MOTION.md) =========
   While a section is being swiped away, its neighbours' own stacks slide in
   beside it, so the crate is never empty. They are pictures only: once the
   move lands, crate/view.js draws the real section and these are dropped. */
import { flowPose, flowZIndex } from './geometry.js';
import { CRATE_ORIGIN_Y } from './constants.js';

const BEHIND = 4, AHEAD = 7;

// stage: the crate's own element. sections: the model's. restingPos(section)
// and makeCard(i) are the view's own; spread() is the live card spacing.
export function createSideStacks({ stage, sections, restingPos, makeCard, spread }){
  let stacks = null;
  function build(index, dir){
    const section = sections[index];
    if(!section) return null;
    const el = document.createElement('div');
    el.className = 'crate-side';
    el.setAttribute('aria-hidden', 'true');
    const pos = Math.round(restingPos(section));
    for(let i = Math.max(section.start, pos - BEHIND); i <= Math.min(section.end - 1, pos + AHEAD); i++){
      const card = makeCard(i), d = i - pos, a = Math.abs(d);
      const pose = flowPose(a, d, 0, { originY: CRATE_ORIGIN_Y, spread: spread() });
      card.style.transform = 'translateY(' + pose.y.toFixed(1) + 'px) translateZ(' + pose.z.toFixed(1) + 'px) '
        + 'rotateX(' + pose.rotX.toFixed(2) + 'deg) scale(' + pose.scale.toFixed(3) + ')';
      card.style.opacity = pose.opacity;
      card.style.zIndex = flowZIndex(a);
      if(a === 0) card.classList.add('crate-current');
      el.appendChild(card);
    }
    stage.appendChild(el);
    return { el, dir, index };
  }
  function drop(){
    if(stacks) stacks.forEach(s => s.el.remove());
    stacks = null;
    stage.classList.remove('crate-sliding');
  }
  // dx: how far the section on screen has been moved sideways
  function place(dx){
    if(!stacks) return;
    const width = stage.clientWidth;
    stacks.forEach(s => { s.el.style.transform = 'translateX(' + (dx + s.dir * width).toFixed(1) + 'px)'; });
  }
  // the neighbours of `active`, or with `to` given, that one section on the
  // side it comes in from (a jump may pass over the sections between)
  function show(active, dx, to){
    if(to != null){
      const dir = to > active ? 1 : -1;
      if(stacks && stacks.some(s => s.index === to)){ place(dx); return; }
      drop();
      stacks = [build(to, dir)].filter(Boolean);
    } else if(!stacks) stacks = [build(active - 1, -1), build(active + 1, 1)].filter(Boolean);
    stage.classList.add('crate-sliding');
    place(dx);
  }
  return { show, place, drop };
}
