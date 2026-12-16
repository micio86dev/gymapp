# Timed exercises
Objective: exercises have a type, "a tempo" (seconds) or "a ripetizioni" (reps), live in production.
Branch: feat/timed-exercises. Delivery: single push to main (Railway auto deploy). Test runner: `npm test`, `npm run typecheck`.

## Specs
- S1: User request: "ci sono esercizi come il Dead hang non vanno a ripeizioni ma a tempo". An exercise is either `time` or `reps`.
- S2: User request: "avendo tipologie di esecizi diversi come \"a tempo\", \"a ripetizioni\"". The type is visible and selectable (routine editor and workout); a time exercise logs seconds in `durationSec`.
- S3: User request: "mettilo a posto anche su produzione". Existing production exercises (Dead hang, Plank, Planche lean, L-sit) behave as timed after deploy. Assumption: resolved by inference when `kind` is null; no stored data is rewritten.
- S4: History shows a time exercise in seconds. Assumption: seconds previously typed in the reps field of a timed exercise are read as seconds.
- S5: User request: "Dumbbell bench press lo sostituisci con un chest press su pancha con il macchinario". One-time rename in saved routines to `Chest press`; history, saved weight and saved notes are preserved.

## Tasks
- [x] T1 (S1, S3, S4) model. Route: inline. Commits e63adbe, aabe36a.
- [x] T2 (S2, S4) UI. Route: inline. Commit e63adbe.
- [x] T3 (S3, S5) verify, merge, deploy. Route: inline + independent verifier + native review (approved). Commits ca56810, e9455a5, 1bf9424.

## Log
- L1: "ci sono esercizi come il Dead hang non vanno a ripeizioni ma a tempo, mettilo a posto anche su produzione avendo tipologie di esecizi diversi come \"a tempo\", \"a ripetizioni\""
- L2 (2026-12-16): "La scheda Day 2 è molto simile a Day 3 in produzione, fanne una sola chiamata Day 2. Dumbbell bench press lo sostituisci con un chest press su pancha con il macchinario". Bench press swap joins this delivery; the Day 2/Day 3 merge waits for a user decision (in code the two routines share only Leg extension).
- L3 (2026-12-16): pushed 1bf9424 to main; production serves sw gymapp-v7. Non-blocking follow-up: the Muse API progression (`finishedSets`) does not read timed sets yet.
