# Project context — MiniCompanion

> Working memory for this project. Read this first when resuming work.
> Last update: 2026-12-05 (PAINT › **Sandbox** tab (`/paint/sandbox`, `src/paint/pages/Sandbox.tsx`): colour studies on any image again (upload / demo / project file, recent studies), saved studies listed there and in PAINT › My Gallery with share link, QR card and a "Copy colour codes" button (text: zone, hex, paint; `core/gallery/schemeText.ts`), also in the editor share dialog; editor back button returns to the Sandbox; To Do links to it; no migration; before that: scheme card QR code opens the painting on the player's profile (`/u/<handle>?p=<gallery item>`) with its colour scheme; gallery items keep the scheme (zone, hex, paint) in the existing `paints` jsonb, no migration; every saved painting has a share link and a square/story card with QR on the profile, drawn by `core/lib/schemeCard.ts`; before that 2026-12-02: 11th edition builder: structured card blocks, glossary, battle sizes and detachment points, list choices with automatic costs, warnings, migration 36 to apply; 40k study decisions in Owner decisions; before that 2026-12-01: renamable card sections + stacked mobile row editor; plan for list saving, rules tab, private Votann agent and community list sharing; before that 2026-11-28: terms of use + rights requests, rules & resources hub for 27 games, no official deployment card names; before that: cookies and privacy: consent banner, self-hosted fonts, migration 30 applied; share the site in the footer; marketing no longer a priority)

## What it is

A web app to plan miniature painting schemes (tabletop hobby). The user uploads a photo of a
miniature, marks zones (armour, cloth, metal…), then tries paints on it. The shading of the photo
is preserved, and wash / drybrush / highlight / metallic / contrast-paint effects are simulated.

It is also a **portfolio piece for a Marketing Manager application in Japan**: it must show
marketing thinking (player recruitment, social sharing, driving visits to physical stores),
not only technical skill.

**Owner decision 2026-11-28: the marketing angle is no longer a priority, for the whole project.** Features are
chosen for players (community, compliance), not for the portfolio.

## Stack (do not change without asking)

- React 18 + Vite 5 + TypeScript (strict), Zustand for state. No other runtime dependency.
- **Ask the owner before adding any new dependency.**
- No backend. Persistence in IndexedDB (projects, library) and localStorage (prefs, analytics).
- Path router (History API, real URLs such as `/play/t/<slug>`) written in-house, i18n written in-house.
  Old `#/…` links (printed table QR codes, bookmarks) are redirected on load; shared schemes stay
  `/#/s/…` on purpose (their data never reaches the server). Vercel rewrites unknown paths to index.html.
- CSS: one stylesheet, `rem` units, mobile-first, desktop layout from `64rem`.
- Visual polish is deferred: keep styles simple, the owner will do a visual pass later.

## Architecture

```
src/
  engine/       engine.ts (recolour renderer), maskTools.ts (brush, wand, lasso), demo.ts
  lib/          color.ts, image.ts (resize, export), palette.ts (k-means extraction),
                share.ts (card + link), recipe.ts, beginner.ts, analytics.ts, router.ts
  i18n/         en.ts (reference), ja, fr, es, de, it, pt (BR), zh (simplified), ko; index.ts (LANGS, useT)
  data/         paints.ts (text + hex only), presets.ts (neutral scheme names), stores.ts (sample)
  storage/      db.ts (IndexedDB)
  components/   UI, one component per file
  pages/        Home, Beginner, Stores, Legal, Stats, SharedScheme
```

Rendering: `engine.render()` multiplies the paint colour by the photo's relative luminance per
zone mask, then adds wash (cavities = blurred luminance − luminance), drybrush (raised + noise),
edge highlight (Sobel × ridge) and specular for satin/gloss/metal.

## Brief (priority order)

1. **Mandatory reference image + palette extraction** — JPG/PNG/WebP only, resized and
   compressed client-side, rights confirmation checkbox, 5–8 dominant colours (k-means),
   eyedropper adds colours, each colour assignable to a zone, closest paints with similarity,
   image always visible (side panel desktop / collapsible mobile), replaceable but never removable.
2. **Legal & brand safety** — independent fan project. No logos, artwork, product photos or
   trademarks in app name / UI / assets / metadata. Paints referenced by text + hex only.
   Paint links go to neutral search or the user's chosen retailer, no affiliate links.
   Footer disclaimer on every page, full text on Legal/About page, short version on cards
   and README, in EN and JP.
3. **EN/JP interface** — all strings in translation files, language switcher, Noto Sans JP.
   Uncertain hobby terms are flagged in `src/i18n/ja.ts` with `// CHECK:` comments.
4. **Shareable card** — story 1080×1920 and square 1080×1080, download / Web Share / copy link,
   public link that re-opens the scheme, "Made with MiniCompanion" footer + short disclaimer.
5. **Beginner path** — upload → 3–5 step scheme (base coat, wash, drybrush, highlight) →
   shopping list → store finder (sample data, pluggable provider).
6. **Analytics** — privacy-friendly local event counters + internal stats page.

Deadline ≈ 10 days: favour simple working features over complete ones.

## Decisions taken

- **UI languages (2026-10-23)**: EN, JA, FR, ES, DE, IT, PT-BR, ZH (simplified), KO. Each file is
  typed `Record<MessageKey, string>` against `en.ts`, so a missing key fails the build. Adding a
  language = one file + one `LANGS` entry + the enum value in a migration (`app_lang`, `event_language`).
- **Scheme presets renamed to neutral descriptions** ("Royal blue & gold"…). Faction / chapter
  names are trademarks and are not used anywhere. The demo figure is a generic "armoured trooper".
- **Public share links without backend**: the scheme (recipes per role, no image) is encoded in
  the URL hash (`#/s/<base64url>`). Images are not uploaded anywhere. A real hosted link would
  need a backend; `lib/share.ts` is the single place to swap.
- **Analytics are local only** (counts in localStorage, no personal data, no cookies, no third
  party). `lib/analytics.ts` has an optional `endpoint` hook to forward events to a
  self-hosted, cookie-less counter later. Stats page = this browser's numbers.
- **Store finder**: fictional sample stores (no real retailer names), OpenStreetMap embed
  iframe for the map (no dependency). `data/stores.ts` exposes a `StoreProvider` interface.
- Images are stored as JPEG (quality 0.85, max 1600 px) to keep IndexedDB small.

## Status

- [x] Core editor: zones, brush / eraser / smart brush, magic wand, lasso, eyedropper, mask ops,
      undo/redo, effects, finishes, variants & comparison, schemes, harmonies, exports, autosave.
- [x] 1. Reference panel + palette extraction + rights confirmation + replace image
- [x] 2. Legal page, footer, neutral presets, neutral paint search links
- [x] 3. i18n EN/JP (≈300 keys, `ja.ts` typed against `en.ts`)
- [x] 4. Share card (square + story) + share link + shared scheme page
- [x] 5. Beginner path + store finder (sample data, OSM embed)
- [x] 6. Analytics + stats page (`#/stats`, not linked in the nav on purpose)
- [x] README

Verified 2026-10-21: `tsc` clean, `vite build` OK (≈108 KB gzip), headless Chromium smoke tests
on desktop (1440×900) and mobile (390×844): demo → editor → eyedropper → brush → JP switch →
share cards → shared link page; beginner path with real file upload → plan → shopping → stores →
editor; stats; legal. No console errors, no horizontal overflow on mobile.

## Phase 2: PLAY module (in progress)

The platform grows into two modules sharing one account: PAINT (still the priority) and PLAY
(tournaments, matches, painting contests, live streams). Goal: show the full customer journey
discover → paint → share → play → watch → back to physical stores.

- Plan, data model, scope check: `docs/PLAY_PLAN.md`. Out of scope: `ROADMAP.md`.
- Validated by the owner (2026-10-21): keep Vite + add **hosted Supabase**; dependencies
  `@supabase/supabase-js`, `leaflet`, `qrcode` approved.
- App name: **MiniCompanion** (chosen by the owner 2026-10-22). Written in Latin letters everywhere,
  including the Japanese UI: the katakana コンパニオン is strongly associated with banquet hostesses.
  Internal storage ids (`chromaforge` IndexedDB, `cf.*` localStorage keys) are kept on purpose so
  existing local projects stay readable; old `.chroma.json` project files are still imported.
- Hosting: Vercel (Hobby plan), live at `https://minicompanion.vercel.app` (Google Search Console
  verified via `public/google697cbb3d751d634f.html`).
- Code: GitHub `NicolasGarric/minicompanion` (public), local folder `~/sources/minicompanion`
  (both renamed from `painting` / `painting_scheme` on 2026-10-22).
- Supabase project created and seeded (2026-10-22). The DB password leaked once in a public commit
  (since removed with a force push): it must be rotated; never keep it in repo files.
- Still open: Twitch credentials (step 9), single elimination (bonus or roadmap), privacy of
  signed-in events.

### PLAY progress

- [x] Step 1 — code split into `src/core` (shared), `src/paint`, `src/play`; `core` never imports
      `paint`. Nested hash routes, legacy `#/editor` and `#/beginner` redirect, `#/s/…` unchanged.
      Paint / Play navigation with sub-navigation. New platform home (customer journey).
- [x] Step 2 (code) — Supabase client (PKCE), session store, sign in / sign up / Google (button hidden since 2026-10-28, owner decision: `GOOGLE_SIGN_IN` in `SignInPage.tsx`), profile page
      (display name, username, home city, language, free-text factions). App runs without backend.
- [x] Step 2 (database) — migrations `supabase/migrations/` (all PLAY tables, enums, indexes, RLS,
      search / register / withdraw / army list functions) + demo seed (9 stores, 50 users,
      20 tournaments). **27 RLS tests pass** on local Postgres (`supabase/tests/local/run.sh`).
- [x] Pure TS engines with tests (`npm test`, 18 tests): army list parser, standings + tie-breakers,
      Swiss pairings (no rematch, byes, backtracking), round-robin schedule.
- [x] Step 2 — verified on the live Supabase project (2026-10-22): `node scripts/check-supabase.mjs`
      20/20 (auth, profile trigger, RLS, PostGIS search, registration, organiser drafts). Migration
      `20261022000003` applied (fix for INSERT … RETURNING on tournaments).
- [x] Step 3 — tournament list, filters, map (Leaflet), tournament page
- [x] Steps 4–8 — tournament flow, painting contest, social layer (see `docs/PLAY_PLAN.md`)
- [ ] Step 9 — Twitch live status (needs Twitch developer credentials; embedded player only for now)

### PAINT v2 (2026-10-22) — simpler editor, see `docs/PAINT_V2.md`

- [x] Automatic reference colours (`src/paint/engine/segment.ts`): N colours (3–12, default 6),
      Lab k-means with lightness down-weighted, soft masks forming a partition, background
      detected from the border (>55 %) and excluded, colourless photos flagged (`greyscale`).
- [x] Zones `source: 'auto'` named after their colour (EN/JP), recoloured live; re-analysis keeps
      renamed / recoloured zones (ΔE < 14). Brush / lasso / wand edits on auto zones are exclusive.
- [x] Undo stores mask rectangles only (`maskPatch.ts`). Blending of auto zones by share (no seams).
- [x] 3-step editor (Image → Colours → Paints & share), closest paints first, effects behind a
      toggle, live shopping list with "I have it", share card, variants, presets in step 3.
- [x] Removed: reference-palette panel, harmonies panel, old zones panel (and their dead strings).
- [x] Layer model: primer step (B&W or primer colour on the miniature), unpainted colours are
      transparent, drawn areas are reorderable layers, border flood-fill background (see PAINT_V2.md).
- [x] Tap a part, mobile bottom sheet, long press / hold to see the original, split / merge colours,
      preferred brand, before / after card, popular colours for grey or drawn zones.
- [x] Round 3: priority toggle, protected background + enclosed pockets, soft light levels on grey
      photos, auto-crop, active-zone outline, painting-steps slider (see PAINT_V2.md).
- [x] Round 4: build-up brush, colour count everywhere, no on-screen markers, 2048 px detail,
      right-drag pan / pinch zoom.
- [x] Primer without highlights: two looks, "Photo shadows" (default) and "Flat + recesses".
- [x] Round 5: base paints (8 max, add / remove), grey photos split by material, covering base
      coats, model-alone / original photo (transparent PNG), brush by default, profile gallery
      (migration 20261023000004 to apply in Supabase), footer scroll fix (see PAINT_V2.md).
- [x] PLAY tabs (Tournaments / Quick play / My games) and quick play games: free-text game and
      format, join on request, private address (migration 20261024000005 + seed_games.sql to apply).
      Roadmap phases 2–5 in PLAY_PLAN.md §6.
- [x] PLAY social (phases 2–5): battle reports + result card, friendly rating + badges, public /
      private player page, looking-for-a-game posts, in-app notifications, messages, leagues, store
      nights, .ics (migration 20261025000006 + seed_social.sql to apply in Supabase).
- [x] Owner decisions applied (migration 20261026000007): report media per profile, realtime,
      auto re-detection of old PAINT projects, cleanup of check games.
- [x] Full tournament flow (migration 20261027000008 + seed_tournament.sql): organise, register, lists,
      Swiss rounds, score reports by QR code, live standings (see PLAY_PLAN.md).
- [x] Painting contest (migration 20261028000009 + seed_contest.sql): entries, blind vote, jury,
      podium and share card (see PLAY_PLAN.md).
- Insight: automatic colours shine on **painted** minis / box art / illustrations. On a grey-primed
  mini they only follow light and shadow → the app says so and suggests drawing areas.

### Conventions for PLAY

- Write operations with business rules go through `SECURITY DEFINER` SQL functions; tables only get
  the policies needed for reads and simple owner edits. Execute is revoked from `public, anon`
  (Supabase also grants `anon` explicitly by default).
- Every new SQL rule gets a test in `supabase/tests/*.sql` (run with the local harness).
- Seeded data is fictional; demo accounts use `demo-password-2026` (demo project only).
- Live database cleanup (2026-10-23): `supabase/cleanup_demo_data.sql` removes every demo account, its content and
  the 9 fictional stores, keeping only real users' data (tested on local Postgres). Once applied in production,
  `scripts/check-supabase.mjs` no longer works (it signs in with the demo accounts); seeds stay for local tests.

## Owner decisions (2026-10-25)

| Topic | Decision |
|---|---|
| Demo data names | Keep real game names in demo games (player-typed text, no logos, trademark notice) |
| Profiles | Private by default; public page by choice |
| Report photos / attached army | Visible according to the **author's profile**: public profile → public, private → participants only |
| Messages / notifications | **Supabase Realtime** (no new dependency; SQL to enable it on the tables) |
| Twitch | Embedded player only for now (no developer credentials, no live status) |
| Pairings | Swiss rounds only |
| Tournaments | Always public; an account is needed to register |
| Old PAINT projects | Re-detect base paints **automatically** on open (colours carried over to the closest) |
| Japanese review | Later |
| DB password (leaked once) | Not rotated for now, owner's choice |
| "Automated check" games | Deleted after each live check (admin-only cleanup function) |
| Next priorities | Full tournament flow, painting contest, visual pass, PAINT performance |
| Visual identity (2026-10-23) | **Riso tactique**: risograph print on paper, inks pink `#ff4f7b` + navy `#1d2a5b` + yellow marker `#ffd23f`, Dela Gothic One (titles) + Zen Maru Gothic (text); home = tabletop seen from above in halftone (terrain, deployment zones, objectives, units, measuring tape) with the app name airbrushed by particles (`src/core/visual/risoTable.ts`) |
| Narrative campaigns (2026-10-28) | New "Campagnes narratives" tab. Board style **5 · Réseau d'hyperroutes** (blueprint network of systems and routes), chosen from 5 proposals (claude.ai artifact "Campagnes narratives MiniCompanion"), **fully customisable**: places (add / move / rename / delete, types planet, moon, station, asteroid belt, nebula, wreck, with a value), routes (drawn by hand; normal, long, unstable, secret), zones and background; camps (name, colour, emblem, motto, capital), custom actions with their effect, victory rule (capital, systems, resources, turns, custom), resources and named heroes. **Online shared progression** (Supabase, account needed): creator = campaign master edits map and rules, each player records his camp's actions, the other camp can contest. **2 to 4 camps**, scenarios written for 2 with 3-4 variants. **Science fiction only**, invented planets and sectors, camps "A / B / C / D" renamed by players, no names from existing games. 10 campaigns × 5 scenarios + 12 standalone; each campaign starts from a ready, editable network. Prototype V2 validated (2026-10-28) with: a **table map per place** (rolled from the place type or pasted from a table-editor link, opens in the editor), **context notes** per place, a **Battles** tab (planned battles with date, camps, stakes; result → journal), **isolation** (places cut from their capital, computed) and **replay** slider. Improvements chosen: battle → quick game → result updates the campaign; events deck (30) + income per turn; narrative chronicle + story recap card + map replay video; hero sheets (photo from PAINT / My pile); printable A3 sector poster with QR; community campaign library (moderated); painting bonus (fully painted army in My pile); store / league campaigns (QR on the table); notifications and reminders. Not chosen: fog of war, secret orders. Build order: 1) base (migration, online editor, maps and notes, battles, journal with contest, isolation, replay), 2) the 10 campaigns, 3) the chosen improvements; one commit per step. |
| Unit cards & combat decks (2026-10-29) | Army cards gain a **free info list**: lines "label : value", each line typed **number** (stats, e.g. "Endurance : 8") or **text** (weapon, special rule…), any order, no stat template from any game (open to all games, no strikes). **Composed combat decks**: pick cards from one or several armies of My pile, several decks per army. **Swipe mode**: one full-screen card per screen, small photo + name on top, the whole list visible below (no flip); extras: **rule search** across the deck, otherwise read-only (no wound / activation tracking). **Online** (migration): My pile moves to the account, local armies (photos included) offered for import on first login, without an account everything stays local. Decks **private by default**, optional share link (read-only, no account), attachable to a game (opponent can swipe them) and to a narrative campaign. **In a campaign**: joining with a deck makes a **campaign copy**; the player evolves his cards (stats, new rules), each change goes to the campaign journal and can be contested; **history shown on the card** (e.g. "Battle 3: Endurance 8→9"), raised stats marked; the original card is untouched. Visual validated on 2026-10-29 (claude.ai artifact "Cartes d'unité MiniCompanion", v2): **numbers as rows** (value in a box on the right, list order kept); **campaign changes** = changed rows slightly tinted, old value struck small, lost rule struck, details behind a **"History (n)" button at the bottom of the card**; **one photo per card chosen among the unit's photos**; **figures, points, stars all in the free list** (header keeps name, role, links; deck total sums the "Points" rows); **linked units** (e.g. a hero linked to an infantry unit, set in My pile) follow each other in the swipe; **deck scroll order** edited as a list: move a card or a linked group as a block, link to the card above, unlink. |
| Rules hub, cards and legal (2026-11-28) | Brief "cartes d'unité personnalisables, sections de règles et hub de ressources" discussed. **No per-game card presets**: the free info list of 2026-10-29 stays (players build their own labels). **Deployment cards**: no published card names (`deployCards.ts`), our drawings and the link to the published deck stay. **Takedown contact**: no public e-mail, rights requests go through a form (suggestions inbox, `[RIGHTS]` tag). **Footer** keeps the generic disclaimer; the text naming Games Workshop (`legal.unofficial`) is on Legal / About, Terms and the rules hub. Never import BSData or any GW catalogue data (GW DMCA against 37 BSData repositories, 2026-11-12). Game-Datacards is GPL-3.0: study only, no code reuse. |
| Unit sheet display (2026-11-28) | Brief "1 bis": mobile unit sheet of the same *type* as official apps, original look (our colours, fonts, icons). Title bar, foldable sections (open state remembered), column header row + one shared column grid per section (first column frozen, horizontal scroll beyond the screen), item name bars (multi-profile icon), bold centred values, dotted keyword chips opening the player's glossary in a bottom sheet, italic section note; app navigation kept; theme colours per template; dark mode; free fonts self-hosted with Noto Sans JP fallback; invented demo data only ("Gardien de la Brume", "Lance-éclair"). Owner answers: **schemas made by players + 2-3 neutral starter schemas with our own invented labels** (no game named), copyable from other players; **evolution of the existing cards** (a card without template keeps its free list in a "Profile" section; decks, swipe and campaign history keep working); **3 mockups on claude.ai to choose from** before coding (light + dark); **condensed display font proposed in the mockups** (e.g. Oswald, Barlow Condensed, Saira Condensed, all OFL). |
| Sections, rules tab, list sharing (2026-12-01) | **Every card band is a renamable section**: the editor shows the rows of older cards under real "Profile" / "Weapons & rules" sections (`withSections` in `cards.ts`, written only when the player edits), a row belongs to the section above it (no per-row section select), cost and reference rows stay on top. **Mobile editor** = stacked rows (type + label full width, value + tools below). **Lists saved to the account** with an explicit "Save" button on the list (synced on every device of the account). **Rules tab**: the army keeps all its rules (army rule, every detachment, stratagems, enhancements); a list picks its detachment and its Rules tab shows only what it uses. **Votann data**: fetched by a **private agent outside the app** for the owner only (plain requests to Wahapedia answer, a browser user agent times out), written to a git-ignored JSON file; the app only gets a **generic "cards + rules (JSON)" import**, valid for any game, that never names Wahapedia; nothing of it goes in the repo. **Community list sharing** (new site area): private / public switch per list (public = on the profile), plus a shared lists board: comments, Reddit-like upvotes, **copy a list with its cards and rules**, tags per game with filters, publication date always visible (rules versions change). **Owner chose to share everything, rules text included**, against the recommendation (Terms forbid copied rules / profiles; GW DMCA against BSData 2026-11-12): publish-time rights checkbox, report button and the takedown process must be in place before it opens. Order: 1) sections + mobile editor, 2) Save button + sync + migrations, 3) rules tab, 4) private Votann agent, 5) community list sharing. |
| 40k study, 11th edition, builder (2026-12-02) | Study of the Wahapedia Votann pages (10th and 11th) and of the game from the player's side. **40k 11th edition is out (2026-06-20)**: detachments cost Detachment Points (several per army within a budget), UNIQUE tags, "UPGRADE" enhancements for non-character units; the private `votann.json` was 10th edition. Owner answers: **everything moves to 11th** (private agent refetches `wh40k11ed`); **free text stays**, plus **optional structured blocks the player can add by hand** (e.g. a weapon table with columns, stratagem fields) to rebuild Wahapedia-like visuals, imports fill them; list checks = **warnings only** (rules described by the imported file, editable by the player); **game mode stays read-only** (no counters); **keyword tooltips/glossary**: any player can define them in the builder, the owner's import fills them (core + faction); **enhancements/upgrades picked from the detachment rules, cost added to the total automatically**; private agent works for **any faction on request** (still private, never committed); **Wahapedia 11th edition is the reference** (owner, 2026-12-02): battle sizes read from its core rules 25.03 (Incursion 1000 pts / 2 DP / 2 enhancements / 2 copies; Strike Force 2000 / 3 / 4 / 3; Battleline and Dedicated Transport copies doubled, Epic Hero 1; same Upgrade up to 3, the 2nd and 3rd not counted; one enhancement per unit, attached units included; a lone 3 DP detachment allowed in Incursion; one leader + one support per bodyguard); some units cost more from their 2nd / 3rd / 4th copy. Phase filter in game mode: dropped (owner). |
| Donations (2026-10-29) | Owner chose **Stripe** (options page "Dons MiniCompanion" on claude.ai: Ko-fi was the quick recommendation). Footer link "Support the project" -> public page `/support` (9 languages, indexed): what donations pay for, buttons to **Stripe Payment Links** in a new tab (one-off: **5 € suggested by default, any amount** = Stripe "customers choose what to pay" with a 5 € preset; monthly: 5 €/month; customer portal), rules (voluntary, nothing in return, no tax receipt, Stripe handles payment). No Stripe script, no cookie, no secret, no migration: the links are public build-time env vars. No supporter badge for now. |
| Languages (2026-10-23) | **One language at a time + a selector** in the header (language names in their own script), first visit follows the browser language; signed in, the choice is saved on the profile |
| Decisions page (2026-10-27) | Owner answered on a decisions page (claude.ai artifact). Photos: steps 1-4 of the storage plan, quota **100 photos** per player, retention as proposed; R2 or Supabase Pro only if the gauge passes 70 %. Expected audience in 6 months: unknown |
| Tablets (2026-10-27) | PAINT side panel when the tablet is held sideways, colour bar when upright |
| Language URLs (2026-10-27) | Prefixed addresses for **public pages only** (`/ja/play`), all 9 languages |
| Single elimination (2026-10-27) | Still **Swiss rounds only** |
| Quick games privacy (2026-10-27) | Visible to everyone, exact address for accepted players only (already the case) |
| Demo data (2026-10-27) | **Remove it** from production (`cleanup_demo_data.sql`, PREVIEW first) |
| DB password (2026-10-27) | **Rotate it now** (replaces the 2026-10-25 "not rotated" choice) |
| Twitch (2026-10-27) | Later; embedded player only |
| Translations review (2026-10-27) | **In-app "Suggest a translation"**, reviewed in `/admin` |
| Vite 8 (2026-10-27) | Approved and done |
| Languages added (2026-10-23) | French, Spanish, German, Italian, Brazilian Portuguese, **Simplified** Chinese, Korean (Noto Sans SC / KR for those two); events can be in any of them or "Japanese and English" (migration 000010) |
| Companies (2026-11-27) | Player groups named **Compagnie / Company**, requested by a player for their local club. No Company ranking for now; a deleted account's chat messages stay, anonymised. V1 in 3 deliveries (core + chat + calendar; feed + collective pile + PLAY; narrative campaign factions), see `docs/COMPANIES_PLAN.md`. **Marketing angle and store links are no longer a priority** |

## Open points / next steps (updated 2026-10-27, evening)

Agreed order: 4. PAINT performance → 5. visual pass. Then:

1. ~~Multi-week tournaments~~ done (migration 000011, table `round_schedule` + `set_round_schedule`):
   date and venue per round, set at creation ("Rounds on different days") and editable by the
   organiser (registered players notified); shown on the info tab, pairings, table pages; .ics with
   one event per round (reminders 1 day and 1 hour before) and in-app "next 24 hours" reminders.
2. ~~PAINT performance~~ done: low-res preview + full render in bands (commit 360f6fc).
3. ~~Visual pass~~ done: Riso tactique theme on the whole app, share / result / podium cards in riso
   inks. ~~More languages~~ done (9 languages, migration 000010). Next: tablet fine-tuning.
4. ~~Tournaments list: map and filters~~ done: Leaflet map (OSM tiles tinted in riso inks, loaded
   only on that page), filters city / distance / game size / type, starts on the profile's city,
   "Around me" asks for the position on click only and filters in the browser (never stored or sent).
   ~~Lazy-load the dictionaries~~ done (2026-10-27): English stays bundled, the 8 others are chunks loaded
   when picked (`loadLang` in `src/core/i18n/index.ts`; the first screen waits for its dictionary). Main
   bundle 1,528 kB → 972 kB (gzip 510 → 291 kB).
5. ~~Organiser dashboard and PAINT ↔ PLAY bridges~~ done (2026-10-27), no migration:
   - **Dashboard** tab on the tournament page (organiser only, `OrganiserDashboard.tsx`, numbers in
     `src/play/lib/organiserStats.ts` with tests): seats / waiting list / check-ins, sign-ups over time (step line
     with seat limit and deadline), list status with the names to chase, active round (to play / to confirm /
     disputed), contest entries and votes per category, player list as CSV (formula-safe, UTF-8 BOM).
   - **Paint this army**: on my tournament list, creates an army in My pile with one unit per list line that has
     points (`listUnits` in `listParser.ts`, counts from "10x", "x20", "5 models", "10体"), all in the box.
   - **Contest entry from this device**: the entry form also offers the photos of PAINT projects and the latest
     photo of each unit in My pile (`src/play/lib/devicePhotos.ts`); only ticked photos are uploaded.
6. ~~Moderation~~ done: report button (`src/play/lib/social.ts`) and moderation queue in `/admin` (7h).
7. ~~Stores page~~ done: **5,588 real shops worldwide** from OpenStreetMap (games & miniatures,
   model kits, hobby shops; anime / cards-only / crafts filtered out) in `public/data/shops.json`,
   rebuilt with `node scripts/fetch-osm-shops.mjs` (ODbL credit shown). Leaflet map drives the list,
   place search (Nominatim, typed text only), "Near me" in the browser only. OSM coverage is uneven
   (good in Europe / US, thin in Japan): shops can add themselves on OSM. The PLAY demo stores
   (fictional, with store pages and nights) are separate and unchanged.
7b. **Bug reports** (footer, every page): text + up to 3 screenshots (signed in; drop / paste / pick,
   shrunk on the device) + optional technical context; anyone can report (rate limited), admins
   read them at `/admin/bugs` (link on the account page). Migration 000012.
7c. **Security pass (2026-10-23)**: migration 000013 (direct writes limited to what the app does,
   no TRUNCATE, tournament moderation flag / owner / flow protected by a trigger, contest entries only
   via functions, profiles: public name card only, city / armies via `player_card`, own profile via
   `my_profile`, unused check-in tokens dropped, analytics table closed); `safeHref` for links typed
   by users; security headers + CSP in `vercel.json` (tested on the production build, no violation);
   supabase-js updated (auth-js advisory). Open: vite/esbuild dev-server advisory needs vite 8
   (dev only); owner actions in the Supabase dashboard (below).
7d. **SEO / AI assistants (2026-10-23)**: real URLs; per-page title, description, canonical, robots
   (personal pages noindex); schema.org `WebSite` / `WebApplication` and `Event` per tournament;
   `scripts/build-seo.mjs` (runs after `vite build`) writes static HTML for the public pages and every
   published tournament, `sitemap.xml`, `robots.txt` (AI crawlers explicitly allowed on public pages)
   and `llms.txt`; Open Graph image `public/og-image.png`. Not done: per-language URLs / hreflang
   (language is a client setting), Search Console sitemap submission (owner).
7e. **"Stats" tab (2026-10-26)**, top-level nav next to Paint / Play / Hobby stores, at `/dice`: generic 3-phase D6 attack (hit, wound with reroll
   none / 1s / failures, opponent's save 2+–6+ or none) + damage per unsaved die (1–6, D3, D6); dice 1–40.
   Exact odds (threshold table, chain, P(≥1), distribution of total damage), maths in `src/play/lib/dice.ts`
   (tests in `tests/play/dice.test.ts`). One roll animated on a halftone tabletop (`src/play/visual/diceTable.ts`),
   chosen by the owner among 5 visual proposals ("Table de jeu tramée"). Game-neutral wording, 9 languages
   (`// CHECK:` on the Japanese terms). `/stats` stays the internal analytics page.
7f. **Mobile pass (2026-10-26)**: PAINT step 2 on phones = full-screen image + colour bar under it
   (`ColourDock`: every colour as a swatch, "Paints" opens the catalogue, "Details" raises the panel, which
   drops as soon as the image is touched); tool options unroll vertically from a one-line summary;
   wrapped tab bars (tournament page, quick play) form even rows; dice choices share the card width.
7g. **Hobby & community (2026-10-26)**, chosen by the owner from 40 ideas then 3 mockups each (visual picked per feature):
   - PAINT, on this device (`src/paint/hobby/store.ts`, localStorage + photos in IndexedDB): **My pile** (`/paint/pile`,
     armies as halftone gauges, unit list with "all painted" tick and painted / total stepper, stages box → based),
     **army cards** (deck per army, share link `/#/d/…` text-only like scheme links, PNG of the deck with latest photos),
     **time-lapse story** (unit step photos → 1080×1920 video via MediaRecorder), **sessions** (`/paint/sessions`, timer,
     streak, 18-week halftone calendar, journal), **paint shelf** (`/paint/shelf`, owned pots + own paints with a reference
     colour = PAINT library `owned` / `customPaints`; shopping list suggests an owned stand-in under ΔE 8).
   - With the backend, **migration 000015 (to apply in Supabase)**: seasonal **challenges** (`/paint/challenges`, monthly
     theme + palette Oct 2026 → Sep 2027, one photo per player, likes, 3 reports hide), tournament **predictions** (pairings tab,
     points only), **mentoring** (`/play/mentors`, 4 shared steps + stamps, notifications `mentor_*`), league **campaign map**
     (league page, planet regions or star system, one confirmed league win = one conquest, organiser can fix), **swap board**
     (`/play/swap`, offer / wanted, contact by message, no payment, 3 reports hide, admin restore), `my_hobby_stats()`.
     50 new RLS tests (`supabase/tests/rls_hobby.sql`).
   - PLAY **table & mission generator** (`/play/table-generator`, narrative with scenario themes / casual / competitive
     point-symmetric with density, seed in the URL, PNG export) — generic missions, no rules of any brand.
   - Me (`src/me/`): **level & titles** as hanko stamps (`/me/level`, XP only from real activity), **player card** meishi with
     QR to the public page (`/me/card`), **year in review** six-screen story (`/me/year`). Linked from the account page.
   - 9 languages (`// CHECK:` on Japanese terms); new tests: deck link codec, table generator symmetry.
7h. **Admin dashboard (2026-10-26)** at `/admin` (admins only, linked from the account page), migration 000016 (to apply
   after 000015): KPIs (visits, page views, accounts created / active, activity, open reports, new bugs), day-by-day chart,
   top page types, languages, activity feed; accounts list (search, sort, last active, games, reports, suspend / lift);
   moderation queue (reports → hide and close, dismiss, reopen, suspend the author); latest content per type with hide /
   restore. Traffic = anonymous counters per *route name* and language per day (`track_page_view`, skipped with Do Not
   Track and on admin pages), plus one `active_days` row per signed-in player per day. Suspended accounts cannot post
   (insert triggers), their public content is hidden. 25 new RLS tests (`supabase/tests/rls_admin.sql`).
   Demo cleanup: `supabase/cleanup_demo_data.sql` still covers everything (new tables cascade from the demo accounts).
8. **Twitch live status**: needs Twitch developer credentials and an Edge Function (later).
9. **Native review** of the translations by hobbyists: Japanese (`// CHECK:` markers in
   `src/core/i18n/ja.ts` and all PLAY texts added since) and the 7 new languages (written by Claude,
   hobby terms to check first: wash, drybrush, edge highlight, contrast paints, Swiss pairing terms).
10. **Security**: the database password leaked once; the owner decided on 2026-10-27 to rotate it (nothing in
    the app or the scripts uses it: only the anon key). Also delete the old password from the comment in the local `.env`.
11. Demo data: in the live database the "Friday Live Clash" table 3 shows 14–14 marked as a win
    (fixed in `seed_tournament.sql` for new installs; `supabase/fixes/fix_demo_friday_table3.sql` for the live one).
12. ~~Zone names not re-translated~~ done (2026-10-27): names made by the app keep how they were made
    (`Zone.autoName`: colour, or a message key + number) and are rewritten when the language changes, on open
    and on loading a variant; a name typed by the user drops it. Older projects: recognised when the name matches
    a generated one in a loaded language.
13. **SQL pack** (2026-10-27): `resources/supabase/` (built by `scripts/build-sql-resources.sh`): status query,
    all migrations as one re-runnable script, the latest migration alone, numbered copies, demo seeds,
    `fix_demo_friday_table3.sql` (item 11) and the demo cleanup, all ASCII. Live database checked the same day:
    migrations 01–15 applied, 16 applied by the owner the same day, demo data still there.
14. **Photo storage plan** (2026-10-27, migration 17 **to apply**): uploads go through `uploadPhoto` (`src/core/lib/photo.ts`):
    1280 px WebP q0.8 + 400 px thumbnail (`<id>.w.webp` / `<id>.t.webp`; JPEG, or PNG for transparency, where WebP
    cannot be encoded), one-year cache headers; lists and grids show thumbnails (`thumbOf`, older files have none).
    Quota of 100 photos per player (restrictive storage policy + `my_photo_usage()` checked first, thumbnails and bug
    screenshots excluded). `/admin` → Storage: gauge per bucket against the 1 GB free plan (alert at 70 %) and a
    cleanup button (retention: bugs 90 d after closing, swap 30 d after closing, challenges / contests 12 months except
    top 10 / podium, orphans after 7 d); it updates the rows first, then deletes through the Storage API (Supabase
    forbids SQL deletes of storage rows). Not automatic (nightly run would need an Edge Function + cron). 21 SQL tests.
    Measured 2026-10-27: 1 file, 133 kB.
15. ~~Tablets~~ done: landscape tablets (48–64rem wide, ≥34rem high) use the desktop layout with a 20rem panel;
    upright tablets and phones keep the colour bar. Checked in a headless browser at 1000×700 and 768×1024.
16. ~~Vite 8~~ done: vite 8.3.4 + @vitejs/plugin-react 6.1.2 (separate commit), npm audit clean, build ~0.4 s.
17. ~~Language URLs~~ done: `/fr/…`, `/ja/…` etc. for public pages (`PUBLIC_ROUTES` in `src/core/router.ts`,
    helpers in `src/core/i18n/langs.ts`). A prefix in the URL switches the app to that language; on public pages
    the address follows the current language; private pages have no prefix. `hreflang` alternates (x-default =
    English), static pages and sitemap (with xhtml:link) in 9 languages. The English home static HTML has no
    alternates (it is the SPA fallback); the app adds them.
18. ~~Translations review~~: "Suggest a translation" in the footer (selected text pre-fills it; matching dictionary
    keys are sent), `/admin` → Translations with ready-to-paste lines. Migration 18 **to apply**. 9 SQL tests.
19. Quick games privacy: nothing to change (already public with the address for accepted players only).
20. Still open: Twitch live status (later), nightly automatic photo cleanup (optional).
    Live database checked 2026-10-28: migrations 01-19 applied, demo accounts removed, 1 admin, `security_check.sql` all OK.
    DB password rotated by the owner (2026-10-28); the old passwords were removed from the local `.env` comments.
21. **Security audit (2026-10-28)**, migration 19 applied on the live database by the owner the same day (+16 SQL tests in `supabase/tests/rls_security_fixes.sql`):
    - a thumbnail (`*.t.webp`) skipped the photo quota by its name alone: it is now accepted only when the full image
      `*.w.webp` is already stored and belongs to the uploader (`thumb_has_main`). The app uploads the full image first.
    - `track_page_view` creates at most 1,000 page / language rows a day (made-up route names could grow the table).
    - `hidden_at` on contest entries, challenge entries and swap posts (trigger); `/admin` → Storage cleanup offers the
      photos of content hidden for 7+ days (reason `hidden_7d`), since those buckets are public and a hidden photo
      stayed reachable by its URL. Restoring after the cleanup leaves the entry without photo (contest / challenge
      entries are deleted, swap posts lose the photo).
    - Live check: `supabase/checks/security_check.sql` (= `resources/supabase/3_security_check.sql`), changes nothing,
      reports OK / BAD / WARN lines in its final error message.
    - Checked and fine: RLS on every table, no TRUNCATE grant, every SECURITY DEFINER function has a search_path,
      admin functions check `is_admin`, private profile columns closed, no service key in the bundle or git history,
      CSP / HSTS live, npm audit clean, no HTML injection sinks, user links through `safeHref`.
    - Not fixed (minor): the anonymous rate limits of bug reports / translation suggestions are shared by all visitors
      (a spammer can use up the 30 / hour). Owner to check in the Supabase dashboard: email confirmation, leaked
      password protection, MFA on the admin account, redirect URL allow-list, CAPTCHA on sign-up.
22. **Tables rework (2026-10-28)**, migration 20 applied by the owner the same day (+9 SQL tests `supabase/tests/rls_game_maps.sql`, +6 unit tests
    `tests/play/tableCodec.test.ts`). Page `/play/table-generator` now titled "Tables & missions", two tabs:
    - **Roll a table** (as before) + number of pieces (Auto, 0-24) + "Edit this table". New sizes 30x22, 30x30, 36x36, 60x44
      (appended to `SIZES`, old `size=` links unchanged). Fixed: a competitive piece whose mirror had no room was kept alone.
    - **Build my table** (`src/play/components/TableEditor.tsx`): any size 12-96", deployment (or none), add 12 kinds, 6 shapes
      (rect, L, oval, triangle, hex, free form), width / depth, free rotation (round handle on the map, slider, ±15°), drag
      pieces and objectives (touch and mouse, snap ½" / 15° optional), duplicate, mirror copy, re-roll N pieces, undo / redo,
      arrow keys. Max 40 pieces, 12 objectives.
    - **Cover and traits** (`src/play/lib/terrain.ts`): generic families, not one game's rules: cover none / light / heavy /
      blocks line of sight; traits difficult, high ground, dangerous, impassable. Signs on the map + legend (toggle).
      **Table check**: coverage %, pieces per cover, share of sight lines between the zones cut by blocking pieces, tips
      (open < 20 %, crowded > 45 %, few blockers, gaps < 1", pieces off the table, objectives inside blocking terrain).
    - The whole layout is a code (`src/play/lib/tableCodec.ts`, deflate + base64url via `src/core/lib/packed.ts`) in the URL
      `?tab=build&map=...` and as a draft in localStorage (`mc.tableDraft`). Image export with the signs.
    - **Link to a game**: `games.table_map` (code, checked `^[jz][A-Za-z0-9_-]+$`, ≤ 6,000 chars) set only through
      `set_game_map(game, code|null)` (host, not cancelled). The game page shows the map (opens in the editor), the host
      has Choose / Change / Remove (`?game=<id>` preselects the game in the Tables page).
    - **Sharing** (`src/core/ui/ShareSheet.tsx`): phone share menu, copy link, copy message, LINE / WhatsApp / X / e-mail (plain
      links), QR code. Game page: "Invite players" (any visitor, text with game, date, place, seats); the link carries
      `?from=<handle>` and the invited player sees a banner with the join button. The handle is not verified (anyone can
      write any handle in a link): it only changes the banner wording.
    - Checked in headless Chromium (desktop 1280 and mobile 390): roll, edit, add, drag, rotate, mirror, re-roll, undo /
      redo, reload from the link, share sheet; game page with a mocked game (banner, map, invite). No error, no overflow.
23. **Narrative campaigns, step 1 (2026-10-28)**, migration 21 applied by the owner the same day; live check `supabase/checks/campaign_check.sql` (+49 SQL tests `supabase/tests/rls_narrative.sql`,
    +5 unit tests `tests/play/narrative.test.ts`). Tab "Campagnes" in PLAY: `/play/campaigns` (mine + new from a template or a
    blank map) and `/play/campaign/<id>` (noindex).
    - Data: `campaigns.state` is the whole board (JSON checked by `campaign_state_ok`: ≤ 80 places, 200 routes, 40 zones, 2-4
      camps A-D, place map codes like game maps). No SELECT on `state`: read through `campaign_view()`, which drops secret
      routes for other camps and visitors. Master saves the board whole (`save_campaign_state`, version check, autosave 0.8 s
      after the last change; conflict → reload). Players change it only through `record_campaign_action` (take / fort / cut /
      res / xp / fall / event, applied in SQL by `cn_apply`, 60 per hour) and `record_campaign_battle`. Each turn stores an
      inverse (undo on contest) and a snapshot (replay); secret routes are left out of journal details and snapshots.
      Contest: another camp within 48 h, master keeps or undoes. Invitations: `?join=<code>` link (code readable by members).
      Public campaigns: anyone with the link reads them. Realtime on `campaign_log` / `campaign_battles`, version poll 30 s.
    - Client: `src/play/lib/narrativeBoard.ts` (types, isolation, replay, victory; pure), `narrative.ts` (server),
      `src/play/visual/networkMap.ts` (drawing, emblems, hit tests), `components/campaign/NetworkBoard.tsx` (tools, selection,
      place notes and table map: roll by place type, paste an editor link, open in the editor), `CampaignPanels.tsx`
      (camps, actions with custom ones, battles, victory, journal with contests, players), pages `Campaigns.tsx`,
      `CampaignPage.tsx`. Template `src/play/data/campaignTemplates.ts` ("Le Voile d’Ambre", texts EN/FR/JA, others get EN);
      places with a scenario get a rolled table map at creation. ~250 new keys in 9 languages (`nc.*`).
    - Checked in headless Chromium with a simulated backend (desktop and mobile): create from template, master edits and
      autosave, add place and route, notes, map thumbnail, plan a battle, record an action, journal, replay, invite link;
      player of camp B: read-only board, only their camp in the action form. Not checked against the real database
      (migration not applied yet).
    - Owner decision (2026-10-28): **every text of the site in all 9 languages**, campaign and scenario texts included.
    - Next: step 3 = chosen improvements (step 2 done, see 25).
24. **Delete a game (2026-10-28, owner request)**, migration 22 applied by the owner (2026-10-29) (+11 SQL tests `supabase/tests/rls_delete_game.sql`):
    `delete_game(game)` for the host or an admin, upcoming, cancelled or played. Everything cascades (players, chat, address,
    report, results; report photos become orphans for the storage cleanup). If the result was confirmed, the ratings of that
    game system are rebuilt by replaying the remaining confirmed games in order (`recompute_game_ratings`, internal).
    Accepted players get a `game_deleted` notification. Button on the game page with an in-page confirmation (played games
    get a stronger warning), then back to My games.
25. **Narrative campaigns, step 2 (2026-10-28)**: the scenario library, every text in the 9 languages (owner decision).
    `src/play/data/scenarios/`: `blocks.ts` (16 missions, 16 special rules, 9 aftermaths; `{A}` / `{B}` = camp names),
    `standalone.ts` (12), `campaigns1-5.ts` (10 campaigns × 5 scenarios, invented sectors and places, background texts),
    `catalog.ts` (ids `key.n` / `free.n`, `scenarioTexts`, `loreText`, `localizedCampaign`, `templateBoard`). Boards store
    `place.sc` and `place.lore` ids, not texts, so each reader sees them in their own language; a campaign title or pitch
    kept as in the template is shown in the reader's language too. No migration (the board JSON accepts the new fields).
    UI: place panel shows the background and the full scenario card; the master picks any of the 62 scenarios for a place
    (or writes their own); planning a battle there pre-fills its title; rolling a place map uses the scenario's theme and
    deployment; `/play/campaigns` lists the 10 campaigns and a public "Scenario library" (open a table map for any scenario).
    Tests: `tests/play/scenarios.test.ts` (counts, 9 languages everywhere, same camp placeholders in every language, ids
    resolve, finale last, valid boards). Checked in headless Chromium (desktop, mobile): create from a template, scenario and
    background on a place, same campaign read in Japanese, library, open a table from a scenario.
26. **Unit cards and decks, database (2026-10-29)**, migration 23 **to apply** (+58 SQL tests `supabase/tests/rls_unit_cards.sql`,
    live check `supabase/checks/cards_check.sql` = `resources/supabase/5_cards_check.sql`). App side not built yet (steps A, B, C).
    - My pile on the account: `pile_armies`, `pile_units` (owner-only RLS, written directly; `local_id` makes the import of the
      local armies idempotent). Unit = name, role, stage, count / painted, note, `info` (free list `[{l, t: 'n'|'t', v}]`, ≤ 40
      lines, checked by `card_info_ok`), `photos` `[{p, at}]` (≤ 40, own folder), `card_photo` (one of them), `linked_to`
      (same owner, one level). Sessions and painted log stay on the device. Bucket `pile` (public, random names, 3 MB,
      500 photos per player, not in the 100-photo quota nor in the admin cleanup).
    - `decks` (name, `groups` = scroll order with linked groups, ≤ 60 cards; the trigger drops units that are not the owner's,
      e.g. deleted ones), `share_code` only through `deck_share`; `game_decks` + `set_game_deck` (host or accepted player,
      own deck); `deck_view(deck, code)` = owner, share code (no account) or players of a game it is attached to.
    - Campaigns: `campaign_decks` / `campaign_cards` (copies, readable with the campaign, removed when the player leaves);
      `bring_deck_to_campaign` (camp member, own deck; replace / `remove_campaign_deck` only while nothing evolved),
      `evolve_campaign_card` (owner or master; journal entry `effect = 'card'`, detail `{card, before, after, note}`, turn not
      advanced), contest as for actions; `resolve_campaign_contest` undoes a card change only if the card has not changed since.
27. **Suggest improvements (2026-10-29, owner request)**, migration 24 **to apply** (+16 SQL tests `supabase/tests/rls_suggestions.sql`):
    footer button "Suggest improvements" on every page (`src/core/feedback/Suggest.tsx`): topic (new feature, improve, content,
    design, other) + message; visitors may leave an email. `submit_suggestion` stores it (page, language) and gives every admin
    one unread `suggestion` notification. Admin inbox `/admin/suggestions` (`SuggestionsAdmin.tsx`, linked from the admin page):
    suggestions as message bubbles, filters (to handle, new, planned, done, not for now, all; by topic), status, and an answer
    box: `answer_suggestion` sends the answer as a direct message to the author (usual message notification; the author can
    reply in Messages). `resources/supabase/2_apply_latest_migration.sql` now starts at `PENDING_FROM` (build script).
28. **Unit cards and combat decks, app (2026-10-29)**, needs migration 23 (steps A, B, C at once). Pure helpers
    `src/paint/hobby/cards.ts` (info list cleaning, number/text toggle, legacy rows from points/stars/note, deck total, rule
    search, scroll-order ops: move group, link to above, unlink, member up, add with link, remove; campaign `diffInfo` /
    `markRows`), tested in `tests/paint/cards.test.ts` (9 tests). Store: `Unit.info`, `cardPhoto`, `linkedTo`, photo `remote`;
    `decks` (local, `remoteId` once synced); `sync` {owner, dirty keys, gone ids} marked by every action once the pile is linked.
    `src/paint/hobby/sync.ts`: `importPile` (first time, banner "Save my pile on my account"), `pushPile` (upsert by
    `local_id`, photos uploaded to bucket `pile`, links in a second pass, decks), `pullPile` (account wins, local photo blobs
    kept), `usePileSync` in App (pull on open, push 2 s after a change). UI (`src/paint/components/UnitCard.tsx`): `UnitCard`
    (rows, tinted changes, lost rows, links as chips, History button), `InfoEditor` (123 / Aa, label suggestions), `SwipeDeck`
    (swipe / arrows / keys, linked groups on the dots, rule search with highlights). Unit dialog: card section (photo picker,
    "Linked to", info list, preview). Pages `/paint/decks` (list), `/paint/decks/:id` (Swipe | Build: scroll order + picker,
    share link via `deck_share`), `/deck/:id?c=code` (read-only, `deck_view`). Game page: "Decks for this game" (attach my
    deck, open the others'). Campaign page: tab "Cards" (`CardsPanel`): bring / replace / remove my deck, every player's
    deck in swipe mode with the campaign band, "Make a card evolve" (rows + why) -> `evolve_campaign_card`, history from the
    journal; journal line for `card` entries, contestable from turn 0. 9 languages (+99 keys). Checked in headless Chromium
    (desktop + mobile, mocked backend): import, card editing pushed, deck build / order / swipe / search, share link page,
    suggestion + admin answer, campaign bring + evolve + history + journal; no errors, no overflow.
29. **Donations (2026-10-29, owner choice: Stripe)**: `src/core/support/` (`stripeLink.ts` accepts only https buy / donate /
    billing.stripe.com links, tested in `tests/core/stripeLink.test.ts`; `donate.ts` reads `VITE_STRIPE_DONATE_URL`,
    `VITE_STRIPE_DONATE_MONTHLY_URL`, `VITE_STRIPE_PORTAL_URL`, see `.env.example`; `Support.tsx`). Footer link on every page,
    public page `/support` (route, SEO meta, static page in build-seo), "Donations" section on the legal page (voluntary, no
    counterpart, not refundable except obvious mistake, declared as the publisher's income, Stripe sees the card, the owner gets
    name / email / amount). Without the env vars the page says donations open soon. CSP unchanged (plain links).

30. **Guest players in battle reports (2026-11-10, owner request)**, migration 26 **to apply** (+25 SQL tests
    `supabase/tests/rls_guest_results.sql`): `game_guest_results` (name ≤ 40, placement, score, army; public like the
    report). `submit_game_report(..., p_guests)`: the host adds players without an account; others resubmit them unchanged
    or leave them out (kept), changing them = `not_host`. Players with an account + guests = 2 to 8. Host alone with
    guests: confirmed at once and still editable by the host. Games with guests never change ratings (so: "played" on the
    profile, not "wins"). App: `src/play/lib/reportRows.ts` (merge + clean, 3 tests), report form "Add a player without an
    account", "No account" tag, result card includes guests. The client sends `p_guests` only when there are guests, so it
    works before the migration. Guards for migrations 25 and 26 added to `scripts/copy-setup-sql.sh`.
31. **Maps on played games (2026-11-10)**: the "Use this table for a game" picker of the table page lists upcoming and
    played games (optgroups); `set_game_map` already accepted past games. The game page link `?game=<id>` preselects it.
32. **Competitive deployment cards (2026-11-10, owner request)**: `src/play/lib/deployCards.ts` holds the measures of the
    6 deployment cards of the 2026-27 competitive mission deck as published on Wahapedia (read from the card images; not
    on the Core Rules page, which has no maps). Neutral names (`cp_strips`, `cp_wedges`, `cp_bands`, `cp_quarters`,
    `cp_stagger`, `cp_step`), our drawing; the published name only appears as the label of the reference link to the deck
    page. 44" × 60" portrait, other sizes scaled, landscape turned. Objective kinds (home A / B, expansion, central;
    D6 = 6: two central points 6" either side along the territory line) stored in the map code (`o: [x, y, kind]`).
    Competitive generation: random card, a non-blocking terrain feature covers every objective point (no L shapes),
    the rest mirrored. Editor: kind of an objective, "Place the objective points of this card" (+ two central points).
    Mission scoring text is not copied (rules text stays a link, owner decision of 2026-11-09).
33. **Recommended competitive layouts (2026-11-10, owner request)**: the 45 layouts (A/B/C for each pair of force
    dispositions) of the 2026-27 deck, measured from the published images by an image-analysis script (footprints,
    objective icons, deployment card recognised from the zone colours; layouts are point-symmetric, pairs averaged,
    missed twins and objectives completed by symmetry). Precision about 0.5". Data: `src/play/lib/layouts2026.ts`
    (GENERATED, do not edit), helpers `src/play/lib/layouts.ts` (pairing table -> primary missions, `layoutTable`),
    4 tests. New terrain shape `wedge` (right triangle, the "AB" ruin base), appended to SHAPES (codes stay valid).
    Table page, Roll a table, competitive: "Recommended layout" (player 1 / 2 disposition, A/B/C/random) opens the
    layout in the editor (our ruins, light / dense cover, objective kinds, links to the layout, card and primary
    missions). Owner choices: neutral names for deployment cards, published names only as link labels; disposition and
    mission names shown (link labels / picker). Dense terrain = blocks sight (owner choice).
    The extraction scripts are not in the repo (scratch tools); rerun them if the deck changes.
34. **Terrain-area marks (2026-11-10, owner choice)**: `Table.areas` [{x, y, kind: single | separate}] (eye / crossed eye
    between touching pieces), map code field `a` (max 16), drawn on the map, legend, editor (add, drag, kind, delete).
    The 45 layouts carry theirs (detected icons, completed by symmetry).
35. **Share buttons (2026-11-10, owner choice)**: `src/core/ui/ShareButton.tsx` opens the share sheet (phone menu, copy,
    LINE / WhatsApp / X / e-mail, QR code) on public profiles, tournaments, leagues, stores, battle reports (link to the
    game) and decks (share link). Already there before: upcoming games, tables, campaign invites, player card.
36. **Rules index fix (2026-11-10)**: mission deck cards were shifted by one section in `public/data/wahapedia-11.json`
    (the missing deployment card, a primary mission under deployments, duplicates); rebuilt: 6 deployments, 25 primary,
    18 secondary, 6 twists, 5 force dispositions; "'S" capitals fixed.
37. **Beta stage (2026-11-10, owner request)**: `APP_STAGE` in `src/core/brand.ts`; "Beta" badge next to the name in the
    header (`beta.badge`, 9 languages), page titles "… · MiniCompanion Beta" (`seo.ts`, `scripts/build-seo.mjs`,
    `index.html`), home hero line `beta.note` + Suggest button. To remove at launch: badge, note, the three titles.
38. **Shop list refresh (2026-11-10)**: `scripts/fetch-osm-shops.mjs` also keeps the brand stores (name or brand
    "Warhammer" / "Games Workshop") that mappers tagged toys, collector, video_games…; 5665 shops, every
    such store on OpenStreetMap included (388). Stores not mapped on OSM stay missing: shops add themselves on OSM.
39. **Played games: public / private, finished, comments (2026-11-10, owner choices)**, migration 27 applied by the owner the same day
    (+36 SQL tests `supabase/tests/rls_game_visibility.sql`): `games.is_public` (default true: result, report, photos and
    comments visible to all; false: players and admins only, the game itself stays listed) set by the host
    (`set_game_public`); `games.finished_at` set by the host after the start (`set_game_finished`, undoable, notifies the
    players `game_finished`); `game_comments` (500 chars, 20/hour, `add_game_comment` / `delete_game_comment` by author,
    host or admin / `report_game_comment`: 3 reports hide; `game_comment` notification once per unread game). App:
    "After the game" card for the host, Finished / Private tags, `GameComments.tsx`, "Recent results" on Quick play
    (public confirmed games). Without migration 27 the new parts stay hidden (`is_public` undefined).

40. **Audit fixes (2026-11-25, owner request)**, migration 28 applied by the owner the same day, live check all OK (34 SQL tests `supabase/tests/zz_account.sql`, run last because
    they delete every demo player; live check `supabase/checks/account_check.sql` = `resources/supabase/6_account_check.sql`):
    - **Password**: "Forgot your password?" on the sign-in page (link by e-mail to the site root, a mark in localStorage tells the app
      the returning `?code=` is a reset), page `/password` (also "Change my password" in My account, current password asked); the
      other devices are signed out.
    - **Account deletion** (My account, password asked again): the app removes the player's files through the Storage API (`my_files()`),
      then `delete_my_account()` erases personal data and closes the sign-in (recent sign-in required). Shared records (played games,
      finished tournaments, campaign journals) stay under "Deleted player"; leagues and campaigns go to the oldest other member; drafts
      are deleted, published tournaments cancelled, a running one must be finished first; admin accounts are refused.
    - **Storage**: pile thumbnails only next to their own image, 150 MB per player over all buckets, 60 bug screenshots; players can read
      and delete their own files (public buckets had no read policy, which the Storage API needs to delete).
    - **Rights**: no TRUNCATE / TRIGGER / REFERENCES for `anon` and `authenticated`, no write grant for `anon`, also on later tables;
      `tournament_players()` internal.
    - Privacy section of the legal page, `upload.hint` and `home.privacy` now match what the app does (9 languages); "Page not found"
      page for unknown addresses. Not done: splitting the 1.4 MB main bundle.
    - The password and deletion screens were checked in headless Chromium with a simulated backend, not against the live project.

41. **Cities of any country (2026-11-25, owner request)**, no migration: `CityPicker` (`src/core/ui/CityPicker.tsx`, OpenStreetMap Nominatim,
    on submit only, `featureType=city`) replaces the 12 Japanese cities for the home city, the tournament city (required, gives the map
    point) and the tournament search (distances up to 500 km, 50 by default). "My city is not in the list": free name, country and a point
    tapped on a map (`PointMap`; optional for the profile, required where distances are used); kept by the player only, no shared list. `profiles.home_location` is read back
    (`parsePoint` in `src/core/lib/geo.ts`, EWKB / EWKT). The 12 known cities keep their English id and translated name. Maps open on the
    home city, else on the main city of the device's time zone (`src/core/data/timezones.ts`, GENERATED by `scripts/build-timezones.mjs`:
    no request, no position asked), which also preselects the country of games and posts. Forms say which time zone is used, the
    tournament page shows it, static pages give UTC. Known limit: an event set in another time zone is typed in the organiser's own time.
42. ~~**Cookies (2026-11-27, owner request: to look into)**~~ done 2026-11-28, see 44: check what the app stores on the device (localStorage prefs and
    counters, IndexedDB projects, Supabase sign-in session, language) and whether a consent banner and a cookie / storage
    policy page are needed now or only before ads, affiliate links or third-party analytics (see "Cookies" in the to-do list below).
43. **Companies, delivery 1 (2026-11-27, player request)**, migration 29 applied by the owner the same day (+81 SQL tests `supabase/tests/rls_companies.sql`;
    `delete_my_account` redefined to leave Companies, zz_account still passes): player groups "Compagnie / Company" with crest generator,
    roles leader / officer / member / recruit, invitation by username, link + QR code (`/play/join/<token>`), open joining, member
    limit (default 50; an admin raises the ceiling with SQL `admin_set_company_ceiling`), main Company badge on player pages,
    realtime chat + announcements, calendar with answers and `.ics`, reports (3 hide) and `/admin` moderation.
    Details, postponed items and deliveries 2-3 in `docs/COMPANIES_PLAN.md`.
44. **Cookies and privacy (2026-11-28, owner decisions)**, migration 30 applied by the owner the same day (+11 SQL tests `supabase/tests/rls_privacy.sql`):
    - Consent (`src/core/consent.ts`, kept 6 months then asked again): bottom bar `CookieBanner` in the site's riso style, Refuse and
      Accept same size side by side, Customise opens the panel (necessary always on / statistics / external content); "Cookies" link
      in the footer reopens it; withdrawing reloads the page. Policy page `/cookies` (`CookiesPage`, table of every storage key).
    - **Statistics only after consent**: Vercel Web Analytics (`<Analytics />` rendered only then), page counts (`track_page_view`)
      and the device counters (`track()` in `analytics.ts`). Optional unticked box at sign-up (never required: bundling consent with
      the account is not allowed, GDPR art. 7.4). Owner wanted "account = consent": explained, replaced by this.
    - **Active days** of signed-in players: legitimate interest, own RPC `mark_active_day`, objection in My account
      (`set_activity_stats(false)` erases past days). Account statistics for the admin come from the database, no consent needed.
    - **Fonts self-hosted** (`public/fonts/`, 716 woff2 slices, 14 MB, only needed slices are loaded; rebuilt with
      `node scripts/fetch-fonts.mjs`): no request to Google any more. CSP: Google hosts and the OSM iframe removed.
    - **Twitch** behind `ExternalEmbed` (loads on click or with "External content"); tournament map is the Leaflet map (no iframe).
    - Privacy text (legal.privacy3 / privacy5) updated in the 9 languages.
45. **Share the site (2026-11-28, owner request)**: footer button "Share the site" (`src/core/ui/ShareSite.tsx`) opens the
    existing share sheet on the home page in the visitor's language (phone share menu, copy, LINE / WhatsApp / X / e-mail, QR code);
    every share sheet can now download its QR code (to print for a club table).

## To do (owner list, 2026-10-29)

- [ ] **Google sign-in**: free (Supabase Google provider + Google Cloud OAuth client, basic scopes need no paid verification).
      Code is ready behind `GOOGLE_SIGN_IN` in `src/core/auth/SignInPage.tsx`; needs the OAuth client, consent screen, redirect URLs.
- [ ] **Calendar linked to Google Calendar**: 1) "Add to Google Calendar" links + `.ics` download (free, no API); 2) personal
      subscription feed (webcal URL, Supabase Edge Function) for games, tournaments, campaign battles; 3) two-way sync through
      the Calendar API only if needed (sensitive scope = Google app verification, free but slow).
- [x] **Donations**: Stripe Payment Links on `/support` (item 29); the owner creates the links in Stripe and sets the Vercel env vars.
- [ ] **Revenue (other)**: study affiliate links on shopping lists (paints, kits), featured hobby stores, a premium tier (more photo
      storage, store / league campaigns, organiser tools), donations; ads last. Needs payments (Stripe) and terms of sale.
- [ ] **Promotion / users**: SEO of the public pages in 9 languages, shareable cards and scenario library, hobby communities
      (Discord, Reddit, X, Japanese forums), partner stores (QR on tables, store campaigns), tournaments, painting creators.
- [x] **Footer button "Suggest improvements"**: done (item 27, migration 24 to apply).
- [ ] **Mobile app**: PWA first (install, offline), then Capacitor for the stores (Android, iOS) with the same code.
- [ ] **Move to a VPS** bought by the owner: self-hosted Supabase (Docker) or plain Postgres + API, static site behind Caddy,
      backups, monitoring; plan the data migration (database dump, storage files, auth users) and costs vs Supabase / Vercel.
- [x] **Cookies** (done 2026-11-28, item 44): consent banner and cookie / storage policy page (local storage, sign-in session, own analytics); required
      before any ads, affiliate tracking or third-party analytics (EU GDPR / ePrivacy, Japan APPI).

## Dev environment notes

- WSL + Node 22: npm hangs with ETIMEDOUT because of IPv4/IPv6 auto-selection. Fix:
  `export NODE_OPTIONS=--no-network-family-autoselection`.
- SQL tests: the system Postgres (port 5432) asks for a password. Use a throwaway cluster instead:
  `initdb -D <dir> -U postgres -A trust`, then `pg_ctl -D <dir> -o "-p 5499 -k '' -c listen_addresses=127.0.0.1" start`
  (`-k ''`: the socket path would be too long in the scratch folder), then `PGPORT=5499 supabase/tests/local/run.sh`.

## How to run

```
npm install
npm run dev        # http://localhost:5173
npm run build      # type-check + production build
```
46. **Terms, rights requests and rules hub (2026-11-28, owner request)**, no migration:
    - `/terms` (public, 9 languages, static SEO page): community platform disclaimer (user content under its author's
      responsibility, quick removal), what may be published (no copied rules / profiles / points / logos / art / fonts /
      layouts, rules text private by default, rights confirmation before publishing), notice-and-takedown steps. Linked
      from the footer and Legal / About. Legal / About shows `legal.unofficial` before the full disclaimer.
    - Rights request form (`src/core/feedback/RightsRequest.tsx`, pure helper `rightsMessage.ts`): who (holder / agent /
      player), content, details, e-mail for visitors. Sent with `submit_suggestion` (topic `other`, message starting with
      `[RIGHTS]`), so it lands in the `/admin` suggestions inbox with its status history. A dedicated topic would need a migration.
    - `/play/rules` is now **Rules & resources**: 27 games (`src/play/data/rulesHub.ts`) in 3 groups (Games Workshop 12,
      other big games 13 incl. StarCraft TMG, BattleTech, Warmachine, AMG, Infinity, Conquest, Trench Crusade, Mantic, CMON,
      Wyrd, Bolt Action, OnePageRules; open licence 2: LANDWAR CC BY-SA 4.0, The 9th Age CC BY-ND 4.0), search + group chips
      + setting filter, tags (what is free, licence, embeddable only for open licences), links checked 2026-11-28 (`by: 'search'`
      = site refuses automatic requests, confirmed through search). The Wahapedia 40K index is a fold-out inside the 40K entry.
      Shared `.ref-chip` styles added (they had none). Tests `tests/play/rulesHub.test.ts`.
    - Deployment cards lose their published names; table refs dedupe by address.
    - Still open: the recommended layouts (`layouts.ts`, `layouts2026.ts`) keep the published force disposition and primary
      mission names and the 45 layouts measured from the published images (owner to decide); `/play/rules` stays noindex;
      publish-time disclaimer + checkbox to add when public templates / decks exist.
47. **Unit card as a mobile unit sheet, style B (2026-11-28, owner choice among 3 mockups on claude.ai "Fiche d'unité mobile
    MiniCompanion")**: `UnitCard` (every screen: My pile, decks, shared decks, games, campaigns) = navy title bar (name in
    Barlow Condensed uppercase, role, linked units, cost chip from the "Points" row), photo, foldable sections with yellow bands
    (open / closed remembered on the device: `cardClosed` in `cf.prefs`), **Profile** = number rows as one column grid (header +
    values, first column frozen, horizontal scroll), **Weapons & rules** = text rows as name bars + text, reference links,
    campaign history (changed / lost rows kept). Barlow Condensed 600/700 self-hosted (`public/fonts`, OFL). No dark mode yet
    (the site has none). Next, owner answers: Play › **My miniatures** = same armies as My pile, game view; **army = collection,
    list = selection with total and limit** (decks become lists); **cost name per army** (Points, Power, Crowns…) and a cost field
    per unit, the "Points" row taken over.
48. **Next (owner answers 2026-11-28): add form + list import + Play › My miniatures**
    - Add a unit = **one form** (name, role, figures, painted, stage, cost + the card rows foldable below); typing the name
      suggests the player's units of the same name (other armies, lists) and copies their card in one tap.
    - **Paste a text list** → editable preview → creates or completes the army (no duplicates) **and** creates the list with
      total and limit; "Attached unit" groups become linked units (leader + bodyguard). Each weapon / wargear line becomes a
      text row of the card ("9x EtaCarn plasma gun"), names only, no profile imported. Formats: official app export
      ("Name (90 Points)", • / ◦ bullets, CHARACTERS / BATTLELINE… sections), New Recruit / BattleScribe ("[90 pts]"),
      One Page Rules Army Forge, and a free format (one unit per line with points anywhere). Parser stays local (no AI, no
      network), imported content private. Owner sample: official app export, Leagues of Votann, 1,995 / 2,000 pts.
49. **Add form, text list import, Play › My miniatures (2026-11-28)** — **migration 31 to apply in Supabase**
    (`20261128000031_army_costs.sql`: `pile_armies.cost_label`, `decks.point_limit` + its column grant; +7 SQL tests
    `supabase/tests/rls_army_costs.sql`, whole suite passes locally). Before it is applied, sync keeps working (`dropColumn` in `sync.ts`) and both values stay on the device.
    - `AddUnitForm` (`src/paint/components/AddUnitForm.tsx`): name (suggestions from all units), role, miniatures, painted, stage,
      cost (army cost name), card rows foldable; a unit of the same name elsewhere → "Copy the card (army)". Replaces the quick form in My pile.
    - `listImport.ts` (`src/play/lib`, tests `tests/play/listImport.test.ts` on invented lists): official app export (header name + total,
      faction, battle size limit, sections → roles, "Attached unit" → leader linked to its bodyguard, "• Nx Model" followed by "◦" lines =
      miniatures, wargear merged by name, "Warlord" / "Enhancements: X" kept as rows, profiles in parentheses dropped) and free format
      (one unit per line with points). New Recruit / Army Forge waiting for owner samples.
    - `ListImport` dialog: paste → editable preview (army new or existing, army name, cost name, list name, limit, units name / role /
      miniatures / cost, remove) → `importList` in the hobby store: reuses units of the same name in an existing army (no duplicates),
      cost row + one text row per wargear (label "9x Name", ≤ 30 chars, full text in the value when cut), leader linked, list = deck with
      one group per unit (leader after its unit) and the limit.
    - `/play/miniatures` (tab "My miniatures", noindex): import button, new army, armies (cost name editable, units table with role,
      miniatures, cost, unit name opens its card, add a unit), lists with total / limit (red when over) and editable limit, link to the swipe.
    - `armyStats` counts costs from the card rows (army cost name or Points) instead of the old `points` field.
50. **Card editing in the deck builder (2026-11-28, owner request: the technical side of units is managed there, not on the
    painting side)**: the card editor moved to `src/paint/components/UnitCardEditor.tsx`, shared by My pile and the deck page.
    In the deck "Build" tab every card of the scroll order has "Edit the card": name, role, miniatures, cost (army cost name), card
    photo, link, info rows, reference links, live preview. Info editor: wider label field (wargear names readable).
51. **Player sections on unit cards (2026-11-28, owner request)**: the player creates titled foldable bands ("+ Section",
    title suggestions Profile / Ranged weapons / Melee weapons / Abilities / Wargear / Keywords) and picks the section of each
    row (select on the row, or up / down arrows across bands). A section is stored as a plain text row whose value is the
    marker `§section` (`SECTION_V`, `isSection`, `splitSections`, `moveToSection` in `cards.ts`): no migration, the database
    check, campaign copies and shared decks keep working. On the card: rows before the first section keep the default bands
    (Profile = numbers, Weapons & rules = texts); each section shows its numbers as a column grid and its texts as name bars;
    fold state per section title. The list import puts wargear and extra lines in a "Wargear" section. Tests
    `tests/paint/cards.sections.test.ts`.
52. **Renamable sections + mobile row editor (2026-12-01, owner request)**, no migration: `InfoEditor` shows every row inside a
    section (`withSections`: rows before the first section go under "Profile" (numbers) and "Weapons & rules" (texts), cost and
    reference rows stay on top; returns the same array when nothing moves, so an untouched card is not rewritten). Per-row section
    select removed: a row belongs to the section above it, the arrows move it across. Phones (< 40rem): type + label on the first
    line, value + ↑ ↓ 🗑 below, 2.4rem touch targets. `diffInfo` ignores section rows (a renamed band is not a campaign change).
    `moveToSection` removed. Checked headless at 390 px and 1440 px (no overflow). Migration 31 still **to apply** (owner unsure).
53. **Save button and sync status (2026-12-01, owner request: "save a finished list and find it on every device of the
    account")**, no new migration: `PileSyncBanner` (`src/paint/components/PileSync.tsx`) is now a save bar on My pile, the
    lists page, **each list page** and **Play › My miniatures**: "Save to my account" (first time = puts the whole pile on the
    account, then push + pull at once) and what the last exchange did (saved at hh:mm on every device / changes waiting /
    error, no longer silent). One shared status store (`exchange`, one exchange at a time). The app also pushes then pulls
    **each time it comes back to the front** (`visibilitychange`), so the phone picks up what the computer saved without a
    reload. Not tested against the live account from here (no session): owner to check on computer + phone. Migration 31
    still to apply: `scripts/copy-setup-sql.sh --no-seed --from 31`, paste in the SQL Editor, Run.
54. **Rules tab (2026-12-01, owner request)** — **migration 32 to apply** (`20261201000032_army_rules.sql`: `pile_armies.rules`
    jsonb ≤ 600 kB, `decks.detachments` jsonb array ≤ 10 + its column grant; RLS unchanged, owner only; +9 SQL tests
    `supabase/tests/rls_army_rules.sql`, whole local suite 650 ok). Before it is applied, both stay on the device (`rulesCol` in `sync.ts`).
    - Model `src/paint/hobby/rules.ts` (tests `tests/paint/rules.test.ts`): open to every game, no template. An army has titled
      groups of rules (name, optional tag such as cost / phase, text) and detachments with their own groups; `updated` date shown.
      Group title suggestions: Army rule, Abilities, Notes / Detachment rule, Enhancements, Stratagems.
    - `src/play/components/RulesPanel.tsx`: `ArmyRulesModal` (Read with search / Edit) opened from each army of Play › My
      miniatures ("Army rules"); `DeckRules` = new **Rules** tab of a list (`?tab=rules`): per army of the list, chips to pick
      the detachments played, then the army groups + picked detachments as the card's yellow foldable bands, one search for all.
      Checked headless at 390 px and 1280 px.
55. **Army file import + private rules agent (2026-12-01, owner request)**, no migration:
    - App (generic, names no source): Play › My miniatures › army › "Import a file (JSON)" (`ArmyFileImport.tsx`, pure
      `src/paint/hobby/armyImport.ts`, tests `tests/paint/armyImport.test.ts`). Format `{ format: "minicompanion-army", version: 1,
      name, rules: ArmyRules, units: [{ name, sections: [{ title, rows }] }] }`. Preview: replace the army rules (checkbox), cards
      matched by unit name (case / accents / spaces ignored), units of the file matching none (optional: add them). A matched
      card keeps the player's rows (cost, wargear, warlord…); each imported section replaces the one of the same title or is
      added, so a newer file updates the cards; 40 rows max per card (rows over it are counted and left out). Checked end to end
      headless with an invented file.
    - Owner's data (outside the app, never committed): `/private/` is git-ignored. A separate agent fetches the Leagues of Votann
      pages for the owner's own use into `private/votann/` (cache, tools, `votann.json` in the format above). Nothing of it is
      in the repo; the owner imports the file into their own private account.
56. **Community lists (2026-12-01, owner request)** — **migration 33 to apply** (`20261201000033_community_lists.sql`):
    `shared_lists` (snapshot `data` ≤ 1.5 MB, title, game, tags ≤ 8 cleaned by `clean_tags`, description, total / limit / cost
    name, `is_public`, `is_hidden`, `rights_ok` required, cached `score` / `comments` / `copies`, `source_deck` unique so publishing
    again updates the same page), `shared_list_votes` (±1, one per player, not on one's own list), `shared_list_comments`
    (1–1000 chars). No direct writes: `publish_list`, `set_list_public`, `delete_shared_list`, `vote_list`, `count_list_copy`,
    `add_list_comment` (notifies the owner, kind `list_comment`), `delete_list_comment` (author, list owner, admin),
    `report_list_content` (3 reporters hide), `search_shared_lists` (game, all tags, words, top / new, one owner),
    `shared_list_games`, `shared_list_tags`, `shared_list_page`, `my_shared_list_of`. Admin: reports, content tab
    "Community list" and hide / restore (`admin_reports` / `admin_content` / `admin_moderate` redefined with the new types).
    +31 SQL tests `supabase/tests/rls_community_lists.sql` (whole local suite 681 ok).
    - App: `/play/lists` (tab "Community lists", noindex): game select, tag chips with counts (all must match), search,
      Top / New, rows with up / down votes, tags, total / limit, author, **published + updated dates**, comments, copies.
      `/play/list/:id`: cards (swipe), Rules tab, copy to my pile (`copyToPile`: new armies with rules, units with cards and
      links, new list with the detachments; then opens its Build tab), share, report, comments; owner: public / private,
      delete. Deck page: "Share with the community" (`PublishList`: needs the list saved on the account; title, game with
      suggestions, tags with popular ones, description, include rules, public, **rights checkbox required**). Player profile:
      "Lists shared". Snapshot helpers `src/paint/hobby/listSnapshot.ts` (tests). Board and page checked headless with
      stubbed data (390 / 1280 px); the publish form needs a session, not checked from here.
    - **Owner decision: share everything, rules text included** (recommendation was the opposite). The Terms page still says
      no copied rules / profiles: to align (owner's call) before opening the board widely.
57. **User content attestation (2026-12-01, owner request)**: footer line on every page (`legal.userContentShort`) and a
    section "Rules and game content you enter" on Legal / About (`legal.userContentTitle`, `legal.userContent`, 9 languages):
    MiniCompanion provides no rules; users entering or importing rules / profiles / points attest they legally own an
    authentic, legally acquired copy of the source and use it for their personal use only; reported content is removed.
    Note: "personal use only" sits uneasily with publishing rules on the community board (step 56); the Terms page is unchanged.
58. **Option B for shared rules (2026-12-01, owner choice)**: Terms rule 2 now says rules text, profiles and points from a
    publisher may be entered only by users who legally own an authentic copy, and publishing them for other players
    (community lists) is under the publisher's sole responsibility (right to share, removal on the rights holder's request);
    logos, illustrations, fonts and layouts stay forbidden. `legal.userContent` gets the same sentence. 9 languages.
59. **List entries: collection ↔ card ↔ lists (2026-12-01, owner decisions)** — **migration 34 to apply**
    (`20261202000034_list_entries.sql`). Owner answers: a unit of the collection has ONE card (stats, weapons, abilities)
    shared by every list; each list keeps its own rows per entry (cost, warlord, enhancement, chosen wargear); the same unit
    can be used twice in a list (two squads); at import, the player matches each list unit with a collection unit
    (proposals, then a choice per line), and for a matched unit chooses each time what happens to the card (keep mine /
    take the list's / complete).
    - Model `src/paint/hobby/entries.ts` (tests): `groups` hold entry keys, the first use of a unit = its id (older lists
      unchanged), a second use = new uuid with `entries[key].u`; `entries[key].rows` = list rows. `mergeEntryRows` = list rows
      first, replacing card rows of the same name and card sections of the same title. `addEntry`, `removeEntry`,
      `dropUnits` (unit deleted), `cleanEntries`.
    - DB: `decks.entries` (≤ 300 kB) + grant; `deck_unit_of`, `merge_entry_rows` (same rule as the app); `deck_check` keeps
      keys whose unit is mine, drops entries not in the list or on someone else's unit, checks rows (`bad_entry`);
      `deck_view` sends entries and each unit card once; `bring_deck_to_campaign` copies each entry as card + list rows.
      +9 SQL tests `rls_list_entries.sql`, whole local suite 690 ok.
    - App: cards of a list = entry cards (`useLocalCards(armies, groups, entries)`, shared decks `onlineCards`), list totals
      per entry (My miniatures), Rules tab, sync both ways (`entriesCol`), community snapshots keep card + list rows + source
      unit per entry (`snapCard`). Deck Build tab: "+1" to use a unit again (×n shown), edit modal = "In this list only" rows
      editor (plain, no forced sections) above the shared card editor.
60. **Matching at import (2026-12-01, owner request)**, no migration: `src/paint/hobby/match.ts` (tests: same name ignoring
    case / accents / spaces, close names by shared words, plural, one name inside the other) + `UnitMatch.tsx`
    (`MatchSelect`: same name pre-selected, close names first, every collection unit by army, New unit, Ignore).
    - Text list import: one select per line over the whole collection (the army of the same faction first); a matched
      line keeps the unit's card and only adds list rows to the list entry; new units get a card with their cost only;
      a unit chosen twice gives two entries; leaders grouped with their unit, collection link set only on units without one.
      Checked headless (same name with accent, close name chosen twice, new unit).
    - Community copy (`CopyList.tsx`, `applyCopy`): each army → new army or one of mine (rules copied, or replace / add
      for mine); each unit → my unit / new / ignore; for my unit the card choice each time: keep / complete
      (`completeCard`, tests) / take the list's.
    - Army file import (votann.json): for each of my units, the datasheet of the file (same name or very close pre-selected,
      changeable); sections replace mine of the same title, or only add what my cards lack.
61. **Cross-device refresh + sign out (2026-12-01, owner reports)**: while the app is on screen it checks a light
    fingerprint of the account pile every 20 s (`remoteStamp`: count + last `updated_at` of armies, units, lists) and on
    focus / visibility / back online, and pulls only when another device saved; the save bar shows the error detail
    (code + message). New page `/signout` (header icon `logout`, Account page link): save bar first, warning when changes
    are not saved yet, then sign out and back home.
62. **Hide rows / sections per list (2026-12-01, owner request)** — **migration 35 to apply** (`20261202000035_list_hide.sql`):
    a card keeps every weapon profile and ability; each list entry hides what it does not use (`entries[key].hide`, keys
    `§:title` for a section, `title§t:label` for a row, `hideKey` / `applyHide` / `entryCard` in `entries.ts`, tests).
    Deck Build › Edit the card: "Show in this list" checklist (sections and rows, struck when hidden, "Show everything
    again"). Applied everywhere a list card shows (swipe, shared deck, totals, community snapshots and copies, campaign
    copy via SQL `entry_card`). DB: `entry_hide_ok`, `apply_entry_hide`, `entry_card`, `deck_check` keeps `hide`
    (`bad_entry` otherwise), `bring_deck_to_campaign` uses `entry_card`. +4 SQL tests, local suite 694 ok.
63. **Swipe = game mode (2026-12-01, owner request: every stat and rule at hand in game, one place)**, no migration.
    The owner referred to the official app's in-game view: our own design and words ("Game mode"), no name taken from it.
    `src/paint/hobby/gameMode.ts` (tests): `dedupeCards` merges perfect duplicates (same name, same rows shown, cost aside)
    into one card "×n" with the summed cost, groups and links follow; heroes and units that differ stay apart (not in
    campaign copies, `band`). `linkedRules`: a rule of the army or of a played detachment whose name (≥ 4 chars) appears as
    whole words in a text row of a card (e.g. its enhancement) shows in a "Linked rules" section of that card, with its tag
    and origin. `SwipeDeck` tabs: Cards (n) / Overview (every unit: stats in one line, weapon and ability names by section,
    linked rules, tap → its card) / Rules (army + played detachments, `deckRuleBlocks`, `ruleRefsOf` in RulesPanel), one
    search for all. Wired on the list page and community lists. Checked headless at 390 px.
64. **11th edition builder (2026-12-02, owner answers on the 40k study)** — **migration 36 to apply** (`20261202000036_rich_cards.sql`):
    card rows 80 per card (was 40), labels 80 characters (was 30), texts 2000 (was 500); section markers may carry a kind
    (`§section:table:Range|A…`, found by `is_section_row` in `merge_entry_rows` / `apply_entry_hide`); 120 hidden keys of 170
    characters per entry; entries keep `enh` / `tier` / `warlord`; `decks.meta` (battle size, force disposition) + grant.
    +18 SQL tests `rls_rich_cards.sql`, `rls_unit_cards.sql` updated (80 rows), whole local suite 712 ok. **Apply it before
    pushing the code**: until then, cards over the old limits cannot be saved to the account (sync shows the error).
    - Private agent (never committed): `private/agent/agent.mjs <faction-slug>` fetches the faction, datasheets and core rules
      pages of `wh40k11ed` (compressed requests, page complete and titled "11th edition" or it stops), checks every detachment
      (DP), enhancement (cost), stratagem (CP, WHEN / TARGET / EFFECT), datasheet (profile, cost, keywords), and writes
      `private/<slug>/<slug>.json` (format v2) + `check.txt`. Votann 11th: 10 detachments, 22 datasheets, 171 glossary terms,
      0 warning. The 10th edition files moved to `private/old-10ed-votann/`.
    - Format v2 (`armyImport.ts`): unit sections with a kind (stats, table + columns, chips, costs, leads) and a role; rules
      with structured items (kind, cost, cp, type, phases, turn, when / target / effect / restrictions, only), detachments
      with `dp`, `unique`, `dispositions`, battle sizes (`muster`), `glossary`, `version`. Version 1 files still import.
    - Cards (`cards.ts`, `UnitCard.tsx`): free text stays; the player can switch a section to a structured block in the editor
      (type select, table columns, cells per column, abilities line); the card shows a stats band, a scrollable weapon table
      with ability chips, keyword chips, cost tiers, "can lead" chips, damaged sections in red; glossary terms open in a sheet
      (`Glossary.tsx`). List sheets add "Led by (in this list)", "Enhancements it can take", "Stratagems for this unit"
      (target keywords vs unit keywords, `muster.ts` `stratagemsFor`).
    - Rules (`RulesPanel.tsx`): stratagems as cards (CP, category / phase / turn, WHEN / TARGET / EFFECT), enhancement costs and
      UPGRADE badge, DP and unique tag on detachments, battle sizes table, glossary list; editor gains the rule type and its
      fields, detachment DP / unique tag, rules version, battle sizes editor, glossary editor.
    - Builder (`ListBuilder.tsx`, `muster.ts`): Build tab panel with battle size (sets the limit), force disposition (datalist
      from the picked detachments), detachments with DP and a "n / max DP" counter, totals, enhancements used, **warnings**
      (points, DP, unique tags, copies with doubled / single limits, enhancement cap / twice / restriction / epic hero / not a
      character / not in a picked detachment, one per attached unit, warlord none / many / not a character, leader that cannot
      lead the unit, two leaders). Edit the card › "Choices in this list": size tier (cost of that copy), enhancement (eligible
      first, reasons shown), warlord, "Attached to" (units it can lead). Costs are written automatically (`applyChoices`: tier
      for the n-th copy + enhancement), a unit added with tiers starts at its first size.
    - Game mode: a leader and the unit it leads share one slide (dots per slide), names in "can lead" / "led by" jump to the
      card, the overview uses the stats band.
    - Text import (`listImport.ts`): newer official export nests models by indentation (owner sample: 22 units, 1950 pts, model
      counts right), header detachments with DP, disposition and battle size; Warlord / Enhancements lines become list
      choices; detachments matched with the army's rules; tier picked from the model count.
    - Checked headless (390 and 1280 px, no console error, no horizontal overflow): paste the owner's list, import the 11th
      edition file (22 cards filled), Strike Force + Hearthband = 3 / 3 DP, Kâhl + Bastion Shield = 90 attached to Hearthkyn
      Warriors (one slide), second Hekaton costs 270, Hearthband + Hearthguard Covenant warns (4 / 3 DP, unique tag), glossary
      chip opens. Not checked against the live account (no session from here).
65. **Datasheet cards + linking older lists (2026-12-02, owner request: "link the 11th edition data to my lists and
    miniatures, new cards replacing the old ones, as close as possible to Wahapedia, same editor")**, no migration (36 was
    checked as applied on the live database: `is_section_row` answers). Code pushed.
    - Cards with structured blocks render as a datasheet (`SheetCard` in `UnitCard.tsx`): army-coloured name bar + cost,
      characteristic boxes (one line per model profile, invulnerable save in a shield box), weapon tables whose coloured band
      holds the title (folds) and the column names, ability chips under each weapon, abilities read inline ("CORE: chips",
      "**Name:** text"), keyword footer; two columns when the card is wide (container query). Cards without structured
      blocks keep the previous look; the editor is unchanged. Linked rules the glossary explains (army rule) are not copied
      on the sheet any more (their chip opens them).
    - Army file import: mode **"Replace the whole datasheet"** (default for structured files: the player's rows before the
      first section stay, every section comes from the file, so older 10th edition sections such as "Wargear options" go)
      and **"Update my lists that use this army"** (default on, `relinkEntry` in `muster.ts`, tests): Warlord / Enhancement(s)
      rows become choices, the size tier is the one whose cost matches the entry (else its model count), costs are written
      again with the new points (n-th copies), and the battle size follows the list limit.
    - Owner to do: in Play › My miniatures › Leagues of Votann › "Import a file (JSON)", choose
      `private/leagues-of-votann/leagues-of-votann.json` (11th edition), keep "Replace the whole datasheet" and "Update my
      lists", Import, then "Save to my account". Checked headless from the 10th edition state: 22 cards replaced, the 22
      entries of the pasted list linked (tiers, Ûthar warlord, total 1950, Strike Force / Priority Assets kept).
    - Two devices, one account (checked 2026-12-02 with a simulated account: desktop + phone browsers on an in-memory
      copy of the database API, the real database untouched): the phone pulls exactly what the desktop saved (22 structured
      cards, rules 156 kB with 10 detachments, 171 glossary terms, battle sizes, list choices and meta), a change made on the
      phone reaches the desktop, a change on the desktop reaches the phone left open (20 s check), same sheet cards and total.
      Fix found by it: detachments named by a pasted list before the army had rules are kept as `name:…` in the list's
      detachments and picked when the army file is imported (else no enhancement could be chosen).
66. **One table system in the card editor (2026-12-02, owner request: "create tables like Wahapedia for profile stats or
    weapons, same system, modular, the player chooses what to enter")**, no migration: any section can be a table; columns
    are edited one by one (name, move left / right, remove, "+ Column", or "Use the columns of another table…" listing the
    column sets of the player's cards); "+ Table" in the add bar. Changing a section's kind converts its rows
    (`convertSection` in `cards.ts`, tests): a profile (label : value rows) becomes a one-row table named after the unit
    (columns = labels), older weapon texts ("Range 24" · A 2 · …") become one row per weapon, a one-row table becomes
    label / value rows again; `tableColumns` keeps every row's cells in step with the columns. Owner's Kâhl card showed
    plain sections after the 11th edition import: the tab was still running the code from before the deploy (the live
    bundle has the new import); reload the page and import the file again ("Replace the whole datasheet"), or convert
    sections by hand with the kind select.
67. **Share card: palette and QR code (2026-12-02, owner request)**, no migration: the square and story cards list the
    miniature's colours (`paletteLines` in `recipe.ts`): swatch, zone, paint chosen or the closest paint of the catalogue
    ("≈"), effect dots and the colour code; colours read from the photo are listed too (before, the panel stayed empty for a
    photo of an already painted miniature). A QR code (existing `qrcode` dependency) leads to the player's profile `/u/handle`
    (where gallery images marked "Show on my profile" are visible) when signed in, or to the scheme link; the share dialog
    has "QR code on the card", a profile / scheme choice and a warning when the profile is private. Not on the compare card.
    Checked headless (demo figure, square + story).
68. **Switches, foldable editor (2026-12-02, owner request)**, no migration: every checkbox of the site is drawn as a
    switch in the riso inks (global `input[type='checkbox']` rule; navy outline and knob, navy track + yellow knob when on;
    the `.toggle` component matches it). Edit the card (list Build tab): "Show in this list" is a foldable block, closed by
    default with the count of hidden items; "In this list only" folds too; the card editor's sections fold by a click on
    their band or arrow (rows and table columns hidden, row count shown), with "Fold all / Unfold all". Checked headless
    (1280 and 390 px, no overflow).
69. **Add into a section from its band (2026-12-02, owner request)**, no migration: each section band of the card editor
    has "Add to <section>:" buttons that insert at the end of that section (table: + Item with one cell per column; costs:
    + Cost tier; chips / leads: + Line; others: + Number / + Text), unfolding it if needed; the bottom bar stays. A table
    shows as many columns as its widest row (unnamed columns could be lost before: `colsOf` in `InfoEditor`).
70. **Box shapes chosen by the player (2026-12-02, owner question "why does INV 4+ look different?")**, no migration: the
    invulnerable-save shield was an automatic rule (label INV / INSV…), now only a default. Each box of a stats band has a
    shape select in the editor (box, shield, round, diamond, hex, star, heart), stored in the band marker as
    `§section:stats:label=shape|…` (`statsRow`, `shapeOf` in `cards.ts`, tests; defaults not written, renaming a box keeps
    its shape); boxes keep the player's order (the shield was moved to the end before). Other automatic look left: a section
    titled "Damaged…" / "Endommagé…" shows in red.
71. **Block editor for unit cards + cards lab (2026-12-02, owner request "much easier, like a CMS block editor")**, no
    migration. Owner answers: list of blocks + live preview; empty neutral blocks + blocks of my other cards; drag and drop
    + arrows; scope question unanswered → unit cards first (rules and lists may follow).
    - `src/paint/hobby/blocks.ts` (tests): a card = lead rows (cost, links) + blocks (title, kind, columns, box shapes,
      rows) stored as before; `toBlocks` / `fromBlocks`, `blankBlock`, `copyBlock` (full or structure only),
      `blockTemplates` (blocks of the player's other cards), `moveItem`, `typedValue`, cost tier helpers.
    - `CardBlocks.tsx` (`CardBlocksEditor`): blocks fold (kind icon, title, kind and count), toolbar (drag handle ⠿,
      up / down, duplicate, delete), round "+" between blocks and "Add a block" (library: 6 neutral kinds with a short
      description, then "From my other cards" with "Structure only" / "Copy"); forms per kind: characteristic tiles
      (label, value, shape), a real table (named columns with ‹ › ×, name, cells, abilities, rows draggable), entries
      (name + text), chips typed with Enter, cost tiers (size, from copy n°, cost), leads (leader / support + unit name
      suggestions); changing a block's kind converts its rows. Drag and drop with pointer events (mouse + touch, no
      dependency). "Advanced mode (rows)" keeps the old `InfoEditor`. Used in the card editor (list Build tab, My pile),
      the add-unit form and campaign card evolution; list rows ("In this list only") keep the plain editor.
    - `/play/cards-lab` (link on Play › My miniatures, noindex): 6 example cards with invented data (hero, squad with cost
      tiers, walker with damaged profile, two-profile unit, older free rows card, empty card), the block editor beside
      the live card, reset per example, wide preview switch, example glossary; nothing is saved. Checked headless 1280 /
      390 px (blocks, table, drag to the top, library, chips, conversion of the older card; no overflow, no error).
72. **Modules (patterns) and quick entry (2026-12-02, owner: "keep the first look; what I wanted is the module
    architecture, simpler and efficient functions, many modules for stat sheets; check the visual, responsive")**, no
    migration. First look kept (yellow bands, visible "insert a block" bar under each block; the CMS-like restyle removed).
    - `src/paint/hobby/modules.ts` (tests): 27 modules in 5 groups, each inserting one or several ready blocks with
      neutral labels in the player's language (`mod.c.*`, no game named): whole sheets (hero, squad, vehicle, monster,
      quick), characteristics (profile, profile + special save as a shield, several profiles, profile as a table, free),
      weapons and tables (ranged, melee, both, weapon with modes, free table), rules (abilities, core abilities as
      chips, wargear abilities, aura, damaged profile), organisation (keywords, single / by size / rising costs,
      composition and options, can lead, transport).
    - "Add a block" = tabs Modules (search, groups, block count, disabled when the card is full) / Empty blocks / From my
      other cards. An empty card opens on the modules.
    - Quick entry (`pasteValues`, `pasteRows`, `pasteEntries` in `blocks.ts`, tests): a profile filled from one line
      (`6" 4 3+ 5 6+ 1`), weapons pasted one per line (name, values, [abilities]; empty placeholder rows give way),
      abilities pasted as "Name: text"; rows duplicate. Table columns are managed in a row above the table (name, ‹ › ×,
      + Column); the table header shows the names aligned with the cells.
    - Cards lab: "Module gallery" with every module previewed as a card and "Add to this card". Checked headless at 1280,
      820 and 390 px (empty card → hero sheet, pasted profile and weapons, gallery add; no overflow, no error).
73. **Block display options (2026-12-02, owner request: text lines above / below a table, the weapon name and its abilities
    on their own line, more customisation)**, no migration: options are written at the end of the section marker after
    "~" (`BlockOptions`, `readOptions` / `writeOptions` in `cards.ts`, tests; text blocks with options use
    `§section:text~…`, still found by `is_section_row`). Options: band colour (army, navy, pink, yellow, alert — the
    automatic red of "Damaged" titles is now only the default), no band, compact (tables, stats), tables: item name above
    its values (`layout=stack`), column names hidden, a text above and a text below the table (rows labelled `¶above` /
    `¶below`, shown as full-width rows under the band); texts: automatic / name in a bar / "Name: text"; chips: filled.
    One table renderer (`TableView`) for the classic and the datasheet cards. Editor: "Display options" per block
    (summary of the active ones). Checked headless at 1280 and 390 px.
74. **Score sheets (best of 1/3/5) and the King of the Colosseum mode (2026-12-03, owner request: "add this game mode
    with all its terrain rules, as a game of its own; BO3 or BO5 with tracking of the games (points scored / rounds) like
    the GW format, for every game"; "make sure it is 11th edition")**, **migration
    `20261203000037_score_sheets.sql`** (table `score_sheets`: owner, optional quick game, JSON sheet ≤ 60 kB; read by
    the owner and by the host / accepted players of the game; only the owner writes; trigger: owner fixed, game only for
    its members, 200 sheets max; tests `supabase/tests/rls_score_sheets.sql`). `play/lib/scoreSheet.ts` (pure, tested):
    series best of 1/3/5, rounds × categories per player (presets: matched play = primary 50 / secondary 40 / painted army
    10 once, Colosseum, points per round; every cap editable), winner per game when marked over, series winner, VP totals.
    Pages `/play/score` (list + new) and `/play/score/:id` (autosave; not signed in = on the device, "save to my account"),
    sub-nav "Score sheets"; the quick game page has a "Score sheets of this game" section. `/play/colosseum`: 11th edition
    rules (Play On Tabletop official page, Sept 2026, checked 2026-12-03) in our words, en + fr (`play/data/colosseum.ts`),
    source link, schematic SVG plan with layers (terrain, objectives, deployment 8", territories), twists, FAQ, a BO3/BO5
    sheet. List builder: battle size "King of the Colosseum · 600" (`meta.size = 'colosseum'`, no DB change) adds its checks
    (`play/lib/colosseum.ts`: one detachment, a CHARACTER, 2 INFANTRY, one copy / two for BATTLELINE and DEDICATED
    TRANSPORT, no EPIC HERO, T ≤ 9 and one T9 datasheet). Checked headless at 1280 / 390 px. Private agent: curl allowed
    900 s and 4 attempts (the Space Marines datasheets page is ~6 MB).
75. **Owner decisions for the "40k game" work (2026-12-03, asked in the terminal)**: (1) no Mission Deck owned → a free
    **mission deck editor** for every player (Chapter Approved card types: deployment, force disposition, primary with
    disposition-vs-disposition crossings, attacker / defender secondaries, twist; plus free card types; drawing in the
    app: draw pile, discard, 2 secondaries per command phase); decks private by default, shareable / public by choice.
    For the owner only: the private agent copies the official 11th edition deck from GDMissions into git-ignored
    `/private/` and it is imported to the owner's account (like Votann / Space Marines). (2) In-game tracking: each player
    on their own phone, synced through the account; drawn cards visible to both, only the force disposition pick is
    hidden until the simultaneous reveal. (3) Modes: Strike Force 2000, Incursion 1000, King of the Colosseum, narrative /
    Crusade. (4) PLAY menu regrouped in 4: Play (new game, in progress, score sheets, Colosseum) · Army (lists,
    miniatures, cards) · Community (tournaments, leagues, campaigns, companies, swap) · Resources (rules, missions,
    tables). (5) Space Marines: keep every datasheet and detachment (no chapter filter). Order: menu → decks → game page,
    a commit / push after each step. Questions to the owner always go through the terminal question dialog.
76. **Mission decks and live 40k games (2026-12-03, steps 2 and 3 of entry 75)**, **migration
    `20261203000038_mission_decks_live_games.sql`** (tests `supabase/tests/rls_mission_decks_live.sql`):
    `mission_decks` (owner, public flag, JSON deck ≤ 500 kB, 50 per player; read by the owner or by everyone when public);
    `play_sessions` (host, guest joining with a 6-character code through `join_play_session`, shared JSON state written by
    both, 20 hosted at once), `play_session_sides` (each player writes only their own side), `play_session_picks` (secret
    force disposition, read only by its player; `reveal_play_picks` writes both into the shared state once both picked;
    `play_picks_count` tells whether the other has picked); realtime on sessions and sides.
    App: `play/lib/missionDeck.ts` (pure, tested: card kinds disposition / primary (yours vs theirs) / secondary (attacker,
    defender or both, fixed) / deployment / twist / custom, matrix, problems, seeded shuffle, draw up to 2, score, discard),
    `play/lib/liveGame.ts` (pure, tested: modes Strike Force 2000 / Incursion 1000 / Colosseum 600 / narrative, phases,
    next / previous phase, turns and rounds, primaries from the revealed dispositions, capped totals, game → score sheet),
    `play/lib/missionsApi.ts`. Pages `/play/missions` (+ `/:id` editor with tabs per kind, matrix, public toggle, import /
    export of a deck file, copy a public deck) and `/play/live` (+ `/:id`: code to share, setup, secret dispositions,
    deployment / twist picked or random, round / phase bar, CP, VP per round, secondary hand visible to both, stratagems
    of my list for the current phase, rounds table, "end and save the score sheet"). Menu: Play › 40k game, Resources ›
    Mission decks. Private agent `private/agent/missions.mjs` copies the 11th edition cards of GDMissions into
    `private/missions/missions-11th.json` (5 dispositions, full 5 × 5 matrix of 25 primaries, 18 secondaries: GDMissions
    only publishes the defender ones so far, kept for both sides; 3 fixed); imported by the owner with "Import a deck
    file". Headless: pages render at 1280 / 390 px without errors (signed-out); the signed-in flows need migration 38 on
    the live database.
77. **Detachments and enhancements per datasheet; wargear abilities (2026-12-03, owner: "improve how enhancements and
    detachments affect some cards"; "the Storm Shield effect is missing on Space Wolves units")**, no migration.
    Private agent: (1) bug fixed — the regex dropping the wargear icon also dropped the wargear ability text (Storm
    Shield, Relic Shield, crests…: 31 Space Marines and 11 Votann datasheets regained abilities); (2) each datasheet's
    "Detachment ability / Enhancements / Stratagems" blocks are read and kept on the detachment items as `units` (the
    datasheets it applies to) or `notUnits` (the shorter list), only when not every datasheet: 267 items for Space
    Marines (rules 357 kB, DB cap 600 kB), 77 for Votann. App: `RuleItem.units / notUnits` (kept by `cleanRules`),
    `appliesTo()`; `takeProblem` (enhancements), `stratagemsFor` use the lists first, keywords otherwise;
    `detachmentRulesFor()`; list cards get a section "Enhancement and detachment rules" (the unit's enhancement with
    its full text + the played detachment rules that apply to it). Tests `tests/paint/applies.test.ts`. The owner
    re-imports both army files to get the fixes. Estimate of a full Wahapedia 11th edition copy: ~2.3 kB per
    datasheet + 0.15–0.35 MB of rules per faction → about 8–10 MB of JSON for ~25 factions (~1,500 datasheets), raw
    HTML cache 60–100 MB; one account holds 1,000 units at most.
78. **Simpler site architecture — owner decisions (2026-12-03, asked in the terminal)**: organise by objects: Home ·
    My army · Paint · Play · Community + one "Create" button. One page per army (units / cards, lists, imported rules,
    painting progress) replacing Pile + Miniatures + Decks. One "Game" type with a mode (public meet-up, live game,
    BO3 / BO5 score sheet, Colosseum); "My games" lists them all; Play = My games · Events (tournaments, leagues,
    campaigns) · Tools (rules, missions, tables, dice, cards lab). Phone: hamburger menu. Home when signed in: game in
    progress / next game, notifications and messages. Stats, level, player card, year review → account menu. Old URLs
    keep working (redirects). Process: a clickable mock-up first (desktop + phone) for approval, then the migration.
79. **New home and navigation in production (2026-12-03, owner: "keep the creative coding on the home page, make it
    lead players to the other tabs"; "make the changes directly on the site in prod")**, no migration. Home: the
    risograph tabletop (`core/visual/risoTable.ts`) is the site's map — 4 numbered objectives (My army, Paint, Play,
    Community), each with its own printed terrain (bases of my army, paint splashes, a battle crater, a circle of
    players); terrain keeps clear of them; the tape snaps to the objective under the pointer, a click moves the
    selected unit there and opens the page; links beside the title light the same objective and name it in the HUD
    (keyboard, screen readers, phones); on phones the objectives sit in a band kept free under the text.
    `startRisoTable` now returns `{ stop, highlight, go }`. Navigation (`core/layout/Shell.tsx`): areas by route
    name — My army (armies, lists, miniatures, cards) · Paint (projects, sessions, shelf, challenges, beginner) · Play
    in 3 groups (games: live, quick, mine, score sheets, Colosseum · events: tournaments, leagues, campaigns · tools:
    rules, mission decks, tables, dice) · Community (stores, companies, public lists, swap, mentors); a "Create" menu;
    under 48rem a ☰ drawer (areas unfold to their pages), the group row hidden, the item row scrolls, the header on
    one line (logo mark only under 30rem). Old URLs unchanged. Still to do from entry 78: one page per army merging
    pile + miniatures + lists, one "Game" type, home dashboard when signed in, stats / level in the account menu.
80. **Live game invitation by link + QR code; migration 38 re-runnable (2026-12-03)**: the owner could only give the
    6-character code. The live game page now shows "Invite your opponent" while no one has joined: the code, the link
    `/play/live/join/<code>` (copy, share sheet with LINE / WhatsApp / X / e-mail) and its QR code to scan across the
    table; the link page (`LiveGameJoin`, route `play.liveJoin`) signs the opponent in if needed (return path kept),
    joins and opens the game. Migration 38: running it again failed with "relation play_sessions is already member of
    publication supabase_realtime" (the first run had worked); each table is now added to the publication only when
    missing. Checked locally: the file runs twice in a row and ends with both tables published.
81. **Improvement batch on the local branch `local/ameliorations` (2026-12-03, owner: "do it all on a localhost version";
    not pushed, not in production)**, no migration. (1) Pages load on demand (`React.lazy` in `App.tsx`): main
    bundle 1.8 MB → 345 kB. (2) Live game: fixed secondaries (2 chosen, never drawn), +1 CP per command phase
    (table option, each player applies it to their own side once per turn), discarding a secondary for 1 CP (table
    option, once per turn), undo of my last change, chess clock following the turn, objectives held (4–6, tap
    cycles nobody / host / guest), units of my list with wounds lost / destroyed (opponent sees theirs), offline:
    last copy kept on the device, changes queued and sent when the network is back (`missionsApi` pending /
    `flushPending`). (3) Mission decks: search, move up / down, duplicate, add many cards from pasted text, add the
    cards of another deck (`mergeDecks`, primaries keep dispositions of the same name), share by link + QR (public
    decks), print as 63 × 88 mm cards, a ready "King of the Colosseum" deck (our twists + deployment). (4)
    Architecture: army page tabs Units · Army cards · Lists · Rules (read, edit, import); `/play/start` chooses the
    game mode; My games also lists live games and score sheets; "Create" starts with "Game (choose the mode)"; an
    account menu (account, public profile, level, player card, year, stats, sign out); a signed-in home dashboard
    (game in progress, next game, notifications / messages). (5) Translations of the recent pages in es, de, it, pt,
    ja, zh, ko. Tests: 199 pass; headless smoke test of 20 pages (desktop) and 5 (phone) without errors.
82. **Dev-only test data (2026-12-03, owner: "put Votann elements in the local version")**: a pink "DEV" button
    (bottom left), only under `vite` (`import.meta.env.DEV`, absent from the production build). It reads the owner's
    private files served by the dev server from `/private/` (git-ignored): Votann army (22 units, full cards, rules,
    varied painting stages, drawn pictures instead of photos — `src/dev/drawMini.ts`), a 2000 pts list, sessions,
    goals; Space Marines; a card template; the 11th mission deck (on the account, signed in). Once loaded, the pile
    of that browser is a sandbox (`src/dev/sandbox.ts`): `usePileSync`, the sync banner and "save now" do nothing,
    so test armies never reach the account.
83. **Reorganisation of the site (2026-12-03, owner decisions; local branch, migration 39)**. Menus: **My minies**
    (My lists · My miniatures · Template Builder) · **Paint** (Pile of shame · To Do list · My Gallery · sessions,
    shelf, challenges, beginner) · **Play** (Quick play · Competitive · Leagues · Campaigns · My games; tools: rules,
    mission decks, tables, dice) · **Community** (Companies first · Community lists · stores · mentors; swap board
    out of the menu, its page kept). "40k game", score sheets and King of the Colosseum are no longer sections:
    - every game is created with one form (`GameNew`): match settings (`games.match`: mode classic / Colosseum /
      custom, best of 1/3/5, scoring preset), public by default (private = not listed, link only), Quick play or
      Competitive (level `competitive`); the game page makes its score sheet from those settings and starts / joins
      the live game (`game_private.live_session/live_code`, readable by the table only);
    - Competitive = the same list for competitive games + an Events tab (tournaments); free sign-up
      (`profiles.plays_competitive`, owner choice "inscription libre"), enforced by triggers on games / game_players
      (players only; seeds run without a user);
    - leagues: territory map (6–40, planet / system) chosen at creation; public by default, private ones hidden by
      RLS (`league_is_visible`) and joined by invite link (`league_invites`, `/play/leagues/join/<code>`);
    - campaigns: tabs mine / public (spectators) / new; public + open (`campaigns.is_open`, `join_open_campaign`
      without code); technical facts (status, visibility, turn, players, camps, places, battles, victory, dates);
    - mentors: country + city on the mentor profile, list filtered by country, city and words (accents ignored,
      one typing mistake allowed — `playPure.ts`).
    Paint: Pile of shame = gauges + "left to paint / showcase"; To Do list (`planner.ts`, `plannerStore.ts`,
    device) = calendar goals tied to pile units (validating moves the unit to the goal's stage), colour schemes
    (former projects) below and linkable to a goal; My Gallery = painted units as cards, one row per army, armies and
    cards in the player's order (buttons or drag). My miniatures = inventory: per army a horizontal row of thumbnails
    with models, role, cost, composition, equipment (weapon tables), profile (`inventory.ts`). Template Builder
    (`template.ts`, `TemplateCard.tsx`, `TemplateBuilder.tsx`, replaces the cards lab): blocks in blocks (box, row,
    column, grid, text, unit field, spreadsheet, stat symbol, photo, line, space), tones or any colour, starter
    templates (character, melee, shooting, special rules, blank), copy to make another, 10 per account
    (`card_templates`, trigger) or on the device when signed out; applied to units (device), their card in My
    miniatures follows it. Migration 39 is additive only; owner chose to apply it right away. Tests: 210 node, SQL
    suite green; headless check of 15 pages without errors or horizontal scroll.
84. **Templates in "Add a block", local test games (2026-12-03)**. The unit card editor's "Add a block" no longer
    offers the module catalogue (whole sheets, characteristics…, owner: "far too complex"): its first tab is the
    player's own templates (preview with the unit's data); picking one adds the empty blocks its fields need
    (`templateBlocks` in `template.ts`) and, for a saved unit, uses the template for its card; then empty blocks and
    blocks of other cards. Templates fall back to the device when the account table is missing (migration 39 not
    applied yet: the owner's "public.card_templates not in the schema cache" error). DEV button → "Parties de test
    (local)": 9 games in different states (`src/dev/devGames.ts`: I host with a pending request, accepted with a live
    game ready, my request pending, open, competitive BO3, full, private custom BO5, finished, cancelled) with
    invented players; `games.ts`, `missionsApi.ts` and `scoreSheetsApi.ts` route test ids to localStorage (join,
    accept, leave, cancel, match, live game with an invented opponent who picks a disposition, score sheet), the game
    page hides report, chat, comments and decks for them. Every hook sits behind `import.meta.env.DEV` inline, so
    the production build holds none of it (checked in `dist/`).
85. **Game access and dates (2026-12-03, owner: "the opponent code must never show on public pages"; migration 40)**.
    Creating any game (Quick play or Competitive, every mode) asks: **public open** (listed, anyone signed in joins
    at once — `games.open_join`, auto-accepted in `request_join_game`) or **private with a code** (not listed; the
    code lives in `game_codes`, no policy, read only by the host through `game_join_code`; the opponent joins with
    `join_game_with_code`, from Quick play's "got a code?" box or the game page). Every game is dated: a fixed date
    (start + duration) or a period (`games.ends_at`, up to a year; joinable until its end; lists show "from … to").
    Codes are no longer shown in lists (Quick play's live games, the live games page): only the host's live game
    page and private game page show them. Without migration 40 the app still works (lists fall back to fixed dates;
    a private game is at least unlisted, with a notice).
