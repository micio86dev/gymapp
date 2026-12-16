Objective: edit and replace exercises in a routine (scheda) and during a workout, with an autocomplete that shows avatar and name; workout changes are offered to the routine at finish.
Branch: feat/exercise-replace-picker (from main). Delivery: ask-on-risk. Tests: npx vitest run; typecheck: npx tsc --noEmit.

## Specs
S1: "dovresti aggiungere anche la possibilità di modificare un esercizio potendolo anche sostituire con un altro." Routine editor: an exercise can be replaced by another one; its sets, reps, rest and notes stay.
S2: "bisogna che tramite un input di tipo autocomplete sia semplice per me inserire o sostituire un esercizio vedendo il suo avatar e il suo nome." Autocomplete input with avatar and name, used to add and to replace.
S3: "Questa funzionalità ... posso farlo anche durante un allenamento" Replace and add also work during a workout.
S4: "poi dovremo applicare le modifiche, ... tramite un confirm, un modalino di confirm per applicare quelle modifiche a fine allenamento anche alla scheda" Replacements made in a workout are offered to the routine at finish, behind one confirmation. Nothing is written to the routine before a yes.
S5: "in modo che la successiva volta che farò di nuovo l'allenamento con quella stessa scheda avrò gli esercizi aggiornati" After a confirmed finish, the next workout from that routine shows the updated exercises.
S6 (assumption): the avatar comes from the bundled illustrations (public/exercises). Exercises without a drawing show their muscle-group drawing.
S7 (assumption): the workout-to-routine link is kept on this device only (IDB meta, like the workout clock), because the server stores columns and no schema change is authorised here.
S8 (assumption): a replacement changes only the name. Sets, reps, rest, notes, suggested weight and band of the routine exercise stay.
S9 (assumption): exercise deletion during a workout is out of scope.

## Tasks
T1 | S2, S6 | lib: bundled catalog names and picker suggestions (pure) | inline | pending
T2 | S4, S5, S7, S8 | lib: routine-changes plans replacements from workout swaps (pure) | inline | pending
T3 | S1, S2 | client: autocomplete picker component; routine editor replace and add | inline | pending
T4 | S3, S4, S5, S7 | client: workout replace and add; finish confirm lists replacements; routine updated on yes | inline | pending
T5 | all | verification: tests, typecheck, build, browser check | inline | pending

## Log
L1 (user, verbatim): "Dovresti avere un database di tutti gli esercizi più conosciuti all'interno di una palestra. Credo che tu lo abbia già. Però io quando inserisco un nuovo esercizio in una scheda o lo modifico, al momento non c'è la modifica, dovresti aggiungere anche la possibilità di modificare un esercizio potendolo anche sostituire con un altro. bisogna che tramite un input di tipo autocomplete sia semplice per me inserire o sostituire un esercizio vedendo il suo avatar e il suo nome. Questa funzionalità di poter inserire facilmente un esercizio o modificarlo posso farlo anche durante un allenamento e in quel caso poi dovremo applicare le modifiche, dovrebbe già esserci questa cosa qui, tramite un confirm, un modalino di confirm per applicare quelle modifiche a fine allenamento anche alla scheda in modo che la successiva volta che farò di nuovo l'allenamento con quella stessa scheda avrò gli esercizi aggiornati. che avevo modificato durante l'ultimo allenamento di quella stessa scheda."
L2 (finding): the existing finish confirm covers added exercises and rest changes only. Replacement is new. The bundled "database" is 23 exercises with drawings (public/exercises). Other names get the muscle-group drawing.
