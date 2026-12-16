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
T2 | S1 | inline | todo | workout page: per-exercise rest input on each exercise card; restMsFor uses it first.
T3 | S2 | inline | todo | finish: compute routine changes (added exercises, changed rest), inline confirmation, saveRoutine only on yes.
T4 | S3 | inline | todo | rest timer moved to a navbar that is always visible (ticks, alert fires there too).
T5 | S4 | inline | todo | alertRestFinished tone louder (gain, frequency, length).
T6 | S5 | inline | todo | faster add set/exercise: indexed IDB reads by workout id instead of reading all history; no full re-render for add set.

## Log
L1 (user, 2026-12-16): "le operazioni sull'app risultano molto lente soprattutto quando aggiungo un esercizio o una serie. Non capisco come settare per ogni esercizio una durata di riposo diversa. Il timer spostalo sulla navbar sempre visibile e il suono deve essere molto più forte perchè con la musica e il rumore in palestra non si sente."
L2 (user, 2026-12-16): "2 ma anche 1 in realtà. Se aggiungo o modifico un esercizio si deve aggiornare la scheda però devi farmi confermare ogni volta, quando termino l'allenamento."
L3: T1 done. RED observed: 2 failing exercise-rest tests before the change; GREEN after. Full suite 366/366 and tsc clean before UI work.
