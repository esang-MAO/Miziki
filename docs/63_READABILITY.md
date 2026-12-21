# 63 · Text stays readable in light, dark and Sun mode, all day

From Ken (Dec 20): "Text is hard on the eyes in light mode on the player", then "Conduct a comprehensive audit to ensure that text remains readable across the app in light and dark mode throughout the day", "As well as how it works in "Sun" mode".

Written Dec 20 from a clone at `faaff491`. One PR, after Ken's yes on the mockup.

---

## How it was checked

Every colour declaration in `src/styles` was read with its selector and media query: literal colours set as text, colour tokens redefined inside a rule, and text paired in the same rule with a background that doesn't follow the theme. Each was resolved in both themes against the sky's phase anchors (`player/clock.js`'s `SKY_ANCHORS`), the room skies (`18-storefront.css`, `34-weather.css`) and the surfaces it sits on. Paper cards, stickers, sleeves and labels keep their own ink in both themes and read well, and so do the plain text tokens (10:1 or better at every phase) and amber text (5:1).

Sun mode (`nychthemeron`) is light from sunrise until about 30 minutes before sunset (`sundown/arc.js`'s `phaseAt()`), and dark otherwise, so the light player never meets the night phase there.

## TX1: what changed

1. **The player after dark.** `.player-overlay[data-phase="night"]` set --paper, --muted and --cream to dark's dimmed cream in both themes, so light's player text turned almost white (1.1:1). They now come from `--night-paper`, `--night-muted` and `--night-cream`: dark keeps its values, light gets a softer ink (9.0:1 on the night sky).
2. **Buttons that fill with ink when on.** Six used `--on-accent` (aubergine) on a `var(--paper)` fill, 1.0:1 in light: Lyrics on, the EQ presets, Sundown's Audition and Now, Lyrics' Back to now and scrub bubble, and the player menu's ticks. They use `--on-paper`, aubergine in dark as before, cream in light.
3. **The line being sung.** Its unsung words faded to a fixed cream. They fade with the theme's own ink at 55%, which also replaces the night copy of the rule.
4. **The resting card's kicker.** `--phase-ink` is the phase colour in dark and 30% of it in ink in light (5:1 or better at every phase).
5. **Side A of the profile in dark.** Its words sit right on the room's sky, and many skies are bright in their lower half; the sky only dimmed at dawn, dusk and night. `--room-shade` deepens toward the bottom over every room all day, and a daytime Weather sky gets a further .45 (`--room-deepen`), as the library already does. Light hides this sky, unchanged.
6. **Smaller:** the crate card's play glyph is fixed cream (it was ink on an ink disc in light); the lyrics jump button, the Lyrics and Focus pills and Focus's between-sides button take `--float-fill`, `--pill-edge` and `--pill-fill` (cream edges in dark as before, ink in light); the empty shelf cube's label goes from .45 to .7 (3.7 to 6.9:1); the mini player's sun glyph is half ink in light (3:1 or better at every phase); and the library's Weather room, before the weather is known, gets the daytime shade.

`tests/unit/readability.test.js` checks each of these at every phase in both themes, and every room colour on side A and in the library.
