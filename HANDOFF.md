# Handoff: web design fixes (critique groups H and I)

Read this first in a new chat, after CLAUDE.md. It holds what CLAUDE.md does not: the current design-fix plan, how we
work, and the rules for touching the live system. Delete it once everything here is done.

## How we work
- Step by step. Claude implements one group, then reports with a one-line commit message and any new (untracked)
  files, then waits for "go". **The user commits; Claude never commits.**
- "update docs" means update CLAUDE.md, README, PLAN, BACKLOG and NEXT-STEPS, then give a commit message and list the
  untracked files.
- Checks after every web change, from `web/`: `npx tsc -b`, `npx eslint src`, `npx vitest run`. The LoginPage test
  "texts a code…" is flaky under full-suite load and passes on a re-run.
- Java: see "Running tests" in CLAUDE.md. `dispatch-service` tests start Docker (Testcontainers): **ask before running
  them.** Core, sim and routing tests run without Docker.

## Design rules
- 21st.dev first when building UI.
- Member screens: cute, pretty, warm, a saving-lives feel. Staff screens: "calm and precise", but they share the
  warm look on purpose.
- Micro-animations of 150–300 ms, off under reduced motion. The bouncy easing and the pulsing landing pins stay
  (the user decided this).
- Banned: eyebrows or uppercase tracked labels, identical card grids, middle dots, "→" on buttons, a government look.

## Safety rules (keep verbatim)
- Don't launch apps (Docker) without asking.
- Don't stop the user's Windows Postgres service.
- Ask before downloads.
- Never commit.
- Personal data stays out of external requests.
- Plugin installs are done by the user.
- LogOtpSender is dev only; MEDIDISPATCH_DEMO_CODE is env-only and never set on a real server.
- Never run dev servers via Bash (the user's server is at http://localhost:5173).
- The user signs in themselves; Claude never types login codes.
- Never open `/patient/*/sos`.
- Never press data-changing buttons on the live system: crew steps, send unit, diversion Yes, chat send, quick
  replies, cancel help, acknowledge, out of service, sign out, theme swatches, saving readings.
- Restore the theme ("sunrise") and reset `resize_window` to the desktop preset after testing.

### Browser checks
- Use the built-in browser. Open your own new tab and close it afterwards.
- The tab with id "seed" holds the operator session; only read from it.
- To see staff pages:
  1. Copy `sessionStorage.getItem('medidispatch.session')` from the seed tab.
  2. In your tab, open `/login` and `sessionStorage.setItem(...)` it.
  3. Navigate to the page.
- The operator session can also open `/patient/p056` pages.
- To find live crew trips: run `fetch('/api/units/<id>/trip', {headers:{Authorization:'Bearer '+token}})` for
  als-1..als-4 and bls-1..bls-6. It returns 200 with `{status, role, hospitalId}`, or 204 when there is no trip.

## Impeccable critique
- The launcher is at `C:/Users/anujp/.claude/plugins/cache/impeccable/impeccable/4.13.1/skills/impeccable/scripts/impeccable`.
- Snapshots live in `.impeccable/critique/`. Scores so far: 28 → 28 → 28 out of 40. The latest snapshot,
  `2026-12-07T11-17-39Z__web-src.md`, has the full findings table.
- Method: two background sub-agents, A (design review using `reference/critique-rubric.md`) and B (detector plus
  browser overlay). Then write the report, persist it with `critique-storage write`, show the trend, and ask the
  questions last.

## Done (check `git status`: the user may not have committed all of these yet)
- **H1:** the Vitals tab leads with "From your band" (6 hours of band data). The crew "Arrived" is a slide. "Accept
  the call" has a 3-second Undo (the send is held back; there is no un-accept API). The queue pins cases needing a
  unit first, with a "Needs a unit" chip on ALERTED cases only.
- **I:**
  - The queue keeps its row order while the pointer or focus is on it; new cases wait behind a "N new cases, show
    them" line.
  - `/help` with no case: "You haven't asked for help", with the hold button and Call 108.
  - The Home status card uses a calm state tint instead of the gradient, and names a rough patch from the last
    6 hours.
  - The hold button stays on Home while a case is only being watched.
- **H2b (backend):**
  - `Facility.childrenOnly`, with migration `V14__children_only.sql` (it sets the flag on blr-h-malleshwaram).
    `DestinationChooser` never sends an adult to a children-only hospital.
  - `DispatchService.startTransport` adds PAEDIATRIC for under-16s; the crew screen pre-ticks it.
  - `Patient.isChild()`: under-16s aren't scored with NEWS2, and their readings never open or re-band a case. The
    NEWS2 endpoint returns `scored: false`; the web shows "No NEWS2" and no adult colours.
  - Service tests run (all pass) and the service restarted (Dec 10).
- **H3 (staff), checked in the browser Dec 12 at 1440 and 1100:** one NEWS2 sentence (`labels.NEWS2_BANDS`: "NEWS2 5 or 6 is High, 7 or
  more is Critical.") on the queue, the hospital board and the chip's hover text; the summary counts free ambulances
  apart from nurses and doctors; the Fleet line says how many free units are ambulances; the drawer's "nearest free
  ALS ambulance / ambulance / nurse" follows the band; control-room tables at 14px (headers 13px); from 1280px the
  drawer lies over the map's right edge (inside the sticky map column), with the queue still visible.
- **Simulator keeps its city** (fixed seed, carries on instead of needing a wipe) and **Step 4 handover** (SBAR by the
  crew, read by the receiving hospital, "Patient received" closes the case; simulated crews write one), Dec 10-12.
- Tests (Dec 12): 1,257 Java and 184 web, all passing. Docs updated Dec 12.

## Next
1. Submission first (about Dec 13): commit, a clean demo run, hand in. The items below are for after it.
2. **H4, crew and member:**
   - the crew map shouldn't trap scrolling (turn off scroll-wheel zoom, static or tap-to-expand);
   - the help link's words follow the trip ("See your crew" when arrived, "See the way to hospital" when
     transporting).
3. Then polish, and the open P2s and P3s in the latest snapshot. Main ones:
   - waiting is shown by pulse only (F7);
   - the drawer chat takes too much room (F9);
   - sparklines have no normal band (F10);
   - Heart vs Pulse naming (F11);
   - aria-live for status changes (F12);
   - the hospital board shows no reading time and has small type (F13, F16);
   - "Acknowledge all" clears critical alerts (F14);
   - the crew quick reply "They are stable" on critical patients (F17);
   - the countdown retry copy (F19).
4. **Moved to BACKLOG on Dec 12** (crew card address, a week of band data, PEWS, and the critique leftovers above):
   - the crew card needs the street address, flat, landmark and a call-patient button (backend);
   - a week-long band trend needs hourly summaries from the service (the API caps history at 72 hours);
   - a children's score (PEWS) in place of "no NEWS2 under 16".
