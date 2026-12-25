# Changes

Every change to MediDispatch, newest first: what changed, why, and any new words.

---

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
     beside the silent one) replaces it. The time is `CONTACT_FAIL_AFTER` in `EngineConfig` (and `EngineParts` in the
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
