# lostlink-ai

## Run LostLink locally

Requires Node.js 22.12+ (or Node.js 24) and the existing LostLink Supabase schema.
Copy `.env.example` to `.env.local` in this folder. In Supabase, open **Connect → React → Vite** and paste the project URL and publishable key into the two variables. Keep your database password and server-side keys out of the frontend.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. Sign in with an existing LostLink account, choose **I lost something** or **I found something**, and save a report. Open **My reports** and refresh to check persistence. Reports created by this flow have public visibility. Use general descriptions and locations.

Run `npm run build` to type-check and create `dist/`. For static hosting, configure the same two Vite variables before the build. Navigation uses hash URLs.

## Recovery MVP and private preview

Run `npm ci` and `npm run dev:desk` using Node 24. The recovery desk starts with six sample reports and four selectable demo profiles. The local server saves changes to a SQLite database in the project folder. The hosted private preview uses a separate persistent database and a separate desk for each signed-in visitor. Both run the same matching and handover code. The original Supabase sign-in and reporting app is available with `npm run dev` in the GitHub project checkout.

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
- The hosted demo uses its own data. The existing Supabase production project has its original authenticated reporting flow. Real-user rollout of the new recovery desk requires a production identity and data integration before enabling it for shared reports.
