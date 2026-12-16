Objective: per-exercise rest in a workout, routine update confirmed at finish, rest timer in the navbar, louder end-of-rest sound, faster add set/exercise.
Branch: feat/workout-rest-navbar-timer (from main). Delivery: ask-on-risk. Tests: npx vitest run; typecheck: npx tsc --noEmit.

## Specs
S1: "Non capisco come settare per ogni esercizio una durata di riposo diversa." Decision (user): set rest per exercise during the workout (stored on the workout exercise).
S2: "Se aggiungo o modifico un esercizio si deve aggiornare la scheda però devi farmi confermare ogni volta, quando termino l'allenamento." Decision (user): changes to exercises (added or edited rest) are offered to the routine at workout finish; the user confirms each time.
S3: "il timer spostalo sulla navbar sempre visibile"
S4: "il suono deve essere molto più forte perchè con la musica e il rumore in palestra non si sente"
S5: "le operazioni sull'app risultano molto lente soprattutto quando aggiungo un esercizio o una serie"
S6 (assumption): the routine is only changed after explicit confirmation; no silent routine writes.

## Tasks
T1 | S1 | inline | done | RED then GREEN in src/lib/rest.test.ts (exercise rest priority); data column rest_seconds (drizzle 0003), zod, repo, workout-plan copy from routine, store setExerciseRest/addExercise.
T2 | S1 | inline | done | per-exercise rest input on each exercise card and on the add-exercise row; restMsFor reads it first (stored, not drawn copy).
T3 | S2 | inline | done | finish: planRoutineChanges (src/lib/routine-changes.ts, pure, 8 tests incl. duplicate names); inline panel; saveRoutine only on yes; no is finish without update; cancel keeps the workout open.
T4 | S3 | inline | done | rest timer in the top bar of every signed-in page (src/client/rest-bar.ts): ticks from timestamps, alert fires once, reloads on REST_CHANGED and on return to the page. Workout page no longer draws the rest dial or the global seconds field.
T5 | S4 | inline | done | tone: square wave 2400 Hz at full scale, five pulses (restTonePulses, 3 tests).
T6 | S5 | inline | done | IDB v3 workoutId index on workoutExercises and workoutSets; loadWorkout reads one workout; add exercise name check reads exercise rows only (workoutExerciseNames). Not measured on device; the change removes the full-history read from each edit.

## Log
L1 (user, 2026-12-16): "le operazioni sull'app risultano molto lente soprattutto quando aggiungo un esercizio o una serie. Non capisco come settare per ogni esercizio una durata di riposo diversa. Il timer spostalo sulla navbar sempre visibile e il suono deve essere molto più forte perchè con la musica e il rumore in palestra non si sente."
L2 (user, 2026-12-16): "2 ma anche 1 in realtà. Se aggiungo o modifico un esercizio si deve aggiornare la scheda però devi farmi confermare ogni volta, quando termino l'allenamento."
L3: T1 done. RED observed: 2 failing exercise-rest tests before the change; GREEN after. Full suite 366/366 and tsc clean before UI work.
L4: T1 committed 1ad8a37 (rest per exercise, routine confirmation). Migration 0003 checked on a scratch copy of data/gymapp.db: 3580 workout_exercises rows kept, rest_seconds null. Commit hook flagged functions outside this diff (retireRoutinesExcept, applyImportNow, unchanged in HEAD) and a real duplicate-name edge case in planRoutineChanges (fixed with tests).
L5: T5/T4/T6 implemented. Full suite 387/387, tsc clean, astro build complete. Not yet verified in a real browser; e2e/rest_timer_flow.py selector updated to .rest-bar-time but not run (needs a test server).
L6: Browser verification on a scratch database (seeded, test password), built app. e2e/rest_timer_flow.py 9/9 (its Pull-ups rest set to 180 s on the test DB only; the seed has no rest values). New checks: rest bar inside the top bar; per-exercise rest 90 s drives the countdown; exercise added with 75 s drives the countdown; finish asks for confirmation; "Yes" writes Plank 75 s to the routine; "No" writes nothing. 6/6.
L7: Not verified: the tone is not heard (unit-tested pulse plan only); the performance gain is not timed on a large history; the e2e offline flow was not run.
L8: Branch history: 1ad8a37 per-exercise rest, 01c06ea tone, 6ac7bc1 indexed reads and pure import planning, e82f051 top bar. Not pushed, not merged.
