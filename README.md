# Candy_baebe Invoice Manager

Private invoice management for **Candy_baebe**, a visa assistance and travel services business.
Customers, services and pricing, invoices (INV-YYYY-0001), payments, PDF invoices, reports and settings,
with a real PostgreSQL database on Supabase.

- **Stack:** Next.js 16 (App Router, TypeScript, Cache Components), Tailwind CSS 4, Supabase (Postgres, Auth, Storage, RLS), `@react-pdf/renderer` for server-side PDFs, Zod for validation, Vitest for tests.
- **Currency:** IDR. All amounts are stored as `numeric(15,2)` and shown as `Rp 1.500.000`.

---

## 1. Set up Supabase (one time)

1. **Create the database.** In the Supabase Dashboard open **SQL Editor → New query**, paste the whole of
   [`supabase/setup.sql`](supabase/setup.sql) and click **Run**. Run it once, on an empty project.
   It creates all tables, constraints, indexes, functions, Row Level Security policies, the logo storage bucket,
   the six starter services (price 0, set your own) and an empty business profile.
   *(Alternative with the Supabase CLI: `supabase link --project-ref <ref>` then `supabase db push`.)*
2. **Turn off public sign-ups.** **Authentication → Sign In / Providers → "Allow new users to sign up" → off.**
3. **Create your login.** **Authentication → Users → Add user → Create new user**, enter your email and a strong
   password, tick **Auto Confirm User**. The **first user ever created becomes the owner** and gets access.
   Any later user has *no* access until an owner adds them:
   ```sql
   insert into public.app_members (user_id, role)
   select id, 'staff' from auth.users where email = 'colleague@example.com';
   ```
4. **Copy the API values.** **Project Settings → API Keys**: the Project URL and the **publishable** key
   (or the legacy **anon** key). These are safe in the browser because every table is protected by RLS.
   **Never** use the `service_role` / secret key in this app. It is not needed.

## 2. Run locally

```bash
npm install
cp .env.example .env.local   # then fill in the two values from step 4
npm run dev                  # http://localhost:3000
```

### Environment variables

| Variable | Required | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | yes | e.g. `https://<project-ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | yes | publishable key (`sb_publishable_…`) or legacy anon key. `NEXT_PUBLIC_SUPABASE_ANON_KEY` is accepted too. |

No other secrets are used.

## 3. Deploy (Vercel)

1. Import this GitHub repository at vercel.com → **Add New → Project**.
2. Add the two environment variables above (Production and Preview) as normal, non-sensitive variables.
   Do **not** mark them Sensitive/Secret: `NEXT_PUBLIC_*` values are built into the app and must be readable at build time.
   After changing them, **redeploy** so the new values are used.
3. Deploy. Then in Supabase **Authentication → URL Configuration** set **Site URL** to your Vercel URL.

Any Node.js host that runs `npm run build && npm start` works too (Node 20.9+).

## 4. How it works

### Security
- Every page and server action re-verifies the Supabase session (`getClaims`) **and** membership in `app_members`.
  `src/proxy.ts` additionally redirects signed-out visitors to `/login` and refreshes session cookies.
- RLS is enabled on every table. Only members can read data. `customers`, `services` and the business profile
  are writable by members; **invoices, invoice items and payments are read-only to clients** and can only be
  changed through database functions (`save_invoice`, `issue_invoice`, `record_payment`, `delete_payment`,
  `delete_draft_invoice`) that validate input, check membership and run in a single transaction.
- The anon role has no table access at all. No secret keys exist in the code.

### Invoices
- **Draft** invoices have no number, don't count as revenue and can be edited or deleted.
- **Issuing** (one transaction) assigns `INV-YYYY-NNNN` from a per-year counter row locked with an upsert, so
  numbers are unique and sequential even under concurrent issuing (tested with 20 parallel issues),
  and freezes `customer_snapshot` + `business_snapshot` (name, contact, bank/e-wallet details, footer).
  Line items already hold their own description and price copies.
- After issuing, triggers block any change to the number, customer, dates, items, amounts or snapshots,
  and block deletion. Later edits to customers, prices or settings never change old invoices or their PDFs.
- Duplicate submissions are harmless: the form sends an idempotency key (`client_request_id`); a repeat returns
  the same invoice/payment.

### Payments and status
- `amount_paid` is always the sum of payment rows (maintained by a trigger), `balance_due = total - amount_paid`.
- Status: **Unpaid** (no payment), **Partial** (some paid), **Paid** (balance ≤ 0), **Overdue**
  (past due date in Asia/Jakarta time with a balance). Overdue is computed live in the `invoice_overview` view,
  so it's never stale. `select refresh_invoice_statuses();` also updates the stored column (optional, e.g. pg_cron).
- A payment larger than the balance is rejected unless the user explicitly ticks "Record as an overpayment";
  the invoice then shows the excess as a negative balance ("Overpaid").
- Payments can't be edited (to keep history honest). Delete a wrong payment (with confirmation) and record again.

### PDF
`GET /api/invoices/:id/pdf` renders an A4 PDF server-side from saved data only (snapshot + payments).
`?download=1` downloads `Candy_baebe_INV-2027-0001.pdf`; without it the PDF opens inline for preview.
The **Print** button loads the same PDF and opens the browser print dialog.

### Reports
Monthly invoiced vs cash received, invoices by status, revenue by service (gross and net of discounts,
pro rata), customer transaction totals and received payments, for any date range, each downloadable as CSV
(`/api/reports/:report?from=YYYY-MM-DD&to=YYYY-MM-DD`). CSV cells are protected against spreadsheet formula injection.

## 5. Tests

```bash
npm test               # unit tests: formatting, validation, PDF rendering
npm run typecheck
npm run lint
DATABASE_URL=postgres://postgres@localhost:5432/postgres npm run test:db
                       # migrations + database behaviour tests on a throwaway local Postgres
```

The database tests cover: first-user owner bootstrap, strangers and anon locked out, direct writes to financial
tables blocked, validation, idempotent creation, numbering (per year), snapshots surviving customer/price edits,
issued invoices locked, partial/paid/overdue status, overpayment rules, payment deletion recalculation and the
report functions.

For a full local stack: `npx supabase start` (Docker) applies the migrations; put the printed URL and
publishable key into `.env.local`.

## 6. Project layout

```
supabase/migrations/   SQL migrations (schema, functions + RLS, storage)
supabase/setup.sql     all migrations in one file for the SQL Editor
supabase/tests/        database behaviour tests
src/proxy.ts           session refresh + route protection
src/lib/               auth guard, Supabase clients, validation, formatting, reports, PDF
src/app/(app)/         dashboard, customers, invoices, services, payments, reports, settings
src/app/api/           PDF and CSV route handlers
src/components/        UI kit, layout, chart
```

## Known limitations (MVP)
- Issued invoices can't be cancelled/voided or credited; there is no "void" status yet.
- The app is single-business; adding team members is done with the SQL snippet above (no UI).
- Overdue status changes at midnight Jakarta time; there are no email reminders.
- Currency is configurable in Settings, but formatting and reports assume IDR.
