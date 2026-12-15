Feature: fix-release-2026-12 — ship the 2026-12-15 fix release to Railway production (preserve history and Day 1-3).
Branch: main (work on feature branch `fix/release-2026-12-15`). Delivery: ask-on-risk. Test runner: `npm test` (vitest), `npm run typecheck`.
Deploy to Railway only after every S# is done or explicitly stopped by the user (standing user instruction).

## Specs
S1 (routine CRUD): "Add routine creation, duplication and deletion with confirmation, in UI and API/sync. Creation and edits must work offline, sync exactly once after reconnect, and survive reload on another device."
S2 (Casa templates): "Create Casa 1 and Casa 2 idempotently in production data, without duplicating them on redeploy or reimport, with exact contents below. Leave weight blank/0 and band blank in routine templates." Casa 1 and Casa 2 contents as in the user's paste (verbatim, see Log L1).
S3 (rest timer): "Rest timer must use the current exercise routine rest seconds." Acceptance: "complete Pull-ups and verify rest starts at 180s; complete Band-assisted pull-ups and verify 150s; complete a 120s exercise and verify 120s."
S4 (workout screen): "Show target sets/reps, rest and note in workout. Restore previous performance as ghost values per set. Persist workout notes immediately and after refresh/screen lock."
S5 (confirmation/sync): "Add confirmation before deleting a workout or routine, with undo if feasible. Make sync states explicit: synced, pending count, offline, error with retry. Add immediate loading feedback on routine start and skeletons instead of empty flashes."
S6 (history/stats): "Fix best pull-up summary from history, timezone display for history, progression chart axes/labels and best-set calculation. Normalize near-duplicate exercise names without losing history, with a safe migration and tests."
S7 (illustrations/i18n): "Add bundled offline exercise illustrations to routine list/editor/workout with muscle-group fallback. Keep Italian, English and Spanish complete for new UI."
S8 (acceptance): "Test real offline flow and 360px mobile layout. Do not claim either unless actually tested." Report root causes, migrations, tests, deployment and remaining limitations.
Assumption A1: rest priority = routine exercise restSeconds when set; else band-assisted text present → 150; else 120 (DEFAULT_REST_MS). Derived from S3 numbers.

## Tasks
T1 | S3 | inline | done (RED 6 tests failing on missing module, then GREEN; full suite 236/236; tsc clean; commit 9e97f56 passed review) | rest seconds resolved per exercise (src/lib/rest.ts, wired into completeSet)
T2 | S2 | inline | pending | idempotent Casa 1/Casa 2 seed (stable keys, no duplicate on reimport/redeploy)
T3 | S4 | inline | pending | target sets/reps/rest/note on workout, ghost values per set, note persistence on blur/hidden
T4 | S1 | delegated? (no: inline) | pending | routine create/duplicate/delete (UI+API+sync)
T5 | S5 | inline | pending | confirmations, sync states, loading skeletons
T6 | S6 | inline | pending | best pull-up, timezone, chart axes, best set, exercise name normalization migration
T7 | S7 | inline | pending | illustrations + i18n es/en/it
T8 | S8 | inline | pending | offline + 360px verification (only if actually tested)
T9 | — | inline | pending | deploy to Railway (only after the above)

## Log
L1 (2026-12-15, user request, verbatim in full): see the pasted block "Work on the deployed Gym PWA and ship this fix release to Railway production..." (Required changes 1-6, Acceptance tests). Its Casa 1 / Casa 2 lines are reproduced in S2 via the L1 paste.
L2 (follow-up, not fixed yet): `finish()` in workout.ts saves the clock as finished before `updateWorkout`; if the update fails the clock stays finished while the workout stays active. Fix by saving the clock after the update succeeds (belongs to S5/T5).
L3: T1 done. Root cause as below.
L2 original: T1 started. Root cause: `completeSet` in src/client/pages/workout.ts used the device-wide rest timer (`rest.durationMs`, default 120 s); the workout exercise record does not carry restSeconds. Fix uses the routine exercise (via workout.routineId + exercise name) at completion time, so no schema change.
