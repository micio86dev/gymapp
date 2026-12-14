# Code Review Rules

## TypeScript
- Use `const` and `let`, never `var`.
- Prefer `interface` for object shapes; `type` for unions and mapped types.
- No `any`. Use `unknown` and narrow it, or a precise type.
- Keep pure logic in `src/lib/` with no DOM, database or network access. It must stay unit-testable.
- Validate every external input with the Zod schemas in `src/lib/schemas.ts` before it reaches the database.

## Data and sync
- Every syncable record carries `id` (UUID), `updatedAt` (epoch ms) and `deletedAt` (epoch ms or null). Deletes are soft.
- Running timers derive elapsed or remaining time from absolute timestamps and `Date.now()`; they never count ticks.
- Pausing stores the active time accumulated so far (the only stored duration), so paused time is excluded from the clock.
- Imports must be idempotent: each row has a stable key, and duplicates are reported, not inserted.

## UI
- All user-visible text comes from the i18n catalog in `src/client/i18n.ts` (keys in both `en` and `it`).
- Build DOM with the `h()` helper in `src/client/dom.ts`. Never use `innerHTML` with user data.
- Touch targets are at least 56px.

## Tests
- Behaviour changes need a test. Cover the rule and its edge cases, through the public function.
- Tests use synthetic data only. No personal exports in the repository.

## Secrets and personal data
- Never commit `.env`, database files, CSV or ZIP exports, or tokens.
- Passwords are stored as Argon2 hashes. API tokens are stored as SHA-256 hashes.
