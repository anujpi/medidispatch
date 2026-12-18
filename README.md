# MediDispatch

[![CI](https://github.com/anujpi/medidispatch/actions/workflows/ci.yml/badge.svg)](https://github.com/anujpi/medidispatch/actions/workflows/ci.yml)

**Help that comes before you call.** MediDispatch watches the vital signs of people at risk, notices when someone is
getting worse, and sends the right help (a nurse, an ambulance, a specialist hospital) to the person who needs it
most, first.

> **A student project and a simulation.** Every patient, reading and ambulance here is made up. MediDispatch is not a
> medical device and must never be used for real emergencies. In India, call **108**.

![The MediDispatch landing page: "Help that comes before you call", a phone showing an ambulance six minutes away, and Bindu, the little pixel mascot](docs/screenshots/landing.jpg)

---

## Contents

- [Why we built it](#why-we-built-it)
- [One emergency, start to finish](#one-emergency-start-to-finish)
- [Four apps, one system](#four-apps-one-system)
- [Signing in, installing, and no signal](#signing-in-installing-and-no-signal)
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
   is in Asha's "My people", gets a red alert in her app. The control room sees the case on its live map.
4. **The crew takes over.** The crew's phone shows where to go and one clear step at a time. On scene they decide she
   needs a cardiac team. The system picks the nearest hospital that has one and isn't full.
5. **The hospital gets ready.** The hospital sees Asha coming, with a countdown, her latest vitals and her medical
   record (no penicillin). The crew writes a short handover on the way in.
6. **Done.** The hospital presses "Patient received". The case closes and the ambulance is free for the next call.

If anything goes wrong, the system fixes it on its own:
- a crew that doesn't answer within a minute is replaced;
- an ambulance that breaks down or loses signal is replaced by the next one;
- a worse patient can take an ambulance that was on its way to a milder case.

## Four apps, one system

| Who | What they get |
|---|---|
| **Members** (patients and their family) | A health app with a little pixel friend, **Bindu**. The band's readings, or readings typed from a home meter with a photo as proof. A **hold-for-help button** with a 10-second "I'm all right, cancel". A full-screen "help is coming" map, a chat with the crew, and **My people**, where family see each other's vitals and are alerted when someone needs help. |
| **Control room** | Five pages. **Live:** the queue, the city map and the picked case on one screen, with the recommended unit one press away. **Cases:** each patient's file. **Fleet:** every unit, its crew, vehicle and number. **Hospitals:** who is full and who is on the way. **Roads:** mark a closure or a jam, and new routes go around it. |
| **Ambulance crew** | On a phone: where to go and how many minutes it is by road, the patient's vitals and allergies, one clear next step at a time, a chat, and the handover form for the hospital. If the internet drops it says so, and offers to call the control room when that number is set. |
| **Hospital** | Patients on their way in, soonest first, and the picked one large: countdown, needs (for example "stroke care"), vitals, medical record and the crew's handover. A diversion switch for when the emergency department is full, and its own units. |

**For members,** the screens are made to be calm on a good day and obvious on a bad one. They come in **dark and day**
(or the same as the phone), and so do the staff screens. Bindu waves, naps at night, can be poked and
picked up, and stays out of the way while help is coming or something is wrong.

**For the control room,** a new critical case sounds an alarm (it can be muted), and alerts stay until someone
acknowledges them. The operator can override the system: send a different unit, cancel a false alarm, or take a broken
ambulance off duty, always with a reason on record. No single key press ever sends an ambulance.

**For the hospital,** the two actions that can't easily be taken back, "Patient received" and going on diversion, ask
first.

![The control room: open cases, the city map and who is free](docs/screenshots/control-room.jpg)

![The hospital screen: a patient four minutes away, with vitals, medical record and the crew's handover](docs/screenshots/hospital.jpg)

<p align="center">
  <img src="docs/screenshots/patient-home.jpg" alt="The member home screen: today's readings and the Hold for help button" width="300">
  &nbsp;&nbsp;
  <img src="docs/screenshots/crew.jpg" alt="The crew phone on a call: minutes by road, the route, and a slide to say they have arrived" width="300">
</p>

Each person sees only what they need: a hospital sees only patients coming to it (and keeps access for 30 days), a
crew sees only its own call, and every time a hospital or crew looks at a patient's file it is recorded.

## Signing in, installing, and no signal

<img src="docs/screenshots/sign-in-day.jpg" alt="The sign-in page on a phone in the day look: phone, username or email, a password, Keep me signed in, or use a code instead" width="300" align="right">

- **A password or a code.** Sign in with a password and your phone number, username or email, or with a one-time code
  sent to your phone. A new number makes a new account with the same code, so nobody has to invent a password. Forgot
  it? Use a code and set a new one.
- **Google, if it is switched on.** Whoever runs MediDispatch can turn on "Sign in with Google". The first time, you
  prove your phone with a code and the two are linked.
- **Keep me signed in.** Members on their own phone can stay signed in for 30 days. Everyone else is signed out when
  the tab closes.
- **Installable.** The web app can be added to a phone's home screen and opens even with no network. With no signal,
  every screen says so and offers one tap to **call 108**. Nothing is saved up to be sent later: a call for help that
  arrives an hour late is worse than none. We have **not yet tried installing or offline on a real phone**.

In this demo no real text messages are sent: codes are written to the service's log, or a demo code is used.

<br clear="right">

## What makes it different

- **Your vitals set your place in line**, not how loudly someone shouts down the phone. A case moves up the queue as
  the numbers get worse.
- **Real roads, real traffic.** We built our own routing on Bangalore's road map (about 400,000 road points from
  OpenStreetMap) with a rush-hour traffic model, so "nearest" means "gets there first".
- **The right hospital, not just the closest.** A stroke patient goes to a stroke unit, only children go to a
  children's hospital, and no one is sent to a hospital on diversion while another can take them.
- **It heals itself.** Silent crews, breakdowns and lost signal are expected, and every failure puts the patient back
  in line for the next unit.
- **It explains itself.** Every score lists its reasons, for example "Breathing rate 26: 25 or more (+3)".
- **A living city to show it.** A simulator plays a whole city with 60 patients, 110 units (50 ambulances, 30 nurses,
  30 doctors), 6 hospitals and 4 clinics, all against the real app. People fall ill at random, crews sometimes fail on
  purpose, and ambulances drive the real roads.

## Try it

You only need [Docker Desktop](https://www.docker.com/products/docker-desktop/). From the project folder:

```bash
cp .env.example .env        # first time only
docker compose up -d --build
```

Then open **http://localhost:8000**. The first build downloads a lot and takes about 5 to 10 minutes; later starts take
seconds. The
simulated city starts on its own, so there are ambulances moving and patients falling ill within a minute or two.

To sign in, choose **Use a code instead**, type one of these numbers and then the demo code **246810**. Use a separate
browser tab for each.

| Sign in as | Phone |
|---|---|
| Control room | 98450 12345 |
| A patient (p001) | 70000 00001 |
| Jayanagar hospital | 80 4100 1002 |
| An ambulance crew (ALS-1) | 71000 00001 |
| Yourself, as a new member | any other 10-digit number |

### A two-minute tour

1. Open **http://localhost:8000** in two browser windows. In the first, sign in as **patient p001** (`70000 00001`).
2. On the patient's home screen, **press and hold** the red help button until the 10-second countdown starts, and let
   it finish. A "help is coming" map appears.
3. In the second window sign in as the **control room** (`98450 12345`). The new case is in the queue on the **Live**
   page; pick it to see which unit was sent and how many minutes away it is.
4. Open **Fleet**, pick that unit and copy its **Crew sign-in** number. In a third window sign in with it: that is the
   crew's phone, with the next step, the patient's vitals and a chat. (The simulated crews already drive on their own;
   this one lets you press the buttons.)
5. Sign in as **Jayanagar hospital** (`80 4100 1002`) to see the pre-alert for any patient on the way in, with a
   countdown, vitals and the crew's handover.

The settings live in `.env`:

| Setting | What it is |
|---|---|
| `MEDIDISPATCH_DEMO_CODE` | A code that works for every phone. For demos only: leave it empty anywhere real |
| `MEDIDISPATCH_OPERATORS` | The phone numbers that sign in as the control room |
| `MEDIDISPATCH_OPERATOR` | The number the simulator signs in with |
| `MEDIDISPATCH_CONTROL_ROOM_PHONE` | The number a crew's phone offers to call when it has no internet. Empty means no call button |
| `MEDIDISPATCH_JWT_SECRET` | The key that signs sign-ins. Change it for anything but a laptop |
| `MEDIDISPATCH_GOOGLE_CLIENT_ID` | A Google OAuth client id. Empty means no Google button |

A crew signs in with its driver's phone number. The simulated drivers are numbered in unit order: **71000 00001** is
ALS-1, up to **71000 00110**, and the control room's Fleet page shows the number of the unit you pick (under
"Crew sign-in").

**Road routing needs a file.** The road graph (`data/bangalore.graph`, about 16 MB) is built from OpenStreetMap data and
is **not in the repository** (`data/` is git-ignored). Without it everything still works, but ambulances are timed and
driven in straight lines, and the service logs a warning. To build it, download Bangalore's roads from the Overpass API
and run `ImportBangalore`; the steps and the query are in [docs/TECHNICAL.md](docs/TECHNICAL.md) ("Running from the
source"). Docker Compose mounts `./data` into the service, so putting the file there is enough.

If you ran an older version, run `docker compose down -v` once: the simulated drivers' numbers changed.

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
| Service | Spring Boot 4: REST API, live updates (server-sent events), sign-in with JWT, passwords stored only as BCrypt hashes |
| Database | PostgreSQL with PostGIS (maps) and TimescaleDB (vitals over time) |
| Routing | Our own road graph with Dijkstra and A*, built from OpenStreetMap |
| Web app | React and TypeScript (Vite), Leaflet maps, a service worker for installing and opening offline |
| Simulator | Java: a Bangalore city that uses the app the way real phones and bands would |
| Running it | Docker Compose: database, service, web app and simulator in one command |

**Tested:** more than 1,200 automated tests in Java, plus the web app's own. They include races where 100 threads
fight over one ambulance in memory (and 20 on separate connections against a real database), and full runs of the city
against the real service.

The full technical guide covers the architecture, every API endpoint, the database, running from the source, and the
tests. It is in **[docs/TECHNICAL.md](docs/TECHNICAL.md)**.

## Status and what's next

**Done for the December 2026 submission:** the flow above works end to end.

**Still to do or try:**
- Installing and offline use on a real phone.
- **Push notifications**, so a phone hears about an alert while the app is closed.
- **Real SMS** for codes and invites, and confirming email addresses.
- **Hospital beds and teams**, so patients go where they can be seen now.
- A **"no contact" alert** for when a band goes quiet.
- A children's early-warning score (PEWS).
- A different name, if one is wanted: "MediDispatch" is simply what we called it.

Known gaps are listed in [docs/BACKLOG.md](docs/BACKLOG.md), and the full plan is in [docs/PLAN.md](docs/PLAN.md).

## Credits

- Built by **Anuj Pandita** and **Annanya** as a mini project.
- NEWS2 is from the Royal College of Physicians, *National Early Warning Score 2* (2017).
- Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (ODbL); map tiles by Esri.
- UI ideas from [21st.dev](https://21st.dev).
- Parts of the code, tests and docs were written with an AI assistant (Claude) working alongside the authors, who
  chose the design, reviewed what was written and ran the tests.
- Released under the [MIT License](LICENSE).
