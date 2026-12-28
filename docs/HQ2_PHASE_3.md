# HQ 2.0: Finances

The main Money link opens the new six-card finance dashboard. Each card has
a dedicated URL: Debt freedom, Project funds, Savings, House, Self-care,
Wishlist. The roadmap finance card reads the new account totals only.

## How it works
- Start with blank balances (not zero and not imported from historical
  ledgers). The two debt accounts record the **positive amount owed** and an
  optional starting amount for their progress bars. The first recorded amount
  becomes the starting amount unless another baseline is supplied. Future
  updates retain it; it can be corrected in the update dialog.
- Project fund, Savings and House fund are independent balances. Each has
  optional goal; no transfers, automatic allocation, automatic bank sync or
  deposit/withdrawal tracking. A new total replaces the previous displayed
  total; old totals are saved automatically as a lightweight balance history.
  Users do not have to maintain dates or individual transactions.
- Debt reduction is baseline minus latest balance, not cumulative payments;
  percentages are clamped to 0–100, with amounts above baseline labelled.
  The combined debt total is only shown when both balances are supplied.
- Project funds reads the same owner-scoped planned purchases used by projects.
  Optional, cancelled, deferred, purchased, already-owned, archived-area
  and archived-project items are excluded from required cost. Unpriced items
  are counted separately, optional planned items remain visible, and displayed
  coverage/shortfall is for known required prices only. Editing purchases uses
  existing project or master purchase pages. Marking an item purchased does
  not subtract from the new recorded bank balance.
- Self-care and Just for me wishlist are lists of planned personal items,
  optional cost estimates and notes with completed/archived statuses. They
  are not additional bank accounts. House has a separate optional list of
  future house costs, independent of the manual goal/balance; an eventual
  project linkage is not implemented yet.
- Previous financial records link to the earlier money dashboard and separate
  daily money, debt and savings tools. Older routes for daily and purchase
  pages remain, and the earlier debt and savings standalone pages still work.
  No old records have been transferred, overwritten or deleted. Existing
  purchase records remain visible in project funding until a separate,
  explicitly reviewed project archive/reset.

## Release
Apply [20261228_hq2_finance_snapshots.sql](../migrations/20261228_hq2_finance_snapshots.sql)
only after review, alongside the earlier HQ2 additive migrations if not already
applied. It creates two private tables, with explicit owner RLS policies,
integer pence checks, per-account indexes, immutable snapshots (SELECT and
INSERT only), and reversible item archiving. No existing table is changed.
No migration has been applied to production. Test a separate account to verify
cross-account reads/writes are denied. Verify signed-in mobile Safari and
the manual balance update workflow before merging.

## Verification
Run `node --test tests/*.test.mjs`. With Playwright Chromium installed, run
`node tests/hq2-finance-browser.cjs`. The preview and browser test use only
synthetic figures (not the user's real finances). Browser QA verified initial
blank balances, repeated debt total updates, debt progress, project shortfall,
independent savings goal, wishlist creation, persistence after refresh, and
read-through on the master roadmap. Live account, iPhone and migration
verification remain separate.
