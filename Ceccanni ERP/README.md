# Ceccanni ERP

Internal winery operations tool: sales, expenses, suppliers, asset register,
inventory, and batch tracking. Single-page static app (`index.html`) backed
by Supabase for data storage and login.

## Local setup

1. Install dependencies:
   ```
   npm install
   ```
2. Run a local dev server:
   ```
   npm run dev
   ```
3. Open http://localhost:3000 in your browser.

## Configuration

Before running or deploying, open `index.html` and set your Supabase project
values near the top of the `<script>` block:

```js
const SUPABASE_URL = "https://YOUR-PROJECT-REF.supabase.co";
const SUPABASE_ANON_KEY = "YOUR-ANON-PUBLIC-KEY";
```

Find these under Supabase → Project Settings → API.

## Deployment

This is deployed via GitHub + Vercel. See project notes for the full
step-by-step (Supabase table + RLS setup, creating logins, connecting the
repo to Vercel).
