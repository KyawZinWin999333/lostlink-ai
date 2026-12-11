# LostLink AI

LostLink helps people in Malaysia return lost property. An owner reports a lost item, a finder reports a found item, and the recovery desk suggests matches. In a community channel, the creator approves members before they can see the channel’s reports and photos.

## Run this release

Install Node.js 24, extract the ZIP and open a terminal in the folder containing this README. To run the editable source on Windows PowerShell:

```powershell
Copy-Item .env.example .env.local
npm ci
npm run dev
```

On macOS or Linux, use `cp .env.example .env.local` for the first command. Open the local URL printed by Vite. The example contains the browser-safe URL and publishable key for Kyaw’s LostLink production project. Sign in with your LostLink account or choose **Create an account**. If email confirmation is enabled, follow the link in your email before signing in. Actions in this mode use the real database.

The release ZIP also includes the compiled site in `dist/`. After `npm ci`, run `npm run preview` to open this build. To build again after editing the source, run `npm run build`. All release commands run from this same folder.

## Database setup

The recovery and collection point migrations have already been applied to the connected LostLink production project. No SQL setup is needed to run this release against that project.

For a new Supabase project, open its SQL Editor and run the files in `supabase/migrations/` in filename order, starting with the baseline. For an existing installation that only has the LostLink baseline, apply the recovery and collection point migrations in order. Existing installations should apply each later migration in filename order, including collection points and invitations/messages. Set the new project's public URL and publishable key in `.env.local`. Reports without a recorded state appear under **All Malaysia**.

The production app uses Supabase Auth for accounts, PostgreSQL for reports, communities, claims and handovers, and the private `report-images` bucket for photos. The live data adapter is in `src/desk/live.ts`. The migrations include the access policies and the functions that check each action.

### Report analysis and recovery history

Each report has one row in `public.report_ai_analysis`. Saving a new report or changing its title, description, language or category runs a local multilingual text rule set. It stores the normalized description, detected colours, category and a language hint when the wording is recognizable. The selected language is recorded separately. Confidence is left empty because these rules do not produce a calibrated probability. The recovery desk reads the saved category when loading a report. Its 0–100 comparison score belongs to a pair of reports.

Report, match, claim and handover creation and status changes write to `public.audit_events` in the same transaction. Admins can read the acting account, entity and status transition. Recording begins when the migration is installed.

To repeat the database check, run `supabase/tests/verify_tables.sql` as the project owner in one SQL Editor run. It creates temporary test identities, checks private-channel access, and completes both a counter collection and an agreed meeting using the app's authenticated database functions. The final rollback discards the fixtures. The same check runs in `npm test`.

### Invitations and contacting a finder

Each owner-managed community has an invite link under **Channels → your channel → Invite people**. A new link is valid for seven days. The owner can copy, replace or disable it. An invited user signs in, opens the link and requests access. Until the owner approves the request, the reports, photos and matches stay private. Existing members retain their access.

Open **Recovery desk** to see possible matches for your own lost or found reports. Matching stays within the same board. A claimant selects a match, supplies ownership proof and can send the finder a private message. Both can reply in **Claims & handovers** while the claim is open. The channel manager can review ownership proof where permitted. Replies are visible only to the two participants. The open recovery desk refreshes approximately every 15 seconds. Match suggestions and replies are delivered inside the app.

### Match notifications

The bell shows unread matches for the signed-in owner's open lost reports. Open the inbox and choose a found report to see the exact pair in the Recovery desk. The inbox uses the same score and access checks as the desk. Each lost/found pair appears once. Read status is stored in Supabase and follows the owner across devices and sign-ins. Existing matches appear on sign-in. An open page refreshes periodically and on window focus. Inactive matches and reports in channels the owner can no longer access disappear from the inbox.

### Collecting an item

A finder chooses a collection method on the found report form or opens an existing found item under **My reports** to choose a counter. Available counters match the report’s board and state. Counters in the same town appear first. A finder can cancel the selection before staff receive the item.

For the practice campus in Shah Alam, use the green bottle or cream tote. Ben chooses **Test Campus Security Counter**. In **Recovery desk → Counter desk**, Mei confirms physical receipt. Aina claims the matching found item and Ben approves the proof. Once both receipt and approval are recorded, Aina sees the building, counter, town, hours and collection code. Mei verifies the code at the counter and releases the item. Aina confirms receipt to complete the return.

For a direct handover, the owner or finder proposes a public meeting place and Malaysia time on the approved claim. The other person accepts. The finder verifies the owner's code. A replacement proposal requires fresh agreement and expires any previous code. Both participants can see the meeting details.

Only a project operator can register a partner counter after the organisation confirms its address, opening hours and designated staff account. Use a channel member as staff for a campus counter. In the SQL Editor, supply the agreed values and account identifiers:

```sql
insert into private.collection_points
  (community_id, staff_id, name, address, hours, state, town)
values
  (:channel_uuid, :staff_user_uuid, :counter_name, :building_and_counter,
   :opening_hours_myt, :malaysian_state, :town);
```

Use SQL literals in place of the placeholders. A null community identifier registers a public-board counter. Set `enabled = false` to stop new drop-offs while existing items remain available for collection. The Shah Alam test counter is fictional. Staff receipt and release identities and timestamps are kept in `private.collection_custody`.

### Deploy on Vercel

Import the GitHub repository in Vercel and set the project root to the directory containing `package.json`. Choose the Vite preset, Node 24, build command `npm run build`, and output directory `dist`. In the Production environment add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` with the project's browser-safe values, then deploy. Redeploy if you change either value. In Supabase Auth URL Configuration, allow the HTTPS deployment URL for email confirmation. New visitors use real accounts on this deployment. The fictional demo profiles are confined to the separate demo mode.

Suggested matches are ranked in the browser from reports the signed-in account may see. Submitting a claim records the chosen pair and its score in PostgreSQL. Uploads are stored in the private report-images bucket.

### Verify a live return

1. Sign in as the finder and report a black wallet found near the library in Shah Alam, Selangor. Add a private clue and a verification question.
2. From another browser or private window, sign in as the owner and report a lost black wallet at the same library. Open **Recovery desk**, choose the match and submit proof.
3. As the finder, approve the claim and suggest a public meeting place and time in **Recovery desk**. As the owner, accept the meeting and generate a code. Have the finder redeem it, then confirm receipt as the owner. Both users should see **Returned** after refreshing.
4. Create a channel and post a photo there. A third account can see the directory entry and use the owner’s invite link to request membership. Only after approval should it see the report and photo.

## Optional practice mode

Run `npm ci` and `npm run dev:desk` using Node 24. The recovery desk starts with six sample reports and four selectable demo profiles. The local server saves changes to a SQLite database in the project folder. The hosted private preview uses a separate persistent database and a separate desk for each signed-in visitor. Both practice environments share the demo implementation. Live accounts use PostgreSQL functions for handover. The real-account app runs with `npm run dev`.

### Try a complete return

1. Start as Maya Tan. In **Recovery desk**, open the black-wallet match and submit the private proof that a blue library card with a star sticker is in the left card slot.
2. Use the initials at the top right to switch to Amir Hakim. Review the proof, compare the private clue and approve the claim.
3. As Amir, propose a public meeting place and time under the claim. As Maya, accept it and generate the collection code. As Amir, verify the code. Switch back to Maya to confirm receipt. Refresh the page to see both reports marked returned.
4. To test channel access, open **Channels** as Priya and choose **Create channel**. Select an organisation type, state or federal territory, and town or area. Save the channel and use **Post in channel** to add a report.
5. Copy the invite link, then switch to Maya and open it and choose **Request to join**. Switch back to Priya and approve Maya under **Membership requests**. Maya can now see that channel’s reports. The original demo campus channel is owned by Aina.

The Malaysia noticeboard covers all 13 states and three federal territories. Filter by state and town or area, or search report text and landmarks. Older reports without a known location are available under **All Malaysia**. Channel names and descriptions appear in the directory. Channel reports, uploaded photos and possible matches require membership. Each report goes to one board, and matching stays within that board. Users can switch between English, Bahasa Melayu and Simplified Chinese. Reports keep their original wording.

### Implementation and limits

- `src/desk/` contains the interface, report form, photo suggestions and recovery screens. `server/desk.js` checks roles and claim transitions. The hosted worker requires a signed-in Site visitor. Persona switching is for isolated demonstration data.
- `server/matching.js` uses multilingual labelled text examples and weighted word/character features to infer a category. Category, colour, location, date and descriptive overlap contribute to a ranking score. The score is a similarity measure. Users can review and set the category. Photo suggestions use a small local reference set of wallets, keys, bags, bottles and earbuds and appear only for close visual matches. Other photos can still be attached. No external model or API key is needed.
- Photos and private verification clues are access-checked on the server. Only the owner can issue a handover code. The database stores its SHA-256 digest. A new code replaces the previous one, expires after 24 hours and permits five attempts. The finder verifies the code and the owner confirms receipt.
- `npm test` covers reporting, visibility, concurrent saves, verification and the full return. `npm run build:desk` type-checks and creates a Worker with embedded assets. Hosted storage uses the SQL migration under `drizzle/`.
- `tests/live-db.test.ts` executes the release migrations on an embedded PostgreSQL engine and tests the authenticated database functions and row policies with separate identities. The release was also checked on the LostLink production project with two temporary confirmed accounts. The check covered password sign-in, channel approval, a private photo upload and download, a Malay–English match, claim approval, collection code redemption and a completed return on both accounts. Delivery of new-account confirmation email was outside that check.

## Release verification notes (7 December 2026)

- The production deployment must use the normal Vite production build (`npm run build`). It selects the authenticated Supabase application by default. Do not use `npm run dev:desk` for the judge-facing live application; that command starts the isolated local demo workspace.
- The hosted preview shown during development can run the demo workspace with fictional profiles. A profile labelled **Demo** is not a signed-in Supabase account. For the live application, sign in or create an account; the header should show the account name and a **Sign out** control.
- The live Supabase project has 11 public tables with RLS enabled, 22 public RLS policies, the private `report-images` bucket, and the authenticated `lostlink_snapshot` / `lostlink_apply` RPCs. The baseline, recovery functions and collection point schema are recorded under `supabase/migrations/`.
- `supabase/manual_sql/20261207_release_hardening.sql` records additional production hardening applied after the release migrations. It is deliberately stored outside `supabase/migrations/` because it was applied directly to the already-provisioned production database rather than generated through the Supabase CLI migration workflow. Apply it after the release migrations on a fresh project.
- Supabase's remaining security advisor warning is leaked-password protection disabled in Auth settings. Enable it in the Supabase Dashboard under Authentication / Security and test password sign-up after changing it. Performance advisor unused-index notices are informational on a low-traffic project.
- A fresh dependency install and TypeScript build were not verified in the packaging environment because npm registry DNS access was unavailable. Run `npm ci`, `npm test`, and `npm run build` in Node 24 before pushing/deploying. The included `dist/` assets passed file-reference integrity checks; this is not a substitute for a fresh build.

## Two-account recovery test

I tested LostLink AI with two accounts. Paing reported a lost item, and Kaung Thiha posted a found report for the same item. In my first test, the match did not appear in Paing’s Recovery desk. After the matching update, I confirmed that Paing could see Kaung Thiha’s report under **Possible matches**.