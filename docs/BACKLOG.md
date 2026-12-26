# Backlog

Known gaps in the engine (`dispatch-core`), to tackle later. None of them blocks the simulator or the Spring layer.
Ordered roughly by priority inside each group.

## Engine behaviour

- [x] **Upgrade the response when a case gets worse.** *Found by the simulator. Done: `ResponseUpgrader`.* A patient who
      deteriorates gradually first crosses into MEDIUM, so a nurse is sent; a minute later they are CRITICAL, but
      while a case is RESPONDING `CaseManager` only updates the band, so the nurse stays the only help and no
      ambulance is ever sent. When the band rises while RESPONDING, the engine should check the case's new
      `ResponsePlan`: if the current primary unit's type is not in the new plan's primary types, send a proper
      unit (keeping the nurse on as a first responder, or standing them down).
- [x] **Unit back in service.** *Done: `UnitTracker.onBackInService`, used by the live simulator after repairs.* A unit whose trip timed out or failed goes `OFFLINE` and never returns: there is no
      "back in service" call yet. Add `AssignmentManager`/`UnitTracker`-level `onBackInService(unitId)`
      (`OFFLINE -> AVAILABLE`). The simulator will show the fleet shrinking without it. *Small; do first.*
- [ ] **Head-of-line blocking in the dispatcher.** `dispatchNext()` only looks at the most urgent case. If that case
      cannot be served (for example a CRITICAL case and no ALS anywhere), less urgent cases behind it that *could* be
      served (a MEDIUM case and a free nurse) wait too. Fix: when the top case gets nothing, try the next ones in the
      queue before giving up for this round.
- [x] **ETA instead of straight-line distance.** Done in R4: a `TravelTime` port; dispatch ranks the nearest five by
      drive time, the first responder check and the hospital choice use it, and the pre-alert ETA is by road.
- [ ] **Still straight lines after R4.** The ring search itself (candidates by km), the support search radius (the
      primary's km) and the `Preemptor` still compare straight-line distance. Fine while the nearest five by km
      contain the fastest by road; revisit if a river or highway makes that false.
- [ ] **Re-route mid-leg.** A unit keeps the route it was given; a closure or jam added while it drives only affects
      legs planned afterwards. Re-plan the legs whose remaining route crosses a new incident (and tell the crew).
- [ ] **Store each trip's route.** The crew and the map ask `/api/route` separately (same answer in practice). When
      real crew apps exist, keep the route they follow on the trip and draw that.
- [ ] **Incidents are in memory and open.** Lost on restart; anyone who can reach the service can add one. Persist
      them and put them behind the operator role (security piece).
- [ ] **Queue aging.** Low-urgency cases can wait forever if worse ones keep arriving. Let waiting time slowly raise
      a case's priority.
- [ ] **Hysteresis in `CaseManager`.** A patient hovering at a band boundary can flip band on every reading
      (MEDIUM, HIGH, MEDIUM...). Require a margin or several readings before changing band. Fits with NEWS2 scoring.
- [ ] **Failure and cancel reasons.** `FAILED` does not say why (lost signal vs stalled vs reported breakdown), and
      `CANCELLED` does not say preempted vs stood down vs cancelled by a person. A small reason enum on the trip
      (and in `AssignmentStatusChanged`) would help the simulator's statistics and the dashboard.
- [ ] **First responders, more cases.** Support is only considered when the primary is sent (a responder freed a
      minute later is not sent). Support for HIGH cases and trained volunteers (`COMMUNITY_RESPONDER`) were deferred.
- [ ] **Role in `AssignmentStatusChanged`.** The event does not carry the trip's role; listeners must remember it
      from `UnitAssigned`.

## Scoring

- [ ] **Beyond NEWS2.** NEWS2 is in (`News2Scorer`, with SpO2 scale 2 from the medical record). Still to add:
      trend (getting worse fast), the patient's own baseline, and context from conditions. The history query trend
      needs exists (`VitalsRepository.historyFor`).
- [ ] **Report files.** Reports in the medical record are text (title, date, finding); attaching the PDF or image
      needs file storage.

## Reliability and concurrency (mostly solved by the Spring layer)

- [ ] **Non-atomic steps.** Recovery (end trip, then requeue) and preemption (cancel, then dispatch again) are two
      steps each. Real transactions come with Postgres; a unit hand-over inside one transaction fixes preemption.
- [ ] **Single dispatch loop.** Preemption assumes only one thread dispatches.
- [ ] **In-memory adapters are not thread-safe** (except the claimer). Fine for tests and the simulator.
- [ ] **`SafeEventPublisher`.** A decorator that logs and swallows publishing failures, so a broken event bus never
      breaks a dispatch. Designed but not added; the outbox pattern replaces it in Spring.
- [ ] **Reproducible ids.** Case and trip ids come from `UUID.randomUUID()`, so two simulator runs with the same seed
      can differ slightly when two cases tie in the queue. An id-generator port would make runs fully reproducible.

## Hospitals

- [ ] **Breakdown during transport.** A TRANSPORTING trip can only end as DONE: the trip monitor skips it and
      cancel/fail are refused. A real breakdown with the patient on board needs its own flow: send a second
      ambulance to where the broken one is (not the patient's home), move the patient over, then fail the first
      trip and take that unit offline.
- [ ] **A nurse asks for transport.** Only ambulances carry patients, so a nurse or doctor who finds the patient
      needs hospital care cannot start a transport. Add "request an ambulance" from the scene: requeue the case
      with an ambulance-only plan, with the nurse staying on as a first responder.

- [ ] **Hospital access control.** The hospital endpoints (diversion, adding units, fleet, inbound patients) will
      have no login at first, so any caller can act for any hospital. With roles (Spring Security, week 3), a
      hospital user may only touch its own facility, and only the operator may add facilities.
      Since B1 this also covers personal data: patient names, ages and emergency contacts
      (`GET /api/patients/{id}`), and drivers' phone numbers (in every unit view and the live feed). All synthetic
      today, but nothing stops anyone reading them until the security piece. Since 2b also the medical record
      (`GET`/`PUT /api/patients/{id}/record`) and `/news2`: health data, readable and WRITABLE by anyone until then.

## Simulator and dev map

- [ ] **Simulator controls on the map.** Speed, pause and resume are typed commands in the simulator's console
      (M1b); the user wanted buttons. The map only talks to the service, so the simulator would need a small HTTP
      control endpoint (for example `POST /sim/speed`, `/sim/pause`, `/sim/resume` on its own port) and the map a
      Speed / Pause / Resume bar that calls it (CORS, or proxy through the service). About 30 minutes.
- [ ] **Pausing the city does not pause the service.** The service runs in real time, so crews on a trip time out
      after about 30 s of pause. A service-side "simulation paused" switch would fix it; the real system never
      pauses, so only if pausing becomes important.

## Web app

- [ ] **Generated API types.** `web/src/api/types.ts` is written by hand and can drift from the Java records;
      generate it from an OpenAPI description of the service.
- [ ] **One live feed per tab.** Each screen using `useLiveSnapshot` opens its own EventSource; share one
      through a React context once several components on a page need it.
- [ ] **Cream theme: "High" is close to the accent.** The high-priority orange and the burnt-orange accent are
      similar; shift one if it confuses anyone.

## Screens (after Step 1)

- [x] **Children's hospitals take adults.** (Fixed Dec 10, H2b: Facility.childrenOnly, never chosen for an adult.) The engine sent a 77-year-old to Malleshwaram Children's Hospital:
      destination choice only checks the needed specialty. Give facilities an age range (or "children only") and
      skip it for adults, and vice versa.
- [ ] **The rest of the design canvas** ("MediDispatch screens"): medical record and reports, NEWS2 and usual
      readings, beds and teams, crew quick entry. (SBAR handover, treatments and "patient received" are built, Dec 12.)
- [ ] **Crew buttons vs the simulator.** Pressing a step on the crew phone for a simulated unit races the
      simulator driving that unit; harmless (steps are repeat-safe) but confusing in a demo. A per-unit "manual"
      switch in the simulator would hand a unit to a person.
- [ ] **Patient phone reads the whole live feed** to find its ambulance; after SEC it needs its own endpoint.

- [ ] **The crew card needs the address.** Street address, flat, landmark and a call-the-patient button on the
      crew screen (needs the address on the case, backend).
- [ ] **A week of band data.** A week-long band trend needs hourly summaries from the service (the API caps vitals
      history at 72 hours).
- [ ] **A children's score (PEWS)** in place of "no NEWS2 under 16".
- [ ] **Handover extras.** A handover has no history (saving replaces it); the hospital cannot answer it; it is not
      exported (HL7 FHIR later). The hospital is only told by polling every 10 s.
- [ ] **Design critique leftovers** (latest snapshot in .impeccable/critique/): waiting shown by pulse only (F7),
      the drawer chat takes too much room (F9), sparklines without a normal band (F10), Heart vs Pulse naming (F11),
      aria-live for status changes (F12), the hospital board shows no reading time and has small type (F13, F16),
      "Acknowledge all" clears critical alerts (F14), the crew quick reply "They are stable" on critical patients
      (F17), the countdown retry copy (F19); H4: the crew map traps scrolling, the help link's words should follow
      the trip.
- [ ] **Simulator device keys pile up.** Every run pairs every patient again and old keys stay valid; revoke the
      old ones on set-up.

## Control room and overrides

- [ ] **Investigate: an override undone 3 seconds later (seen once, Nov 25).** On the live city a dispatcher's
      "send nurse-4" to a MEDIUM case (19:10:53 IST, 200 OK) was cancelled at 19:10:56 and the engine sent nurse-5
      (the unit it had just replaced) to the same case again. The case's first unit, nurse-1, had failed shortly
      before (a simulator-injected breakdown), and nurse-5 was the engine's re-dispatch. No other case got a unit
      that minute, and the only code that cancels a trip and requeues on its own is the preemptor, which would mean
      the case was still in the queue while RESPONDING. Two later overrides (one watched in the database every
      0.5 s for 30 s) held. Next step: reproduce with the service log open (look for "Override:" lines and anything
      between them and the cancel), or a core test: a case whose primary failed, re-dispatched, then overridden,
      then several dispatch rounds.
- [ ] **A quiet period after a cancel.** A cancelled case whose patient's readings stay bad reopens on the next
      reading (honest, but noisy for a known false alarm). A per-patient "ignore for N minutes" set by the
      dispatcher would stop it.
- [ ] **Take a busy unit from another case.** The dispatcher can only send a free unit; taking one from a less
      urgent case (manual preemption) needs the victim case requeued, like the engine's own preemption.
- [ ] **Eligible units from the server.** The "send another unit" list shows every free unit by straight-line
      distance; the service refuses the wrong type. A `GET /api/cases/{id}/candidates` ranked by drive time would
      list only the units that can serve the case.
- [ ] **Audit trail.** Overrides are an event and a log line; who did it, and a stored record, come with the
      login (SEC).
- [ ] **Control room map: incidents and a legend.** The simulator's demo map (map.html, restored Dec 5) shows road
      incidents and a legend; the control room's map has neither yet.
- [ ] **Alert sound, vitals in the case card, "unit not answering" alerts.**

## Hover cards and connecting lines (after Dec 6)

- [ ] **Connect the lines to a real telephone service.** Every unit has a connecting line (`units.connect_line`),
      but nothing rings yet: a number-masking provider (Exotel or Twilio, both paid) would bridge a call to the
      line through to the crew's real phone. Put it behind a `CallBridge` port so only one adapter changes.
- [ ] **Fleet rows re-sort under a still mouse.** Busy units sort first and the list re-sorts every second, so a
      row can slide out from under the mouse and the card then belongs to its neighbour until the mouse moves.
      Fix: freeze the order while the mouse is over the table, or sort by id only.
- [ ] **Hover card for a hospital: ETAs.** It counts the patients coming in but not when they arrive (that needs
      `/inbound`, already there for the hospital screen).
- [ ] **Edit a unit's profile in the app.** `PUT /api/units/{id}/profile` exists (control room only) but no screen
      uses it; hospitals should keep their own fleet's staff and equipment up to date.
- [ ] **Staff are text in a document.** A person cannot move between units or sign in with their own phone; a
      `crew_members` table (the other option weighed on Dec 6) would allow both, and per-shift rosters.
- [ ] **Not seen live yet: the card closing on scroll** (the browser pane's page was hidden during the check; the
      unit test covers it).

## Login (after SEC1a)

- [ ] **Sign-in is per tab.** The token is in sessionStorage: a new tab means signing in again. Fine for shared
      control-room machines; revisit with refresh tokens.
- [ ] **Lost phone or new number (the "forgot password" of a phone login).** There is no password to forget: the
      code goes to the phone. What can go wrong is the phone: (1) a hospital or driver changes number: the control
      room changes it (operator-only screen + endpoint, logged); (2) a phone is lost or stolen: the control room
      blocks it at once, and its tokens stop working (needs the revocation list, see "Refresh and revocation");
      (3) an operator loses their phone: another operator, or the config. Self-service "I lost my phone" by email
      is a later option. Plan: after SEC2b.
- [ ] **Control-room reads are not logged.** The access log holds hospital and crew looks only; operators' reads
      (and writes to the record) should be logged too, and a screen should show "who has seen this patient".
- [ ] **Care link is 30 days from dispatch.** Counted from when the ambulance was sent (assigned_at), not from
      arrival; and a patient re-admitted elsewhere stays visible to the first hospital until then.
- [ ] **Real SMS.** Login codes go to the service log (`LogOtpSender`); production needs an SMS `OtpSender`, and no
      codes in the log. India requires DLT registration (a registered business, sender name and message template,
      2-4 weeks) for normal routes. Options looked at Dec 5: (A) Twilio's international route, no DLT, costs more,
      the trial only texts verified numbers: one `TwilioSmsSender`, switched on by env vars; (B) Firebase phone
      sign-in (Google sends and checks the code; 10 free a day), fits with the Google sign-in session; (C) MSG91
      with DLT, cheapest, once there is a company. Recommended A now, C later. Deferred: codes stay in the console.
- [ ] **Staff accounts.** One login per hospital (its phone) and per unit (the driver's phone); several people per
      hospital, and crews beyond the driver, need a users table.
- [ ] **Refresh and revocation.** A token works until it expires (12 h). Log out everywhere / a stolen phone needs a
      revocation list or short tokens with refresh.
- [ ] **Codes kept in memory.** A restart forgets pending codes and several service copies would not share them.
- [ ] **Rate limits are per copy and in memory.** Since A1: 3 codes an hour per number and 10 per address
      (CodeLimiter), plus the 30 s resend gap and 5 tries per code. A restart forgets the counts, several copies
      would not share them, and old keys are never removed. A shared store (Redis) when there are several copies.
      Behind a proxy, the address is the proxy's: read X-Forwarded-For from a trusted proxy then.
- [ ] **The demo code makes anyone a newcomer.** With MEDIDISPATCH_DEMO_CODE set, any number can sign in and make an
      account without receiving a code. Dev only; never set it on a real server.
- [ ] **Changed number or lost phone for members.** A member who changes number has to make a new account; moving
      the old account over (proved some other way: Google, the emergency contact, or the control room) is to design.
- [x] **Google sign-in.** Done: optional, on when `MEDIDISPATCH_GOOGLE_CLIENT_ID` is set, linked after a code sign-in.
- [ ] **Password and Google leftovers.** Emails are not verified; changing a password does not end other sessions; the
      Google ID token has no nonce (replayable for an hour); not tried on a public address.
- [ ] **Band pairing is a demo.** "Pair this band" stores nothing; real pairing binds a device key (SEC2b) to the
      band model. Bands are approved by hand in the database (band_models.approved); an admin screen later.
- [ ] **Sign-up asks once.** No screen yet to edit About you, insurance or the emergency contact after sign-up
      (Settings in the design).
- [ ] **HTTPS.** Tokens travel in clear text over plain HTTP; with the crew app on the LAN (TLS lesson). For phone
      testing, `npm run dev:phone` serves the web app over HTTPS with a self-signed certificate (dev only); the
      service itself is still plain HTTP behind Vite's proxy.
- [ ] **Help is coming: what is not real yet.** The "Message" pill calls the driver until the case chat exists; the
      emergency contact is a Call button (nobody is called for the patient); the circle is not told (A2). Units have
      no number plate stored, so the unit id is shown in its place. The screen polls every 2 s; the live feed (SSE)
      would be lighter. The road on the patient's map is drawn by askRoute, not the trip's real route.
- [ ] **Map tiles.** Both maps use Esri's public grey Canvas tiles (and the reference labels on the patient's);
      check Esri's terms or get a tile agreement before real use.
- [ ] **Old browsers.** Page cross-fades need View Transitions (recent Chrome, Safari 18+); older ones switch pages
      without them. Dragging across the tab bar is for touch; iPhones give no vibration.
- [ ] **Free units do not report while parked** (simulator, and probably real crews' phones to save battery). The
      dispatcher cannot tell a parked unit from a dead one; a heartbeat from idle units would let it skip silent
      ones (a plain "skip silent" rule was tried Dec 5 and broke the simulator).
- [ ] **"No contact" and backup (A2, A3), what is left.** The patient is not told: their arrival time still counts from
      the silent crew's last position, and a second ambulance is not announced (the "Second ambulance in 7 min" design
      waits for the owner's word). A crew's own screen does not say that it is out of contact, that a backup is coming,
      or why it was stood down. If the whole network drops, every crew on its way looks silent at once and each case
      gets a backup; many silent crews at the same moment should become one alert instead. The backup search asks for
      road times under the service's one lock, once per check while nothing is free.
- [ ] **"Needs you now" can say too much.** Its last line says that every other case has a crew, but it also counts
      cases that are not critical and still wait for a unit.
- [ ] **Typed readings (step 3), what is left.** The number is not read from the meter photo yet (shown as "Photo
      attached", not "checked"); the Photo badge on the Vitals tab does not open the photo (it needs the token, so
      fetch it as a blob); Home does not show last night's sleep after a check-in; goals are not built. Meters that
      connect by Bluetooth could send readings already checked.
- [ ] **Case chat (step 5), what is left.** No unread counts in the control room's case list (add the newest seq per
      case to the live snapshot instead of polling every chat); no typing indicator (needs a per-case SSE stream);
      text only, no photos. Checked in a browser on Dec 6 from every side (member, crew, control room).
- [ ] **Small things from the Dec 6 browser check.** At 800 px wide, "Sign out" wraps onto two lines in the header.
      The crew page does not say a first responder (nurse or doctor) is already on the way; only the chat does.
- [ ] **My people (step 4), what is left.** Invites are not sent by SMS (the inviter tells them); a person's place is
      home or where help was sent, not live location; nobody is told when they are removed. The laptop Home leaves
      out medicine reminders and "readings to type today" (no schedule data), your own insurance (no endpoint for
      yourself) and "accepted your invite" lines (no time stored). The dock (now macOS-style tiles with cursor
      magnification) and laptop Home were checked in a browser on Dec 6; canvas boards D1/D2 still show the old dock.
- [ ] **Road incidents in the control room.** `map.html` (the simulator's demo map) draws them; the control room's
      map does not yet.

## Simulator (planned runs)

- [ ] **With failures switched on, no case is ever served.** `Simulation` with `withFailures(...)` reports
      `served=0` in every band and leaves every case open, although units are sent, fail and are replaced. It was
      already so before NEWS2 (checked on the previous commit); the no-failures run serves everything.
      `SimulationTest.theEngineCopesWithUnitsThatFailAndStillReplacesThem` only checks timeouts, failures and
      replacements, so it never noticed. Find out whether units stop arriving or the report stops counting.

## Small cleanups

- [ ] Delete `engine/ResponseTypes.java` (unused since the response ladder).
- [ ] `event/Checks`: messages lack a space (`"caseIdis required"`); use `" is required"`.

## Open after the makeover (Dec 16)
- Installing and offline use are not yet tried on a real phone (a phone needs HTTPS).
- Staff, and members who do not tick "Keep me signed in", sign in again each time the installed app is reopened.
- Crew phone screens: designed, not built. Needs a control room phone number and patient address/phone for crews.
- No push notifications and no offline queue (never queue a help request).
- Old MONITORING cases never close on their own and there is no bulk close.
