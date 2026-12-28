# Fresh-start archive

The private `hq_fresh_start_archive` table holds the exact JSON records, per
owner, batch and original table. The app's fresh-start-archive page can read and
export an authenticated owner's archive. Anonymous access and client writes
are denied. The archive is not a public website asset.

Retain `test_tasks`, routine, event, reminder, planner-detail and ordering
records in place. `hq_fresh_start_planner_exclusions` suppresses the old
project-tagged planner rows only from the project workspace view. New tasks
continue to appear there. Retain the project sections, settings and card
layouts as the reusable project structure; keep health and wellbeing records
untouched. Store copies of the retained planner rows and project structure too.

For restoration, an administrator should first export and back up current
data, verify the owner and batch, inspect conflicts and foreign keys, and
restore the selected archived JSON with the matching table's
`jsonb_populate_recordset(NULL::public.table_name, records)`. Restore parents
before children and account for purchase triggers; do not overwrite newly
entered records. Remove selected planner exclusions only if those old tasks
should reappear in project dashboards. Never delete private storage files. If
a source file or pending upload exists, use a separate file-aware archive
procedure.
