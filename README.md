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

The recovery migration has already been applied to the connected LostLink production project. No SQL setup is needed to run this release against that project.

For a new Supabase project, open its SQL Editor and run the files in `supabase/migrations/` in filename order, starting with the baseline. For an existing installation that only has the LostLink baseline, apply the file ending in `_live_recovery.sql`. Set the new project's public URL and publishable key in `.env.local`. Reports without a recorded state appear under **All Malaysia**.

The production app uses Supabase Auth for accounts, PostgreSQL for reports, communities, claims and handovers, and the private `report-images` bucket for photos. The live data adapter is in `src/desk/live.ts`. The migrations include the access policies and the functions that check each action.

### Deploy on Vercel

Import the GitHub repository in Vercel and set the project root to the directory containing `package.json`. Choose the Vite preset, Node 24, build command `npm run build`, and output directory `dist`. In the Production environment add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` with the project's browser-safe values, then deploy. Redeploy if you change either value. In Supabase Auth URL Configuration, allow the HTTPS deployment URL for email confirmation. New visitors use real accounts on this deployment. The fictional demo profiles are confined to the separate demo mode.

Suggested matches are ranked in the browser from reports the signed-in account may see. Submitting a claim records the chosen pair and its score in PostgreSQL. Uploads are stored in the private report-images bucket.

### Verify a live return

1. Sign in as the finder and report a black wallet found near the library in Shah Alam, Selangor. Add a private clue and a verification question.
2. From another browser or private window, sign in as the owner and report a lost black wallet at the same library. Open **Recovery desk**, choose the match and submit proof.
3. As the finder, approve the claim. As the owner, generate a code. Have the finder redeem it, then confirm receipt as the owner. Both users should see **Returned** after refreshing.
4. Create a channel and post a photo there. A third account should see the directory entry and be able to request membership. Only after approval should it see the report and photo.

## Optional practice mode

Run `npm ci` and `npm run dev:desk` using Node 24. The recovery desk starts with six sample reports and four selectable demo profiles. The local server saves changes to a SQLite database in the project folder. The hosted private preview uses a separate persistent database and a separate desk for each signed-in visitor. Both practice environments share the demo implementation. Live accounts use PostgreSQL functions for handover. The real-account app runs with `npm run dev`.

### Try a complete return

1. Start as Maya Tan. In **Recovery desk**, open the black-wallet match and submit the private proof that a blue library card with a star sticker is in the left card slot.
2. Use the initials at the top right to switch to Amir Hakim. Review the proof, compare the private clue and approve the claim.
3. As Maya, generate the collection code. As Amir, verify the code. Switch back to Maya to confirm receipt. Refresh the page to see both reports marked returned.
4. To test channel access, open **Channels** as Priya and choose **Create channel**. Select an organisation type, state or federal territory, and town or area. Save the channel and use **Post in channel** to add a report.
5. Switch to Maya, open the same channel and choose **Request to join**. Switch back to Priya and approve Maya under **Membership requests**. Maya can now see that channel’s reports. The original demo campus channel is owned by Aina.

The Malaysia noticeboard covers all 13 states and three federal territories. Filter by state and town or area, or search report text and landmarks. Older reports without a known location are available under **All Malaysia**. Channel names and descriptions appear in the directory. Channel reports, uploaded photos and possible matches require membership. Each report goes to one board, and matching stays within that board. Users can switch between English, Bahasa Melayu and Simplified Chinese. Reports keep their original wording.

### Implementation and limits

- `src/desk/` contains the interface, report form, photo suggestions and recovery screens. `server/desk.js` checks roles and claim transitions. The hosted worker requires a signed-in Site visitor. Persona switching is for isolated demonstration data.
- `server/matching.js` uses multilingual labelled text examples and weighted word/character features to infer a category. Category, colour, location, date and descriptive overlap contribute to a ranking score. The score is a similarity measure. Users can review and set the category. Photo suggestions use a small local reference set of wallets, keys, bags, bottles and earbuds and appear only for close visual matches. Other photos can still be attached. No external model or API key is needed.
- Photos and private verification clues are access-checked on the server. Only the owner can issue a handover code. The database stores its SHA-256 digest. A new code replaces the previous one, expires after 24 hours and permits five attempts. The finder verifies the code and the owner confirms receipt.
- `npm test` covers reporting, visibility, concurrent saves, verification and the full return. `npm run build:desk` type-checks and creates a Worker with embedded assets. Hosted storage uses the SQL migration under `drizzle/`.
- `tests/live-db.test.ts` executes both release SQL files on an embedded PostgreSQL engine and tests the authenticated database functions and row policies with separate identities. The release was also checked on the LostLink production project with two temporary confirmed accounts. The check covered password sign-in, channel approval, a private photo upload and download, a Malay–English match, claim approval, collection code redemption and a completed return on both accounts. Delivery of new-account confirmation email was outside that check.
