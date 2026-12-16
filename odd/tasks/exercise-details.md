# Exercise details: GIF / video / how-to description

Objective: every exercise shows a detail (media + description) from routines and during a workout, content stored in the database.
Branch `feature/exercise-details`, merged `--no-ff` into `main`; push to `origin/main` deploys on Railway. Delivery: single merge (user asked). Runner: `npm test`, `npm run typecheck`, `npm run build`. Forecast: ~700 authored lines, a large share is seed text.

## Specs
- S1: "Sia nelle schede che durante un allenamento devo poter vedere una gif e/o un mini video YouTube anche reel che mi mostri ogni esercizio."
- S2: "Come un dettaglio dell' esercizio con anche una descrizione di come farlo bene."
- S3: "Fai contenuti sempre dinamici in database, puoi usare migrazioni e seeders se necessario."
- S4: "Quando completi mergia tutto con Git flow sempre, testa in locale e Deploya in produzione."
- S5: "Molto belle le statistiche però non vedo l' andamento per ogni gruppo muscolare. Un grafico per gruppo muscolare senza selettore singolo gruppo sarebbe ottimo mostrarlo prima della lista allenamenti fatti"
- S6: "nei grafici dei gruppi muscolari nello storico voglio capire se sto migliorando. Non so però se meglio farlo sui massimali come reps x peso massimo. Oppure se il dato per volume sia lo stesso. Fai tu"
- Assumptions: content is editable in the app; seeded content covers the catalog and shipped routines; other names get an empty detail to fill in.

## Tasks
- [x] T1 (S3): table, migration, synced entity (server + IndexedDB, cursor reset on upgrade), backup restore. inline, 390486c
- [x] T2 (S1, S2, S3): seeder with descriptions (it/en/es) and verified videos. inline, 71d4059
- [x] T3 (S1, S2, S5): detail sheet UI in routines and workout, with editing; full chart per muscle group. inline
- [x] T4 (S4): local browser test, independent verification, merge c430e0c, deployed on Railway (sw v9 live). inline + verifier

## Log
- L1 (2026-12-16): "Sia nelle schede che durante un allenamento devo poter vedere una gif e/o un mini video YouTube anche reel che mi mostri ogni esercizio. Come un dettaglio dell' esercizio con anche una descrizione di come farlo bene. Fai contenuti sempre dinamici in database, puoi usare migrazioni e seeders se necessario. Ds mettere tutto poi in prod. Quando completi mergia tutto con Git flow sempre, testa in locale e Deploya in produzione."
- Route: inline; no parallel units (all depend on T1).
- L2 (2026-12-16): "Molto belle le statistiche però non vedo l' andamento per ogni gruppo muscolare. Un grafico per gruppo muscolare senza selettore singolo gruppo sarebbe ottimo mostrarlo prima della lista allenamenti fatti"
- Finding: per-group charts already existed as 48px bars with no dates or values; replaced with full-width charts. The routine list users see is the home page; /routines without params redirects.
- Evidence: 524 tests, typecheck clean, production build driven in Chromium (home list, editor, workout, edit reaching SQLite, offline description, offline video message), history screenshot with synthetic data.
- L3 (2026-12-16): "Ah ok, sì nei grafici dei gruppi muscolari nello storico voglio capire se sto migliorando. Non so però se meglio farlo sui massimali come reps x peso massimo. Oppure se il dato per volume sia lo stesso. Fai tu"
- Decision: default history view is improvement per group (best estimated 1RM per exercise vs its first period, reps or seconds without weight, averaged per group); sets and volume stay selectable.
- Verification: independent verifier, no blockers (migration 0005 additive on a DB copy, IDB v4 keeps outbox). Native review approved; advisory R3-001: overlapping saves in saveExerciseDetail can duplicate a row. Rollback to IDB v3 code is not safe: roll forward.
- Production: deployment 3066c3d8 SUCCESS for c430e0c. Manual Railway backup unavailable (non-Pro workspace). Signed-in pages were not checked in production.
