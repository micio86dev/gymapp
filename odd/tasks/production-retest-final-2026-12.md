Objective: fix the five remaining low-severity issues from the 2026-12-15 production retest, verify locally, then deploy to Railway production. Keep all history and Casa 1, Casa 2, Day 1, Day 2, Day 3 exactly as saved.
Branch: feat/production-retest-final-2026-12 (from main). Delivery: ask-on-risk (default); commits are work units. Test runner: `npm test` (vitest), `npm run typecheck`, `npm run build`.

## Specs
S1 (pull-up best, issue 1): "Header shows MIGLIOR TRAZIONE 12 on 06 Sep 2025, which is Trazioni alla sbarra (Pull ups) 45 kg x 12. Separate unassisted best from assisted best. Exclude band-assisted, negatives, feet-assisted, Australian pull-ups and sets where weight clearly represents assistance/effective load below bodyweight from unassisted best. If historical semantics are ambiguous, label honestly (for example Best assisted or Best with any assistance) and show unassisted best separately from Pull-ups sets with no band and no assistance. Add tests for 45 kg x 12 assisted-like history, 0 kg x 1 unassisted, band-assisted sets and negatives."
S2 (pull-up variants, issue 2): "Keep semantically different exercises separate, but map true synonyms to canonical exercises without losing history, notes, band data or routine references. In the routine editor, add exercise search/autocomplete suggestions so typing Pike pushup or Pull-ups suggests existing canonical exercises instead of silently creating near duplicates."
S3 (illustrations, issue 3): "Every Casa/Day exercise has an illustration, but they are small, low-contrast and the pull-up variants look almost identical. Improve size, contrast and distinctiveness, especially Scapular pull-ups, Pull-ups, Pull-up negatives, Feet-assisted pull-ups, Band-assisted pull-ups and Dead hang. Keep illustrations bundled offline, no broken images, consistent in routine list, editor and workout."
S4 (progression chart, issue 4): "Metric definitions and calculations pass, but axis labels are low contrast. Increase contrast and readability in light and dark themes without changing metric math."
S5 (offline/mobile, issue 5): "Android airplane mode and 360px layout remain unverified in Mac Chrome. Ensure PWA install metadata, service worker, offline routine start, offline edits, refresh while offline and reconnect sync exactly once are implemented and covered by automated tests where possible. Provide exact manual Android steps for Alessandro. Do not claim real airplane-mode success unless actually tested on a device."
S6 (regression): "Routines correct, each once. Rest timer 180 to 150 to 120 without reset; no residual timer into Casa 1; refresh persistence, sync labels, Spanish UI, TEST cleanup and real history unchanged."
S7 (deploy): "then deploy to Railway production." Standing user instruction: deploy only after local tests are green.
Assumption A1 (S1): a set counts as unassisted best only when it is completed, has reps, has no assistance text and no band, and has no recorded weight (null or 0). Any set with recorded weight is shown as "Best with recorded weight", never as unassisted, because bodyweight is not stored (workouts.bodyweight_kg is empty in the production snapshot). Historical 2025 sets without weight are counted as unassisted by this rule: this must be confirmed with Alessandro.
Assumption A2 (S2): synonyms are the explicit alias map only: "Band pull up" = "Band-assisted pull-ups"; "Chin up" / "Chin ups" = "Trazioni alla sbarra presa inversa (Chin ups)". Australian pull-ups, Pull-up negatives, Feet-assisted pull-ups, Trazioni assistite and "Trazioni al volto" (face pulls) stay separate.

## Tasks
T1 | S1 | inline | pending | commit: -
T2 | S2 | inline | pending | commit: -
T3 | S3 | pending route | pending | commit: -
T4 | S4 | inline | pending | commit: -
T5 | S5 | inline | pending | commit: -
T6 | S6 | inline (regression, full suite) | pending | commit: -
T7 | S7 | inline (deploy after green) | pending | commit: -

## Log
L1 (user's original request, verbatim): the full "Fix the final low-severity issues found in the 2026-12-15 production retest, then deploy to Railway production. Preserve all history and keep Casa 1, Casa 2, Day 1, Day 2 and Day 3 exactly as saved." document, with its VERIFIED PASS list and five FIXES REQUIRED, quoted in S1-S7.
L2 (2026-12-15, read-only evidence from data/gymapp.db): "Trazioni alla sbarra (Pull ups)" has 101 sets. Weighted sets 2021-2023 are 60-75 kg (likely bodyweight-era, unknown), 2025 Full body heavyduty has 33 kg x10, 19 kg x5, 0 kg x7 (July 2025), and the 45 kg x12 set on 2025-09-06 is also weighted. Calisthenics sessions 2025-03 to 2025-07 have no weight and 2-9 reps: the header would show 9 as unassisted best under A1. The user reports 1 clean pull-up today, so the history semantics must be confirmed, not assumed. Other real names: "Band pull up" (7 sets with band-era reps 6-12), "Australian pull ups" (43), "Trazioni alla sbarra presa inversa (Chin ups)" (56), "Chin up hold", "Pull Up Hold", "Trazioni assistite" (2), "Trazioni al volto" (44, face pulls, not pull-ups).
