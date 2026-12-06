# Money and financial planning

Apply [MONEY_PHASE_3.sql](MONEY_PHASE_3.sql) before publishing the frontend. The migration preserves existing historical rows. Confirmed statement balances and initial pot names are configured privately in the live account after deployment. Set balance corrections through **Debt Freedom → Reconcile balance**.

- Money Tracker draws linked debt withdrawals and savings transfers directly from their respective entries. A linked movement is read-only in Daily Money. Enter new payments once in Debt Freedom. Clear **Include this payment in Money Tracker** for a payment already recorded manually as a Money Tracker withdrawal. Existing debt history is not backfilled into cash.
- A balance reconciliation records the signed difference from the current ledger balance. Neither direction counts as a payment, a charge or a cash movement.
- The repayment target includes the direct debit. The projection assumes the remainder of the target for the current month, then the full target each month. Future interest is excluded.
- **Money → Dashboard** shows recorded cash, saving, debt and spending. Choose a month to edit expected additional income, set allocations and configure project allowances. The unused amount of a month with rollover enabled is carried to the next month. Forecast income and budgets are planning values and do not generate cash entries.
- Savings transfers move money between available cash and a pot. Archiving keeps the savings balance and transfer history and can be reversed. Existing Roadmap monthly pots retain their independent ledger. Project budgets are limits within project spending, so they do not reserve the same cash twice.
- Essential and optional purchases share the same project and Money Tracker record. Unpriced purchases have a blank estimate. Only a purchased item contributes actual expenditure.

For release verification, run the Node suite with PGlite enabled and the mobile browser check in `tests/finance-browser.cjs`. Verify the private debt balances and original payment counts after configuring the account.
