// Whether the device says it has no connection. "Online" is only a guess
// (a network with no internet still counts), so callers still handle a
// request that fails.
export function isOffline(){ return typeof navigator !== 'undefined' && navigator.onLine === false; }
