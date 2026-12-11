# LostLink AI

LostLink AI helps people in Malaysia recover lost property. An owner records what they lost, a finder describes what they found, and the app suggests pairs for them to review. Once the finder verifies the owner’s proof, the two can arrange a meeting or collect the item from an authorised counter.

[Open the live application](https://lostlink-ai-kappa.vercel.app/) · [View the source on GitHub](https://github.com/KyawZinWin999333/lostlink-ai)

## How recovery works

| Step | What happens |
| --- | --- |
| 1. Choose where to report | Use the Malaysia noticeboard for a public report. Browse all 13 states and three federal territories, then narrow by town or landmark. Use a community channel for a campus, school, workplace or hospital. Each report belongs to one board. |
| 2. Post a lost or found item | Sign in, describe the item and record its location and date. You can attach a photo. A finder can keep identifying details private and ask a verification question. The interface supports English, Bahasa Melayu and Simplified Chinese. Each report keeps its original wording. |
| 3. Review the match | The Recovery desk suggests lost and found reports from different people on the same board. The owner’s bell shows one in-app notification per eligible pair. Opening it displays the exact matching item and saves the read status across sign-ins. |
| 4. Verify ownership | The owner submits proof. The finder reviews it. The two can exchange private messages in the claim without publishing their contact details. Channel managers can review claims where their role permits. |
| 5. Return the item | For a meeting, one person proposes a place and time and the other accepts. For a counter pickup, the finder selects a registered counter and staff record physical receipt. After approval, the owner generates a collection code. The finder or designated staff member verifies it, and the owner confirms receipt. Both reports then show **Returned**. |

### Communities and counters

Anyone with an account can create a channel. The creator shares a seven-day invite link and approves membership requests. The directory shows the channel’s name and description. Access to its reports, photos and matches begins after approval. The creator can replace or disable an invite link.

An operator registers a counter after agreeing its address, hours and staff account with the organisation. The app lists enabled counters for the report’s board and state, with the same town first. Staff see a drop-off and release record. **Test Campus Security Counter** in Shah Alam is a fictional demonstration location.

### What the matching score means

The browser compares visible reports using item category, colour, place, state or town, date and overlap in the descriptions. For uncategorised items, matching names can help when the dates and locations are close. Scores of 62 or more, up to 100, qualify for review. A high score calls for an ownership check. Ownership is established separately through private proof and the return process.

Each report also has a separate database analysis record. Local text rules store the normalised description, category, recognised colours and a language hint. The selected report language is retained. The confidence field is empty because the rules do not estimate a calibrated probability. Optional photo suggestions use a small local set of reference items. These features run without an external AI API key.

## Run the project

Use **Node.js 24** and run the commands from the folder containing `package.json`. If you received the project ZIP, extract it first.

### Practice locally

```sh
npm ci
npm run dev:desk
```

Open the URL printed by Vite. This mode uses a local SQLite database and fictional profiles. To practise a return, start as Maya Tan, claim the black wallet with the blue library card and star sticker, then switch to Amir Hakim to review the proof. Agree on a meeting, verify the code as Amir and confirm receipt as Maya.

### Run with real accounts

Install dependencies with `npm ci` if needed. In PowerShell, run the following commands.

```powershell
Copy-Item .env.example .env.local
npm run dev
```

On macOS or Linux, use `cp .env.example .env.local` for the copy. The example points to the **live LostLink database**. Reports and claims you create with those settings are real. To use a separate project, replace both values in `.env.local` before starting Vite.

| Variable | Value |
| --- | --- |
| `VITE_SUPABASE_URL` | The project URL from Supabase. |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | The browser publishable key for that project. Server secrets and test-account passwords belong outside the repository. |

| Command | Purpose |
| --- | --- |
| `npm test` | Run the interface, matching, recovery workflow and embedded PostgreSQL tests. |
| `npm run build` | Type-check and build the Supabase-backed app into `dist/`. |
| `npm run preview` | Serve the compiled production app locally. Run the build first when working from a Git clone. |
| `npm run build:desk` | Build the separate practice client and worker. |

## Architecture and data

| Area | Implementation |
| --- | --- |
| Frontend | React, TypeScript and Vite. `src/desk/` contains the noticeboard, channels, reports, inbox and Recovery desk. |
| Production backend | Supabase Auth handles accounts. The live adapter in `src/desk/live.ts` calls PostgreSQL functions that load the current account’s data and validate changes. Photo previews use time-limited signed URLs from the private `report-images` bucket. |
| Matching | `server/matching.js` contains the shared comparison logic. The live client ranks visible pairs. Submitting a claim records the chosen match and its score in PostgreSQL. Opening a notification records a read receipt for that owner and pair. |
| Practice backend | `server/` contains the demo routes, workflow and local SQLite adapter. `drizzle/` contains the hosted practice worker’s schema. |
| Verification | `tests/` covers the UI and workflows. `supabase/tests/verify_tables.sql` exercises authenticated actions, table relationships and privacy in PostgreSQL. |

| Production tables | Purpose |
| --- | --- |
| `profiles`, `communities`, `community_members` | Accounts, channels, membership requests and roles. |
| `reports`, `report_images`, `report_private_details`, `report_ai_analysis` | Report content, photo references, ownership clues and per-report text analysis. |
| `matches`, `claims`, `handovers` | Claimed report pairs, proof review and return status. Participants see handover progress through the `handover_status` view. |
| `audit_events` | Administrative history of report, match, claim and handover changes. |

Private tables support invitations, claim messages, collection points, custody, meeting arrangements, action retries and notification read receipts. Public tables use row-level security. The database records a digest of each collection code. A replacement invalidates the old code, and a code expires after 24 hours or five failed attempts.

### Set up a new Supabase project

1. Create a Supabase project with email/password authentication. Set its URL and publishable key in `.env.local`.
2. Apply the six SQL files in `supabase/migrations/` in filename order, from `20261206160617_lostlink_baseline.sql` through `20261211125537_match_notifications.sql`. For an existing project, start with the first missing migration.
3. For a fresh installation, apply `supabase/manual_sql/20261207_release_hardening.sql` after the migrations. The connected production project already has the release schema.
4. In the Supabase SQL Editor, run `supabase/tests/verify_tables.sql` as the project owner in a **single execution**. The script checks permissions, image references, both collection routes and audit history using temporary identities. Its final rollback discards the test records.

To register a real counter, a project operator can use the following SQL template after replacing each placeholder with an agreed value. For a channel counter, use a designated staff account that belongs to the channel.

```sql
insert into private.collection_points
  (community_id, staff_id, name, address, hours, state, town)
values
  (:channel_uuid, :staff_user_uuid, :counter_name, :building_and_counter,
   :opening_hours_myt, :malaysian_state, :town);
```

Use SQL `NULL` for a public-board counter’s community. Set `enabled` to `false` when a counter stops accepting new drop-offs.

## Deploy on Vercel

Import the repository from GitHub. Choose the **Vite** preset and **Node.js 24**, use the repository root, set the build command to `npm run build` and the output directory to `dist`. Add both `VITE_SUPABASE_*` variables to the Production environment. In Supabase Auth’s URL Configuration, set the production site URL and allow the intended confirmation redirect. Deploy again after changing a build-time variable.

## Two-account recovery test

I tested LostLink AI with two accounts. Paing reported a lost item, and Kaung Thiha posted a found report for the same item. In my first test, the match did not appear in Paing’s Recovery desk. After the matching update, I confirmed that Paing could see Kaung Thiha’s report under **Possible matches**.

To repeat the notification check, use two separate browser profiles and a board both accounts can access. Have Paing post a lost navy umbrella and Kaung Thiha post the matching found report with the same place and date. Use a fresh pair on a quiet test channel so the expected count is clear. Paing should see one alert for that pair. Opening it should display Kaung Thiha’s found report and mark the alert as read. Reopening the inbox after signing in again should preserve that state. The open inbox and Recovery desk refresh about every 15 seconds and on window focus.

## Release verification

Checks below apply to application revision `c801fd6` on **12 December 2026**.

| Check | Result |
| --- | --- |
| Clean installation, automated tests and builds | Installed from `package-lock.json` on Node 24. All 24 tests across five files passed. TypeScript, the production build and the practice build passed. |
| Live frontend | A designated test account signed in, loaded Noticeboard, Channels, My reports, Recovery desk and Match notifications, then signed out. Eight public-board photos rendered. The inbox also loaded after a refresh at a 390-pixel viewport. |
| Notifications | The automated Paing and Kaung Thiha scenario showed one unread alert, opened the exact found item, and retained read state on the next sign-in. In production PostgreSQL, opening the existing umbrella pair twice yielded one read receipt. That database check was rolled back. |
| Production database | All 11 public tables had row-level security enabled. All 17 reports had an analysis record. All 13 photo references resolved to storage objects in the private bucket. |
| Photo upload and retrieval | A signed-in test account uploaded a temporary JPEG to private storage. Its signed URL returned identical bytes. The test then deleted the file and verified cleanup. |
| Production recovery functions | The rollback test completed an agreed meeting and a staffed counter pickup, including claim messages, approval, code verification, owner confirmation and audit records. It also checked outsider access. |
| Deployment | Vercel reported the GitHub revision ready in production. All 21 published frontend files matched the clean local production build byte for byte. |

Supabase reported one warning at review time. **Leaked-password protection** was disabled. Supabase offers this setting on Pro and higher plans. Delivery of new-account confirmation emails was outside this verification. [Supabase password protection guide](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection)
