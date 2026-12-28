# HQ 2.0 release preflight — 28 December 2026

## Verification completed
- All four migration files executed in isolated PGlite/Postgres with two
  synthetic account identities. All seven tables passed own-record creation,
  read, permitted edits/deletions, cross-owner denial and anonymous denial.
  Test legacy planner row was unchanged. 128 automated tests passed; one
  optional web-push library test was skipped (the optional package was not
  installed); no failures.
- Browser regression in headless Chromium: roadmap/planner and inline events,
  project dashboard customisation and independent pages, finances/manual
  balance updates, health manual/batch logs and privacy, and weekly
  roadmap/planner synchronization passed. Mobile viewport checks cover
  narrow mobile and desktop sizes. Synthetic records only, not production.
- Production Supabase schema applied and reviewed: all seven tables have RLS,
  expected owner policies, authenticated grants and no anon access. The
  production planner task/routine/Coming Up counts were unchanged immediately
  before and after the migration. New balances and daily health logs start
  empty. No old records were reset, archived, imported, or deleted.
- Existing Supabase advisor findings pre-date HQ 2.0. No finding reported for
  the seven new relations.

## Applied Supabase migration history
The four names below correspond to the four reviewed SQL files under
`migrations/`:
- `20261228185745 hq2_planner_details`
- `20261228185746 hq2_project_dashboards`
- `20261228185747 hq2_finance_snapshots`
- `20261228185822 hq2_health`

The first health migration call committed its additive DDL successfully, but
the automatically generated migration-history timestamp collided with the
finance migration. Catalog verification confirmed the health tables, RLS,
owner policies, privileges, checks and keys were present. A catalog-only
verification migration then recorded the health entry at a new timestamp.
No health table was re-created or removed. Do not rerun the original
non-idempotent SQL on this production database.

## Rollout and follow-up
- Publish via the reviewed GitHub PR to the existing GitHub Pages main branch.
  Keep the additive schema even if frontend rollback is needed; revert the
  frontend change with a reviewed Git commit rather than dropping tables.
- Actual physical iPhone Safari/PWA sign-in, home screen refresh and account
  smoke test remains for the owner following publication; the browser tests
  emulate narrow mobile layouts and do not use personal credentials.
- Projects and old finance data are deliberately retained. Any requested
  fresh-start archival/reset of existing project records is a separate
  decision: retain planner links and recoverability.
- Oura automatic sync is not connected; ring readings and blood results
  remain manual. Oura authorization and a secure backend integration
  require a separate reviewed setup. No health records leave HQ for Oura.
