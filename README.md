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
