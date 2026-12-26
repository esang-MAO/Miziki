/* ---- DA6 (docs/DAY_ARC.md): "spun at dusk" -- the day-arc phase a
   record was playing in, turned into the short prepositional phrase
   friends see it rendered as. One table, reused verbatim in three
   places: the home feed's now-spinning row ("Spinning [Album] at
   dusk"), a friend's crate page header line ("Now spinning [Album] at
   golden hour"), and the Now Playing share card's own line ("SPUN AT
   DUSK"). Pure, no imports -- the phase itself always comes from
   src/sundown/solar.js's currentDayPosition()/realDayPosition(), never
   computed here. ---- */
export const SPIN_PHASE_WORDING = {
  night: 'late at night',
  dawn: 'at dawn',
  morning: 'this morning',
  midday: 'at midday',
  afternoon: 'this afternoon',
  golden: 'at golden hour',
  twilight: 'at dusk',
};

// SD6 (docs/74_SUNDOWN.md): the seven phases' names, the one set the player,
// the Sundown sheet, the sidebar and the profile all use.
export const PHASE_NAME = {
  night: 'Night', dawn: 'Dawn', morning: 'Morning', midday: 'Midday',
  afternoon: 'Afternoon', golden: 'Golden hour', twilight: 'Dusk',
};
// GS8/GS9 (docs/30_GROOVES_AND_SHELF.md): the same names in capitals, for the
// profile wall's "recently found" line and the played-through log.
export const PHASE_CAPS = Object.fromEntries(Object.entries(PHASE_NAME).map(([k, v]) => [k, v.toUpperCase()]));

// GS10 (docs/30_GROOVES_AND_SHELF.md): "Keep for…" is a manual tag the
// person picks for a record ("I want this one for sundown listening"),
// never a measured day-arc phase -- a smaller, separate five-slot
// vocabulary (not SPIN_PHASE_WORDING's seven solar.js phases above), keyed
// by these five fixed strings in S.albumKeptFor. KEPT_FOR_PHASES is the
// fixed display order the gatefold's own picker and every reader of the
// kept list (Home's once-a-day refresh, the Listening screen) use.
export const KEPT_FOR_PHASES = ['firstLight', 'morning', 'golden', 'sundown', 'night'];
export const KEPT_FOR_LABEL = {
  firstLight: 'First light', morning: 'Morning', golden: 'Golden hour', sundown: 'Sundown', night: 'Night',
};

/** The bare wording for a phase ("at dusk"), or null for an unknown/missing
    phase (an older client's row that never sent one, or a stale/garbled
    value) -- callers render nothing rather than "undefined". */
export function spinPhaseWording(phase){
  return SPIN_PHASE_WORDING[phase] || null;
}
