// The notice page's own registration call -- not an app feature, just what
// gets the retiring sw.js (this folder) to take over from the old app's
// worker so a home-screen icon stops showing the cached app (docs/40_THE_
// DOMAIN.md DM3, finding 6). The worker does the actual cleanup; this is
// only "ask the browser to install it".
if('serviceWorker' in navigator){
  navigator.serviceWorker.register('sw.js');
}
