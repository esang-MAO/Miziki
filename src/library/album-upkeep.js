/* What happens around library/album-splits.js whenever the library or the
   saved answers change (launch, import, edits, another device's backup):
   covers cut for a record that has just lost or gained songs are dropped
   and cut again, and its saved name and artist are corrected. */
import { S } from '../state.js';
import { queueSave } from '../storage/meta.js';
import { deleteCrateArtTiers } from '../crate/tiers.js';
import { invalidateCrateModel } from '../crate/model.js';
import { albumPressingTrack } from '../record-art/tiers.js';
import { refreshAlbumSplits } from './album-splits.js';
import { snapshotAlbumDisplay } from './thumbs.js';

export async function updateAlbumSplits(){
  const ids = await refreshAlbumSplits();
  if(!ids.length) return;
  for(const id of ids){
    await deleteCrateArtTiers(id);
    const t = albumPressingTrack(id);
    if(t && S.albumDisplay[id]) snapshotAlbumDisplay(t);
  }
  invalidateCrateModel();
  queueSave();
}
