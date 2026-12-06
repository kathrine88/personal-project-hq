# Phase 1 release and iPhone verification

The pull request is ready for review before production changes. The current app and production database can continue running while the branch is reviewed.

## Diagnosis

| Issue | Finding and branch change |
| --- | --- |
| Birthdays | All 11 saved birthday events used the annual week-before plus on-the-day preference. There was no option to schedule the week-before plus day-before pair. The scheduler was active, the device was enabled, and historical alert rows existed without corresponding delivery rows. The available records do not establish why the earlier week-before alerts missed delivery. The release SQL converts the 11 birthday preferences, adds the new option and allows Coming Up alerts a two-hour dispatch window to tolerate a short scheduler interruption. The saved event date, yearly recurrence and 9 am Europe/London policy are retained. |
| Push content | The worker supported displaying a title but the sender passed identifiers only. The service-role delivery step now supplies bounded title and notes, with the date and relative timing for events. The sender includes those fields inside the encrypted push, and the worker displays them. A test push still uses sample text. |
| This Week | The Roadmap treated positions in its November-first label list as JavaScript month numbers and fell back to the original checklist when matching failed. The card now displays the actual Monday–Sunday interval. The checklist follows it by default and respects manual browsing. The page checks again while open and on return from the background. |
| Weekly Review | Both the generator and notification jobs were active. The SQL pauses both jobs by name. The app removes the review entry points and test notification. The original review page, stored reflections and scheduled job definitions are available for re-enabling. |
| Fitbit | The Roadmap loaded Fitbit only after the finance requests succeeded. The deployed Fitbit probe also paged through unfiltered sources before discarding phone data, and classified an expired OAuth grant as a generic gateway error. The branch starts Fitbit independently, limits retrieval to recent wearable data, retains the Fitbit source check and provides a refresh timestamp and reconnection path. One stored connection was present. Its live token status and provider readings were not tested. |
| Planner scroll | A move rebuilds the planner and removes the button that opened the move dialog. The dialog then focused the heading near the top of the page. The fix restores focus without scrolling and guards the scroll offset during rerenders. |

## After approval

1. With a Supabase admin session, run [PUSH_PHASE_1.sql](PUSH_PHASE_1.sql) in the project's SQL Editor. The script is transactional and expects the existing Coming Up delivery functions and tables. It updates birthday reminder preferences and pauses the two Weekly Review jobs.
2. Deploy the branch versions of **reminder-push** and **google-health-auth** as separate Edge Functions. Include each function's companion JavaScript file. Use the checked-in configuration, which matches the deployed gateway settings. The handlers validate HQ user tokens and the scheduler secret on their respective routes. Keep the project secrets and the one-minute reminder job in place.
   - From the branch checkout, run `supabase functions deploy reminder-push --project-ref <project-ref>` and `supabase functions deploy google-health-auth --project-ref <project-ref>`.
   - In Supabase **Integrations → Cron**, check that `hq-reminder-push-minute` is active and the two `hq-weekly-review-…` jobs are paused.
3. Merge the approved pull request and let GitHub Pages publish `main`. Confirm the Pages deployment succeeded. On the iPhone, close and reopen HQ from its Home Screen icon to pick up the updated service worker.

## Verify on iPhone

1. Open **Planner → Reminders → Notifications** in the Home Screen app. Check that automatic delivery is active. Use **Send Test Notification** to check the device subscription. Next, create a temporary general reminder due in a few minutes with a recognisable title and note. Lock the phone and verify its title and note appear according to your iOS notification preview settings. Tap it to check that HQ opens Reminders.
2. In **Coming Up**, check a birthday shows **Yearly** and **1 week and 1 day before**. For an end-to-end test, before 9 am UK time, create two temporary annual events dated seven days and one day away using that combined option. At 9 am, the installed app should receive one notification for each event. Tap one to open Coming Up, then delete the temporary events. This exercises both offsets without waiting six days.
3. Open **Roadmap** and check the date range. Leave the page open into Monday, or return to it on Monday, to check that it moves forward. Check **Roadmap** or **Your Space** for Fitbit steps, sleep, heart rate and the refresh timestamp. Use **Reconnect Google Health** in **Your Space** only if HQ reports that permission has expired.
4. In Safari and then in the Home Screen app, scroll down Planner, move a task to another day, and reorder a task within a day. Check the viewport stays in place and the task lands where expected. Check the weekly review link and test button are gone.

## Test scope

The isolated tests use fabricated events, health samples and push subscriptions. A mobile Chromium check covers open-page week rollover, Fitbit rendering during a finance failure and dialog scroll after its original button disappears. Verifying Apple delivery, the installed iPhone app, iPhone Safari and the real Google account requires the post-approval checks above.
