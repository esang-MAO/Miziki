# 40 · The domain

Miziki moves from `https://esang-mao.github.io/Miziki/miziki.html` to `https://miziki.app/miziki.html`. This is the first item in plan 38's **Later (after the domain)** list ("The move"). It covers the move only: no landing page, no sign-up changes, no MusicBrainz. Those come in their own plans.

Written Dec 9 from a fresh clone at `3dc598a`, while miziki.app's nameservers were switching from Gandi to Cloudflare. Line numbers are from that commit, so re-find them before editing.

The steps are a sequence. Each one is finished before the next starts.

---

## Where things stand (Ken, done in dashboards)

| Piece | State |
|---|---|
| Registrar | Gandi. Only `miziki.app` was bought (not `mizikiapp.com`). |
| DNS | Cloudflare (free plan). Nameservers changed at Gandi on Dec 9. Gandi's parking `A` record and `www` → `webredir` CNAME were dropped. Gandi's mail records (MX, SPF, DMARC, the three `gm*._domainkey` CNAMEs, `mailsa`, `webmail`, the SRV records) were kept and set to **DNS only**. |
| Hosting | A Cloudflare Workers project named `miziki`, connected to `esang-MAO/Miziki`. Build command `npm run build`, deploy command `npx wrangler deploy`, preview builds on, Cloudflare Access off. |
| Certificate | Cloudflare issues it. No CSR is needed. |

---

## What the read found (the reasons for each step)

| # | Finding | Evidence | Step |
|---|---|---|---|
| 1 | The build defaults to GitHub Pages' `/Miziki/` base. A Cloudflare build without `MIZIKI_BASE=/` would point every asset at `/Miziki/…` and load blank. | `vite.config.js` `const BASE = process.env.MIZIKI_BASE \|\| '/Miziki/'` | DM0, DM2 |
| 2 | `wrangler deploy` needs to be told which folder is the site. Nothing in the repo tells it. | No `wrangler.jsonc` | DM1 |
| 3 | The entry point is `miziki.html`, so a bare `miziki.app/` has nothing to serve. Netlify solves this with its own rewrite, but Cloudflare doesn't read `netlify.toml`. | `netlify.toml` `[[redirects]]`; `vite.config.js` `rollupOptions.input` | DM1 |
| 4 | The service worker precaches **every** file in `dist/` with `cache.addAll()`. A `_redirects` file placed in `dist/` would join that list, but Cloudflare consumes it and never serves it. One failed fetch fails `addAll()`, so the worker never installs and offline launch silently breaks on the new domain. | `vite.config.js` `serviceWorkerPlugin` walks all of `dist/`; `src/sw-template.js` install handler | DM1 |
| 4a | Found live on miziki.app after DM1 shipped: Cloudflare's default `html_handling` 302s `/miziki.html` → `/miziki`. `cache.addAll()` follows that redirect before storing, so the precached response for `/miziki.html` carries a different final `.url` than the request it's cached under — Safari refuses to serve a cached response with redirections back out on a navigation ("Response served by service worker has redirections"), so first load fails. Fixed by `wrangler.jsonc`'s `assets.html_handling: "none"` (stops the redirect for a fresh install) plus `src/sw-template.js`'s `shouldUseCachedResponse()` (makes the fetch handler fall through to the network for an already-cached redirected response, so an installation from before this fix self-heals). | `wrangler.jsonc` `assets.html_handling`; `src/sw-template.js` `shouldUseCachedResponse()`; `tests/unit/sw-template.test.js` | DM1a |
| 5 | The old address is written into a rule, the docs and four test harnesses. | CLAUDE.md refactor rule 3, intro, Commands, Deploy previews; README line 3; `docs/SUPABASE_SETUP.md` §4; `tests/perf/lib/static-server.js` `basePath = '/Miziki/'`; comments in `tests/e2e/smoke.spec.js`, `tests/audio-render/lib/serve-repo.js`; `pr-checks.yml` e2e job | DM2 |
| 6 | The installed home-screen app at the old address has a service worker with no `skipWaiting()`. Even after GitHub Pages changes, it keeps serving the cached app until every tab closes, and then only if the new `sw.js` it fetches takes over. | `src/sw-template.js` install and activate handlers (BD14 item 4) | DM3 |
| 7 | Sign-in is code-based (`signInWithOtp` → `verifyOtp`), so it never follows a redirect, and the move can't break it. Supabase still requires a Site URL, and other templates use it. | `src/miziki-social.js:324, 331`; `docs/SUPABASE_SETUP.md` §4 | DM0 |
| 8 | The CSP only uses `'self'` and the Supabase project host. Nothing in it names github.io, so it needs no change. | `miziki.html:30` | none |
| 9 | Browser storage belongs to one origin. The library, IndexedDB audio and prefs at the old address don't follow the app. Account backup brings back stats, playlists, edits and custom covers. Audio has to be added again. | Plan 38 › Later › "The move" | K1, DM3 |

---

## Decisions (Ken, Dec 9)

1. **Host:** Cloudflare Workers static assets, with DNS at Cloudflare and Gandi staying as registrar.
2. **Canonical address:** `https://miziki.app/miziki.html`. The app keeps the file name `miziki.html`. `/` redirects to it, and `www.miziki.app` redirects to `miziki.app`.
3. **Order:** the app runs at both addresses until Ken has done K1 on miziki.app. Only then does GitHub Pages switch to a notice (DM3).
4. **Previews:** Cloudflare preview builds take over from Netlify. Netlify is removed in DM4, after Cloudflare previews have worked for at least one PR.

---

## Order

DM0 (Ken) → DM1 → DM2 → **K1** (Ken) → DM3 → DM4

---

## DM0: dashboards (Ken; no repo change)

**Cloudflare › Workers project `miziki` › Settings › Build › Variables:**
- `MIZIKI_BASE` = `/`
- `NODE_VERSION` = `22`

**Cloudflare › miziki.app:**
- Wait for the email saying the domain is **Active**.
- At **Gandi › miziki.app › DNSSEC**, delete any keys. Gandi's keys don't match Cloudflare's, and leaving them makes the domain fail to resolve. Optional, once active: enable DNSSEC in Cloudflare (DNS › Settings) and paste its DS record into that Gandi tab.
- Workers project › **Settings › Domains & Routes** › add `miziki.app` and `www.miziki.app`.
- **Rules › Redirect Rules** › the "Redirect from WWW to root" template (301, keep the path and query).

**Supabase › Authentication › URL Configuration:**
- Site URL: `https://miziki.app/miziki.html`
- Redirect URLs: add `https://miziki.app/*` and the Cloudflare preview pattern (copy it from the first preview link Cloudflare posts on a PR). Keep the github.io entry until DM3.

**Done when:** `https://miziki.app` shows a Cloudflare page or a 404 over HTTPS. The site itself arrives in DM1.

---

## DM1: Cloudflare can deploy the site (UI: none)

**Read first:** `vite.config.js` (`BASE`, `serviceWorkerPlugin`), `src/sw-template.js` (install handler), `netlify.toml`, `public/`.

**Changes:**
1. `wrangler.jsonc` at the repo root:
   ```jsonc
   {
     "name": "miziki",
     "compatibility_date": "2026-12-09",
     "assets": { "directory": "./dist" }
   }
   ```
2. `public/_redirects` (Vite copies `public/` into `dist/` as-is):
   ```
   /  /miziki.html  302
   ```
3. In `serviceWorkerPlugin`, leave host control files out of the precache list: `_redirects` and `_headers` at the root of `dist/`. Add a comment explaining why (finding 4).

**Tests (Claude runs):**
- `npm run lint`, `npm run test:unit`.
- `MIZIKI_BASE=/ npm run build`, then check that `dist/_redirects` exists, that `dist/sw.js`'s list contains `/miziki.html` and does not contain `/_redirects`, and that every path in the list is a real file in `dist/`.
- `npm run build` (the `/Miziki/` default) still builds, and its `sw.js` list still starts with `/Miziki/`. GitHub Pages is untouched by this step.

**Preview focus (Ken runs):** on the Cloudflare preview link for this PR, `/` lands on `/miziki.html` and the app loads. Add a file and play it. Reload while offline (airplane mode) and confirm the app opens.

**Removes:** nothing (the Netlify rewrite goes in DM4).

**Not in this step:** changing the default base, docs, tests, or GitHub Pages.

---

## DM2: miziki.app is the default (UI: none)

**Read first:** CLAUDE.md (intro, refactor rule 3, Commands, Deploy previews, Node version), README, `docs/SUPABASE_SETUP.md` §4, `.github/workflows/deploy.yml` and `pr-checks.yml`, `tests/perf/lib/static-server.js`, `tests/e2e/smoke.spec.js`, `tests/audio-render/lib/serve-repo.js`, `tests/unit/sw-template.test.js`.

**Changes:**
1. `vite.config.js`: the default `BASE` becomes `'/'`, and the comments above `BASE` and `base:` now describe miziki.app.
2. `deploy.yml`: the GitHub Pages build sets `MIZIKI_BASE=/Miziki/` explicitly, so the old address keeps working until DM3.
3. `pr-checks.yml`: the e2e job builds at `/`. Drop the now-duplicate `MIZIKI_BASE=/ npm run build` line in `checks` and keep one build at the default.
4. Tests: `serveDist()`'s default `basePath` becomes `'/'`. Update the harness comments in `smoke.spec.js` and `serve-repo.js`. In `sw-template.test.js`, `ORIGIN` becomes `https://miziki.app` and the paths drop `/Miziki` (behaviour unchanged; it's path-agnostic).
5. CLAUDE.md:
   - Rewrite refactor rule 3: the deployed URL stays `https://miziki.app/miziki.html`, the base path is `/`, and the output file is `miziki.html`.
   - Update the intro line and the `npm run dev`/`preview` lines (no `/Miziki/`).
   - Add a short **Hosting (Cloudflare)** section: the Workers project, its two build variables, `wrangler.jsonc`, `_redirects`, and why the service worker skips host control files.
6. README line 3, and `docs/SUPABASE_SETUP.md` §4 (new Site URL and redirect list).

**Tests (Claude runs):** `npm run lint`, `npm run test:unit`, `npm run test:e2e`, `npm run perf` (smoke), `npm run build` with no env var, and confirm `dist/sw.js` lists root paths. `grep -rn "Miziki/" --exclude-dir=docs --exclude-dir=node_modules .` returns only the `deploy.yml` line and history comments.

**Preview focus (Ken runs):** after merge, `https://miziki.app` loads the app, and `https://esang-mao.github.io/Miziki/miziki.html` still loads it too.

**Removes:** the `/Miziki/` default, and the duplicate root build in `pr-checks.yml`.

**Not in this step:** retiring GitHub Pages or Netlify.

---

## Ken check K1: live on miziki.app (iPhone)

On the iPhone, without removing the old home-screen icon yet:
1. Open `https://miziki.app` in Safari → Share → Add to Home Screen. Open the new icon.
2. Sign in with the code. Stats, playlists, edits, custom covers and settings return from account backup.
3. Add a few albums again (FLAC included). Play one through, flip it, and seek.
4. Sundown and night depth behave as on the old address.
5. Airplane mode, cold start from the icon: the app opens and plays what's already imported.
6. Run the CLAUDE.md device checklist.

If anything fails, fix it on miziki.app before DM3. The old address keeps working throughout.

When this passes, Ken tells his 1–2 testers the new address. Their audio has to be added again.

---

## DM3: the old address points to the new one (UI: one notice page)

**Read first:** `.github/workflows/deploy.yml`, `src/sw-template.js`, finding 6.

**Changes:**
1. A new folder, `moved/`, published by `deploy.yml` instead of `dist/`. The job no longer runs the app build; lint, tests and build stay in `pr-checks.yml`. It contains:
   - `miziki.html`: a plain notice in Miziki's colours ("Miziki has moved to miziki.app"), a button linking to `https://miziki.app/miziki.html`, and one line saying audio files need to be added again there and that signing in restores everything else. No scripts except the service worker cleanup below, no auto-redirect (the person should read the line about audio first), and a strict CSP.
   - `sw.js`: a retiring worker. It calls `skipWaiting()` on install. On activate it deletes every cache, calls `self.registration.unregister()`, and reloads its open clients, so the installed app at the old address shows the notice the next time it's opened instead of the cached app.
   - `index.html`: the same notice, for anyone visiting `/Miziki/`.
2. CLAUDE.md: the Hosting section notes that GitHub Pages now only serves the moved notice.
3. `docs/SUPABASE_SETUP.md` §4: remove the github.io redirect URL. Ken removes it in Supabase too.

**Tests (Claude runs):** lint; serve `moved/` locally under `/Miziki/`, register the old built `sw.js` first, then load the new one, and confirm in Chromium (WebKit if installed) that caches end up empty, the registration is gone, and the notice shows.

**Preview focus (Ken runs):** after merge, open the **old** home-screen icon. The first open may still show the cached app. Close it fully and open it again, and the notice shows. Tap through to miziki.app. Then delete the old icon.

**Removes:** the app build from `deploy.yml`, and the github.io redirect URL in Supabase.

**Not in this step:** Netlify.

---

## DM4: Cloudflare previews replace Netlify (UI: none)

Only after Cloudflare has posted a working preview link on at least one PR.

**Changes:** delete `netlify.toml`. Replace CLAUDE.md's "Deploy previews (Netlify)" section with "Deploy previews (Cloudflare)": every PR gets a preview link from the Workers project, it's a different origin so its library starts empty, and local preview is `npm run build && npm run preview`. Remove `NODE_VERSION`'s Netlify mention from "Node version" and the Netlify wording in `pr-checks.yml`'s header. Remove the Netlify redirect pattern from `docs/SUPABASE_SETUP.md` §4. Ken disconnects the repo in Netlify and removes the pattern in Supabase.

**Tests (Claude runs):** lint, unit tests, and `grep -rni netlify --exclude-dir=docs --exclude-dir=node_modules .` returns nothing.

**Preview focus (Ken runs):** the PR for this step gets a Cloudflare preview link and no Netlify one.

**Removes:** `netlify.toml` and the Netlify project.

---

## Not in this plan

The landing page and a real contact address, sign-up tightening, sign-in email sent from the domain (Gandi's mail records are kept for it), MusicBrainz, and Capacitor. These are plan 38's other **Later** items.

---

## After

*(Filled in once the plan is done: what reached the iPhone broken, and which rule went into CLAUDE.md because of it.)*
