# MediDispatch: technical guide

The full technical write-up: architecture, how the engine decides, the API, running from the source and the tests. For what MediDispatch is and how to try it, see the [README](../README.md).

**Vitals-driven emergency response.** MediDispatch watches a patient's live vital signs, turns them into a continuously updated risk score, and dispatches the right help (a nurse, a doctor, or a basic or advanced ambulance) to the people who need it most, in priority order.

> **Simulation only.** MediDispatch is a learning and research prototype. It runs on **synthetic patients and synthetic vitals**. It is **not a medical device** and must never be used for real clinical or emergency decisions.

---

## Table of contents

- [The problem](#the-problem)
- [The idea](#the-idea)
- [How it works](#how-it-works)
- [What makes it different](#what-makes-it-different)
- [Architecture](#architecture)
- [Tech stack](#tech-stack)
- [Design principles](#design-principles)
- [Project status](#project-status)
- [Roadmap](#roadmap)
- [Designed, next](#designed-next)
- [Getting started](#getting-started)
- [Repository layout](#repository-layout)
- [Testing](#testing)
- [Safety, privacy and fairness](#safety-privacy-and-fairness)

---

## The problem

Emergency dispatch is usually **reactive and call-driven**: someone notices a problem, phones for help, and a dispatcher decides who goes first based on what the caller says. Two weaknesses follow:

1. **Deterioration is noticed late.** For people at risk (the elderly, cardiac and respiratory patients, people with chronic conditions), the signs often show in their vitals hours or minutes before anyone calls.
2. **Priority is subjective.** Who gets the one available ambulance depends on how an emergency is described, not on a consistent, explainable measure of how sick each person actually is.

## The idea

Monitor registered, at-risk people continuously and let **their own vitals decide the priority**.

- Vitals stream in from wearables (simulated in this project).
- Each patient gets a **risk score**, recalculated whenever new data arrives, using established early-warning methods rather than invented formulas.
- The score decides whether to do nothing, prompt the patient, send a nurse, or send an ambulance (with a nurse and a doctor alongside for the worst cases).
- Cases wait in a **priority queue** that re-ranks itself as patients get better or worse.
- A **dispatch engine** matches the most urgent case to the nearest suitable unit, claims it safely so it can never be sent twice, and reacts when things go wrong (a unit that doesn't respond, a worse case appearing).

The headline metric is **time from deterioration to dispatch**.

## How it works

```mermaid
flowchart LR
    A[Vitals stream<br/>wearable / simulator] --> B[Validate and clean]
    B --> C[Risk scorer<br/>NEWS2 + trend + context]
    C --> D[Case manager<br/>open / update / close case]
    D --> E[(Priority queue)]
    E --> F[Dispatcher<br/>find, rank, claim]
    F --> G[Assignment]
    G --> H[Unit responds<br/>acknowledge / arrive / done]
    H -. timeout or rejection .-> F
    D -. events .-> I[Notifications, tracking, dashboard]
    G -. events .-> I
```

**The life of a patient's case**

```mermaid
stateDiagram-v2
    [*] --> MONITORING
    MONITORING --> ALERTED: risk rises
    ALERTED --> MONITORING: recovers before help is sent
    ALERTED --> RESPONDING: unit assigned
    RESPONDING --> STABILISED: patient stable
    RESPONDING --> ALERTED: unit lost, re-dispatch
    STABILISED --> CLOSED: case finished
    STABILISED --> ALERTED: relapse
    MONITORING --> CANCELLED
    ALERTED --> CANCELLED
    RESPONDING --> CANCELLED
    CLOSED --> [*]
    CANCELLED --> [*]
```

**Escalation ladder** (which response a risk band triggers):

| Risk band | Typical response |
|---|---|
| LOW | Keep monitoring |
| MEDIUM | A nurse is sent |
| HIGH | Basic or advanced life-support ambulance |
| CRITICAL | Advanced life-support ambulance, highest priority, may preempt lower-priority responses |

## What makes it different

- **Priority comes from live vitals, not a label.** A patient's rank in the queue changes as their numbers change.
- **Standards-based scoring.** The scorer is built around published early-warning scores (NEWS2 first), then extended with trend, a personal baseline and context such as age and conditions. Every score is **explainable**: it records which vitals contributed.
- **A framework-free core.** The decision logic is plain Java with no framework dependency, so it can be tested in milliseconds and run unchanged inside a simulator, a REST service or a Kubernetes deployment.
- **Safe by construction.** Illegal states cannot be built: invalid readings are rejected, cases and units follow strict state machines, and a unit can only be claimed by one case at a time, even under heavy concurrency.
- **Failure-aware.** Timeouts, reassignment and preemption are part of the design, not afterthoughts.
- **Measurable.** A built-in simulator generates thousands of patients with realistic trajectories so scoring strategies can be compared on detection and response times.

## Architecture

MediDispatch uses **ports and adapters** (hexagonal architecture). The core contains all the logic and depends only on interfaces it defines itself; infrastructure plugs in from the outside.

```mermaid
flowchart TB
    subgraph Outside["Adapters (plug in from outside)"]
        REST[REST API + SSE live feed<br/>dispatch-service]
        PG[Postgres adapters<br/>PostGIS, TimescaleDB, outbox]
        MEM[In-memory adapters<br/>tests and simulator]
    end
    subgraph Core["dispatch-core (pure Java)"]
        ENG[Engine<br/>VitalsProcessor, Dispatcher, CaseManager,<br/>AssignmentManager, TimeoutMonitor,<br/>TripMonitor, UnitTracker,<br/>ResponseRecovery, Preemptor,<br/>SupportDispatcher, BackupDispatcher,<br/>DispatchCoordinator]
        DOM[Domain<br/>Case, Resource, Assignment,<br/>Patient, scoring, events]
        PORTS[Ports<br/>CaseQueue, ResourceRepository,<br/>ResourceClaimer, PatientRepository,<br/>CaseRepository, AssignmentRepository,<br/>EventPublisher]
    end
    REST --> ENG
    ENG --> DOM
    ENG --> PORTS
    PG -. implements .-> PORTS
    MEM -. implements .-> PORTS
```

**A modular monolith.** The application is one Spring Boot service (`dispatch-service`) with one database, split into packages rather than separate services: one deploy, and real transactions across cases, trips and unit claims. It gets split into services only when there is a measured reason.

```
 patient phone, crew phone (PWA), control room and hospital (web)
            | HTTPS commands                ^ SSE live feed
            v                               |
 +-------------------- dispatch-service (Spring Boot) --------------------+
 | api          controllers, JSON records, error mapping, auth (OTP, JWT) |
 | service      DispatchService: the single front door, the dispatch loop |
 | live         server-sent events for live screens                       |
 | persistence  Postgres / PostGIS / TimescaleDB adapters for the ports   |
 | dispatch-core  the pure-Java engine, wired by EngineConfig             |
 +-----------------------------------+------------------------------------+
                                     v
              Postgres + PostGIS + TimescaleDB (one server)
```

| Module | Responsibility |
|---|---|
| `dispatch-core` | The engine: domain model, scoring, dispatch logic, ports, in-memory adapters |
| `dispatch-service` | Spring Boot application: wiring, `DispatchService`, REST API, live feed, database adapters |
| `dispatch-sim` | Synthetic patients and moving units: a planned two-hour run and an endless live city |
| `dispatch-sim-fx` | JavaFX window showing the live simulated city |
| `web/` | React + TypeScript app (Vite) with four faces: control room, crew, patient, hospital |

## Tech stack

| Area | Technology |
|---|---|
| Language | Java 21 |
| Build | Maven (multi-module) |
| Core | Plain Java, no framework |
| Service | Spring Boot 4.1 (Spring MVC, scheduling), one modular monolith |
| Storage | PostgreSQL with PostGIS (nearest unit) and TimescaleDB (vitals history), Flyway migrations |
| Live data | Server-sent events for live screens (an outbox for events is designed, not built) |
| Frontend | React + TypeScript (Vite), Leaflet maps on Esri tiles, installable as a PWA (not yet tried on a real phone) |
| Containers | Docker Compose |
| Testing | JUnit 5, Spring Boot test, Testcontainers, MockMvc |
| If time allows | Web Push, MQTT, Redis (only if measured), Kafka, Kubernetes, Prometheus and Grafana |

## Design principles

- **Illegal states are unrepresentable.** Constructors validate; state machines guard every transition.
- **Immutability where possible.** Records for values, defensive copies for collections.
- **Depend on interfaces.** The engine imports ports, never infrastructure.
- **Inject time.** A `Clock` is passed in, so timeouts and timestamps are testable without waiting.
- **Atomic where it matters.** Claiming a unit is a single atomic step, never check-then-act.
- **Never lose work.** Every failure path puts the case back in the queue.
- **Explainable decisions.** Scores, assignments and events carry the reasons behind them.

## Project status

Feature-complete for the December 2026 submission: the engine, the service on Postgres, the simulator over HTTP, road routing and the web app with all four faces (control room, crew, hospital, member) are built and tested. What is designed but not built yet is listed under "Designed, next" below.

**Built and tested**

| Area | Components |
|---|---|
| Vitals and scoring | `VitalsReading` (validated), `RiskBand`, `RiskAssessment`, `RiskScorer`, `News2Scorer` (NEWS2) |
| Cases | `Case` and `CaseStatus` state machine (including `TRANSPORTING`, on the way to hospital) |
| Resources | `Resource` (also remembers when a unit last reported and when it last really moved, ignoring 20 m of GPS jitter, and optionally the hospital or clinic it belongs to), `ResourceStatus` state machine, `ResourceType`, `Location` (haversine distance) |
| Hospitals and clinics | `Facility` (a hospital or a clinic: location, specialist services such as a stroke unit, and whether its emergency department is accepting patients; a clinic has no emergency department, so it can never claim services or receive patients), `FacilityKind`, `Capability`, `DestinationChooser` (the nearest hospital that can treat the patient and is accepting; then one that can treat even if it is full; then the nearest open emergency department; never a clinic), `TransportCoordinator` (the crew on scene takes the patient to hospital: checks it is the main ambulance, chooses the hospital from where the unit is, and moves the trip and the case together, or changes nothing) |
| Assignments | `Assignment` entity and `AssignmentStatus` state machine (`ASSIGNED`, `EN_ROUTE`, `ARRIVED`, `TRANSPORTING` with the hospital it goes to, `DONE`, `CANCELLED`, `TIMED_OUT`, `FAILED`), so the record says why a trip ended; `AssignmentRole` (`PRIMARY` ambulance or `SUPPORT` first responder) |
| People | `Patient` |
| Ports and in-memory adapters | `CaseQueue`, `ResourceRepository`, `ResourceClaimer` (with a concurrency test), `PatientRepository`, `CaseRepository`, `AssignmentRepository`, `VitalsRepository` (reading history), `FacilityRepository`, `EventPublisher` |
| Events | `CaseStatusChanged`, `CaseBandChanged`, `UnitAssigned`, `AssignmentStatusChanged` (immutable records, published after the state is saved, silent when nothing changed) |
| Engine | `VitalsProcessor` (the front door for readings: ignores unknown patients, readings from the future or too old, repeats and late arrivals, then stores, scores and applies the rest; returns a `ProcessingResult` saying what happened instead of throwing), `Dispatcher` (priority-ordered, nearest suitable unit found by searching in widening rings, safe claiming with fallback), `CaseManager` (turns risk assessments into alerted, queued and re-ranked cases, and tracks the case to closure), `AssignmentManager` (trip progress, and returning the unit and its claim to the pool when a trip ends; a unit whose trip timed out or failed is taken offline instead), `TimeoutMonitor` (gives up on a unit that never acknowledges its assignment), `UnitTracker` (records unit position reports), `TripMonitor` (fails an en-route trip when the unit goes silent or stops making progress), `ResponseRecovery` (one entry point for "this unit is lost or taken": the trip ends and, if it was the ambulance, the case goes back to the queue so the next-best unit is sent), `ResponseUpgrader` (when a patient gets worse while help is on the way and the unit coming is no longer enough, keeps that unit on as a first responder and queues the case for a proper one), `Preemptor` (finds a unit on its way to a less urgent case and frees it for a worse one, never one that has arrived), `SupportDispatcher` (sends a doctor or nurse alongside the ambulance when one is closer), `DispatchCoordinator` (free unit first, then preempt, then try again, then a first responder), `SearchRings` (the search radius steps, shared by dispatch and preemption) |
| Response decision | `ResponseDecider` (strategy interface: case + patient in, plan out), `ResponsePlan` (main-response unit types in order of preference, plus first-responder types), `LadderResponseDecider` (the escalation ladder: send the least capable unit that is enough, so advanced ambulances stay free for the worst cases; a placeholder table, not clinical guidance) |

The full lifecycle works in memory and is covered by a test: a severely abnormal reading is scored, becomes an alerted case, is dispatched to the nearest suitable ambulance, travels, arrives, and is closed. The ambulance is then freed and serves the next waiting patient, and the engine announces every step as an ordered list of events.

Failure recovery works in memory: if the nearest ambulance never acknowledges its assignment, the monitor times the trip out, the unit goes offline (so it is never picked again), the case returns to the queue, and the next-best ambulance is sent.

An explicit failure report (`onFailed`, for breakdowns and "cannot complete") follows the same path: the trip ends as `FAILED`, the unit goes offline, and the case is requeued and reassigned.

Live trip monitoring works in memory: units report their position, and an en-route unit that goes silent for 30 seconds or stays on the same spot for 2 minutes gets a "no contact" mark while its trip carries on. The mark clears when the unit is heard and moving again. If the mark lasts a minute, `BackupDispatcher` sends a second free unit beside the first one, with the role `BACKUP`. The first crew keeps the trip, the case stays `RESPONDING`, and whichever unit arrives first takes the case: the two trips swap roles if it is the backup, and the other one stands down. A marked unit whose trip is cancelled goes `OFFLINE`, not back to `AVAILABLE`. A main trip marked for 10 minutes fails only when a backup in contact is there to take over. A unit that never sent a position on the trip is marked and backed up, but never failed automatically. Signal loss and stalling are separate checks with separate timeouts.

Preemption works in memory: when a worse case is waiting and no unit is free, the engine looks for a unit that is assigned or en route to a strictly less urgent case, searching in widening rings around the patient (nearest ring wins). It cancels that trip, puts the less urgent case back in the queue with its original place in line, and sends the unit to the worse case. A crew that has already arrived is never taken, and free units are always used before anyone is bumped.

The escalation ladder works in memory: each case gets a response plan, an ordered list of unit types. A HIGH case tries a basic ambulance first and only takes an advanced one if no basic one can be had, so the advanced ambulance is still free when a CRITICAL patient calls a few minutes later. A CRITICAL case gets only an advanced ambulance and relies on preemption rather than a weaker fallback.

First responders work in memory: for a critical case, the engine sends the ambulance and, if a doctor or nurse is free and closer than the ambulance, that responder too, so care starts minutes earlier. The responder is best-effort (never queued, never preempting anyone), stands down when the ambulance arrives, and losing one never puts the case back in the queue; losing the ambulance does, while the responder keeps going. Every trip is handled by its own id, since a case can now have two units on it.

Incoming readings have a single front door: `VitalsProcessor.process(reading)`. It is safe against messy device data: a redelivered reading is recognised as a duplicate and changes nothing, a late reading never overwrites newer data, and readings for unknown patients or with impossible times are ignored. Accepted readings are stored (the in-memory store keeps only the latest per patient; a database will keep the history for trend scoring), scored, and applied to the patient's case; the dispatch loop then sends units.

A console simulator (`dispatch-sim`) runs the whole engine end to end on a fake city: 50 patients with wearables (some deteriorate over ten minutes), 18 units that drive to them, and units that misbehave on purpose (never answer, break down halfway, lose signal halfway). It talks to the engine only through its public entry points and learns what happened only from the engine's events, the way a crew's app would. Two simulated hours run in about 0.2 seconds and end with a report of wait and response times per band, timeouts, failures, preemptions, reassignments and first responders. Runs are repeatable: the same seed builds the same city.

The simulator has already found, and helped fix, a real gap that 486 unit tests could not: a patient who deteriorates gradually first crosses into MEDIUM and gets a nurse, but nothing upgraded the response when they turned CRITICAL a minute later. Now the engine re-checks the response whenever a patient gets worse while help is on the way: if the unit coming is no longer enough, it stays on as a first responder and a proper ambulance is sent. In a typical run six responses are upgraded, and the nurse who was already on the way reaches the patient minutes before the ambulance.

Next to the planned two-hour run there is a **live, endless simulator** (`LiveSimulation`) that runs on threads in sped-up real time. A 40 x 40 km city with 200 patients and 68 units just lives: patients fall ill at random moments (about 8 an hour across the city, drawn as a Poisson process), units never answer, break down or lose signal at random, failed units are repaired after 20 minutes and come back into service, and it never ends. One **engine thread** owns the whole engine and is the only thread that ever touches it; patients and units run as repeating tasks on a small pool of **agent threads** and only send it messages (a reading, "answered", a position, "arrived", "back in service"). Every 25 ms the engine thread sends units, checks for silent and stuck ones, tells units about their trips, and publishes an immutable snapshot of the city for anyone to read. No locks are needed around the engine, because only one thread uses it (thread confinement).

A JavaFX window (`dispatch-sim-fx`) shows the live city: a map with patients coloured by how ill they are (critical ones pulse), ambulances, nurses and doctors driving to them along dashed lines, broken-down, silent and offline units marked, and a side panel with a day-and-time clock, play/pause and speed controls (10x, 60x, 300x), live counters, a readable log of what the engine just did ("nurse-6 now first responder (p17 got worse)") and a Report button that swaps the log for the statistics so far. The map can be dragged, zoomed with the scroll wheel and reset with a double-click; clicking a unit or patient shows its details; a light and a dark theme are built in. The window never steps the simulation: every frame it just draws the newest snapshot. Closing it stops the threads.

**The Spring Boot service (`dispatch-service`).** The application starts and builds the whole engine as Spring beans (`EngineConfig`), so the core itself stays free of Spring. It puts one front door in front of the engine, `DispatchService`; everything outside the engine (the REST API, the live feed and the simulator over HTTP) goes through it. Through it you can:

- register patients and units;
- submit readings;
- accept, arrive at and complete trips;
- report positions;
- put a unit back in service;
- look up cases, trips and units.

Answers are immutable snapshots (`CaseInfo`, `TripInfo`, `UnitInfo`), never live engine objects.

A scheduled tick runs once a second. It sends units to waiting cases, takes back trips whose crew never answered, then checks each trip on its way in its own transaction: it marks a crew that went silent or stopped moving, and takes the trip back if that lasts.

Web requests arrive on many threads at once, so every method holds one shared lock. A test fires 50 patients at the service from 50 threads while the tick runs: exactly as many units are sent as exist, and none is sent twice.

**REST API.** Phones and screens use the engine over HTTP with JSON:

| Endpoint | What it does |
|---|---|
| `POST /api/patients`, `POST /api/units` | register a patient (name, age, sex, optional emergency contact) or a unit (the hospital or clinic that owns it, and its driver) (201) |
| `GET /api/patients/{id}` | a patient's full record, including the emergency contact |
| `POST /api/readings` | one vitals reading; always 200 with the outcome (`ACCEPTED`, `DUPLICATE`, `TOO_OLD`, ...) |
| `GET /api/units/{id}/trip` | the crew app asks "do I have a job?" (200 with the trip, or 204) |
| `GET /api/units/{id}/backup` | the crew app asks "was a backup sent beside me?" (200 with its unit and minutes, or 204) |
| `PUT /api/units/{id}/position` | the crew phone reports where it is (204) |
| `POST /api/trips/{id}/accept`, `/arrive`, `/complete` | the crew's steps on a trip |
| `POST /api/trips/{id}/transport` | the crew takes the patient to hospital, e.g. `{"needs": ["STROKE"]}`; the engine picks the hospital |
| `PUT`/`GET /api/trips/{id}/handover` | the crew's SBAR handover; the receiving hospital reads it (204 until one is written) |
| `POST /api/trips/{id}/received` | the receiving hospital has the patient: the trip ends, the case closes, the crew is free |
| `POST /api/facilities`, `GET /api/facilities`, `GET /api/facilities/{id}` | the operator adds hospitals and clinics; list or look one up |
| `PUT /api/facilities/{id}/accepting` | a hospital declares diversion (`{"accepting": false}`) or ends it |
| `GET /api/facilities/{id}/units` | a hospital or clinic's own fleet |
| `GET /api/facilities/{id}/inbound` | the pre-alert: patients on their way in, soonest first, with urgency, needs, ETA and latest vitals |
| `POST /api/units/{id}/back-in-service` | an offline unit is ready again |
| `POST /api/cases/{id}/cancel` | the dispatcher calls a case off (`{"reason": "..."}`); its units are freed |
| `POST /api/cases/{id}/send` | the dispatcher sends a unit of their choice (`{"unitId": "als-7", "reason": "..."}`), replacing the engine's choice |
| `POST /api/units/{id}/out-of-service` | the dispatcher takes a unit off duty (`{"reason": "flat tyre"}`); its trip fails and the next unit is sent |
| `GET /api/patients/{id}/vitals?hours=6` | a patient's readings over the last hours (1 to 72), oldest first: the trend lines |
| `GET`, `PUT /api/patients/{id}/record` | the medical record: blood group, allergies, conditions, medicines, reports, and whether a clinician lowered the oxygen target |
| `POST /api/auth/code`, `POST /api/auth/token` | sign in by code: a 6-digit code to any 10-digit number (a new number can then sign up), then the code for a token (`{"phone": "...", "code": "..."}`) |
| `POST /api/auth/password` | sign in with a phone, username or email and a password (`{"identifier": "...", "password": "..."}`) |
| `POST /api/auth/google`, `GET /api/auth/config` | sign in with a linked Google account (409 if not linked yet); the client id the web app needs. All `/api/auth/**` calls need no token |
| `GET`, `PUT /api/me/sign-in` | the signed-in person's own username, email and password |
| `GET /api/control-room` | the control room's phone number, for crews (`null` when none is configured); `GET /api/cases/{id}` also carries the patient's address and phone for the control room and the crew on the way |
| `GET /api/patients/{id}/news2` | NEWS2 for the newest reading: score, band, every factor, and which SpO2 scale was used |
| `GET /api/units/{id}/card` | the control room's hover card for a unit: who is on board, the vehicle, its trip, its connecting line, today's trips and its last breakdown |
| `PUT /api/units/{id}/profile` | the control room sets a unit's vehicle number, staff, equipment and connecting line (409 if another unit has that line) |
| `GET /api/cases/{id}`, `/api/patients/{id}/case`, `/api/units/{id}`, `/api/trips/{id}` | look things up |

Errors use the standard problem format (RFC 9457) with codes that tell a client whether retrying can help: 400 for a bad body, 404 for an unknown id, 409 for a step that is not allowed now (arrive before accept, a duplicate id).

The API is built for **weak mobile networks**. When a crew taps Accept in a tunnel, the server may do the work while the response is lost, so the phone retries. Every step is therefore safe to repeat: accepting, arriving or completing twice answers 200 and changes nothing, and a resent reading is recognised as a duplicate. Only a step that really is out of order is refused, such as a late "accept" for a trip that has already been taken away.

**Live feed.** Screens open `GET /api/live`, a Server-Sent Events stream: one HTTP request whose response never ends, so the server can keep writing to it. A new connection gets the whole picture (every unit, every open case with its location, every trip under way) at once, then again every second. Sending the full picture instead of "what changed" makes the feed self-healing: a screen that missed a message on bad Wi-Fi is correct again a second later, and the browser's `EventSource` reconnects by itself. The picture is copied while holding the engine's lock, but sent only after the lock is released, on its own thread: a laptop whose connection freezes can delay its own updates, but never dispatch. Open streams are closed at shutdown so restarts do not hang.

**Database.** The schema is ready and tested on a real Postgres with PostGIS and TimescaleDB, started in Docker for the test: Flyway applies it, and the tests check that the database itself enforces the rules. Two cases claiming one ambulance at the same moment: the second waits for the first, then loses, with no Java lock involved. A patient cannot have two open cases, a unit cannot have two active trips, and a reading sent twice is refused. "Units within 5 km" uses a spatial index, and vitals live in a time-series table split into one chunk per day. The service itself still runs in memory; connecting it is the next step.

The first database adapters are done: patients, units (with the nearby search) and claims, each a second implementation of a port the engine already uses, so the engine does not change. Each is tested on the real database. A test loads the same 60 random units into the in-memory and the database version and checks that both find the same units, in the same order, from several places in the city; and 20 threads racing for one ambulance through the database still produce exactly one winner. To read a stored case, unit or trip back, the engine gained one small `restore` method per class, which rebuilds an object as it was saved without letting it skip its rules afterwards.

Trips use JPA (Hibernate with Spring Data), next to plain SQL for the rest: trips are a flat table with simple lookups, which Spring Data writes from the method name alone (`findByUnitIdAndStatusIn`), while the claim, the queue and the map searches need SQL written by hand. The two share one database connection pool and one transaction manager. The service now connects to the database at startup and Flyway brings the schema up to date; the engine itself still keeps its state in memory until the last adapters are in.

Cases, the dispatch queue and vitals have their database adapters too, so every part the engine stores now has one. The queue is a flag on the case itself, and taking the most urgent case is a single statement that also locks it, with `FOR UPDATE SKIP LOCKED`: a second worker asking at the same moment gets the next case at once instead of waiting or getting the same one, which a test shows with two connections. Every vitals reading is kept (the history is what a future model would learn from); a missing measurement stays missing rather than turning into 0.

**The engine now runs on Postgres.** The service plugs the database adapters into the same engine (the change was one configuration class), and every request is one all-or-nothing transaction: dispatching a case (take it off the queue, claim the unit, create the trip, mark the case responding) either happens completely or not at all, so a crash halfway can never leave an ambulance claimed with no trip. The transaction is opened and committed inside the service's lock, so the next request always sees the previous one's committed result. A test stops the whole application in the middle of a trip and starts a new one: the trip, the unit and the case are all still there, and the crew can finish the job.

**Hospitals and clinics** have started, in the engine: a registry of facilities and the choice of where a patient goes. A stroke patient goes to the nearest hospital with a stroke unit, even if a hospital without one is closer; a hospital that is full (on diversion) is skipped while another suitable one is accepting. Clinics are registered next to hospitals because units are based there, but a patient is never taken to one. Each unit can belong to a hospital or clinic. Hospitals will be added by the operator, not sign up themselves, so a fake hospital can never receive patients; each hospital then manages its own diversion status and its own ambulances, doctors and nurses, and sees the patients coming in.

The trip's second leg works in the engine too. When the crew decides the patient needs hospital care, they say what is needed (for example a stroke unit) and the engine picks the hospital from where the ambulance is and records it on the trip; the ambulance stays busy until the handover, and is then free again as after any trip. Only the main ambulance can carry a patient, never a nurse or a first responder, and while the patient is on board the ambulance can never be taken for another case.

The database knows about hospitals too. A new migration adds the facilities table, each unit's base, and the trip's hospital and needs, without touching the existing data. The database enforces the same rules as the code: a clinic can never accept patients, a transport always has a hospital, and an ambulance carrying a patient can never be given a second trip.

The hospital side is open over HTTP: the operator registers hospitals and clinics, a hospital switches its own diversion, units can be registered with their base, and the crew tells the service it is taking the patient in. The answer says which hospital was chosen. Every step is safe to repeat on a weak network, and the live feed now includes the hospitals with their diversion status.

Each hospital also sees its own fleet and a **pre-alert** of the patients on their way in: how urgent each one is, what they need (for example a stroke team), where the ambulance is, an estimated arrival time and their latest vitals. The arrival time is the drive time by road from the ambulance's live position, in the traffic right now and with the siren on, so it counts down as the ambulance reports in, and the patient leaves the list at the handover.

**People.** Every unit belongs to a hospital or clinic and has a driver with a phone number, every patient has a name, age and sex (and optionally an emergency contact), and every hospital has a phone number. The engine never uses any of this to dispatch; it is there for the people: the control room can call the driver, and the hospital's pre-alert reads "Asha Rao, 68, F" instead of an id. All of it is synthetic, and it is not protected yet: anyone who can reach the service can read it until the security step.

**The simulator drives the real service.** A synthetic city laid over real Bangalore (six hospitals and four clinics with made-up names at real neighbourhoods such as Koramangala, Jayanagar and Whitefield) now runs against the running service over HTTP, exactly like real devices would: wearables post readings, crew apps hear about their trips from the live feed and accept, report positions, arrive and complete. The service does all the deciding and keeps everything in Postgres. The city runs sped up, but everything it sends carries real time, because the service's rules (60 seconds to answer, 30 seconds of silence) are in real seconds. An end-to-end test starts the real application and checks that a simulated patient goes from first reading to a closed case.

The crews take serious patients to hospital: after their time on scene, an ambulance with a HIGH or CRITICAL patient says what the patient needs (for example a stroke unit, or paediatrics for a child), the service picks the hospital, and the ambulance drives there and hands over. The patient's vitals stay real all the way in, so the hospital's pre-alert shows what is coming. Afterwards every unit drives back to its own hospital or clinic, available for new calls on the way.

**A live map.** The simulator also has its own map, a single page served by the service (`map.html`) that shows the city on real OpenStreetMap streets as it runs. It is a demo tool for watching the simulation, not part of the product; it asks for a sign-in like everything else. The control room in the web app is the real map.

**Routing: Bangalore's real roads as a graph.** Without roads, everything would be measured in straight lines, so the nearest ambulance "as the crow flies" can be on the wrong side of a lake. The `dispatch-routing` module turns OpenStreetMap's road data for Bangalore (about 400,000 road points and 860,000 one-direction road pieces, one-way streets and roundabouts included) into a compact graph stored in arrays, keeps only the part where every point can be driven to and back (98.8% of it), and can snap any address to the nearest road. The fastest route on it works too, with Dijkstra's algorithm and A* written from scratch, minimising travel time rather than distance (a longer main road beats a shorter lane). On the real graph, Koramangala to Jayanagar is 3.5 km as the crow flies but 6.5 km and 8.4 minutes by road, found in about 5 ms; right across the city, Electronic City to Hebbal, takes about 50 ms. A* finds exactly Dijkstra's answer while exploring 1.7 to 2.2 times fewer junctions; a better estimate (landmarks) is planned to cut that much further. Traffic is modelled too: roads slow down by time of day on a Bangalore weekday curve (main roads at 40% of their speed at the 6 pm peak, lanes much less), incidents can jam or close an area, and an ambulance with its siren on moves faster than the traffic but never faster than is safe. Live traffic is paid data, so this is a model the router plugs into the same way. On the real graph the same Koramangala to Jayanagar trip takes 8.4 minutes at 3 am on the main roads, but 15.6 minutes at 9:30 on a different, shorter route through smaller roads (12 minutes for an ambulance), and a closed road is simply driven around. **The engine now decides by road.** The five nearest free units are re-ranked by drive time in the current traffic, so the ambulance that gets there first is sent, not the one closest as the crow flies; the first-responder check, the choice of hospital and the hospital's arrival estimate use drive times too. The engine only asks "how long from here to there?", so it still runs on straight lines in the tests and the simulator, and the service falls back to them (with a warning) if the road graph file is missing. **And the city now drives on the roads too.** The service answers "what is the way from here to there?" (`GET /api/route`), and the simulated crews ask it for every leg, to the patient, to the hospital and home, the way a crew's phone asks for navigation. Each unit drives its route at the route's own pace, so it arrives when the service's estimate said it would. The map draws the road still ahead of each unit, shrinking as it drives. Jams and closures can be added and removed while the city runs (`/api/incidents`); the map shows them as circles, and routes planned from then on go round them (a unit already on its way keeps its route for now).

**The web app.** A React + TypeScript app in `web/` has a landing page, sign-in, sign-up and four faces: control room, crew, hospital and member. Colour is kept for urgency and alarms, so a critical patient waiting for a unit stands out at a glance. Every face has a dark and a day look (Light, Dark or Same as phone).

**The control room.** Five pages share one live feed. **Live** shows the queue, the map and the picked case on one screen, with the recommended unit (the nearest free one of the type the urgency gets) one press away and a reason written for the record. **Cases** puts the queue beside the patient's file, **Fleet** lists every unit with its crew, vehicle and connecting line, **Hospitals** has the diversion switches and who is on the way, and **Roads** adds and removes closures and jams by clicking the map. New critical alerts sound an alarm (mutable), and alerts stay until acknowledged. The keys A, S, C and Esc acknowledge, open send, open cancel and go back; no key ever sends anything by itself. The dispatcher can override the engine (cancel a case, send a different unit, take a unit out of service), each with a reason.

**Every role has its own screen.** The **patient file** has the vital signs now and their trends, the medical record and what has happened in the case. The **hospital** lists patients on the way, soonest first, with the picked one large: countdown, needs, record, vitals and handover; going on diversion and "Patient received" ask first. The **crew's phone** says where to go and how many minutes it is by road, and shows one next step. The **member's phone** shows how they are, their readings, their people and, during a call, who is coming.

Known gaps are listed in [BACKLOG.md](BACKLOG.md).

**Scoring is NEWS2**, the National Early Warning Score 2 of the Royal College of Physicians (2017), the standard UK hospitals use to spot a patient getting worse. Seven measurements (breathing rate, oxygen saturation, being on oxygen, blood pressure, pulse, consciousness, temperature) each get 0 to 3 points by how far they are from normal. A total of 7 or more sends an advanced ambulance, 5 or 6 any ambulance, a single measurement scoring 3 a nurse, and anything lower is watched. A measurement the device did not send scores 0 and is listed as not measured, so a low score is never mistaken for a complete one.

**Signing in.** Every call outside `/api/auth/` needs a signed token (JWT). There are three ways to get one. A **code**: 6 digits, good once, for five minutes, thrown away after five wrong guesses; any 10-digit number gets the same answer, so nobody can find out which numbers have accounts, and requests are limited per number and per address (in this demo the code goes to the service's log, not SMS). A **password**, with a phone, username or email: at least 8 characters, stored only as a BCrypt hash, with tries limited per account and per address; changing it needs the old one unless you signed in with a code in the last 15 minutes. **Google**, only when `MEDIDISPATCH_GOOGLE_CLIENT_ID` is set: the service checks Google's ID token, and the account is linked after one code sign-in. Email addresses are not verified yet. A token lasts 12 hours; a patient who ticks "Keep me signed in" gets 30 days, kept after the tab closes, while everyone else's stays in the tab. There is no way to revoke a token before it expires.

**Who sees what.** The control room sees the whole city. A hospital sees its own arrivals and can read a patient's file while they are on their way and for 30 days after; MediDispatch keeps the file, and every look by a hospital or crew is written down. A crew sees only its own call. Anything else is refused in plain words. Each simulated patient gets a medical record from one of five profiles (generally healthy, high blood pressure and diabetes, heart failure, COPD, asthma). A patient signs in with their own phone and sees only themselves, plus what their people share. A patient's wearable sends readings with its own key, made when it is paired and stored only as a hash.

**Installable.** `web/public/manifest.webmanifest` and a service worker (`web/src/pwa/sw.js`, built in production only) let the app be added to a home screen and open with no network. The worker never touches `/api`, so no personal data is cached and no call for help is queued; offline, every screen says to call 108. On a phone this needs HTTPS. Installing and offline use have not yet been tried on a real phone.

**Anyone can make an account.** There is one kind of account for everyone: type a phone number, enter the code, and a new number goes through three short steps. **About you** asks for the name, date of birth, blood group, allergies, long-term conditions and, if they like, insurance, and the home is taken from the phone's location, because that is where the ambulance will come. **Your band** lists the wearables; only approved bands can be paired, the rest say "Being tested" (a demo band shows how pairing will look), and nobody needs one: readings can be typed in. **Your people** sets the emergency contact. A password can be set at the end or later in Settings. Codes are limited to three an hour per number.

**Asking for help.** On the member's home screen there is one big button: hold it for a second and a half, and a 10-second countdown starts, with "Cancel, I'm all right" in case it was a mistake. At zero, help is sent to where the phone is (or home, if the phone won't share its location). The case counts as urgent and stays open even if the band's next readings look calm, because the person asked. The "help is coming" screen works like a ride app: the ambulance drives along the map and turns with the road, a box shows the minutes, and a sheet that pulls up and down shows who is coming (the driver's first name and phone, only while they are on the way), a button to call the emergency contact, and a way to cancel until the crew arrives. Once the patient is in the ambulance, the map shows the hospital and the patient's dot rides along. The control room and the patient see the same grey map.

**Readings without a band.** Members without a band can type in a reading from a meter at home (blood sugar, blood pressure, pulse, oxygen, temperature) and add a photo of the meter screen as proof, and say each morning how they slept. The app tells them straight away what the number means. A dangerous number brings up the help button, but a typed reading never sends an ambulance by itself, so a typo can't. The Vitals tab shows everything by day, with a week's chart and the normal range shaded.

**My people.** Members invite family and friends by phone number and choose, person by person, whether each one sees their location, medical record and insurance; vitals and a call for help are always shared. The My people tab shows everyone on a map and in a list, the one who needs attention first, and Home turns red when one of them asks for help. On a laptop the app gets a macOS-style dock of colourful tiles that swell under the mouse (the control room too) and Home spreads into three columns: who we call, what the crew will see, the week's blood sugar and sleep, your people's map and what happened today.

**The case chat.** Every call for help gets one shared thread for the patient, their family, the crew on the way and the control room. The app adds its own lines as things happen ("ALS-3 is on its way", "ALS-3 has arrived"), everyone has quick replies, and when the patient taps "I feel worse" the control room sees it in red. A message never sends an ambulance by itself. The thread closes with the case.

**First impressions.** Anyone who opens the site without signing in sees a landing page: the app on a phone with an ambulance on its way, and Bindu, the pixel mascot. Bindu also lives in the member app, where she stays out of the way while help is counting down or coming and when a reading is off.

**Handover to the hospital.** On scene or on the way in, the crew writes a handover in SBAR order (situation,
background, assessment, recommendation) plus what was given in the ambulance; saving again adds to it during the
ride. The hospital reads it on the patient's arrival card, next to the countdown, the vitals and the medical record,
and only the hospital the patient is going to can see it. When the patient is in its hands, the hospital presses
"Patient received": the trip ends, the case closes and the crew is free for the next call. The simulator's crews
write one too, made from each patient's record.

**Children.** A children's hospital is only ever sent children, a patient under 16 always gets paediatric care, and
children are not scored with NEWS2 (an adult score would call a healthy child's fast heartbeat an emergency); their
screens say "No NEWS2" instead of showing adult colours.

**The control room at a glance.** The case card lies over the map on a wide screen, so the queue stays in view;
ambulances are counted apart from nurses and doctors ("1 of 12 ambulances free"), and NEWS2 is explained in the same
words everywhere ("NEWS2 5 or 6 is High, 7 or more is Critical").

Each patient also has a **medical record**: blood group, allergies, long-term conditions, medicines and past reports, so the crew and the hospital know, for example, not to give penicillin. For patients whose doctor set a lower oxygen target (some people with chronic lung disease live at 88 to 92%), NEWS2 switches to its second oxygen scale, so their normal reading is not an alarm every 30 seconds. It is a faithful demonstration of the method, not a certified medical device.

## Roadmap

**Core engine (pure Java)**
- [x] Vitals model with validation
- [x] Risk assessment model and scorer interface
- [x] Case and resource state machines
- [x] Ports and in-memory adapters (queue, resources, claims, patients)
- [x] Dispatcher with atomic claiming
- [x] Case repository and case manager
- [x] Assignment as an entity with a lifecycle
- [x] Resource release and case completion
- [x] Event publisher port and domain events
- [x] Timeouts and automatic reassignment
- [x] Explicit unit failure (`onFailed`): breakdown or "cannot complete" reroutes the case to another unit
- [x] Live trip monitoring: a unit that stops moving or loses signal while en route is declared lost and replaced
- [x] Preemption of lower-priority responses
- [x] Response decider (escalation ladder)
- [x] First responders: a nurse or doctor sent alongside the ambulance for critical cases
- [x] Single entry point for readings (`VitalsProcessor`)
- [x] Patient and unit simulator (console, with injected failures and a report)
- [x] Upgrade the response when a case gets worse (found by the simulator)
- [ ] The other known gaps in [BACKLOG.md](BACKLOG.md)
- [x] Simulator window (JavaFX): the city, patients and units moving live
- [x] Live, endless simulator: random illnesses and failures, repaired units back in service, one engine thread plus agent threads
- [x] The simulator driving the running service over HTTP, as a Bangalore city
- [ ] Scorer comparison in the simulator (once a second scorer exists)
- [x] NEWS2 scoring, with oxygen and missing measurements
- [x] Medical record (blood group, allergies, conditions, medicines, reports) and NEWS2 SpO2 scale 2
- [ ] Trend analysis, personal baseline, context

**Application layer**
- [x] Spring Boot service: the engine wired as beans, one front door (`DispatchService`), the scheduled dispatch loop
- [x] REST API with error mapping and idempotent requests
- [x] Live feed for screens (server-sent events)
- [x] Database schema: Postgres + PostGIS + TimescaleDB, Flyway, tested with Testcontainers
- [x] Database adapters for patients, units (nearby search) and claims
- [x] Trips on JPA; the service connects to the database and migrates it at startup
- [x] Database adapters for cases, the dispatch queue and vitals
- [x] The engine running on Postgres (one transaction per request); a trip survives a restart
- [x] Hospitals and clinics: registry and destination choice (engine)
- [x] Hospitals: transport to hospital, hospital endpoints, pre-alert
- [x] The simulator driving the running service over HTTP, carrying on with the same city on every run
- [x] Web app skeleton (React + TypeScript): the four faces, read-only, live control room
- [x] Control room: live map, alerts, case card, operator overrides
- [x] Patient file, hospital arrivals, crew and patient phone screens
- [x] Medical record on the crew, hospital and patient-file screens
- [x] Children's hospitals take only children; under-16s get paediatric care and are not scored with NEWS2
- [x] Handover to the hospital (SBAR, written by the crew) and "patient received", which closes the case
- [ ] Hospital beds and teams
- [x] Installable web app (manifest, service worker, offline "Call 108" bar); not yet tried on a real phone
- [ ] Crew phone: GPS from the phone, steps queued while offline
- [x] Login with a phone code and a signed token (JWT) on the service and the simulator
- [x] The web sign-in page: phone, then code
- [x] Patients sign in with their own phone; wearables send readings with their own key
- [x] Anyone can make an account: about you, band, emergency contact
- [x] Home and Settings for members; hold for help with a 10-second countdown; a ride-app style "help is coming" map
- [x] My people and typed readings with photo proof
- [x] On a laptop: a dock and a three-column Home
- [x] The case chat
- [x] A landing page, five colour themes and one colour per vital
- [x] Makeover: the member side redesigned (dark and day) with Bindu; the control room rebuilt as Live, Cases, Fleet, Hospitals and Roads; a new hospital arrivals board
- [x] Sign-in with a password (phone, username or email), optional Google, "Keep me signed in"
- [x] Roles and what each may see: each hospital and crew only their own, every look at a patient's file logged
- [x] Docker Compose for the whole stack: one command runs the database, service, web app and the simulated city
- [ ] Weak-network testing

The full plan is in [PLAN.md](PLAN.md).

## Designed, next

These are worked out but not built yet. Each fits into the code as it stands, without a rewrite.

- **Hospital beds and teams.** A hospital tells us, live, how many emergency beds, resus bays and ICU beds it has free
  and whether its cath lab and stroke team are on. The destination choice then prefers a hospital that can take the
  patient now, not only one that has the right department. It plugs into `DestinationChooser`, which already ranks
  hospitals by drive time, specialty and diversion.
- **The crew phone on its own.** The web app already installs and opens offline. Still to do: the phone reports its
  own GPS position (today the simulator does), and crew steps taken without a signal are queued and sent when it comes
  back. Every crew step is already safe to repeat, which is what makes such a queue safe. A call for help is never
  queued.
- **Push notifications**, so a closed app still hears about an alert.
- **"No contact" for patients.** When a patient's band stops sending, or a member asks for help and then stops answering, the
  control room sees it as its own state, with a call-back button, instead of a case that just stays quiet. (For crews it is built: see the trip monitor.)
- **Hardening the Docker stack.** The one-command Compose stack is built (see "Getting started"); for a real server
  it still needs HTTPS in front, real secrets instead of the development defaults (the database password is plain
  text in the file), the login-code limit reading the real client address, and no demo code.
- **Events to other systems.** Today every engine event is handled inside the one application, in the same database
  transaction as the change that caused it (for example, the lines the app writes into the case chat), so nothing is
  lost and no queue is needed. Once something outside must hear about events (SMS and push messages, analytics,
  another city's system) or the service runs as several copies, events go through an **outbox**: a table written in
  the same transaction, and a small relay that forwards it to a message broker such as Kafka. The `EventPublisher`
  port is where that plugs in; the engine does not change.
- **Also later:** confirming email addresses, real SMS for login codes and invites, pairing real bands once each model has been
  tested against medical machines, a children's score (PEWS) instead of "no NEWS2 under 16", trend and personal
  baseline scoring, faster routing with landmarks (ALT), and weak-network testing.

## Getting started

### The quickest way: everything in Docker

Only Docker Desktop is needed. From the project folder:

```bash
cp .env.example .env                                   # the demo login code and the control-room phone
docker compose up -d --build                           # database, service, web app and the simulated city
```

Open **http://localhost:8000** and sign in as the control room with `+91 98450 12345` and the code from `.env`
(`246810`). The first build downloads the base images and libraries (5 to 10 minutes); later starts take seconds.
`docker compose up -d --build db service web` starts the same without the simulated city. `docker compose logs -f
service` shows the service's log (login codes are printed there when no demo code is set), `docker compose down` stops
it all and keeps the data, and adding `-v` wipes the data too. For road routing, put the road graph built by
`ImportBangalore` at `data/bangalore.graph`; without it the service routes in straight lines. `docker compose up -d db`
starts only the database, for running the service from an IDE (port 8080 is then the IDE's: run one at a time).

How it fits together: nginx in the `web` container serves the built React app and forwards `/api` to the `service`
container, so the browser sees one address; the service reaches Postgres as `db:5432` on the compose network; the
simulator waits until the service answers. The Java images are built in two stages (Maven and a JDK to compile, then
only a Java runtime and the jar), so nothing but Docker is needed on the machine.

### Running from the source
**Requirements:** JDK 21 and Maven (or an IDE with Maven support, such as IntelliJ IDEA), and Docker Desktop running for the database tests.

```bash
git clone <this-repository>
cd medidispatch
mvn test
```

The service starts with `DispatchServiceApplication` in `dispatch-service` and listens on port 8080. Every call under `/api` needs a token, so first sign in as the control room (the demo code must be set on the service, for example `MEDIDISPATCH_DEMO_CODE=246810`; see "Logging in" below). A unit also needs a base (a facility that exists) and a driver:

```bash
curl -X POST localhost:8080/api/auth/code -H "Content-Type: application/json" -d '{"phone":"+91 98450 12345"}'
TOKEN=$(curl -s -X POST localhost:8080/api/auth/token -H "Content-Type: application/json" \
     -d '{"phone":"+91 98450 12345","code":"246810"}' | sed 's/.*"token":"\([^"]*\)".*/\1/')
curl -X POST localhost:8080/api/facilities -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
     -d '{"id":"clinic-1","name":"Test Clinic","kind":"CLINIC","position":{"latitude":28.62,"longitude":77.21},"phone":"+91 11 4000 0001"}'
curl -X POST localhost:8080/api/units -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
     -d '{"id":"u1","type":"NURSE","position":{"latitude":28.62,"longitude":77.21},"baseId":"clinic-1","driver":{"name":"Asha Nair","phone":"+91 98450 11111"}}'
```

To watch the live feed, keep this running in a terminal (`-N` prints data as it arrives; on Windows type `curl.exe`, since `curl` in PowerShell is a different command):

```bash
curl -N localhost:8080/api/live -H "Authorization: Bearer $TOKEN"
```

A local database (Postgres with PostGIS and TimescaleDB) starts with `docker compose up -d db` (port 5433 on your machine, so it does not clash with a locally installed Postgres on 5432; database, user and password are all `medidispatch`; `docker compose down -v` wipes it). Start it before the service: the service connects at startup and Flyway brings the schema up to date (on a server, set `DB_URL`, `DB_USERNAME` and `DB_PASSWORD` instead). Everything is stored there, so the service can be restarted without losing anything. The other way to watch it is the live simulator window (it runs the engine in memory, without the service): run `SimulatorLauncher` in `dispatch-sim-fx` (in IntelliJ, press the run button next to `main`, or `mvn javafx:run` inside `dispatch-sim-fx` after `mvn install` at the root). Run `SimulatorLauncher`, not `SimulatorApp`: starting JavaFX through a plain `main` avoids the "JavaFX runtime components are missing" check.

To run the Bangalore city against the real service: start the database (`docker compose up -d db`), set the same login environment variables on both the service and the simulator (in IntelliJ, Run, Edit Configurations, Environment variables: `MEDIDISPATCH_DEMO_CODE=246810;MEDIDISPATCH_OPERATOR=+91 98450 12345`; any 6 digits will do, as long as both match), start the service (`DispatchServiceApplication`), then run `HttpSimulatorMain` in `dispatch-sim` (optional arguments: the service address, default `http://localhost:8080`, and the speed, default 10). In IntelliJ, reload the Maven projects once first (the simulator uses Jackson), and use the run configuration's Program arguments for the speed (for example `http://localhost:8080 30`). It prints a status line every 10 seconds; at speed 10 the first patient reaches a hospital after about four or five minutes. While it runs, type a command in its console (in IntelliJ, the Run window) and press Enter: a number from 1 to 300 sets the speed, `p` pauses (the service keeps real time, so crews on a trip show "no contact" after about 30 seconds, and backups are sent about a minute later), `r` resumes, `s` prints the status and `q` quits. Every API call now needs a login token (see "Logging in" below), so `curl` needs `-H "Authorization: Bearer <token>"`: `curl.exe -N localhost:8080/api/live` shows the live picture, `curl.exe localhost:8080/api/facilities/blr-h-jayanagar/units` a hospital's fleet, and `curl.exe localhost:8080/api/facilities/blr-h-jayanagar/inbound` its pre-alert, with the ETA counting down. Running it again carries on with the same city (fixed seed): nothing is registered twice, cases and readings are kept, units left offline are put back in service and patients left on the way to hospital are handed over. A database holding a different city is refused; to start afresh, `docker compose down -v`, then `docker compose up -d db`, then restart the service. To watch it, open the control room in the web app. To close a road while it runs: `curl.exe -X POST localhost:8080/api/incidents -H "Content-Type: application/json" -d '{\"id\":\"silk-board\",\"position\":{\"latitude\":12.917,\"longitude\":77.623},\"radiusMetres\":300,\"speedFactor\":0}'` (a speed factor between 0 and 1 makes a jam instead; `curl.exe -X DELETE localhost:8080/api/incidents/silk-board` reopens it).

The road graph is not in git (it is large and can be rebuilt). To build it: download Bangalore's drivable roads from the Overpass API into `data/bangalore-roads.json` (the query is below), then run `ImportBangalore` in `dispatch-routing` with the project root as the working directory; it writes `data/bangalore.graph` and reports how much of the network it kept.

```
[out:json][timeout:300];
way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street)(_link)?$"]
   (12.83,77.48,13.10,77.78);
(._;>;);
out body;
```

Send it to `https://overpass-api.de/api/interpreter` (about 64 MB of JSON). Map data © OpenStreetMap contributors (ODbL).

For the numbers only, run `SimulatorMain` in `dispatch-sim` (pass a number as the program argument to use another seed). It prints a report like this:

```
MediDispatch simulation, 120 min simulated
Readings: 6000 (0 ignored)

Band       Cases  Served   Avg wait   Max wait  Avg response  Max response
CRITICAL       7       7    0.0 min    0.0 min      11.2 min      18.7 min
HIGH           4       4    0.0 min    0.0 min       5.0 min       6.8 min
MEDIUM         2       2    0.0 min    0.0 min      11.7 min      19.8 min

Timeouts 0, failures 1, preemptions 0, cases reassigned 1, responses upgraded 6
First responders sent 7, arrived before the ambulance 4, average lead 9.1 min
Cases still open at the end: 0
```

To see the engine in code, read a test: `FullLifecycleTest` wires the whole engine to in-memory adapters and plays out two emergencies that share one ambulance, ending with the ordered list of events the engine announced. `DispatcherTest` covers the dispatch rules in detail.

A minimal example of the engine wired by hand:

```java
CaseQueue queue = new InMemoryCaseQueue();
PatientRepository patients = new InMemoryPatientRepository();
ResourceRepository resources = new InMemoryResourceRepository();
ResourceClaimer claimer = new InMemoryResourceClaimer();
AssignmentRepository assignments = new InMemoryAssignmentRepository();
EventPublisher publisher = new InMemoryEventPublisher();
ResponseDecider decider = new LadderResponseDecider();

Dispatcher dispatcher = new Dispatcher(queue, patients, resources, claimer,
        assignments, decider, publisher, Clock.systemUTC(), 20.0);   // search radius in km

Optional<Assignment> assignment = dispatcher.dispatchNext();
```

### The web app

Requires Node.js. With the service running on port 8080:

```
cd web
npm install
npm run dev      # http://localhost:5173
npm test
```

The dev server forwards `/api` to the service, so the browser talks to a single address.

## Repository layout

```
medidispatch/
  pom.xml                     parent build
  docker-compose.yml          local database: Postgres + PostGIS + TimescaleDB
  docs/                       TECHNICAL.md (this guide), PLAN.md (detailed plan), BACKLOG.md (known gaps), screenshots/
  dispatch-core/              pure-Java engine
    src/main/java/com/medidispatch/core/
      domain/                 Case, Resource, Assignment, Patient, Location, VitalsReading, RiskAssessment, ...
      scoring/                RiskScorer and its implementations
      response/               ResponseDecider, ResponsePlan and the escalation ladder
      engine/                 VitalsProcessor, Dispatcher, CaseManager, AssignmentManager, TimeoutMonitor, UnitTracker, TripMonitor, ResponseRecovery, Preemptor, SupportDispatcher, BackupDispatcher, DispatchCoordinator (more to come)
      event/                  domain events the engine announces
      port/                   interfaces the core needs from the outside world
      memory/                 in-memory adapters for tests and the simulator
    src/test/java/...         unit, concurrency and scenario tests
  dispatch-sim/               console simulator: a fake city running on the real engine
    src/main/java/com/medidispatch/sim/
                              EngineParts (wires the engine), Simulation (planned two-hour run, step by step),
                              LiveSimulation, LiveEngine, LivePatient, LiveUnit, LiveConfig, ScaledClock (live,
                              endless, threaded), SimulatedPatient, SimulatedUnit, SimulationConfig, CityMap,
                              MetricsCollector, SimulationReport, WorldSnapshot, EventLog, SimulatorMain
  dispatch-routing/           road network and routing: OpenStreetMap import, graph in arrays, cleanup, snapping
    src/main/java/com/medidispatch/routing/
                              RoadClass, RoadGraph, GraphBuilder, OverpassImport, GraphCleanup, NearestNode,
                              GraphFile, ImportBangalore (one-off: JSON -> data/bangalore.graph), Router (Dijkstra,
                              A*), TrafficProfile, TrafficModel, Incident, RoadTravelTime (the engine's drive times), Drive
  data/                       downloaded map data and the graph built from it (not in git; see Getting started)
  dispatch-sim-fx/            JavaFX window for the simulator
    src/main/java/com/medidispatch/sim/fx/
                              SimulatorLauncher (run this), SimulatorApp (window and animation loop), MapView (canvas
                              map), SidePanel (controls, counters, log, report), MapProjection, Viewport (pan and
                              zoom), Selection (details of a clicked dot), Theme (light and dark)
    src/main/resources/...    simulator.css
  dispatch-service/           Spring Boot application around the engine
    src/main/java/com/medidispatch/service/
                              DispatchServiceApplication, EngineConfig (builds the engine as beans),
                              DispatchService (the front door and dispatch loop), CaseInfo, TripInfo, UnitInfo,
                              ReadingResult, LiveSnapshot, NotFoundException
      api/                    PatientController, UnitController, TripController, request records
                              (PatientRequest, UnitRequest, Coordinates), ApiErrors (exceptions to status codes)
      live/                   LiveFeed (server-sent events: the whole picture every second)
      persistence/            database adapters: JdbcPatientRepository, JdbcResourceRepository,
                              JdbcResourceClaimer, DbTime (plain SQL); JpaAssignmentRepository, TripEntity,
                              TripJpaRepository (JPA); JdbcCaseRepository, JdbcCaseQueue,
                              JdbcVitalsRepository (plain SQL)
    src/main/resources/db/migration/
                              V1__init.sql to V16__credentials.sql (the database schema, applied by Flyway)
  web/                        React + TypeScript app (control room, crew, patient, hospital)
```

## Testing

About 1,200 Java test methods (more once parameterised cases are counted) and about 220 web tests; run them with `mvn test` (Docker must be running) and `npm test` in `web/`. Every component is covered, including:

- exhaustive state-machine tables (every legal and illegal transition),
- boundary and edge cases for validation and scoring,
- **concurrency tests**: 100 threads race to claim one ambulance in memory, and 20 threads on separate connections do the same against a real Postgres; exactly one wins each time,
- scenario tests for the dispatcher (priority ordering, wrong unit types, units out of range, fallback when a unit is already claimed, retry when none is available),
- a full-lifecycle test that runs a reading all the way to a closed case and a reused ambulance, and asserts the exact ordered list of events,
- "nothing happens" tests: repeating an assessment, or attempting an illegal move, changes no state and publishes no events,
- time-based tests driven by a controllable clock, so "the unit stayed silent for 60 seconds" runs instantly, including the recovery scenario where the nearest ambulance goes silent and the next one is sent.

- end-to-end simulator tests: whole two-hour runs where every unit sent arrives, and runs with 20% of each failure where the engine times out, fails and replaces units on its own,
- live simulator tests that run the real threads at 300x for a few seconds: cases are served, no unit times out or fails when none misbehaves, no job on the engine thread throws, failed units go offline and come back, pausing freezes time and `stop()` ends every thread; the sped-up clock is tested with a fake time source,
- window logic kept out of the UI classes so it can be tested: the map projection (north up, corners, scale), pan and zoom, what a click selects, and the themes,
- service tests: Spring builds every engine part exactly once; a patient goes from first reading to closed case through `DispatchService`; and 50 threads hit the service while the dispatch loop runs, without a unit ever being sent twice,
- API tests over HTTP (MockMvc): the whole story from registration to closed case, a step out of order is 409 and a repeated step is 200, a resent reading is a duplicate, and every unknown id is 404 and every broken or impossible body is 400,
- a live-feed test over a real network connection: a real server on a random port and Java's HTTP client reading the stream line by line as it arrives, checking that the first picture comes at once and that a new unit shows up in a later message,
- database schema tests on a real Postgres in Docker (Testcontainers): two connections race to claim one ambulance and the second waits on the row lock, then loses; the database refuses a second open case, a second active trip, an unknown status and a duplicate reading; a unit 2 km away is found within 5 km and one 20 km away is not,
- database adapter tests on the same real database: every field survives the round trip, saving a unit never undoes its claim, 20 threads race for one ambulance and exactly one wins, and the database search gives the same units in the same order as the in-memory one for a random fleet of 60,
- JPA tests for trips (a Spring "slice" that starts only the database layer, each test rolled back): every lookup the engine uses, and a second active trip for one ambulance refused by the database at the moment it is saved,
- queue, case and vitals adapter tests: the same ordering as the in-memory queue, a case that was never saved cannot be queued, saving a case never takes it out of the queue, two workers taking cases at the same moment get different ones without waiting, a second open case for one patient is refused, and missing measurements come back as missing,
- the whole service test suite running on Postgres, including 50 threads hitting the service while the dispatch loop runs (each unit sent exactly once), and a restart test that stops the application in the middle of a trip, starts a new one and finishes the trip.

- role and handover tests with real tokens: each hospital and crew sees only its own, only the crew writes a handover, only the receiving hospital reads it or marks the patient received, and a repeated "received" is harmless; the simulator test drives a small city through the real service with zero errors, and a second run carries on with the same city.

At the last test reports (16 Dec): 748 core, 112 simulator, 22 window, 78 routing and 309 service tests in Java. The web app has its own suite (`npm test`).

Planned: simulator-driven load tests.

## Safety, privacy and fairness

- **Not for clinical use.** Synthetic data only. Scores and decisions here have no medical validity.
- **Established methods, not invented medicine.** Scoring is built on published early-warning scores, cited in the scoring specification.
- **Privacy by design.** Even with synthetic data, the system is designed as if it handled real health data: role-based access, audit logging of every patient-record access, and encryption in transit and at rest.
- **Fairness.** Age and conditions are meant to raise appropriate attention, never silently lower it. This is covered by dedicated scenario tests.
- **Safe degradation.** If scoring is unavailable, the system falls back to the last known risk plus a conservative default. It never goes silent.
- **Alert fatigue.** Hysteresis and cooldowns prevent a patient on a band boundary from flooding responders with alerts.
