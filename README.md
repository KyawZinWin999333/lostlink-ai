# lostlink-ai

## Run the live Supabase app

Use Node 24. Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` to the project's browser-safe values.

For an existing installation of the original LostLink database, apply only the SQL file ending in `_live_recovery.sql` in `supabase/migrations/`. Run it in the LostLink project's SQL Editor. It runs in a transaction and prints **LostLink recovery database ready** after success. New, empty projects need the baseline file first. The migration keeps existing reports and memberships. Older reports with no known state are listed under All Malaysia.

```sh
npm ci
npm run dev
```

Sign in or create an account. The default app uses Supabase Auth, PostgreSQL and the private report-images bucket for the noticeboard, user-created channels, membership requests, reports, photos, claims and verified returns. Email confirmation follows the project's Auth settings. Add your deployment's origin to the project's allowed Auth redirect URLs before testing email sign-up. The older reporting URLs remain accessible to existing users.

Run `npm run build` to produce a static `dist/` release. Set both Vite variables before building. The judges or testers can use separate accounts to complete one real handover. In the hosted preview, **Try the demo** opens an isolated practice desk with four fictional profiles.

### Deploy on Vercel

Import the GitHub repository in Vercel and set the project root to the directory containing `package.json`. Choose the Vite preset, Node 24, build command `npm run build`, and output directory `dist`. In the Production environment add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` with the project's browser-safe values, then deploy. Redeploy if you change either value. In Supabase Auth URL Configuration, allow the HTTPS deployment URL for email confirmation. New visitors use real accounts on this deployment. The fictional demo profiles are confined to the separate demo mode.

Suggested matches are ranked in the browser from reports the signed-in account may see. Submitting a claim records the chosen pair and its score in PostgreSQL. Uploads are stored in the private report-images bucket.

### Verify a live return

1. Sign in as the finder and report a black wallet found near the library in Shah Alam, Selangor. Add a private clue and a verification question.
2. From another browser or private window, sign in as the owner and report a lost black wallet at the same library. Open **Recovery desk**, choose the match and submit proof.
3. As the finder, approve the claim. As the owner, generate a code. Have the finder redeem it, then confirm receipt as the owner. Both users should see **Returned** after refreshing.
4. Create a channel and post a photo there. A third account should see the directory entry and be able to request membership. Only after approval should it see the report and photo.

## Recovery MVP and private preview

Run `npm ci` and `npm run dev:desk` using Node 24. The recovery desk starts with six sample reports and four selectable demo profiles. The local server saves changes to a SQLite database in the project folder. The hosted private preview uses a separate persistent database and a separate desk for each signed-in visitor. Both run the same matching and handover code. The full real-account app is available with `npm run dev` in the GitHub project checkout.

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
- `tests/live-db.test.ts` executes both release SQL files on an embedded PostgreSQL engine and tests the authenticated database functions and row policies with separate identities. Production Auth, mail delivery, and Storage HTTP endpoints require a check on the configured Supabase project.
