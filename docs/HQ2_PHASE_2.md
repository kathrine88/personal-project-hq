# HQ 2.0: Project dashboards

Garden, Command station and future individual projects now have independent,
linkable dashboards and full-page detail routes. The original project and
planner data sources remain unchanged. Command station and new individual
projects are scoped phases of Home Projects; the separate dashboard route is
independent while the existing planner and shared purchase list keep their
Home Projects key. This avoids a breaking data or API migration. Existing Home
Projects phases are also accessible as individual projects.

- Garden defaults: To purchase, Landscaping, Design, Clean up, All tasks &
  milestones, Measurements, Inventory and Source library. The named area cards
  match an existing case-insensitive phase name; otherwise they show an
  explicit setup action. No phase is automatically created on reading a card.
- Command station: To do, To purchase, Measurements, Design & decisions,
  Notes. If no matching phase exists, set it up explicitly on its dashboard.
- Projects page → New project: create a named Home Projects phase and navigate
  to its own dashboard. Add tasks or other items within that phase. No project
  or task records are automatically deleted. The existing six top-level project
  entries and original project URLs remain accessible.
- Customise cards: add/remove, rename, reorder, choose linked type/area, choose
  ring, progress bar, next outstanding item, count or remaining cost (shopping).
  The personalised layout is account-owned. Removing a card does not remove
  any linked record. Source library remains a whole-project feature.
- Purchases are the existing shared purchase records; remaining cost is the
  priced estimate, and unpriced items are separately counted. Task completion
  excludes optional, cancelled, deferred or archived-area items. No synthetic
  records are included in the deployed pages. Master roadmap Garden and
  Command station use the same task completion rules when the workspace RPC is
  available; legacy snapshots remain the fallback.
- Individual project pages lock the relevant phase in their edit forms and
  filters. New scheduled tasks use the existing planner-aware workspace RPC.
- Old project URLs and milestone/detail pages are preserved. Health & Fitness
  retains its earlier wellbeing view pending its own redesign.

## Release / migration

The new migration [20261228_hq2_project_dashboards.sql](../migrations/20261228_hq2_project_dashboards.sql)
adds one private owner-RLS table, with explicit grants to authenticated users
only. It never modifies old tables or records. If the migration is not yet
enabled, default cards still load and a message explains that customisation is
unavailable. Before release verify with two test accounts that layouts cannot
be read or modified across accounts. Review with a physical iPhone. Apply the
Phase 1 additive migration as described in HQ2_PHASE_1.md before release.
No live migration was applied and no project/finance data was reset by this
development phase. The requested clean slate should be planned as a separate,
reviewed archive/reset operation after verifying planner references.

## Verification

Run `node --test tests/*.test.mjs` and, with Playwright Chromium,
`node tests/hq2-project-browser.cjs`. The browser test uses intercepted
synthetic fixtures only. Browser QA using a separate temporary fixture preview
verified linked pages, phase filtering, editing/reordering a layout, persisted
layout after refresh, Command station scope, future project creation and adding
a scheduled task. Live account/mobile Safari verification remains pending.
