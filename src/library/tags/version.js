/* Which readers a stored song's names and details came from, kept on its row
   as `read`. Raise it when a reader learns something that songs already in
   the library should have too (library/reread.js).

   2: AIFF sample rates; ALAC and AAC with the index after the sound; WAV
   names after the sound or in an ID3 chunk; Ogg; FLAC behind an ID3 tag. */
export const READ_VERSION = 2;
