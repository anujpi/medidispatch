# Changes

Every change to MediDispatch, newest first: what changed, why, and any new words.

---

## 2026-12-26: A3b: the patient sees the second ambulance

- **What changed:** the patient's help screen now shows everything about a silent crew: that contact was lost and since
  when, the second ambulance with its driver and minutes, and the first crew's last known place on the map. If no second
  ambulance is free, it says so and tells them to call 108. A crew that comes back is told that a backup was also sent.
- **Why it changed:** the owner decided it. In A3 only the control room knew, and the patient's screen kept counting
  minutes from the silent crew's old position. That was a guess shown as a fact.
- **The rules:**

  | What is true | The patient's screen says |
  |---|---|
  | No contact, first minute | The ambulance is on the way, we have not heard from it, a second one is sent if that goes on |
  | A backup is coming | "Second ambulance in 7 min", its driver, and that the first crew may still arrive |
  | No backup is free | "We lost contact with your ambulance", and to call 108 now |
  | Both are out of contact | The same, for both |
  | The first crew is heard again | The normal screen, with a line that a second ambulance is also coming |

- **Honest words:** a crew that sends its position but stands still is "stopped", not "lost". A crew that never sent a
  position is one we "can't see". While contact is lost, no minutes are shown for that crew anywhere.
- **What stays:** nothing about this is written in the case chat. The family's screens use the same words as the
  patient's.
- **How it works:** `GET /api/patients/{id}/help` has two new parts, `contactLost` and `backup`, each empty when there is
  nothing to say. The crew's phone asks `GET /api/units/{id}/backup`.
- **New terms:** none.
- **Frontend changed:** yes, the patient's help screen and its map, the family's view, and the crew's screen.
- **Workflow changed:** no.
- **Tests:** all pass: 1,346 Java (core 778, simulator 119, its window 23, roads 78, service 348, on a real Postgres) and
  314 web. Every case above was also looked at in a browser with example data, in dark and day. Not tried yet: the
  simulator against a running service, and a real phone losing signal.

## 2026-12-26: A3: a backup beside a silent crew

- **What changed:** when a crew has had the "no contact" mark for a minute, the engine now sends a second free unit beside
  it. The first crew keeps its trip. Whichever arrives first takes the case, and the other one is stood down.
- **Why it changed:** in A2 a silent crew's trip failed after 2 minutes and the patient went back in the queue, although
  that crew was often still driving to them. Now nobody has to guess: both come, and the first one there wins.
- **Why it was introduced this way:** the first idea was to put the case back in the queue. Reading the code showed that
  this could take an ambulance from another patient, and could stop the checks for every crew. Sending a second unit
  directly leaves nothing to undo.
- **The rules:**

  | What happens | Then |
  |---|---|
  | The mark is 1 minute old | The best free unit is sent as backup. Never one that is on another patient's case |
  | No unit is free | The first crew keeps the trip, and every check tries again |
  | The first crew is heard again | The mark goes. The backup keeps coming |
  | The first crew arrives first | It keeps the case. The backup is free again |
  | The backup arrives first | It takes the case. The first crew is stood down |
  | A crew is stood down while still silent | Its unit goes off duty until someone puts it back in service |
  | The main crew breaks down or is taken away | The backup takes its place. The case is not queued again |
  | The mark is 10 minutes old | The trip ends, but only if a backup in contact is on its way |
  | The patient gets worse | A backup of the wrong kind is called off, and the right kind is sent |

- **What stays from A2:** a crew that never sent a position is never failed by itself (it does get a backup), and only the
  control room is told (A3b, above, changes this for the patient's screen). The case chat says nothing about it. The
  usual chat line for a failed trip ("ALS-3 can't make it; another unit is being sent") is unchanged, so it still
  appears if the first crew's trip is given up at 10 minutes.
- **How it works:** a trip can now have a third role, `BACKUP`. When the backup arrives first, the two trips swap roles
  before anything else happens, so one rule covers both cases: the main crew has arrived, everyone else stands down.
  The times are `BACKUP_AFTER` and `CONTACT_FAIL_AFTER` in `EngineConfig` (and `EngineParts` in the simulator). Migration
  V19 lets the database store the new role.
- **New terms:**
  - *Role:* why a unit is on a case. `PRIMARY` is the main crew, `SUPPORT` is a nurse or doctor who starts care early, and
    `BACKUP` is a second main crew in case the first one never comes.
  - *Take over:* the backup becomes the main crew, because it arrived first or because the main crew was lost.
  - *Hedging:* sending a second request when the first one is slow, and using whichever answers first. Large websites do
    it with servers; here it is done with ambulances. The price is that a second unit is busy for a while.
- **Frontend changed:** yes, the control room and the backup crew's screen: the alert and the case name the backup, or say
  that none is free, and the crew is told it is the backup.
- **Workflow changed:** yes. The control room no longer has to send another unit when a crew goes silent. It steps in when
  no backup is free.
- **Known limits:** see "No contact" in [BACKLOG.md](BACKLOG.md). The largest one: if the whole network drops, every crew on
  its way looks silent at once, and each case gets a backup.
- **Tests:** all pass: 1,336 Java (core 778, simulator 119, its window 23, roads 78, service 338, on a real Postgres) and
  290 web. The screens were also looked at in a browser with example data. Not tried yet: the simulator against a running
  service, and a real phone losing signal.

## 2026-12-26: A2: the "no contact" mark

- **What changed:** when a crew on its way goes silent for 30 seconds, or stops moving for 2 minutes, its trip now gets a
  "no contact" mark and carries on. Before, the trip failed on the spot. If the crew is heard again (and is moving), the
  mark goes away by itself.
- **Why it changed:** an ambulance in an underpass loses signal for 40 seconds. The engine used to cancel its trip, mark
  it offline and send someone else, although it was still driving to the patient.
- **Why it was introduced:** "we can't hear them" and "they have failed" are different things. The control room needs to
  know about the first one early, before anyone gives up on the crew.
- **The rules, for now:**

  | What happens | Marked | Trip fails, another unit is sent |
  |---|---|---|
  | The phone goes silent | after 30 s | after 2 min |
  | The unit still reports but does not move | after 2 min | after 3 min 30 s |
  | The phone never sent a position on this trip | after 30 s | never by itself; a person decides |

  Three choices behind them, easy to change:
  1. A silent crew is marked at 30 seconds and its trip still fails after 2 minutes. This lasts until A3 (a backup unit
     beside the silent one) replaces it (it now has, see above). The time is `CONTACT_FAIL_AFTER` in `EngineConfig` (and `EngineParts` in the
     simulator): 90 seconds from the mark.
  2. A crew that never sent a position is marked, but never failed automatically. Its phone may just have location off.
  3. Only the control room is told. Nothing is written in the case chat, because the patient reads it, and the patient's
     screen does not change.
- **How it works:** the mark is a time on the trip, `contactLostAt`, next to the status, not a new status. Only the trip
  monitor sets and clears it. A new position does not clear it by itself, or a broken-down unit that keeps reporting
  would switch it off every few seconds. A new `statusSince` says when the trip entered its current status, so silence is
  counted from when the crew accepted, not from when it was sent. Both are stored (migration V18).
- **Also changed:** each trip is now checked in its own database transaction. Before, all trips shared one, so an error
  in one trip undid the checks for every crew, every second.
- **New terms:**
  - *Mark:* a fact stored beside the status. The status says how far the trip is; the mark says whether we can hear the
    crew. A crew can be on its way and silent at once.
  - *Edge-triggered:* act once, when something changes (one `ContactLost` event when the mark is set). *Level-triggered*
    would act on every check while it is still true: about one event a second for the same silent crew.
  - *Transaction:* a group of database changes that all happen or none do.
- **Frontend changed:** yes, the control room only: an alert, a line in "Needs you now", a box on the case, and the mark
  in the queue, the fleet list, the hover card and on the map. It follows the approved control room design
  for a silent crew, without the backup parts, which belong to A3.
- **Workflow changed:** yes. The control room hears about a silent crew at 30 seconds, while the trip is still running,
  and can message the crew or send a different unit. The next unit goes out by itself 90 seconds later than before.
- **Known limits:** real phones stop sending when the screen locks, so expect more marks on real devices than in the
  simulator. The patient still sees the last known position and arrival time while the crew is silent, as before.
  A crew whose first position comes very late, from the spot where it was sent, counts as standing still since it
  accepted, so after 3 min 30 s that first report can end its trip.
- **Small fix on the way:** the unit plates in the control room's case list were unreadable in the dark theme.
- **Tests:** all pass: 1,299 Java (core 753, simulator 112, simulator window 22, routing 78, service 334 with the real
  database) and 280 web. Before: 1,264 and 269.
