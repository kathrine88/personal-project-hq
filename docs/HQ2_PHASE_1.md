# HQ 2.0: Roadmap & planner
This first stage keeps the existing app and account. No task, routine, event,
project, finance or wellbeing record is deleted, reclassified or reset.

## What is new
- The master roadmap now has two columns and six cards: Planner, Health &
  Wellbeing, Finances, Garden, Command station, and the approved botanical
  photograph. Cards read the existing signed-in account on load and refresh.
  The earlier Roadmap remains reachable via "Previous roadmap & records".
- Overall project figures are from existing active project milestones.
  The command-station card looks for an existing named section in Home Projects;
  it shows "Not set up yet" if that section does not exist.
- Oxblood is the primary colour; progress is forest green/moss. All text is
  non-italic and the palette remains earthy.
- Events now live among the daily tasks, have no checkbox, and don't contribute
  to task completion. Add an event directly from each expanded day.
- Optional start/end, duration, colour tag and custom category on planner tasks,
  individual routine occurrences, event dates, personal tasks and fitness
  sessions. Edit an ordinary task to enter the extras. Use Plan on events,
  personal tasks and fitness sessions. Event-local planning details do not
  change the underlying event or its reminder; use Edit event to do that.
- Existing manual task and exercise order remains the default. Select Sort by
  time to group timed items chronologically and leave untimed entries after.
  In manual mode, use drag or the event Plan dialog's Move earlier/later;
  change an event's calendar date by editing the original event.
- Automatic sage for Garden; beige for Health & Fitness/self-care; terracotta
  for Home Projects; gold for finances; taupe for work; oxblood for events.
  Explicit colour tags override the automatic category. No new task data is
  stored in localStorage (only the display-order preference).

## Migration and release
Run only [20261228_hq2_planner_details.sql](../migrations/20261228_hq2_planner_details.sql)
in the existing Supabase project before merging the branch. This creates one
owner-scoped table (RLS with SELECT, INSERT, UPDATE, DELETE ownership policies,
explicit authenticated grants); it does not edit the legacy tables. The table
uses the existing stable task, occurrence, event/date, and exercise IDs.
A missing/inaccessible table is explicitly reported in the planner, without
preventing normal task or event editing. No production schema or records are
changed by browser tests.

Review with a signed-in account on iPhone: confirm existing weeks, routines,
completed items, meal plans and event dates still appear; create a test task,
set scheduling details, refresh, remove the test task when done; create an event
inside a day and check manual/time ordering. Verify actual RLS for a second
account. The previous project/finance data remains in place pending the
subsequent reset/archive and rebuild phase.

The new project, finance and health dashboards, Oura authentication/API sync,
blood test import, and reset/archive workflows are explicitly deferred to the
later phases. No sample financial or health data is embedded in the public
repository or the deployed dashboard.

## Tests
Run `node --test tests/*.test.mjs`.
With Playwright and Chromium installed:
`node tests/hq2-browser.cjs`.
The new browser regression uses entirely synthetic authenticated fixtures and
intercepts all external network calls. The previous roadmap browser tests
run against the archived page. 
