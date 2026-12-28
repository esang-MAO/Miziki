/* What every setting is before anyone changes one: serializePrefs() of S as
   state.js makes it, taken when this module first runs, before anything
   saved is loaded. A setting that still matches was never chosen here, so
   it isn't stamped as a change (storage/meta.js) and doesn't compete with
   the ones a backup brings (sync/backup.js). */
import { S } from '../state.js';
import { serializePrefs } from './prefs.js';

export const DEFAULT_PREFS = JSON.parse(JSON.stringify(serializePrefs(S)));
