# MediDispatch: where we are and what comes next

A handover note for picking the work up on another computer or account. Read this first, then CLAUDE.md (the detailed
project notes), PLAN.md (the plan) and BACKLOG.md (known gaps). Written 25 Nov 2026, updated 6 Dec 2026 for the
move to a new laptop and a new Claude account.

## 0. Moving to the new laptop and account: do these in order

**On the old laptop, before you switch:**

1. Check everything is pushed: `git status` says clean and `git log origin/master -1` shows the same commit as
   `git log -1`. (On 6 Dec both were `64edfaf updates to the ui`, branch `master`, remote
   https://github.com/anujpi/medidispatch.git.)
2. Copy `data/bangalore.graph` (15.7 MB, git-ignored) to a USB stick or cloud drive. `data/bangalore-roads.json` too
   if you want to rebuild the graph later without downloading the roads again.
3. Write down the two IntelliJ run configurations' environment variables (section 2 below has them).
4. **The design canvas** (https://claude.ai/artifact/FxQjTGFuKtCvhZJAjzsbAZ) belongs to the OLD Claude account and is
   private. In claude.ai, open it, Share, and share it with the new account's email (or make it link-visible).
   Otherwise the new account cannot open it, and Claude cannot add new screens to it; it would have to start a new
   canvas.
5. Optional: if the 21st.dev account changes too, nothing to move; just `21st login` again on the new laptop.

**On the new laptop:**

6. Follow section 2 (install, clone, copy the graph in, database, build, run configs, web app).
7. Install the Claude Code plugins again: 21st (and `npm install -g @21st-dev/cli`, `21st login`), frontend-design,
   design. You install plugins yourself.
8. Start Claude Code in the project folder. First message: "Read NEXT-STEPS.md section 0 and 1, then CLAUDE.md. Follow
   the rules in section 1." Claude's memory from the old account does not move; section 1 is that memory.
9. Check it works: run the service and the simulator, `npm run dev` in `web`, sign in as the operator
   (98450 12345, code 246810 if you set the demo code), and see the control room fill up.
10. Then continue with **section 4a** below, step by step.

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
- **"update docs"** means updating CLAUDE.md, README.md, PLAN.md, BACKLOG.md and this file (NEXT-STEPS.md).
  Claude then gives a one-line commit message and lists the untracked files.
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
- **Design first (Dec 5).** Before building any new front-end screen, Claude shows it in Claude design (a canvas of
  phone screens) and waits for my ok.
- **It must not look like AI made it.** No gradient washes, no all-caps eyebrow labels, no emoji icons, no identical
  card grids. Smooth like a ride app (Uber, Rapido): maps that glide, sheets you pull.
- **"show" means no tools at all**, only the code in the chat.
- Claude never runs dev servers from the shell; it uses its browser pane (`preview_start "web"`, from
  `.claude/launch.json`). I sign in myself; Claude never types the login code.
- `MEDIDISPATCH_DEMO_CODE` is only for my laptop. It must never be set on a real server. `LogOtpSender` printing codes
  is for development only.
- Don't stop my Windows Postgres service (the project's database is Docker's, on port 5433).

## 2. Setting up the new laptop

1. Install JDK 21 (IntelliJ IDEA's bundled JDK works), Docker Desktop and Node.js (LTS).
2. Clone the repo. Then copy **`data/bangalore.graph`** (15.7 MB) from the old laptop into `data/`. It is
   git-ignored, so it does not come with the clone. Without it the service still runs, but uses straight lines
   instead of roads (it logs a warning). To rebuild it instead: download the roads again (the Overpass query is in
   CLAUDE.md, "Routing") and run `ImportBangalore` in `dispatch-routing`.
3. Database: `docker compose up -d db` in the project folder (Postgres with PostGIS and TimescaleDB on port **5433**).
   To start a fresh city: `docker compose down -v`, then `docker compose up -d db`. The database restarts by itself
   whenever Docker Desktop starts (turn on "Start Docker Desktop when you sign in").
4. Build and test: `mvn install` (the first run downloads the dependencies; after that `mvn -o install` works
   offline). The database tests need Docker running.
5. Run the service: `DispatchServiceApplication` in `dispatch-service` (port 8080).
6. Run the city: `HttpSimulatorMain` in `dispatch-sim`. Type a number to set the speed, `p` to pause, `r` to resume,
   `s` for the status and `q` to quit.
7. Web app: `cd web`, `npm install`, `npm run dev`, then open http://localhost:5173. `npm test` runs the web tests.

Useful pages with the city running: `/control` (dispatcher), `/control/patients/p001` (a patient file),
`/hospital/blr-h-jayanagar`, `/crew/als-1`, `/patient/p001`. The simulator's demo map is back at
http://localhost:8080/map.html (it asks for a sign-in first: the operator's number and the code).

**Login (since SEC1a):** set the same environment variables on BOTH the service and `HttpSimulatorMain` (IntelliJ:
Run, Edit Configurations, Environment variables): `MEDIDISPATCH_DEMO_CODE=246810;MEDIDISPATCH_OPERATOR=+91 98450 12345`. Any 6 digits work as long
as both match. Put them on BOTH run configurations and right-click each, Save Configuration (IntelliJ drops
temporary ones). Hospitals sign in with their phone (Jayanagar: 80 4100 1002), crews with the driver's phone. The web app opens on its sign-in page: number 98450 12345, then the demo code (without the demo code
set on the service, the real code is printed in the service's console by `LogOtpSender`). Simulated patients sign
in with +91 70000 00001 (p001), 00002 and so on. Any other number makes a new account: the code is in the
IntelliJ Run console ("Login code for the phone ending ..."), then About you, band, emergency contact.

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
- **SEC2b (Dec 5):** patients sign in with their own phone and see only themselves (their help status, ETA,
  vitals and record); wearables send readings with their own device key; map.html restored for the simulator.
- **Member app A1, sign-up (Dec 5):** anyone can make an account with their phone (codes limited to 3 an hour per
  number, 10 per address); About you (with the home location from GPS), Your band (tested bands only, a demo band
  for now) and Your people (emergency contact). Design approved in Claude design first.
- **Member app step 1 (Dec 5):** Home (how you are, the vitals tiles, no-band cards) and Settings, in a member shell
  with a floating bottom bar you can drag across. `npm run dev:phone` serves the web app over HTTPS on the Wi-Fi so
  a phone can use it (GPS needs HTTPS).
- **Member app step 2 (Dec 5):** hold for help, a 10-second countdown, then help goes to where the phone is (band
  HIGH; a calm reading never stands it down). Help is coming looks like a ride app: a live map with the ambulance
  gliding and turning, a sheet you pull to three heights, the driver to call, cancel until the crew arrives, and
  after pickup the hospital as the destination with you riding along. Migration V9.
- **Member app step 3 (Dec 6):** add a reading from a meter (blood sugar with when it was taken, blood pressure,
  pulse, oxygen, temperature) with a photo of the meter as proof, and "How did you sleep?" for people without a
  band. The app says at once what a number means; a dangerous one offers the help button but never sends help by
  itself. The Vitals tab lists everything by day with a 7-day chart. Migration V10.
- **Member app step 4 (Dec 6):** My people: invite someone by phone number, choose per person whether they see your
  location, medical record and insurance (vitals and calls for help are always shared), a map and list of your
  people sorted by who needs attention, a person screen, and a red alert on Home when one of them asks for help.
  On a laptop: a macOS-style dock (member app and control room) and a three-column Home with your contact, what the
  crew will see, the week's sugar and sleep, your people's map and today's events. Migration V11.
- **Member app step 5 (Dec 6):** the case chat: one thread per call for help for the patient, their people, the crew
  on the way and the control room, with the app's own lines ("ALS-3 has arrived"), quick replies and "I feel worse"
  in red for the control room. A landing page at / for anyone not signed in (a live paper map of Bengaluru and the
  app on a phone), five colour themes (Sunrise, Mint, Lilac, Navy, Charcoal) and one colour per vital. Migration V12.
- **Dec 7-12:** hover cards with each unit's crew, vehicle and connecting line (V13); design fixes from a critique
  (groups H and I); children's hospitals take only children and under-16s are not scored with NEWS2 (V14); the
  simulator carries on with the city already in the database (fixed seed, no more wiping); the hospital handover:
  the crew writes an SBAR handover, the receiving hospital reads it on the arrival card and presses "Patient
  received" to close the case and free the crew (V15), and the simulator's crews write one too.
- Tests: 1,257 Java and 184 web, all passing (Dec 12).

## 4. What comes next, in order

**Dec 12, submission about Dec 13:** feature work is finished. Left: commit, a clean demo run (`docker compose down
-v`, then `docker compose up -d --build`, which registers the city on the fixed seed),
and hand in. No demo video (decided Dec 12). Designed but not built, in README "Designed, next": beds and teams,
the crew PWA, "no contact", events through an outbox. Docker Compose for the whole stack is built (Dec 12):
`docker compose up -d --build`, then http://localhost:8000. After the submission, the
open items in BACKLOG.md, starting with the critique leftovers. The steps below are the history of how we got here.

### 4a. The first sessions on the new laptop, step by step

1. **Finish the browser check (small).** Start the service, the simulator and the web app. Tell Claude "browser
   check: crew page and control room". Sign in as the operator yourself, then Claude looks at `/control`, a case
   card, `/crew/als-1` and the case chat from the crew's and control room's side, and fixes what is off. Also check
   the laptop dock by hand: hover (tiles grow, the name shows above) and click (a small bounce).
   Then "update docs" and commit.
2. **Canvas catch-up (small, needs section 0 step 4).** Ask Claude to update boards D1 and D2 on the canvas to the
   new macOS-style dock, so the design matches the app.
3. **Step 2b-3, the medical record on the screens (F).** See "Step 2" below: the allergy box at the top of the
   patient file, the NEWS2 score with its factors, conditions, medicines and reports; the allergy and score on the
   crew phone and the hospital card. Design first on the canvas, then build. "update docs", commit.
4. **Step 4, the hospital's tools (L).** See "Step 4" below. Learn-deep: what and why, spec, LLD, then stop.
5. After that, the small member-app extras in Step 3b's "Later" lines (unread counts in the control room first).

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
- **SEC2b: done** (patient sign-in, device keys for the wearables).
- **Lost phone / new number:** see BACKLOG.

### Step 3b: the member app (approved Dec 5, design: https://claude.ai/artifact/FxQjTGFuKtCvhZJAjzsbAZ)

One account type for everyone; family sign up the same way.
- **A1 sign-up: done.**
- **Step 1, Home and Settings: done.**
- **Step 2, hold for help + Help is coming: done** (the emergency contact is a Call button; telling the circle comes
  with My people).
- **Step 3, typed readings, sleep and the Vitals tab: done.** Later: read the number from the meter photo, open
  the photo from the list, goals (from the person, from us by condition, later their doctor).
- **Step 4, A2 my people: done**, plus the desktop dock and the laptop Home. Later: send the invite by SMS, live
  location, medicine reminders on Home, your own insurance on Home.
- **Step 5, the case chat: done**, plus the landing page and the themes. Later: unread counts in the control room,
  a typing indicator (with server push).
- **Browser check (Dec 6): the member side works** (landing, themes, Help is coming, chat, laptop Home, Vitals,
  My people); four small fixes made. The laptop dock was redone macOS-style
  (colourful tiles, cursor magnification, bounce on click). **Next:** sign in as the operator and check the crew page and the control room.
- **Later:** Google sign-in (a learning session on OAuth first), real SMS (needs an SMS provider; India needs DLT
  registration, or Twilio's international route), real band pairing.

### Step 4: the hospital's tools

- The crew writes the handover in SBAR order (situation, background, assessment, recommendation), plus treatments
  given in the ambulance.
- Hospital beds and teams (emergency beds, resus bays, ICU, cath lab, stroke team).
- A "patient received" step that closes the case and frees the crew.
- Done Dec 12: the handover and "patient received". Beds and teams: designed, not built.

### After that

- The installable crew app (PWA): GPS, offline use, quick messages.
- Docker Compose for the whole stack; the weak-network test. (No demo video.)

## 5. Open issues to know about

- **An override was undone once** (BACKLOG, "Control room and overrides"): a dispatcher's "send another unit" was
  cancelled 3 seconds later and the engine re-sent its own choice. Seen once, not reproduced since.
- **A children's hospital was given an adult patient:** fixed Dec 10 (children-only hospitals). Before that, hospital choice had no adults/children
  rule yet. Fix before showing it to a real hospital.

## 6. The design canvas

The clickable design of every screen ("MediDispatch screens") was made as a claude.ai artifact on the **old
account**: https://claude.ai/artifact/NxEN5uV5sRWHTV5DZXCkpD. It is private, so the new account cannot open it.
Before switching, either share it with the new account from the page's Share menu, or rely on the copy in this repo.

The member app's design (Dec 5, 14 phone screens with 7b Vitals, 8b Add a person, and the laptop boards D1 member
Home and D2 control room with a dock, L1 landing page and C1 colour and themes, from Dec 6) is on the new account:
https://claude.ai/artifact/FxQjTGFuKtCvhZJAjzsbAZ ("MediDispatch member app flow").

The old canvas's source files are copied into `design/canvas/` (one `.dc.html` per screen plus `canvas.json`). They only render
inside the artifact's design editor, but they hold the exact layouts, colours, text and sample data, so the screens
can be rebuilt from them. The story in them: Asha Rao, 68, possible sepsis, NEWS2 13, taken by als-3 to Jayanagar
Heart and Stroke Centre.
