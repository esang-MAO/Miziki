export function sleep(ms){ return new Promise(r => setTimeout(r, ms)); }

// `work`, given up on after `seconds` of the app being awake. Time a phone
// spends with the app put away isn't counted: at most two seconds a tick.
export class StalledError extends Error{}
export function inTime(work, seconds){
  return new Promise((resolve, reject) => {
    let left = seconds * 1000, last = Date.now();
    const timer = setInterval(() => {
      const now = Date.now();
      left -= Math.min(now - last, 2000);
      last = now;
      if(left <= 0){ clearInterval(timer); reject(new StalledError('stalled')); }
    }, 1000);
    Promise.resolve(work).finally(() => clearInterval(timer)).then(resolve, reject);
  });
}
// Did the phone stop answering for this file, rather than the file being bad?
export const cantReach = e => e instanceof StalledError || (!!e && ['NotReadableError', 'NotFoundError', 'AbortError'].includes(e.name));
// How long one file may take: long enough for an old phone and a big song.
export const patience = bytes => 20 + (bytes || 0) / 1e6;
