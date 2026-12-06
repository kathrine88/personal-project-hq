# Projects upgrade

This release adds the project workspace. Existing project routes, photographs, sources and milestones retain their IDs. The usual weekly planner and Money Tracker still use the same task and purchase tables.

## What changed

- The existing subsections appear as phases with their current names and order. A phase can be renamed, moved, collapsed or archived. Archiving hides the phase from active totals and lists. Use **Show → Archived phases** to view or restore it. Archive a project from its workspace and open it later under **Projects → Archived projects**.
- **Tasks, Shopping, Measurements, Inventory, Decisions and Notes** display required-item progress on their tabs and by phase. Deferred and cancelled records have their own filters. Optional items stay visible without affecting progress. Informational notes and Source Library items do not count towards completion.
- **What’s outstanding?** links to the relevant item in its tab and phase. The Tasks tab offers **Ready to start**, **Under 30 minutes**, conditions and tag filters. A dependent task shows its unfinished prerequisites. If a prerequisite was removed, edit the task to clear the unavailable dependency.
- New project tasks use the planner row directly. Old milestones appear once, using the linked planner row when one exists. The first scheduling of a legacy milestone uses its existing planner-link routine. **Existing task details** still opens the earlier milestone tools for subtasks, notes and linked resources.
- Shopping edits the same item in the master purchase list and Money Tracker. Only actual purchases enter spend history. **Already owned** records fulfil requirements without spending. **Deferred**, **Cancelled** and optional estimates are excluded from remaining-spend totals. An empty estimate counts as unpriced. Existing purchase notes remain intact. The app reads legacy subsection annotations as phase suggestions until an explicit phase is saved.
- Inventory entries can link to existing shopping requirements. These links are visible in both tabs. Measurements need dimensions, values and units before they can be marked recorded. Confirming a decision requires its final decision. Notes are tracked only when a review is required.
- Progress refreshes after changes and when returning to the page. An open, visible workspace also checks for updates periodically.

## Release order after approval

1. Review the PR and its tests. If a staging Supabase project is available, apply [PROJECTS_PHASE_2.sql](PROJECTS_PHASE_2.sql) there first against a copy of the existing schema. The SQL uses a single transaction and expects the existing Projects, Money and planner-link objects.
2. Apply the same SQL once to the live Supabase project after approval. It adds tables, a view, functions and fields and extends accepted purchase statuses. Existing tasks, links, dates, purchases, balances, source files and project settings are left in place. Keep the Supabase API schema cache current if the new RPC is briefly unavailable. No Edge Function deployment is required.
3. Merge the approved branch and wait for GitHub Pages to publish. Close and reopen HQ from the iPhone Home Screen.
4. Check that Garden shows its existing phases and Source Library. Open a different project to confirm phases stay project-specific. In a test project or staging, add a task, give it a phase and a Weekly Planner date, then check that the same task appears once in the planner. Check tabs at 320–430 px widths. Test a short task filter, a blocked dependency, an owned item and an unknown estimate. Confirm the spent balance stays the same when marking an unpurchased item as owned. Test archive/restore with a disposable phase or staging project.

If the frontend needs to be rolled back after new purchase statuses are used, retain the expanded status constraints and preserve the records. Removing the additional columns or tables would discard newly recorded details. Do not reverse the migration as a way to restore the previous layout.

## Garden cleanup approval

The cleanup is a separate change. This release contains no deletion, archival of existing user projects, or new garden plan. After the upgrade approval, verify the October import from production evidence and prepare a private backup and a per-record proposal. Only execute deletions after separate approval. Protect task **920**, recorded spending and balances, all source files and independent records. Treat ambiguous provenance as retained pending review.
