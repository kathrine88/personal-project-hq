# HQ 2.0: Health & wellbeing

The new `#wellbeing` dashboard has six independent destination pages:
sleep & recovery, movement, mental wellbeing, physical health, self-care,
and goals & milestones. It uses the established oxblood, green and linen
palette; all dashboard summaries are real stored statistics or honest empty
states. The previous Health & Fitness project route now opens this dashboard;
its /details route preserves the previous workspace. All prior health data,
including check-ins, workout routines, completions, goals and weight logs,
remains intact. Weight history is still accessible via Physical health,
but is no longer the lead roadmap statistic.

## Private records
- Sleep & recovery and movement share date-keyed daily readings; all fields
  are optional (at least one reading required), with manual source labels.
  Editing another metric on the same date preserves the prefilled readings.
  Scores are displayed as recorded, not calculated or interpreted. Missing
  days and readings are not treated as zeros. The roadmap displays the
  latest reading in the last seven UK calendar days or separate planner
  check-in sleep average when available. No fabricated ring values.
- Mental wellbeing reads the existing check-ins, showing seven-day averages,
  trends and thirty-day journal. Write/edit the original check-ins in the
  weekly planner. Workouts and goals use the existing editors and stores.
- Physical health groups manually entered lab results by test name and date.
  Marker, result (including comparators and qualitative results), units,
  optional lab-supplied range/flag and notes are stored exactly as entered.
  Paste tab-separated spreadsheet rows (marker, result, unit, lab range, lab
  flag), without headings, up to 100 at a time. The entire batch is validated
  before any write. Edit or delete individual records. HQ never infers
  reference ranges, classifies a result or gives medical advice.
- Self-care is an optional log of enjoyable/restful actions, without streaks
  or targets. Existing planner routines and financial self-care plans remain
  separate and linked. Entries can be edited or deleted.

## Oura: planned integration, not connected
Official documentation reviewed 28 December 2026:
- https://cloud.ouraring.com/v2/docs
- https://cloud.ouraring.com/docs/authentication
- https://support.ouraring.com/hc/en-us/articles/43627485603987-Health-Panels
- https://support.ouraring.com/hc/en-us/articles/360025441594-Export-Share-Your-Oura-Data

Oura's OAuth 2 API provides daily sleep, activity and readiness metrics.
Personal access tokens were discontinued in December 2025. For a real
integration, register an Oura developer application, authorize only needed
scopes with the user's consent, and implement server-side token exchange,
PKCE/state, refresh/revocation and a permission-aware sync; never put the client
secret or access/refresh tokens in the static frontend. A secure server-side
integration must be separately reviewed and tested with the actual account.
The current build requires no credentials, has no outgoing health-data
transfers, and labels all readings as manual. Oura Health Panels supports
uploading English PDF lab reports with an eligible Gen3+ ring and active
membership in supported countries, including the UK. No public lab-results
endpoint was found in Oura's API docs; the HQ lab log is independent rather
than pretending that lab PDF uploads automatically reach HQ. HQ does not store
lab PDFs or perform OCR.

## Release
Review and apply [20261228_hq2_health.sql](../migrations/20261228_hq2_health.sql)
alongside the other Phase 1–3 additive migrations if not already applied.
The three new tables use explicit owner RLS for SELECT/INSERT/UPDATE/DELETE,
authenticated grants only, owner-keyed indexes, and constrained fields. Existing
tables are not modified. Confirm two-account RLS isolation on a non-production
test project before applying the migration to production. Review actual
iPhone layout and signed-in health workflow, including account sign-out and
re-entry, before merging. No production migration, live personal records,
health service authorization, or reset was performed during development.

## Verification
Run `node --test tests/*.test.mjs`. The synthetic browser fixture
`tests/hq2-health-fixture.mjs` contains invented data only and can replace
the Supabase client in a local preview. Browser QA verified dashboard
navigation, editing a daily reading and seeing the updated readiness score,
adding a single laboratory result with comparator, pasting a two-row batch,
and recording self-care with updated counts on the dashboard. No health
records were sent to or fetched from Oura. Production RLS execution and
physical iPhone testing remain outstanding.
