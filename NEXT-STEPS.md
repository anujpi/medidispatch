# MediDispatch: where we are and what comes next

A handover note for picking the work up on another computer or account. Read this first, then CLAUDE.md (the detailed
project notes), PLAN.md (the plan) and BACKLOG.md (known gaps). Written 25 Nov 2026.

## 1. How we work (tell Claude this on the new machine)

These rules were kept in Claude's memory on the old computer, which does not move with the repo. Paste this section
into the first message on the new machine, or keep it in CLAUDE.md.

- **Two speeds.** PLAN.md tags each item (L) or (F).
  - **(L) learn-deep:** Claude explains what we are doing and why, with a concrete example; then the spec (classes,
    methods, packages); then the design (LLD) and the decisions for me. Then it STOPS.
    When I say **"show"**, Claude shows the code in chat **without comments**, and uses no tools at all.
    When I say **"write it"**, Claude writes the files **with Javadoc and comments**, writes the tests, and runs them.
  - **(F) fast:** Claude says in one line what it is about to do and waits for my ok. Then it writes the files and
    the tests, runs them, and walks me through what it did.
- **I commit.** Claude never commits. When I ask, it gives me a one-line commit message.
- **"update docs"** means updating CLAUDE.md, README.md, PLAN.md and BACKLOG.md.
- **Java style:** explicit lambdas (no `::` method references) and plain loops. Proper Javadoc on every main class.
- Work in small pieces: one class or layer at a time. I create Maven modules myself.
- Don't pace the work by PLAN.md's week dates.
- Ask before downloading anything, before starting Docker or other apps, and never stop the Windows Postgres service.
- **Front end: 21st.dev first.** Whenever we work on the web app's screens, use the 21st plugin and 21st.dev as the
  go-to source: search the site for components and look at how they are built (`21st search "<need>" --context auto`,
  the `21st-ui-build`, `21st-ui-explore` and `21st-ui-review` skills), then fit what we take into the app (small
  changes to the app to make them fit are fine). The project's design context for 21st is in `web/.21st/design.json`
  (tokens, components, rules, decisions). Setup: the 21st plugin, `npm install -g @21st-dev/cli`, `21st login`.
  The free plan allows 2 component-code pulls a day and no 21st AI generation; searching is unlimited.
- **Look and feel: cute, pretty, life-saving.** From 21st.dev, pick what is cute and pretty and fits the theme of
  saving lives (warm, caring, hopeful, like the doodle street on the sign-in page). Add small animations that are not
  big but make it nicer to use: buttons that give a little when pressed, a check mark that draws itself, numbers that
  count up, a soft pulse on live things. Keep them short (150-300 ms) and switch them off when the device asks for
  reduced motion.
  Backend-only pieces do not touch the front end.

## 2. Setting up the new laptop

1. Install JDK 21 (IntelliJ IDEA's bundled JDK works), Docker Desktop and Node.js (LTS).
2. Clone the repo. Then copy **`data/bangalore.graph`** (15.7 MB) from the old laptop into `data/`. It is
   git-ignored, so it does not come with the clone. Without it the service still runs, but uses straight lines
   instead of roads (it logs a warning). To rebuild it instead: download the roads again (the Overpass query is in
   CLAUDE.md, "Routing") and run `ImportBangalore` in `dispatch-routing`.
3. Database: `docker compose up -d` in the project folder (Postgres with PostGIS and TimescaleDB on port **5433**).
   To start a fresh city: `docker compose down -v`, then `docker compose up -d`.
4. Build and test: `mvn install` (the first run downloads the dependencies; after that `mvn -o install` works
   offline). The database tests need Docker running.
5. Run the service: `DispatchServiceApplication` in `dispatch-service` (port 8080).
6. Run the city: `HttpSimulatorMain` in `dispatch-sim`. Type a number to set the speed, `p` to pause, `r` to resume,
   `s` for the status and `q` to quit.
7. Web app: `cd web`, `npm install`, `npm run dev`, then open http://localhost:5173. `npm test` runs the web tests.

Useful pages with the city running: `/control` (dispatcher), `/control/patients/p001` (a patient file),
`/hospital/blr-h-jayanagar`, `/crew/als-1`, `/patient/p001`. (The old debug map, map.html, was retired with login.)

**Login (since SEC1a):** set the same environment variables on BOTH the service and `HttpSimulatorMain` (IntelliJ:
Run, Edit Configurations, Environment variables): `MEDIDISPATCH_DEMO_CODE=246810;MEDIDISPATCH_OPERATOR=+91 98450 12345`. Any 6 digits work as long
as both match. Put them on BOTH run configurations and right-click each, Save Configuration (IntelliJ drops
temporary ones). Hospitals sign in with their phone (Jayanagar: 80 4100 1002), crews with the driver's phone. The web app opens on its sign-in page: number 98450 12345, then the demo code (without the demo code
set on the service, the real code is printed in the service's console by `LogOtpSender`).

## 3. Done so far

- **Engine (core):** vitals, NEWS2 scoring (with oxygen), cases, units, trips, dispatch with atomic claims,
  preemption, first responders, timeouts, transport to hospital, hospital choice.
- **Service:** REST API, live feed (server-sent events), Postgres + PostGIS + TimescaleDB.
- **Simulator:** a Bangalore city driving the service over HTTP.
- **Routing:** our own road graph, A*, a traffic model; dispatch by drive time; road routes and incidents.
- **Web app:**
  - A1: the skeleton and three colour themes.
  - A2: control room with map, alerts, case card and operator overrides (cancel, send a unit, out of service).
  - Screens Step 1: patient file with 6-hour vitals trends, hospital arrivals with a diversion switch, crew phone
    with working steps, patient phone. New endpoint `GET /api/patients/{id}/vitals?hours=6`.
  - From Annanya (second contributor): a new start page, the five-step "journey strip", and a patient-page fix that
    never promises help for a low-risk case.
- **2a, NEWS2 (Dec 3):** the real early-warning score replaces the placeholder; readings can say the patient is on
  oxygen; the simulator's patients now get worse breathing first, so every band (including MEDIUM) happens.
- **2b-1, the medical record (Dec 3):** blood group, allergies, conditions, medicines and reports per patient
  (`GET`/`PUT /api/patients/{id}/record`); NEWS2 SpO2 scale 2 for patients with a lowered oxygen target; a patient's
  current NEWS2 at `/api/patients/{id}/news2`.
- **2b-2 (Dec 3):** every simulated patient gets a record from five profiles; COPD patients live at SpO2 90 on
  scale 2.
- **SEC1a (Dec 3):** login with a phone code and a 12-hour signed token on the service and the simulator; every
  /api call needs it; map.html retired.
- **SEC1b (Dec 4):** the web sign-in page (phone, then the 6-digit code, with the doodle street beside it); every
  screen needs a sign-in, the token goes with every call and the live feed, a 401 goes back to sign-in, Sign out in
  the header.
- **SEC2a (Dec 4):** roles and scoping: the control room sees everything; a hospital its own arrivals and the
  patients brought to it (30 days); a crew its own unit and trip. Refusals are 403 with plain words; every hospital
  and crew look at patient data goes into an access log; "This screen isn't yours" page.
- Tests: about 1,140 Java and 87 web, all passing at the time of writing.

## 4. What comes next, in order

### Step 2: the medical record (2a NEWS2 and 2b-1 are done)

- **2b-2 (F):** the simulator gives each patient a record from five profiles (generally healthy; high blood pressure
  and diabetes; COPD with a lowered oxygen target and a normal SpO2 around 90; heart failure; asthma), about one in
  five with an allergy.
- **2b-3 (F):** the screens: the allergy box at the top of the patient file, the NEWS2 score with its factors, real
  conditions, medicines and reports; the allergy and score on the crew phone and the hospital card.
- **2c, hospitals by age: deferred** (user, Dec 3: finish the product first). It stays in BACKLOG ("Children's
  hospitals take adults").

### Step 3: login and roles (SEC, L)

Phone number, then a 6-digit code (printed in the log for now, SMS later), then a signed token (JWT) with a role.
Roles: operator, hospital, crew, device. A hospital sees only its own patients; a crew only its own unit.

Decided (Dec 3): no user table (operators from config, hospitals by their phone, crews by the driver's phone);
operators may run crew steps; map.html retired; 12-hour tokens with no refresh; no HTTPS yet.

- **SEC1a: done** (service and simulator).
- **SEC1b: done** (web sign-in page).
- **SEC2a: done** (roles and scoping: each person sees only their own; refusals in plain words; hospitals read a
  patient's file from us while they are coming in and for 30 days after; every look is logged).
- **SEC2b (L, next):** a patient sign-in (patients have no phone of their own yet: V7 + the simulator), device keys
  for the wearables' readings.
- **Lost phone / new number (after SEC2b):** see BACKLOG.

### Step 4: the hospital's tools

- The crew writes the handover in SBAR order (situation, background, assessment, recommendation), plus treatments
  given in the ambulance.
- Hospital beds and teams (emergency beds, resus bays, ICU, cath lab, stroke team).
- A "patient received" step that closes the case and frees the crew.

### After that

- The installable crew app (PWA): GPS, offline use, quick messages.
- Docker Compose for the whole stack; the weak-network test; the demo video.

## 5. Open issues to know about

- **An override was undone once** (BACKLOG, "Control room and overrides"): a dispatcher's "send another unit" was
  cancelled 3 seconds later and the engine re-sent its own choice. Seen once, not reproduced since.
- **A children's hospital was given an adult patient** (BACKLOG, "Screens"): hospital choice has no adults/children
  rule yet. Fix before showing it to a real hospital.

## 6. The design canvas

The clickable design of every screen ("MediDispatch screens") was made as a claude.ai artifact on the **old
account**: https://claude.ai/artifact/NxEN5uV5sRWHTV5DZXCkpD. It is private, so the new account cannot open it.
Before switching, either share it with the new account from the page's Share menu, or rely on the copy in this repo.

Its source files are copied into `design/canvas/` (one `.dc.html` per screen plus `canvas.json`). They only render
inside the artifact's design editor, but they hold the exact layouts, colours, text and sample data, so the screens
can be rebuilt from them. The story in them: Asha Rao, 68, possible sepsis, NEWS2 13, taken by als-3 to Jayanagar
Heart and Stroke Centre.
