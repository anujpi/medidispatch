# MediDispatch

**Help that comes before you call.** MediDispatch watches the vital signs of people at risk, notices when someone is
getting worse, and sends the right help (a nurse, an ambulance, a specialist hospital) to the person who needs it
most, first.

> **A student project and a simulation.** Every patient, reading and ambulance here is made up. MediDispatch is not a
> medical device and must never be used for real emergencies. In India, call **108**.

![The MediDispatch landing page: "Help, one press away", with a phone showing an ambulance on its way](docs/screenshots/landing.png)

---

## Contents

- [Why we built it](#why-we-built-it)
- [One emergency, start to finish](#one-emergency-start-to-finish)
- [Four apps, one system](#four-apps-one-system)
- [What makes it different](#what-makes-it-different)
- [Try it](#try-it)
- [How it's built](#how-its-built)
- [Status and what's next](#status-and-whats-next)
- [Credits](#credits)

---

## Why we built it

Emergency help usually starts with a phone call. That has two problems:

1. **It's late.** For an elderly person living alone, or someone with heart or lung disease, the warning signs show in
   their breathing, pulse and oxygen long before anyone thinks to call. Sometimes nobody calls at all.
2. **It's uneven.** When there is one free ambulance and three calls, who goes first depends on how each emergency is
   described over the phone, not on how sick each person really is.

MediDispatch flips this around. A wearable band sends a person's vitals every minute. The system scores them with
**NEWS2**, the early-warning score that UK hospitals use. When the score says someone is in trouble, help is on its
way, ranked by how sick they are.

## One emergency, start to finish

Asha, 68, lives alone in Jayanagar. She has high blood pressure and is allergic to penicillin.

1. **Her band notices.** Over a few minutes her breathing speeds up and her oxygen drops. Her NEWS2 score climbs to
   9, which is critical.
2. **The system decides.** It opens a case, puts her at the top of the queue and picks the advanced ambulance that
   will **reach her soonest by road** in today's traffic. That isn't always the nearest one in a straight line. A
   nurse who is closer is sent too, so care starts earlier.
3. **Everyone sees it.** Asha's phone shows the ambulance driving to her on a map, like a ride app. Her daughter, who
   is in Asha's "My people", gets a red alert. The control room sees the case on its live map.
4. **The crew takes over.** The crew's phone shows where to go and one big button for each step. On scene they decide
   she needs a cardiac team. The system picks the nearest hospital that has one and isn't full.
5. **The hospital gets ready.** The hospital sees Asha coming, with a countdown, her live vitals and her medical
   record (no penicillin). The crew writes a short handover on the way in.
6. **Done.** The hospital presses "Patient received". The case closes and the ambulance is free for the next call.

If anything goes wrong, the system fixes it on its own:
- a crew that doesn't answer within a minute is replaced;
- an ambulance that breaks down or loses signal is replaced by the next one;
- a worse patient can take an ambulance that was on its way to a milder case.

## Four apps, one system

| Who | What they get |
|---|---|
| **Members** (patients and their family) | A health app: the band's readings, or readings typed from a home meter with a photo as proof. A **hold-for-help button** with a 10-second "cancel, I'm fine" countdown. A live "help is coming" map, a chat with the crew, and **My people**, where family see each other's vitals and are alerted when someone asks for help. |
| **Control room** | A live map of the city. Every open case is ranked by urgency, and alerts stay until someone acknowledges them. Each patient has a file with their vitals trends and medical record. The operator can override the system: send a different unit, cancel a false alarm, or take a broken ambulance off duty. |
| **Ambulance crew** | Where to go and how long it takes by road, the patient's vitals and allergies, one clear next step at a time, and the handover form for the hospital. |
| **Hospital** | Patients on their way in, each with a countdown, vitals, needs (for example "stroke team") and the crew's handover. A diversion switch for when the emergency department is full, and its own fleet of ambulances. |

**The control room:** the live city map, open cases ranked by urgency, alerts, and the fleet of 110 units.

![The control room: a map of Bangalore with ambulances on their routes, the open cases most urgent first, and the fleet](docs/screenshots/control-room.png)

**The hospital:** a patient on the way in, with the arrival countdown, live vitals, medical record and the crew's
handover.

![A hospital screen: a patient arriving in 11 minutes who needs stroke care, with vitals, record and the crew's handover](docs/screenshots/hospital.png)

<img src="docs/screenshots/patient-home.png" alt="A member's home screen on a phone: You're doing well, the band's latest heart rate, oxygen, blood pressure and temperature, and the Hold for help button" width="300" align="right">

**A member's phone:** how they are right now, the band's latest readings, and the hold-for-help button.

<br clear="right">

Everyone signs in with their phone number and a one-time code. There are no passwords. Each person sees only what
they need: a hospital sees only patients coming to it, and every look at a patient's file is recorded.

## What makes it different

- **Your vitals set your place in line**, not how loudly someone shouts down the phone. A case moves up or down the
  queue as the numbers change.
- **Real roads, real traffic.** We built our own routing on Bangalore's road map (400,000 junctions from
  OpenStreetMap) with a rush-hour traffic model, so "nearest" means "gets there first".
- **The right hospital, not just the closest.** A stroke patient goes to a stroke unit, a child to a children's
  hospital, and no one is sent to a hospital on diversion while another can take them.
- **It heals itself.** Silent crews, breakdowns and lost signal are expected, and every failure puts the patient back
  in line for the next unit.
- **It explains itself.** Every score lists its reasons, for example "Breathing rate 26: 25 or more (+3)".
- **A living city to show it.** A simulator plays a whole city with 60 patients, 110 units (50 ambulances, 30 nurses, 30 doctors), 6 hospitals and 4 clinics,
  all against the real app. People fall ill at random, crews sometimes fail on purpose, and ambulances drive the real
  roads.

## Try it

You only need [Docker Desktop](https://www.docker.com/products/docker-desktop/). From the project folder:

```bash
cp .env.example .env        # first time only
docker compose up -d --build
```

Then open **http://localhost:8000**. The first build takes a few minutes; after that it starts in seconds. The
simulated city starts on its own, so there are ambulances moving and patients falling ill within a minute or two.

Sign in with one of these numbers and the demo code **246810**. Use a separate browser tab for each.

| Sign in as | Phone |
|---|---|
| Control room | +91 98450 12345 |
| A patient (p001) | +91 70000 00001 |
| Jayanagar hospital | +91 80 4100 1002 |
| Yourself, as a new member | any other 10-digit number |

To stop it, run `docker compose down`. Your data is kept; add `-v` to wipe it and start a fresh city.

## How it's built

```mermaid
flowchart LR
    B[Wearables<br/>simulated] --> S
    P[Member app] --> S
    C[Crew app] --> S
    S[MediDispatch service<br/>scores, queues, dispatches, routes] --> DB[(Postgres<br/>+ maps + vitals history)]
    S -- live updates --> R[Control room]
    S --> H[Hospital screen]
```

| Part | Built with |
|---|---|
| Decision engine | Plain Java 21, with no framework, so it can be tested in milliseconds |
| Service | Spring Boot 4: REST API, live updates (server-sent events), sign-in with JWT |
| Database | PostgreSQL with PostGIS (maps) and TimescaleDB (vitals over time) |
| Routing | Our own road graph with Dijkstra and A*, built from OpenStreetMap |
| Web app | React and TypeScript (Vite), Leaflet maps |
| Simulator | Java: a Bangalore city that uses the app the way real phones and bands would |
| Running it | Docker Compose: database, service, web app and simulator in one command |

**Tested:** about 1,250 automated tests in Java and 184 in the web app. They include races where 100 threads fight
over one ambulance, and full runs of the city against the real service.

The full technical guide covers the architecture, every API endpoint, the database, running from the source, and the
tests. It is in **[docs/TECHNICAL.md](docs/TECHNICAL.md)**.

## Status and what's next

**Done for the December 2026 submission:** everything above works end to end.

**Designed, not built yet:**
- **Hospital beds and teams.** Hospitals report free beds and whether the stroke team is on, so patients go where
  they can be seen now.
- **An installable crew app** that keeps working with a weak signal.
- **A "no contact" alert** for when a band goes quiet.
- **Google sign-in and real SMS** for codes.
- **A children's early-warning score (PEWS).**

Known gaps are listed in [docs/BACKLOG.md](docs/BACKLOG.md), and the full plan is in [docs/PLAN.md](docs/PLAN.md).

## Credits

- Built by **Anuj Pandita** and **Annanya** as a mini project.
- NEWS2 is from the Royal College of Physicians, *National Early Warning Score 2* (2017).
- Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (ODbL); map tiles by Esri.
- UI ideas from [21st.dev](https://21st.dev).
