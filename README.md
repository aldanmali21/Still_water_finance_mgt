# Still Water church finances

A phone-first web app for SDA Still Water church: funds ("categories"), money in and out, split deposits, transfers, bank and petty cash, reports with charts, and Excel, PDF and CSV exports. Terms are defined in `GLOSSARY.md`.

- **Stack:** Next.js (App Router), Supabase (Postgres, realtime), hosted on Vercel.
- **Data:** tables `categories`, `transactions`, `cash_count` and `audit_log` in Supabase. The schema lives in the Supabase project's migrations.
- **Configuration:** set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (see `.env.local` for local runs; never commit it).
- **Run locally:** `npm install` then `npm run dev`.

## Demo access (no sign-in yet)

There is no sign-up or sign-in. The Treasurer, Assistant and Viewer roles are a switcher in the app, so they are not security. Anyone with the link can read and change the data, because the database's row-level security policies are open to the public key. Before real church money goes in, add sign-in and replace the `demo_*` policies with per-role policies.
