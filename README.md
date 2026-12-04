<<<<<<< HEAD
# Bridge of Trust (NSSLP) — National Schools Supervision Planning System

Supervision planning, deterministic scheduling, execution tracking, and monitoring system for the **National Schools Branch (NSB)**, Ministry of Education, Sri Lanka (**396 National Schools** across **9 Provinces** and **25 Districts**).

> **Decision-Support Tool:** The optimiser proposes deterministic schedules; NSB & DMB humans review, lock, override, publish, and confirm notifications.

## Architecture & Tech Stack
- **Frontend:** React 18 + TypeScript + Vite + Tailwind CSS + FullCalendar (code-split lazy routes + Web Worker optimiser).
- **Backend / Database / Auth / Storage:** Supabase (PostgreSQL, RLS across 21 tables, Edge Functions in Deno/TypeScript).
- **Optimiser:** Deterministic seeded TypeScript engine (`src/engine/optimizer.ts`) enforcing T1–T7 tier quotas via Largest-Remainder rounding, hard constraints, forced revisits, rollovers, and local search spread optimization.
- **Exports:** Official PDF assignment letters (`jspdf`), Master Excel workbooks (`exceljs`), and RFC 5545 `.ics` calendar attachments.

## Quick Start (Local Development)
```bash
npm install
npm test
npm run build
npm run dev
```

## Supabase Setup
1. Create a free-tier Supabase project.
2. Run migrations in `supabase/migrations/0001_initial_schema.sql` and `supabase/migrations/0002_rls_policies.sql`.
3. Copy `.env.example` to `.env` and fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (never commit `.env` or `service_role` keys).
4. Set Edge Function secrets:
   ```bash
   supabase secrets set RESEND_API_KEY=... GEMINI_API_KEY=... ALLOWED_ORIGINS=https://your-site.pages.dev
   supabase functions deploy send-notifications ai-assistant refresh-status-cache
   ```

## Free-Tier Operational Notes
- Supabase free-tier projects pause after ~7 days of inactivity; use a lightweight scheduled ping or `refresh-status-cache` cron.
- `send-notifications` enforces a 200ms per-recipient delay and batch limit (1–200) to stay within free-tier email quotas.
- Real personnel data must **never** be committed to git; load it via the validated Excel/CSV importer on live deployment.
=======
# School-Supervision-Planning-
Bridge of Trust (NSSLP) is a full-stack, security-hardened decision-support web application built for the National Schools Branch (NSB), Ministry of Education, Sri Lanka, to plan, optimize, route, schedule, and monitor annual and term supervision programmes across 396 National Schools spanning 9 Provinces and 25 Districts.
>>>>>>> db3dcce29229a349a13f9baa4c92d739a14d6098
