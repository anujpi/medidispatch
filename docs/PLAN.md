# MediDispatch: Master Plan

A patient-centric emergency dispatch system. Monitored people stream live vitals; the system turns them into a
risk score, decides what help each person needs, sends the right unit in priority order, picks the right hospital
and warns it before the patient arrives.

- **Submission:** first planned for the second week of December 2026 (feature work to end Dec 8), now about **Dec 19-20**.
- **Goals:** learn LLD, system design and **computer networks** by building a real system; a portfolio piece with a
  clear story: *"Catch deterioration early and send the right help first."*

> **Safety framing (also in the README):** this is a **simulation and decision-support prototype**. It uses
> **synthetic patients and synthetic vitals only**. It is not a medical device and must never be used for real
> clinical decisions.

---

## 1. Where we are (Nov 20)

**Update Dec 12:** almost everything in section 10 is built; what is left is listed there as "designed, not built"
and in [TECHNICAL.md](TECHNICAL.md) under "Designed, next". The table below is the starting point on Nov 20.

**Update Dec 16:** since Dec 12, the member side was redesigned (dark and day, the Bindu mascot), the control room rebuilt
(Live, Cases, Fleet, Hospitals, Roads), a new hospital arrivals board, sign-in with a password (phone, username or
email) or optional Google with "Keep me signed in", and the web app made installable with an offline "Call 108" bar
(not yet tried on a real phone). The crew phone redesign is designed on the canvas but not built; the current crew
screen works and is the one to use. Crew drivers sign in with +91 71000 00001 onwards (see the README).

| Done | What it is |
|---|---|
| `dispatch-core` | pure-Java engine: scoring placeholder, cases, response ladder, ring search, claim, preemption, first responders, response upgrade, timeouts, trip monitoring, recovery, back in service |
| `dispatch-sim` | seeded 2-hour simulation + endless threaded live city (`LiveSimulation`) |
| `dispatch-sim-fx` | JavaFX window: live map, panel, report |
| tests | 1008 (624 core, 100 sim, 22 fx, 184 service, 78 routing) |
| `dispatch-service` | Spring Boot app: `EngineConfig` wiring, `DispatchService` (one lock, 1 s dispatch loop, repeat-safe steps), REST API with ProblemDetail errors, SSE live feed (whole picture every second); on Postgres + PostGIS + TimescaleDB (JDBC adapters, JPA for trips, one transaction per call inside the lock, survives a restart). Hospitals and clinics: registry, destination choice, transport leg, V2 schema, endpoints, each hospital's fleet and inbound pre-alert |

---

## 2. Decisions

| Decision | Choice | Why |
|---|---|---|
| Shape | **Modular monolith**: one Spring Boot app (`dispatch-service`), split by package | one deploy, one DB, real transactions; split only when there is a reason |
| Core | stays **pure Java**, wired with `@Bean` methods | hexagonal: Spring never enters the core |
| Database | **Postgres + PostGIS + TimescaleDB** (one server) | transactions for cases/trips/claims, spatial index for "nearest unit", time-series for vitals |
| Redis | **not now**; only for a measured need (e.g. live positions) | two sources of truth cannot share a transaction |
| Vitals history | kept, in tiers (section 5) | trend scoring now, a training set later |
| Frontend | **one React + TypeScript app (Vite)**, four faces, installable as a **PWA** | one codebase instead of web + Android + iOS |
| Map | **MapLibre + OpenStreetMap**; OSRM road ETAs later | free, no billing account |
| Live data | HTTP for commands, **SSE** for live screens, **Web Push** for crews (if time), **MQTT** later | each fits its network path (section 7) |
| Login | phone + **OTP** behind an `OtpSender` port (fake sender prints to the log), then a **JWT** with a role | no SMS account needed for the demo |
| Humans | a **control room** watches and can **override** every engine decision | no real service lets software dispatch unwatched |
| Work style | **two speeds**: *learn-deep* (spec, LLD, show code, user pastes) for parts the user must explain; *fast* (Claude writes, runs tests, then walks through) for routine parts | three weeks is not enough for everything at one speed |

---

## 3. Who uses it (the cast)

| Who | Needs | Device |
|---|---|---|
| **Patient** (and family) | SOS, "help is coming" + ETA, wearable status, emergency contacts | phone (PWA) |
| **Responder** (ALS/BLS crew, nurse, doctor) | new trip + Accept, navigation, Arrived, patient vitals, quick messages | phone in the vehicle (PWA) |
| **Control room** | live map, queue, alerts, override (reassign, cancel) | desktop |
| **Hospital** (emergency department) | incoming patients, arrival time, live vitals, SBAR handover | screen in the ED |
| **Admin** | register and verify units, doctors, hospitals | desktop |

---

## 4. Architecture

```
 wearable ──BLE──▶ patient phone ─┐
 (simulator plays it for now)     │ HTTPS
 crew phone (PWA) ────────────────┤ HTTPS  ◀── Web Push (if time)
 control room / hospital (web) ───┤ HTTPS  ◀── SSE live feed
                                  ▼
              ┌──────────── dispatch-service (Spring Boot) ────────────┐
              │ api: controllers, JSON records, errors, auth (JWT)     │
              │ DispatchService: the single front door to the engine   │
              │ dispatch loop (@Scheduled), live feed (SSE)            │
              │ adapters: Postgres / PostGIS / Timescale               │
              │ dispatch-core (pure Java, wired by EngineConfig)       │
              └──────────────────────────┬─────────────────────────────┘
                                         ▼
                      Postgres + PostGIS + TimescaleDB (one server)
```

Packages in `dispatch-service`: `com.medidispatch.service` (app, wiring, `DispatchService`),
`...service.api` (controllers, records), `...service.persistence` (database adapters), `...service.live` (SSE),
`...service.auth` (OTP, JWT).

**Concurrency:** step 1 uses one lock around the engine (same guarantee as `LiveEngine`, less code). With Postgres,
request threads work in their own transactions; one dispatch loop makes decisions; optimistic locking
(`@Version`) catches the rare clash.

---

## 5. Data design

| Data | Behaviour | Store |
|---|---|---|
| patients, units, hospitals | rarely change | plain tables |
| cases, trips | change often, all-or-nothing updates | plain tables, transactions; the claim is `UPDATE ... WHERE status = 'AVAILABLE'` |
| unit positions | overwritten every few seconds, "nearest to X" | PostGIS column + spatial (GiST) index |
| case queue | "most urgent waiting case" | an indexed query on WAITING cases, no separate store |
| vitals readings | append-only, heavy | TimescaleDB hypertable |
| events for others | write, then send | outbox table |

**Design load:** 50,000 monitored patients (one reading a minute, about 830 writes/s) and 500 units (a position
every 10 s). Vitals inserts are **batched**.

**Vitals retention:** 0–1 day raw; 1–30 days raw but compressed; 30 days–1 year only 5-minute aggregates
(continuous aggregate: the future training set); older deleted. Each case links to its patient and times, so
readings can be labelled with outcomes later.

---

## 6. The four faces (one app)

| Route | Main screens |
|---|---|
| `/control` | live map (patients by band, units by type, trips), case queue, alerts, unit list, case detail with override |
| `/crew` | waiting / new trip with one big **Accept**, trip (map, patient, live vitals, **Arrived**), quick messages, transport to hospital |
| `/patient` | **SOS**, status ("help is coming", ETA, unit on the map), wearable status, contacts |
| `/hospital` | incoming list (band, ETA), patient detail with live vitals and SBAR handover |

**PWA = website + manifest + service worker + HTTPS.** The service worker caches the app (opens with no signal),
queues requests made offline (store and forward) and receives push messages.
**Known limits:** no reliable GPS in the background (the crew app stays open on a mounted phone); iPhone web push
only after "Add to Home Screen"; Web Bluetooth only on Android Chrome.

---

## 7. Networking path (learn it while building it)

| Path | Technique | Lesson |
|---|---|---|
| crew taps Accept | HTTP POST | methods, status codes, headers, JSON, **idempotency** |
| server → live screens | **SSE** (one long-lived HTTP response the server keeps writing to) | TCP connections, SSE vs WebSocket vs polling, heartbeats |
| dashboard (5173) → API (8080) | | **CORS** |
| login | OTP → JWT over HTTPS | **TLS**, tokens, why secrets never go in URLs |
| phone on the LAN | HTTPS with a local certificate | certificates, why browsers demand HTTPS |
| server → crew phone, app closed | **Web Push** | **NAT**: why servers cannot reach phones directly |
| bad signal | retry with backoff, store and forward, "Slow 3G" in DevTools | latency vs bandwidth, packet loss |
| containers | docker-compose | **DNS**, ports, Docker networks |
| watching it | Wireshark, DevTools Network tab | seeing every packet of our own app |
| devices (later) | **MQTT** (QoS, "last will") | publish/subscribe on unreliable links |

---

## 8. The smart parts

**Early warning (predict before critical):**
1. **NEWS2** replaces `SimpleScorer` (published UK score, cite the source). Done Dec 3: `News2Scorer`.
2. **Trend:** slope over the last 30–60 min; a fast fall raises priority before the band changes.
3. **Personal baseline:** compare each person with their own normal (later).
4. **ML** on the stored history (after submission).

"Getting worse" climbs a ladder, not straight to an ambulance: **watch closer → ask "are you OK?" → alert family or
a remote doctor → send a unit**. Hysteresis and cooldowns prevent alarm fatigue.

**Hospitals:** registry (location, capabilities such as cath lab, stroke unit, trauma, paediatrics; ED load);
destination = nearest hospital **that can treat this case**; trips get a second leg (scene → hospital);
**pre-alert** with live vitals; handover in **SBAR** format. Real integration standard: **HL7 FHIR** (later export).

**Weak networks:** silence is not failure. New **"no contact"** state: try another channel, send a backup while the
first unit continues (hedged dispatch), fail only much later. Crew app stores positions offline and sends them with
their original times. Repeated commands are harmless (the engine already refuses repeated transitions).

**Language (ASD-STE100 ideas):** every responder-facing text uses short sentences, one meaning per word, commands
("Patient is not breathing. Start CPR."). Structured one-tap messages instead of free chat. Easier to translate.

**Calls and chat:** no free chat; one-tap structured messages. "Call" opens the phone dialer (`tel:`); number masking
later. **Doctors:** sign up, licence number, admin approval, on/off duty, remote (telemedicine) help.

---

## 9. Design rules (not "AI-looking")

- Colour means **severity only** (band colours); everything else is calm neutral. Control room is dark and dense.
- Crew screens: **one primary action per screen**, huge tap targets, readable at a glance.
- No gradients, glass blur, emoji icons, marketing heroes or vague copy.
- References: **NHS** and **GOV.UK** design systems, **IBM Carbon** (dense dashboards), real shipped apps on
  **Mobbin** (driver apps for the crew flow), the book *Refactoring UI*, air-traffic and patient-monitor screens.
- Process: paper flow → rough layouts (Google Stitch is fine here) → apply one design system → compare with a real
  control-room or driver-app screenshot.

---

## 10. Three-week build plan

`(L)` = learn-deep, `(F)` = fast. Every week ends with something runnable.

### Week 1, Nov 19–25: the backend becomes real
- [x] `EngineConfig` + application class + startup test (F)
- [x] `DispatchService`: the single front door, the lock, the dispatch loop (L)
- [x] REST: request/response records, controllers, error handling (F) — HTTP + idempotency lesson (L)
- [x] SSE live feed for screens (L)
- [x] Postgres + PostGIS + TimescaleDB in docker-compose; Flyway schema (L for the schema, F for the rest)
- [x] database adapters for the ports, Testcontainers tests (L for the claim and nearest search, F for the rest)
- [x] hospitals: domain, registry, destination choice, second trip leg, pre-alert data (L)
  - [x] H1: capabilities, registry, destination choice (4 rules)
  - [x] H1b: facilities = hospitals + clinics; units belong to a base
  - [x] H2: trip second leg scene → hospital (core)
  - [x] H3a: V2 migration (facilities, unit base, trip hospital + needs), facility adapter
  - [x] H3b: endpoints (operator adds facilities; hospital sets diversion, adds its units); start transport
  - [x] H3c: hospital views: its fleet, inbound pre-alerts
- [x] people: unit owner required, driver name and phone, patient name/age/sex and emergency contact, hospital
      phone (F, added Nov 22)
- [x] the simulator drives the service over HTTP, as a Bangalore city (F)
  - [x] S1: the city set up over HTTP, readings, positions, crews' steps from the live feed, end-to-end test
  - [x] S2: transport to hospital, return to base
- [x] live map page on OpenStreetMap, reading the live feed (F, added Nov 22): /map.html, Leaflet
- [x] routing on real roads (added Nov 22, before security by the user's choice; R2b optional later)
  - [x] R1: Bangalore's roads from OpenStreetMap as a graph (CSR), cleanup, snapping, graph file
  - [x] R2: Dijkstra, then A* on travel time (L): 5-50 ms per route on Bangalore
  - [ ] R2b (later): ALT landmarks for a much better A* estimate
  - [x] R3: traffic model: road-class speeds, rush hours, incidents, siren (L)
  - [x] R4: TravelTime port in core; dispatch ranking, hospital choice and ETA by drive time (road graph + traffic
        in the service, straight line when the graph file is missing)
  - [x] R5: route and incidents API; the simulator drives along routes; the map draws them and the incidents
- [x] M1b: map views (streets / plain / dark / satellite), layer toggles, bigger markers, live speed control
      (console commands in the simulator; buttons on the map are in BACKLOG)
- [ ] security moved up: login, roles, hospital scoping (L; it was in week 2)

### Week 2, Nov 26–Dec 2: the screens
- [x] A1: React + TS + Vite app (web/), routes for the four faces, API client, live feed hook, three colour
      themes, first read-only screens (F); CORS avoided with Vite's dev proxy
- [x] control room: map, queue, alerts, override, live via SSE (A2a map, A2b alerts + case card, A2c operator
      overrides: cancel a case, send a chosen unit, take a unit out of service)
- [x] SEC1a: OTP login and JWT on the service and the simulator (L)
- [x] SEC1b: the web sign-in page (F, 21st.dev; Dec 4)
- [x] SEC2a: roles, hospital and crew scoping, access log, refusals in words (L; Dec 4)
- [x] SEC2b: patient sign-in, device keys for wearables (L; Dec 5)
- [x] screens Step 1 (F): patient file with vitals trends, hospital arrivals with countdown and diversion switch,
      crew phone with working steps, patient phone; design canvas for the rest
- [ ] crew PWA: manifest, service worker, GPS, offline (F) — TLS on the LAN lesson (L); quick messages are done
      (the case chat). Designed, not built (TECHNICAL "Designed, next")
- [x] hospital panel: SBAR handover written by the crew, "patient received" closes the case (Dec 10-12; the
      simulator writes handovers too)
- [ ] beds and teams: designed, not built (TECHNICAL "Designed, next")
- [x] children: children-only hospitals, paediatric care and no NEWS2 under 16 (H2b, Dec 10)
- [x] NEWS2 in the engine (2a)
- [x] medical record in the engine and the service, SpO2 scale 2, record and NEWS2 endpoints (2b-1, L)
- [x] simulator patients get records from five profiles (2b-2, F)
- [x] the record and NEWS2 on the screens (crew, hospital card, patient file, NEWS2 chip)

### Week 3, Dec 3–8: the smart parts and the finish
- [x] NEWS2 scorer (L), with the oxygen flag on readings
- [ ] trend analysis + early-warning ladder (L)
- [x] "no contact" mark instead of an instant fail (L; A2, Dec 26): see [CHANGES.md](CHANGES.md).
- [x] backup beside a silent crew (L; A3, Dec 26): a second unit is sent with the role `BACKUP`, and whichever
      arrives first takes the case
- [x] patient PWA: SOS, status, ETA (F) — done as the member app below (installing it as a PWA is not)

### The member app (approved Dec 5; design first in Claude design)
- [x] A1: sign-up for anyone with a phone: newcomer token, rate-limited codes, About you with GPS home, tested
      bands (demo band), emergency contact (L; Dec 5)
- [x] A2: my people: invites, per-person sharing of location, record and insurance (L; Dec 6)
- [x] laptop: a dock (member app and control room) and a three-column Home (F; Dec 6); dock redone macOS-style (Dec 6)
- [x] step 1: member shell, Home (how you are, tiles) and Settings; HTTPS on the LAN for phones (F; Dec 5)
- [x] step 3: typed readings with photo proof, sleep check-in, the Vitals tab (F; Dec 6); goals later
- [x] step 2: hold for help, 10-second cancel countdown, help sent to the phone's GPS (HIGH, never stood down by
      calm readings), emergency contact as a Call button (L; Dec 5)
- [x] Help is coming, ride-app style: live map, gliding ambulance, three-height sheet, pickup -> hospital (Dec 5)
- [x] circle notified on help, in the app (with A2; Dec 6); by SMS later
- [x] one chat per case (patient, crew, family, control room) (L; Dec 6)
- [x] landing page, five themes, one colour per vital (F; Dec 6)
- [x] browser check (Dec 6): member side, control room map and hover cards, crew page, case chat, dock; again after the UI makeover: crew page, hospital and control room (Dec 12)
- [x] control room hover cards: unit profiles (vehicle, staff, equipment) and a connecting line per unit, personal
      phones never leave the service (V13; Dec 6, the user's idea); a real phone service behind the lines later
- [x] password sign-in and optional Google sign-in (Dec 14-16)
- [ ] real SMS; real band pairing
- [x] docker-compose for the whole stack (Dec 12): `docker compose up -d --build`, web on :8000
- [x] design pass (impeccable critique, groups H and I) and README with "Designed, next" (Dec 12); no demo video
      (user, Dec 12)
- [ ] weak-network test (DevTools Slow 3G) and a Wireshark session (L)

### Dec 9 to submission
Buffer, fixes, rehearsal. Dec 10-12: design fixes, children, the simulator keeping its city, the handover, docs.
**The demo:** laptop shows the control room, a phone runs the crew screen, a patient turns
critical, the phone shows the trip, Accept, the unit moves on the big screen, the hospital panel shows the pre-alert
and the crew's handover, and "Patient received" closes the case.

---

## 11. Designed, built if time allows

Each is designed above and goes in the README as "next":
Web Push · MQTT for devices and crews · SMS fallback · Bluetooth pulse oximeter through the patient PWA ·
FHIR export · doctor onboarding and telemedicine · OSRM road ETAs · personal baselines · ML on the vitals history ·
number-masked calls · head-of-line blocking, queue aging, hysteresis (BACKLOG.md) · Redis for live positions if
measured · Kafka + outbox · Kubernetes · Prometheus/Grafana.

---

## 12. Testing

| Layer | Tools |
|---|---|
| core logic, scoring tables, trends | JUnit, fake clock |
| concurrency (one unit, many claimers) | JUnit + threads; repeated against real Postgres |
| database adapters | Testcontainers |
| REST contracts, roles | MockMvc |
| whole system | the simulator driving the running service |
| weak networks | DevTools throttling, Wireshark |

---

## 13. Risks

| Risk | Mitigation |
|---|---|
| Presenting it as real medicine | disclaimer everywhere, synthetic data only |
| Inventing clinical logic | NEWS2 with cited sources |
| Running out of time | build in the order above; each week ends runnable; unbuilt items are documented as designed |
| Last-week surprises | features end Dec 8, buffer after |
| UI looking generic | design rules in section 9, real-world references |
