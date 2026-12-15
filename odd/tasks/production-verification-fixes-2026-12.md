Objective: fix every remaining issue from the 2026-12-15 production verification of the Gym PWA, then deploy to Railway production.
Branch: feat/production-verification-fixes-2026-12 (from main). Delivery: ask-on-risk (default); commits are work units of about 400 authored lines. Test runner: `npm test` (vitest), `npm run typecheck`, `npm run build`.

## Specs
S1 (rest timer, from the user's bug 1): "completing a set while a rest timer is already running must immediately restart the timer at the newly completed exercise rest duration, without requiring Azzera/reset. Starting, deleting, discarding or finishing a workout must clear any residual rest timer so it never carries into the next workout. Keep pause/resume, +30s, sound, vibration, refresh and screen-lock behavior correct. Add tests for 180s to 150s and 150s to 120s transitions while timer is running, and for no timer carryover between workouts."
S2 (best pull-up, bug 2): "header still shows MIGLIOR TRAZIONE empty despite Pull-ups in history. Compute it from real history, including normalized pull-up variants where appropriate, and show best clean reps and date. If only assisted or negative variants exist for a period, do not mislabel them as unassisted best. Add tests with imported history shapes."
S3 (progression metrics, bug 3): "Define each metric in UI, label units and date range, make best set, trend and percentage mathematically traceable to listed sets, and add tests covering max weight, max volume and estimated 1RM if used. Do not silently mix metrics."
S4 (exercise normalization, bug 4): "Add a safe, idempotent migration or canonical exercise mapping that merges duplicates without losing sets, dates, notes, band data or routine references. Show a migration report/counts in logs or admin output. Prevent new near duplicates in editor/import where feasible, with suggestions instead of silent creation."
S5 (sync labels, bug 5): "Use one clear state model in Italian, English and Spanish: Synced, Syncing, Pending changes with count, Offline, Sync error with retry. The label must match actual queue/server state after reload and reconnect."
S6 (routine start performance, bug 6): "Profile and optimize the start path, avoid blocking network waits when local data is available, render workout shell immediately, and keep buttons disabled only as needed to prevent duplicates. Report before/after timing in tests or logs. No duplicate workouts from double tap."
S7 (illustrations, bug 7): "Bundle offline illustrations for every exercise used in Casa 1, Casa 2, Day 1, Day 2 and Day 3, shown consistently in routine list, editor and workout. Use a clear muscle-group fallback for other history exercises. No broken image icons, no remote dependency for core routine illustrations."
S8 (offline and mobile, bug 8): "Ensure PWA install metadata, service worker caching, offline routine start, offline set/note/timer edits, refresh while offline, reconnect sync exactly once with no duplicates, and conflict handling are implemented and tested. Test 360px mobile layout, touch targets and numeric inputs. If a real Android device test is impossible in your environment, provide automated mobile viewport tests plus exact manual steps for Alessandro, and clearly state what remains unverified. Do not claim airplane-mode success unless actually tested."
S9 (data preservation): "Preserve all workout history and keep Casa 1, Casa 2, Day 1, Day 2 and Day 3 exactly as currently saved. Do not reintroduce squat, leg press or rowing exercises into routines."
S10 (deploy): "then deploy to Railway production."
S11 (acceptance, after deploy): Casa 1, Casa 2, Day 1, Day 2, Day 3 appear once each with unchanged contents; TEST routine create/duplicate/delete leaves nothing; Day 1 simulation gives 180s, 150s, 120s restarts; refresh mid-workout keeps values; deleting the test workout leaves history unchanged; Casa 1 after Day 1 deletion has no residual rest timer and gives 120s for Scapular pull-ups; best pull-up, metrics, normalized list, sync labels, start timing, illustrations, Spanish UI and Italian restore verified.
Assumption: "Pull-ups" variants are matched by exerciseKey plus explicit aliases confirmed in the local history (for example "Trazioni alla sbarra (Pull ups)"). Chin-ups and Australian pull-ups stay separate.

## Tasks
T1 | S1 | inline | pending | commit: -
T2 | S2 | inline | pending | commit: -
T3 | S3 | inline | pending | commit: -
T4 | S4, S9 | inline | pending | commit: -
T5 | S5 | inline | pending | commit: -
T6 | S6 | inline | pending | commit: -
T7 | S7 | delegated (writer, disjoint surface: illustrations) | pending | commit: -
T8 | S8 | inline | pending | commit: -
T9 | S10, S11 | inline (deploy and verification) | pending | commit: -

## Log
L1 (user's original request, verbatim): the full "Fix every remaining issue found in the 2026-12-15 production verification of the Gym PWA, then deploy to Railway production." document as pasted in this session. Its bugs and acceptance tests are quoted in S1-S11.
