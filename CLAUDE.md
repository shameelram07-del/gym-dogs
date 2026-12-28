@AGENTS.md

# Gym Dogs

Fitness app. **Two people since 28 Dec 2026: Shameel (FullTimeKid, also the coach) and his sister (Fluffy).** Live at
**https://gym-dogs.com**, used daily on his iPhone 17 Pro — this is production,
not a sandbox. Public launch is still some way off, but breaking `main` breaks real users.

---

## Working with Shameel

- Professional IT engineer. Azure and infrastructure concepts land instantly; **JavaScript and
  React syntax are the gap** — explain those in plain English, no unexplained jargon.
- **One thing at a time.** Build a change, stop, let him test with `npm run dev`, then move on.
  Do not stack five features and hand him a wall of diffs.
- **Pushing:** originally he pushed himself; since Nov 2026 he has asked Claude to push and deploy tested changes. Still say what is going live.
- After a change, summarise what moved in one to three sentences.

---

## Stack — these are rules, not preferences

- **Next.js 16, App Router. JavaScript only — never introduce TypeScript.**
- React 19. Tailwind v4 is installed, but **pages are styled with inline style objects** reading
  CSS custom properties from `src/app/globals.css`. Follow that; don't convert pages to Tailwind.
- Static export (`output: 'export'`) → Azure Static Web Apps. No server components doing runtime
  work, no API routes in this repo, no `next start` in production.
- **No login (removed Nov 2026).** The first screen asks who is training (`src/lib/people.js`,
  `WhoPicker`), the phone remembers, and `src/lib/me.js` stands in for `useMsal()` with that
  person's id. Not security. Shameel (`COACH_ID`) uses `weekPlan.js` and `workoutPlans`; everyone
  else makes their own week (`src/lib/myPlan.js`, `MyPlanEditor`), stored as gym logs with planId
  `myplan` / `session`, because a session in `workoutPlans` reaches everyone. Use `planBase()` for
  "what is on today", `personKey()` for localStorage, `coachContext()` in AI prompts. MSAL packages are gone. To bring login
  back, restore an MSAL provider and point the `useMsal` imports back at `@azure/msal-react`.
  Consequence: the site and the API keys in its bundle are open to anyone with the URL.
- **Community was removed (Nov 2026).** `/community` redirects to Home. The backend
  `communityPosts` function still exists but nothing calls it.
- `src/lib/netguard.js` wraps `fetch`: an HTML reply from the API (a network filter such as
  NIFF's DNSFilter) becomes a 503 and shows a "this network is blocking" banner.
- Next.js 16 has breaking changes vs. older training data — see `AGENTS.md` and check
  `node_modules/next/dist/docs/` before reaching for a remembered API.

### Commands

```bash
npm run dev     # what Shameel tests with
npm run build   # THE GATE — must pass before he pushes
npm run lint
```

---

## There are TWO deploys. Do not confuse them.

**1. Frontend — this repo.**
Push to `main` → GitHub Actions → Azure Static Web App `gymdogs-app`. That's it.

**2. Backend API — NOT in this repo.**
The Azure Functions source lives on his machine at
`OneDrive - National Infrastructure\Documents\Claude\Projects\Gym dogs\gymdogs-api-v2`.
It deploys **manually**: build a zip (contents at the zip root, `host.json` on top), upload in
Azure Cloud Shell, then

```bash
az functionapp deployment source config-zip -g gym-dogs-playground -n gymdogs-api --src gymdogs-api-v2.zip
```

Verify afterwards — there should be **13** functions:
`aiCoach, clients, communityPosts, costReport, costTest, dayWrap, foodAI, foodLookup, gymLogs,
keepWarm, userProfiles, weighInReminder, workoutPlans`.

If a frontend change needs a new field saved on a profile, that field must be added to the
`FIELDS` allowlist in `userProfiles/index.js` **and the API redeployed**, or it silently vanishes.

---

## Azure

- Everything is on Shameel's **personal** subscription `4d1461e0-c9be-4081-ba13-31af4dd8be78`,
  resource group `gym-dogs-playground`. His NIFF work login **cannot see it** — `az` must be run
  under his personal account or you get `ResourceGroupNotFound`.
- Data is **Cosmos DB NoSQL** (`GymsDogs`: containers `Workouts`, `users`, `posts`, `plans`).
  **There is no SQL database.** Don't write SQL-server-shaped code.
- API base:
  `https://gymdogs-api-g9d0gve4angygdcj.newzealandnorth-01.azurewebsites.net/api`
- Budget ceiling is **NZ$30/month**. Actual Azure spend currently rounds to ~$0.
- Work network note: NIFF blocks `gym-dogs.com` as a "new domain" — test on the
  `*.azurestaticapps.net` URL from his work laptop.

---

## Traps — every one of these has already caused a real bug

1. **Dates must be LOCAL, never UTC.** `new Date().toISOString().split('T')[0]` returns the *UTC*
   date; NZ is UTC+12, so from midnight until noon it returns **yesterday**. This broke macro
   resets and the workout streak. Always use `src/lib/day.js` — `todayISO()`, `toLocalISO()`,
   `shiftISO()`, `onDayChange()`.
2. **Never cache the date at module scope** (`const TODAY = todayISO()` at the top of a file). A
   phone left open overnight keeps yesterday. Hold it in state and clear on rollover.
3. **Never put `capture="environment"` on an image input.** On iOS it opens the camera straight
   away and removes the Photo Library option, so an existing photo can't be used.
4. **Check `res.ok` before `await res.json()`.** Several screens don't, so any non-JSON error body
   surfaces as `SyntaxError: Unexpected end of JSON input` instead of something useful. Fix these
   when you're nearby — `dashboard/page.js` ~line 296 is a known one.
5. **No raw apostrophes in JSX text** — Turbopack build error. Reword or use `&rsquo;`.
6. **A function folder without `function.json` is skipped silently** by the Functions host. No
   error, no warning — the endpoint just 404s. Preflight every folder before zipping.
7. **Functions consumption plan hard-times-out at 5 minutes.** A slow model call doesn't error, it
   hangs. Client calls to `foodAI` abort at 45s (`AI_TIMEOUT_MS` in `src/lib/food.js`).
8. **A timer function that never fires → check `AzureWebJobsStorage` first.** Its absence killed
   `costReport`, `weighInReminder` and `keepWarm` for weeks while HTTP functions worked fine.
   `keepWarm`'s heartbeat (every 5 min) is the canary for the whole timer subsystem.
9. **New origin → add CORS on the Function App.** Adding the custom domain broke every API call
   until `az functionapp cors add` allowlisted it. Data was never lost; it looked like it was.
10. **Model parameters differ by generation.** gpt-4o-class takes `max_tokens`/`temperature`;
    gpt-5-class rejects both and wants `max_completion_tokens`. Reasoning models at default effort
    blow the 5-minute timeout.

---

## Design system

- **Dark is the default theme**; light via the toggle (`data-theme` on `<html>`, persisted to
  `localStorage` key `gd-theme`).
- Current look is **MIDNIGHT** (Dec 2026), a 60/30/10 palette: navy-black `#0B0F17` ground, warm
  ivory ink `#F2EDE4`, and ONE accent, champagne gold (`--ember` / `--grad`, `#D9B97E`). Use the
  accent for the single thing to tap or celebrate on a screen; everything else is ink. History:
  bright orange (EMBER) was rejected as not classy, then black + bronze (NOIR) as muddy. The old
  names (`--steel`, `--ice`, `--vio`) still exist but are neutrals now.
- **Nav (Dec 2026): 5 tabs, Today / Plan / Eat / Progress / You**, a floating liquid-glass bar.
  Train is not a tab (Start opens it). Coach's builder is reached from Plan. `src/lib/weekPlan.js`
  holds the 5-day plan; `src/lib/runs.js` stores morning runs as gym logs with `planId: 'run'`.
- Pages that show today's date render only after mount (`mounted` state): they are pre-built on
  a server with another date, and rendering dates there causes React hydration error #418.
- **Selected states are solid** (`chip(on)` in `src/lib/ui.js`: ink background, `--on-accent`
  text). A tint read as unselected on his phone.
- **Use the CSS variables from `globals.css`.** Never hardcode a hex in a component.
- Type: `.gd-mega` (Barlow Condensed italic 900, the big word on Home: PUSH / outlined DAY.),
  `.gd-title` (same face, screen titles: EAT., PROGRESS., COACH.), `.gd-disp` (Space Grotesk).
  Fonts ship in `src/app/fonts` via `next/font/local`: fetching Google Fonts at build failed the
  Azure deploy at random. **No text under 11px**, and tap targets 44px where possible.
- Home's session name lands with a "thud" (`.gd-thud`). An image-of-the-day behind it exists
  but is off (`HERO_IMAGES_ON` in `dashboard/page.js`): Shameel said no picture yet.
- App is capped to a **centred 480px column** (`.app-shell`, pinned to screen width, pads for the
  notch via `viewport-fit=cover`). `BottomNav` is shared by every screen except workout.
- **Performance:** no infinite full-screen animations. A drifting blurred background caused
  app-wide scroll jank on phones; animations are now frozen or capped and respect
  `prefers-reduced-motion`. Don't reintroduce one.
- `computeLevel()` exists in **both** `dashboard/page.js` and `profile/page.js` — if you change the
  XP maths, change both.

---

## Where things live

```
src/app/          dashboard, workout, progress, profile, coach,
                  nutrition, history, exercise, onboarding
src/components/   BottomNav, AddFoodSheet, BarcodeScanner, TargetsSetup,
                  EditItemSheet, EmailCapture, MsalProvider, ThemeToggle, ...
src/lib/          day.js (dates), nutrition.js (adaptive TDEE), food.js,
                  exercises.js (catalogue), authConfig.js, quotes.js
```

`src/lib/nutrition.js` is **pure** — no React, no fetch — and takes the clock as an argument so it
*can* be tested. **There is no test runner in this repo** (no jest, no vitest, no test script, no
test files) — earlier notes claiming it "is unit-tested" meant ad-hoc scratch scripts, not a
committed suite. Keep new logic pure and clock-injected anyway; it
holds the MacroFactor-style adaptive expenditure maths (EWMA weight trend, blended targets,
calorie floors and safety rails). Don't inline nutrition maths into a page.

---

## How work arrives here

Briefs are written in Cowork and land in `docs/briefs/*.md`. Shameel will say
*"implement docs/briefs/<name>.md"*. Read the whole brief first, ask about anything ambiguous
before writing code, and when the work is done append what shipped to `docs/status.md` so Cowork
can pick the thread back up. See `docs/briefs/_TEMPLATE.md`.

---

## Before you call anything done

- `npm run build` passes.
- Dates go through `src/lib/day.js`.
- No hardcoded colours; tokens only.
- `res.ok` checked on any fetch you touched.
- If it needs a new profile field or an API change, **say so explicitly** — that's a separate
  manual deploy Shameel has to run, and forgetting it is how features look broken in production.
- Tell Shameel what to test, and let him push.

---

## Handover v7 additions (Nov 2026)

Full context: `docs/HANDOVER.md` — read it first. Backend notes: `docs/backend-CLAUDE.md`
(backend has no GitHub remote yet).

- **Before starting work:** run `git status`, show Shameel what's uncommitted, and check the open
  items in `docs/HANDOVER.md` §6 and the newest entry in `docs/status.md`.
- **Pushing:** Shameel has said Claude may push to `main` and deploy once a change is built and
  tested (Nov 2026). Still say what is going live.
- Short answers, one step at a time, plain English, exact commands. Ask before committing.
- **Show a mockup before big UI changes** — he approves pixels.
- If the UI looks stale: stop dev, `Remove-Item -Recurse -Force .next` (PowerShell), restart.
- `userProfiles` GET returns an **array** → `.find(p => p.userId === uid)`, never `[0]`.
- Keep the `looksLikeGuid()` guards on display names (Entra names can be GUIDs).
- Report errors via `src/lib/monitoring.js`; never an empty `catch`.
- New routes need a rewrite in `staticwebapp.config.json`.
- **Never commit secrets.** `migrate.js` used to hold a Cosmos key (see handover open item #3).
