-- =============================================================================
-- Candy_baebe Invoice Manager: core schema
-- Tables, constraints, indexes, triggers.
-- Money is stored as numeric(15,2) in IDR. All writes to invoices, invoice
-- items and payments go through SECURITY DEFINER functions (see 0002), so
-- totals, numbering and statuses are always computed by the database.
-- =============================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.invoice_status as enum ('draft', 'unpaid', 'partial', 'paid', 'overdue');
create type public.payment_method as enum ('bank_transfer', 'e_wallet');
create type public.member_role as enum ('owner', 'staff');

-- ---------------------------------------------------------------------------
-- Shared helpers
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- app_members: which authenticated users may access the business data.
-- The first user created in Supabase Auth becomes the owner automatically.
-- Later users get NO access until an owner adds them here.
-- ---------------------------------------------------------------------------
create table public.app_members (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  role       public.member_role not null default 'staff',
  created_at timestamptz not null default now()
);

create or replace function public.is_member()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.app_members m where m.user_id = auth.uid());
$$;

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Serialise concurrent signups so only one user can become the first owner.
  perform pg_advisory_xact_lock(hashtext('candy_baebe_first_owner'));
  if not exists (select 1 from public.app_members) then
    insert into public.app_members (user_id, role) values (new.id, 'owner');
  end if;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- ---------------------------------------------------------------------------
-- profiles: the business profile and settings (exactly one row).
-- ---------------------------------------------------------------------------
create table public.profiles (
  id                     uuid primary key default gen_random_uuid(),
  singleton              boolean not null default true unique check (singleton),
  business_name          text not null default 'Candy_baebe' check (length(trim(business_name)) between 1 and 120),
  business_email         text check (business_email is null or business_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  business_phone         text check (business_phone is null or length(business_phone) <= 40),
  business_address       text check (business_address is null or length(business_address) <= 500),
  logo_url               text check (logo_url is null or length(logo_url) <= 1000),
  bank_name              text check (bank_name is null or length(bank_name) <= 120),
  bank_account_name      text check (bank_account_name is null or length(bank_account_name) <= 120),
  bank_account_number    text check (bank_account_number is null or length(bank_account_number) <= 60),
  ewallet_provider       text check (ewallet_provider is null or length(ewallet_provider) <= 60),
  ewallet_number         text check (ewallet_number is null or length(ewallet_number) <= 60),
  default_payment_terms_days integer not null default 7 check (default_payment_terms_days between 0 and 365),
  default_terms_and_conditions text check (default_terms_and_conditions is null or length(default_terms_and_conditions) <= 4000),
  invoice_footer         text default 'Thank you for trusting Candy_baebe with your travel plans.'
                           check (invoice_footer is null or length(invoice_footer) <= 500),
  default_currency       text not null default 'IDR' check (default_currency ~ '^[A-Z]{3}$'),
  invoice_prefix         text not null default 'INV' check (invoice_prefix ~ '^[A-Z0-9]{1,10}$'),
  invoice_number_padding integer not null default 4 check (invoice_number_padding between 3 and 8),
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);

create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- Real payment details are intentionally left blank until the owner fills them in.
insert into public.profiles (business_name) values ('Candy_baebe');

-- ---------------------------------------------------------------------------
-- customers
-- ---------------------------------------------------------------------------
create table public.customers (
  id            uuid primary key default gen_random_uuid(),
  customer_name text not null check (length(trim(customer_name)) between 1 and 160),
  email         text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone         text check (phone is null or length(phone) <= 40),
  address       text check (address is null or length(address) <= 500),
  notes         text check (notes is null or length(notes) <= 2000),
  archived_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index customers_name_idx on public.customers (lower(customer_name));
create index customers_email_idx on public.customers (lower(email));
create index customers_phone_idx on public.customers (phone);
create index customers_active_idx on public.customers (archived_at) where archived_at is null;

create trigger customers_updated_at before update on public.customers
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- services (price list; prices are editable, invoices copy them)
-- ---------------------------------------------------------------------------
create table public.services (
  id            uuid primary key default gen_random_uuid(),
  service_name  text not null check (length(trim(service_name)) between 1 and 120),
  description   text check (description is null or length(description) <= 1000),
  default_price numeric(15, 2) not null default 0 check (default_price >= 0),
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create unique index services_name_unique on public.services (lower(trim(service_name)));
create index services_active_idx on public.services (is_active);

create trigger services_updated_at before update on public.services
  for each row execute function public.set_updated_at();

-- Starter catalogue. Prices start at 0: set real prices in Services & Pricing.
insert into public.services (service_name, description, default_price) values
  ('Visa Assistance',     'Visa application preparation and submission support', 0),
  ('Itinerary',           'Personalised travel itinerary planning', 0),
  ('Dummy Ticket',        'Flight reservation for visa application purposes', 0),
  ('Travel Consultation', 'One-to-one travel consultation', 0),
  ('Open Trip',           'Group open trip package', 0),
  ('Other Services',      'Other travel-related services', 0);

-- ---------------------------------------------------------------------------
-- invoice number counters (one row per year, locked during issuance)
-- ---------------------------------------------------------------------------
create table public.invoice_counters (
  year       integer primary key check (year between 2000 and 9999),
  last_value integer not null default 0 check (last_value >= 0)
);

-- ---------------------------------------------------------------------------
-- invoices
-- ---------------------------------------------------------------------------
create table public.invoices (
  id                   uuid primary key default gen_random_uuid(),
  invoice_number       text unique,
  customer_id          uuid not null references public.customers (id) on delete restrict,
  invoice_date         date not null,
  due_date             date not null,
  currency             text not null default 'IDR' check (currency ~ '^[A-Z]{3}$'),
  subtotal             numeric(15, 2) not null default 0 check (subtotal >= 0),
  discount_amount      numeric(15, 2) not null default 0 check (discount_amount >= 0),
  total_amount         numeric(15, 2) not null default 0 check (total_amount >= 0),
  amount_paid          numeric(15, 2) not null default 0 check (amount_paid >= 0),
  -- Negative balance_due means the customer overpaid (explicitly allowed per payment).
  balance_due          numeric(15, 2) not null default 0,
  status               public.invoice_status not null default 'draft',
  notes                text check (notes is null or length(notes) <= 4000),
  terms_and_conditions text check (terms_and_conditions is null or length(terms_and_conditions) <= 4000),
  issued_at            timestamptz,
  -- Frozen copies taken at issuance so later edits never change history.
  customer_snapshot    jsonb,
  business_snapshot    jsonb,
  -- Idempotency key from the form, to stop accidental double submissions.
  client_request_id    uuid unique,
  created_by           uuid references auth.users (id) on delete set null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),

  constraint invoices_due_after_invoice check (due_date >= invoice_date),
  constraint invoices_discount_le_subtotal check (discount_amount <= subtotal),
  constraint invoices_total_math check (total_amount = subtotal - discount_amount),
  constraint invoices_balance_math check (balance_due = total_amount - amount_paid),
  constraint invoices_issued_fields check (
    (status = 'draft' and invoice_number is null and issued_at is null)
    or
    (status <> 'draft' and invoice_number is not null and issued_at is not null
      and customer_snapshot is not null and business_snapshot is not null)
  ),
  constraint invoices_draft_unpaid check (status <> 'draft' or amount_paid = 0)
);

create index invoices_customer_idx on public.invoices (customer_id);
create index invoices_status_idx on public.invoices (status);
create index invoices_invoice_date_idx on public.invoices (invoice_date desc);
create index invoices_due_date_idx on public.invoices (due_date) where status in ('unpaid', 'partial', 'overdue');

create trigger invoices_updated_at before update on public.invoices
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- invoice_items
-- ---------------------------------------------------------------------------
create table public.invoice_items (
  id           uuid primary key default gen_random_uuid(),
  invoice_id   uuid not null references public.invoices (id) on delete cascade,
  service_id   uuid references public.services (id) on delete restrict,
  -- Snapshot of the service name at the time the line was written.
  service_name text check (service_name is null or length(service_name) <= 120),
  description  text not null check (length(trim(description)) between 1 and 500),
  quantity     numeric(10, 2) not null check (quantity > 0 and quantity <= 100000),
  unit_price   numeric(15, 2) not null check (unit_price >= 0),
  line_total   numeric(15, 2) not null check (line_total >= 0),
  position     integer not null default 0,
  created_at   timestamptz not null default now(),
  constraint invoice_items_line_math check (line_total = round(quantity * unit_price, 2))
);

create index invoice_items_invoice_idx on public.invoice_items (invoice_id, position);
create index invoice_items_service_idx on public.invoice_items (service_id);

-- ---------------------------------------------------------------------------
-- payments
-- ---------------------------------------------------------------------------
create table public.payments (
  id                uuid primary key default gen_random_uuid(),
  invoice_id        uuid not null references public.invoices (id) on delete restrict,
  payment_date      date not null,
  amount            numeric(15, 2) not null check (amount > 0),
  payment_method    public.payment_method not null,
  payment_reference text check (payment_reference is null or length(payment_reference) <= 120),
  notes             text check (notes is null or length(notes) <= 1000),
  client_request_id uuid unique,
  created_by        uuid references auth.users (id) on delete set null,
  created_at        timestamptz not null default now()
);

create index payments_invoice_idx on public.payments (invoice_id, payment_date);
create index payments_date_idx on public.payments (payment_date);

-- ---------------------------------------------------------------------------
-- Status logic (single source of truth)
-- ---------------------------------------------------------------------------
create or replace function public.compute_invoice_status(
  p_status public.invoice_status,
  p_total numeric,
  p_paid numeric,
  p_due date
) returns public.invoice_status
language sql
stable
set search_path = ''
as $$
  select case
    when p_status = 'draft' then 'draft'::public.invoice_status
    when p_total - p_paid <= 0 then 'paid'::public.invoice_status
    when p_due < (now() at time zone 'Asia/Jakarta')::date then 'overdue'::public.invoice_status
    when p_paid > 0 then 'partial'::public.invoice_status
    else 'unpaid'::public.invoice_status
  end;
$$;

-- Keep amount_paid / balance_due / status equal to the actual payment records.
create or replace function public.sync_invoice_payment_totals(p_invoice_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_paid numeric(15, 2);
begin
  select coalesce(sum(amount), 0) into v_paid from public.payments where invoice_id = p_invoice_id;

  update public.invoices i
     set amount_paid = v_paid,
         balance_due = i.total_amount - v_paid,
         status      = public.compute_invoice_status(i.status, i.total_amount, v_paid, i.due_date)
   where i.id = p_invoice_id;
end;
$$;

create or replace function public.payments_after_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op in ('INSERT', 'UPDATE') then
    perform public.sync_invoice_payment_totals(new.invoice_id);
  end if;
  if tg_op in ('DELETE', 'UPDATE') then
    if tg_op = 'DELETE' or old.invoice_id <> new.invoice_id then
      perform public.sync_invoice_payment_totals(old.invoice_id);
    end if;
  end if;
  return null;
end;
$$;

create trigger payments_sync_totals
  after insert or update or delete on public.payments
  for each row execute function public.payments_after_change();

-- Issued invoices are immutable: items cannot change once the invoice leaves draft.
create or replace function public.invoice_items_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_status public.invoice_status;
begin
  select status into v_status from public.invoices
   where id = coalesce(new.invoice_id, old.invoice_id);
  -- Parent already gone (cascade delete of a draft): allow.
  if v_status is null then
    return coalesce(new, old);
  end if;
  if v_status <> 'draft' then
    raise exception 'Items of an issued invoice cannot be changed' using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger invoice_items_guard
  before insert or update or delete on public.invoice_items
  for each row execute function public.invoice_items_guard();

-- Issued invoices keep their number, customer, dates and amounts.
create or replace function public.invoices_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.status <> 'draft' then
      raise exception 'Issued invoices cannot be deleted' using errcode = 'P0001';
    end if;
    return old;
  end if;

  if old.status <> 'draft' then
    if new.status = 'draft' then
      raise exception 'An issued invoice cannot return to draft' using errcode = 'P0001';
    end if;
    if new.invoice_number is distinct from old.invoice_number
       or new.customer_id <> old.customer_id
       or new.invoice_date <> old.invoice_date
       or new.due_date <> old.due_date
       or new.subtotal <> old.subtotal
       or new.discount_amount <> old.discount_amount
       or new.total_amount <> old.total_amount
       or new.currency <> old.currency
       or new.issued_at is distinct from old.issued_at
       or new.customer_snapshot is distinct from old.customer_snapshot
       or new.business_snapshot is distinct from old.business_snapshot
       or new.notes is distinct from old.notes
       or new.terms_and_conditions is distinct from old.terms_and_conditions then
      raise exception 'Issued invoice details are locked' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;

create trigger invoices_guard
  before update or delete on public.invoices
  for each row execute function public.invoices_guard();

-- Payments are append/delete only; correcting a payment = delete and re-record.
create or replace function public.payments_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Payments cannot be edited. Delete and record again.' using errcode = 'P0001';
end;
$$;

create trigger payments_no_update
  before update on public.payments
  for each row execute function public.payments_guard();
