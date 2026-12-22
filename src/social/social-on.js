// SO1 (docs/52_SOCIAL_OFF.md): one answer to "is the social side on?"
// for every screen. MizikiSocial.status().socialOn is the live value
// (set by init() from state.js's SOCIAL_ON); before MizikiSocial exists
// at all, the switch itself answers. A status with no socialOn field
// (an older build, or a test's own stub) reads as on, as before.
import { SOCIAL_ON } from '../state.js';

export function socialFeaturesOn(){
  if(typeof MizikiSocial === 'undefined' || !MizikiSocial.status) return SOCIAL_ON;
  return MizikiSocial.status().socialOn !== false;
}

// Markup that only means something with the social side on carries
// data-social-only. Whatever opens it calls this first, so the answer is
// always the current one.
export function showSocialOnly(root){
  const on = socialFeaturesOn();
  root.querySelectorAll('[data-social-only]').forEach(n => { n.style.display = on ? '' : 'none'; });
}
