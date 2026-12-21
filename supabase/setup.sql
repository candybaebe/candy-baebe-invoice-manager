-- Candy_baebe Invoice Manager: full database setup.
-- Paste this whole file into Supabase Dashboard > SQL Editor > New query, then Run. Run it once on an empty project.
-- Generated from supabase/migrations/*.sql (keep in sync with: npm run db:bundle).

-- ===== supabase/migrations/20261221000001_schema.sql =====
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

-- ===== supabase/migrations/20261221000002_functions_rls.sql =====
-- =============================================================================
-- Candy_baebe Invoice Manager: business functions, reporting, RLS and grants
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Internal helpers
-- ---------------------------------------------------------------------------
create or replace function public.assert_member()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.is_member() then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
end;
$$;

-- Today's date in the business time zone (Jakarta).
create or replace function public.business_today()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'Asia/Jakarta')::date;
$$;

-- Assigns the next number and freezes the snapshots. Caller must hold the row lock.
create or replace function public._issue_invoice_locked(p_invoice_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inv      public.invoices%rowtype;
  v_profile  public.profiles%rowtype;
  v_customer public.customers%rowtype;
  v_year     integer;
  v_seq      integer;
  v_seq_text text;
  v_number   text;
begin
  select * into v_inv from public.invoices where id = p_invoice_id;
  if v_inv.status <> 'draft' then
    raise exception 'Invoice is already issued' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.invoice_items where invoice_id = p_invoice_id) then
    raise exception 'Add at least one line item before issuing' using errcode = 'P0001';
  end if;

  select * into v_customer from public.customers where id = v_inv.customer_id;
  if v_customer.archived_at is not null then
    raise exception 'Customer is archived; restore the customer before issuing' using errcode = 'P0001';
  end if;

  select * into v_profile from public.profiles limit 1;

  v_year := extract(year from v_inv.invoice_date)::integer;

  -- Atomic, concurrency-safe counter: the upsert takes a row lock on the year.
  insert into public.invoice_counters as c (year, last_value)
  values (v_year, 1)
  on conflict (year) do update set last_value = c.last_value + 1
  returning c.last_value into v_seq;

  v_seq_text := case
    when length(v_seq::text) >= coalesce(v_profile.invoice_number_padding, 4) then v_seq::text
    else lpad(v_seq::text, coalesce(v_profile.invoice_number_padding, 4), '0')
  end;
  v_number := coalesce(v_profile.invoice_prefix, 'INV') || '-' || v_year::text || '-' || v_seq_text;

  update public.invoices
     set invoice_number    = v_number,
         issued_at         = now(),
         currency          = coalesce(v_profile.default_currency, 'IDR'),
         status            = public.compute_invoice_status('unpaid', v_inv.total_amount, 0, v_inv.due_date),
         customer_snapshot = jsonb_build_object(
           'id', v_customer.id,
           'customer_name', v_customer.customer_name,
           'email', v_customer.email,
           'phone', v_customer.phone,
           'address', v_customer.address
         ),
         business_snapshot = jsonb_build_object(
           'business_name', v_profile.business_name,
           'business_email', v_profile.business_email,
           'business_phone', v_profile.business_phone,
           'business_address', v_profile.business_address,
           'logo_url', v_profile.logo_url,
           'bank_name', v_profile.bank_name,
           'bank_account_name', v_profile.bank_account_name,
           'bank_account_number', v_profile.bank_account_number,
           'ewallet_provider', v_profile.ewallet_provider,
           'ewallet_number', v_profile.ewallet_number,
           'invoice_footer', v_profile.invoice_footer
         )
   where id = p_invoice_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- save_invoice: create or update a draft, optionally issuing it, in ONE transaction.
-- p_items: [{ "service_id": uuid|null, "description": text, "quantity": num, "unit_price": num }]
-- ---------------------------------------------------------------------------
create or replace function public.save_invoice(
  p_invoice_id        uuid,
  p_customer_id       uuid,
  p_invoice_date      date,
  p_due_date          date,
  p_discount_amount   numeric,
  p_notes             text,
  p_terms             text,
  p_items             jsonb,
  p_issue             boolean,
  p_client_request_id uuid
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id       uuid;
  v_status   public.invoice_status;
  v_item     jsonb;
  v_pos      integer := 0;
  v_qty      numeric;
  v_price    numeric;
  v_desc     text;
  v_service  uuid;
  v_svc_name text;
  v_subtotal numeric(15, 2) := 0;
  v_discount numeric(15, 2) := round(coalesce(p_discount_amount, 0), 2);
begin
  perform public.assert_member();

  -- Duplicate submission of a new invoice: return the invoice already created.
  if p_invoice_id is null and p_client_request_id is not null then
    select id into v_id from public.invoices where client_request_id = p_client_request_id;
    if v_id is not null then
      return v_id;
    end if;
  end if;

  if p_customer_id is null then
    raise exception 'Select a customer' using errcode = '22023';
  end if;
  if not exists (select 1 from public.customers where id = p_customer_id and archived_at is null) then
    raise exception 'Customer not found or archived' using errcode = '22023';
  end if;
  if p_invoice_date is null or p_due_date is null then
    raise exception 'Invoice date and due date are required' using errcode = '22023';
  end if;
  if p_due_date < p_invoice_date then
    raise exception 'Due date cannot be before the invoice date' using errcode = '22023';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Add at least one line item' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) > 100 then
    raise exception 'An invoice can have at most 100 line items' using errcode = '22023';
  end if;
  if v_discount < 0 then
    raise exception 'Discount cannot be negative' using errcode = '22023';
  end if;

  -- Validate items and compute subtotal before touching any rows.
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_desc  := nullif(trim(v_item ->> 'description'), '');
    v_qty   := (v_item ->> 'quantity')::numeric;
    v_price := (v_item ->> 'unit_price')::numeric;
    if v_desc is null then
      raise exception 'Every line item needs a description' using errcode = '22023';
    end if;
    if v_qty is null or v_qty <= 0 or v_qty > 100000 or v_qty <> round(v_qty, 2) then
      raise exception 'Quantity must be greater than 0 (max 2 decimals)' using errcode = '22023';
    end if;
    if v_price is null or v_price < 0 or v_price <> round(v_price, 2) then
      raise exception 'Unit price must be 0 or more (max 2 decimals)' using errcode = '22023';
    end if;
    v_subtotal := v_subtotal + round(v_qty * v_price, 2);
  end loop;

  if v_discount > v_subtotal then
    raise exception 'Discount cannot exceed the subtotal' using errcode = '22023';
  end if;

  if p_invoice_id is null then
    insert into public.invoices (
      customer_id, invoice_date, due_date, subtotal, discount_amount, total_amount,
      amount_paid, balance_due, status, notes, terms_and_conditions, client_request_id, created_by
    ) values (
      p_customer_id, p_invoice_date, p_due_date, v_subtotal, v_discount, v_subtotal - v_discount,
      0, v_subtotal - v_discount, 'draft', nullif(trim(p_notes), ''), nullif(trim(p_terms), ''),
      p_client_request_id, auth.uid()
    )
    returning id into v_id;
  else
    select id, status into v_id, v_status from public.invoices where id = p_invoice_id for update;
    if v_id is null then
      raise exception 'Invoice not found' using errcode = 'P0002';
    end if;
    if v_status <> 'draft' then
      raise exception 'Only draft invoices can be edited' using errcode = 'P0001';
    end if;
    delete from public.invoice_items where invoice_id = v_id;
    update public.invoices
       set customer_id = p_customer_id,
           invoice_date = p_invoice_date,
           due_date = p_due_date,
           subtotal = v_subtotal,
           discount_amount = v_discount,
           total_amount = v_subtotal - v_discount,
           amount_paid = 0,
           balance_due = v_subtotal - v_discount,
           notes = nullif(trim(p_notes), ''),
           terms_and_conditions = nullif(trim(p_terms), '')
     where id = v_id;
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_service  := nullif(v_item ->> 'service_id', '')::uuid;
    v_svc_name := null;
    if v_service is not null then
      select service_name into v_svc_name from public.services where id = v_service;
      if v_svc_name is null then
        raise exception 'Selected service no longer exists' using errcode = '22023';
      end if;
    end if;
    v_qty   := (v_item ->> 'quantity')::numeric;
    v_price := (v_item ->> 'unit_price')::numeric;
    insert into public.invoice_items (
      invoice_id, service_id, service_name, description, quantity, unit_price, line_total, position
    ) values (
      v_id, v_service, v_svc_name, trim(v_item ->> 'description'), v_qty, v_price,
      round(v_qty * v_price, 2), v_pos
    );
    v_pos := v_pos + 1;
  end loop;

  if p_issue then
    perform public._issue_invoice_locked(v_id);
  end if;

  return v_id;
end;
$$;

-- Issue an existing draft.
create or replace function public.issue_invoice(p_invoice_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status public.invoice_status;
  v_number text;
begin
  perform public.assert_member();
  select status into v_status from public.invoices where id = p_invoice_id for update;
  if v_status is null then
    raise exception 'Invoice not found' using errcode = 'P0002';
  end if;
  perform public._issue_invoice_locked(p_invoice_id);
  select invoice_number into v_number from public.invoices where id = p_invoice_id;
  return v_number;
end;
$$;

create or replace function public.delete_draft_invoice(p_invoice_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status public.invoice_status;
begin
  perform public.assert_member();
  select status into v_status from public.invoices where id = p_invoice_id for update;
  if v_status is null then
    raise exception 'Invoice not found' using errcode = 'P0002';
  end if;
  if v_status <> 'draft' then
    raise exception 'Only draft invoices can be deleted' using errcode = 'P0001';
  end if;
  delete from public.invoices where id = p_invoice_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Payments
-- ---------------------------------------------------------------------------
create or replace function public.record_payment(
  p_invoice_id        uuid,
  p_payment_date      date,
  p_amount            numeric,
  p_payment_method    public.payment_method,
  p_payment_reference text,
  p_notes             text,
  p_allow_overpayment boolean,
  p_client_request_id uuid
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inv public.invoices%rowtype;
  v_id  uuid;
begin
  perform public.assert_member();

  if p_client_request_id is not null then
    select id into v_id from public.payments where client_request_id = p_client_request_id;
    if v_id is not null then
      return v_id;
    end if;
  end if;

  -- Lock the invoice so two simultaneous payments can't both pass the balance check.
  select * into v_inv from public.invoices where id = p_invoice_id for update;
  if v_inv.id is null then
    raise exception 'Invoice not found' using errcode = 'P0002';
  end if;
  if v_inv.status = 'draft' then
    raise exception 'Issue the invoice before recording payments' using errcode = 'P0001';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2) then
    raise exception 'Payment amount must be greater than 0' using errcode = '22023';
  end if;
  if p_payment_date is null then
    raise exception 'Payment date is required' using errcode = '22023';
  end if;
  if p_payment_method is null then
    raise exception 'Payment method is required' using errcode = '22023';
  end if;
  if p_amount > v_inv.balance_due and not coalesce(p_allow_overpayment, false) then
    raise exception 'Payment of % exceeds the outstanding balance of %', p_amount, greatest(v_inv.balance_due, 0)
      using errcode = 'P0001', hint = 'OVERPAYMENT';
  end if;

  insert into public.payments (
    invoice_id, payment_date, amount, payment_method, payment_reference, notes, client_request_id, created_by
  ) values (
    p_invoice_id, p_payment_date, p_amount, p_payment_method,
    nullif(trim(p_payment_reference), ''), nullif(trim(p_notes), ''), p_client_request_id, auth.uid()
  ) returning id into v_id;

  return v_id;
end;
$$;

create or replace function public.delete_payment(p_payment_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invoice uuid;
begin
  perform public.assert_member();
  select invoice_id into v_invoice from public.payments where id = p_payment_id;
  if v_invoice is null then
    raise exception 'Payment not found' using errcode = 'P0002';
  end if;
  perform 1 from public.invoices where id = v_invoice for update;
  delete from public.payments where id = p_payment_id;
end;
$$;

-- Re-evaluate time-based statuses (Overdue). Safe to run any time, e.g. from pg_cron.
create or replace function public.refresh_invoice_statuses()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if auth.uid() is not null then
    perform public.assert_member();
  end if;
  update public.invoices i
     set status = public.compute_invoice_status(i.status, i.total_amount, i.amount_paid, i.due_date)
   where i.status in ('unpaid', 'partial', 'overdue', 'paid')
     and i.status <> public.compute_invoice_status(i.status, i.total_amount, i.amount_paid, i.due_date);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- Read model: invoices with live status and display name.
-- security_invoker => RLS of the caller applies.
-- ---------------------------------------------------------------------------
create or replace view public.invoice_overview
with (security_invoker = true) as
select
  i.id,
  i.invoice_number,
  i.customer_id,
  coalesce(i.customer_snapshot ->> 'customer_name', c.customer_name) as customer_name,
  i.invoice_date,
  i.due_date,
  i.currency,
  i.subtotal,
  i.discount_amount,
  i.total_amount,
  i.amount_paid,
  i.balance_due,
  public.compute_invoice_status(i.status, i.total_amount, i.amount_paid, i.due_date) as status,
  i.issued_at,
  i.created_at,
  i.updated_at
from public.invoices i
join public.customers c on c.id = i.customer_id;

-- ---------------------------------------------------------------------------
-- Dashboard & reports (security invoker: RLS applies)
-- ---------------------------------------------------------------------------
create or replace function public.dashboard_summary()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with issued as (
    select * from public.invoice_overview where status <> 'draft'
  )
  select jsonb_build_object(
    'cash_received',     coalesce((select sum(p.amount) from public.payments p), 0),
    'invoiced_total',    coalesce((select sum(total_amount) from issued), 0),
    'outstanding_total', coalesce((select sum(greatest(balance_due, 0)) from issued), 0),
    'overpaid_total',    coalesce((select sum(-balance_due) from issued where balance_due < 0), 0),
    'invoice_count',     (select count(*) from issued),
    'draft_count',       (select count(*) from public.invoices where status = 'draft'),
    'paid_count',        (select count(*) from issued where status = 'paid'),
    'unpaid_count',      (select count(*) from issued where status = 'unpaid'),
    'partial_count',     (select count(*) from issued where status = 'partial'),
    'overdue_count',     (select count(*) from issued where status = 'overdue')
  );
$$;

-- Monthly invoiced amount (issued invoices by invoice_date) vs cash received (payments by payment_date).
create or replace function public.monthly_summary(p_from date, p_to date)
returns table (month date, invoiced numeric, received numeric, invoice_count bigint, payment_count bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  with months as (
    select generate_series(date_trunc('month', p_from), date_trunc('month', p_to), interval '1 month')::date as month
  ),
  inv as (
    select date_trunc('month', invoice_date)::date as month, sum(total_amount) as invoiced, count(*) as cnt
      from public.invoices
     where status <> 'draft' and invoice_date between p_from and p_to
     group by 1
  ),
  pay as (
    select date_trunc('month', payment_date)::date as month, sum(amount) as received, count(*) as cnt
      from public.payments
     where payment_date between p_from and p_to
     group by 1
  )
  select m.month,
         coalesce(inv.invoiced, 0),
         coalesce(pay.received, 0),
         coalesce(inv.cnt, 0),
         coalesce(pay.cnt, 0)
    from months m
    left join inv on inv.month = m.month
    left join pay on pay.month = m.month
   order by m.month;
$$;

create or replace function public.status_counts(p_from date, p_to date)
returns table (status public.invoice_status, invoice_count bigint, total_amount numeric, balance_due numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  select o.status, count(*), coalesce(sum(o.total_amount), 0), coalesce(sum(greatest(o.balance_due, 0)), 0)
    from public.invoice_overview o
   where o.invoice_date between p_from and p_to
   group by o.status
   order by o.status;
$$;

-- Revenue by service: gross line totals, plus net after allocating each invoice's discount pro rata.
create or replace function public.revenue_by_service(p_from date, p_to date)
returns table (service_name text, line_count bigint, quantity numeric, gross_amount numeric, net_amount numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(ii.service_name, 'Custom item') as service_name,
         count(*),
         sum(ii.quantity),
         sum(ii.line_total),
         round(sum(case when i.subtotal > 0 then ii.line_total * i.total_amount / i.subtotal else 0 end), 2)
    from public.invoice_items ii
    join public.invoices i on i.id = ii.invoice_id
   where i.status <> 'draft' and i.invoice_date between p_from and p_to
   group by 1
   order by 4 desc;
$$;

create or replace function public.customer_summary(p_from date, p_to date)
returns table (customer_id uuid, customer_name text, invoice_count bigint, invoiced numeric, paid numeric, outstanding numeric, last_invoice_date date)
language sql
stable
security invoker
set search_path = ''
as $$
  select c.id,
         c.customer_name,
         count(i.id),
         coalesce(sum(i.total_amount), 0),
         coalesce(sum(i.amount_paid), 0),
         coalesce(sum(greatest(i.balance_due, 0)), 0),
         max(i.invoice_date)
    from public.customers c
    join public.invoices i on i.customer_id = c.id
   where i.status <> 'draft' and i.invoice_date between p_from and p_to
   group by c.id, c.customer_name
   order by 4 desc;
$$;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.app_members      enable row level security;
alter table public.profiles         enable row level security;
alter table public.customers        enable row level security;
alter table public.services         enable row level security;
alter table public.invoice_counters enable row level security;
alter table public.invoices         enable row level security;
alter table public.invoice_items    enable row level security;
alter table public.payments         enable row level security;

create policy "members read members" on public.app_members
  for select to authenticated using (user_id = auth.uid() or public.is_member());

create policy "members read profile" on public.profiles
  for select to authenticated using (public.is_member());
create policy "members update profile" on public.profiles
  for update to authenticated using (public.is_member()) with check (public.is_member());

create policy "members read customers" on public.customers
  for select to authenticated using (public.is_member());
create policy "members insert customers" on public.customers
  for insert to authenticated with check (public.is_member());
create policy "members update customers" on public.customers
  for update to authenticated using (public.is_member()) with check (public.is_member());
create policy "members delete customers" on public.customers
  for delete to authenticated using (public.is_member());

create policy "members read services" on public.services
  for select to authenticated using (public.is_member());
create policy "members insert services" on public.services
  for insert to authenticated with check (public.is_member());
create policy "members update services" on public.services
  for update to authenticated using (public.is_member()) with check (public.is_member());
create policy "members delete services" on public.services
  for delete to authenticated using (public.is_member());

-- Financial tables: read-only to clients. Writes only via the functions above.
create policy "members read invoices" on public.invoices
  for select to authenticated using (public.is_member());
create policy "members read invoice items" on public.invoice_items
  for select to authenticated using (public.is_member());
create policy "members read payments" on public.payments
  for select to authenticated using (public.is_member());
-- invoice_counters: no policies => no client access at all.

-- ---------------------------------------------------------------------------
-- Grants (belt and braces on top of RLS)
-- ---------------------------------------------------------------------------
revoke all on all tables in schema public from anon;
revoke all on all functions in schema public from anon, public;

revoke insert, update, delete, truncate on public.invoices, public.invoice_items, public.payments,
  public.invoice_counters, public.app_members from authenticated;
revoke select on public.invoice_counters from authenticated;
revoke insert, delete, truncate on public.profiles from authenticated;

grant select on public.app_members, public.profiles, public.customers, public.services,
  public.invoices, public.invoice_items, public.payments, public.invoice_overview to authenticated;
grant insert, update, delete on public.customers, public.services to authenticated;
grant update on public.profiles to authenticated;

grant execute on function
  public.is_member(),
  public.compute_invoice_status(public.invoice_status, numeric, numeric, date),
  public.business_today(),
  public.save_invoice(uuid, uuid, date, date, numeric, text, text, jsonb, boolean, uuid),
  public.issue_invoice(uuid),
  public.delete_draft_invoice(uuid),
  public.record_payment(uuid, date, numeric, public.payment_method, text, text, boolean, uuid),
  public.delete_payment(uuid),
  public.refresh_invoice_statuses(),
  public.dashboard_summary(),
  public.monthly_summary(date, date),
  public.status_counts(date, date),
  public.revenue_by_service(date, date),
  public.customer_summary(date, date)
to authenticated;

-- Internal-only functions stay locked down.
revoke execute on function public._issue_invoice_locked(uuid) from authenticated;
revoke execute on function public.sync_invoice_payment_totals(uuid) from authenticated;
revoke execute on function public.assert_member() from authenticated;
revoke execute on function public.handle_new_auth_user() from authenticated;

-- ===== supabase/migrations/20261221000003_storage.sql =====
-- Storage bucket for the business logo (Supabase Storage).
-- Public read so the logo can be embedded in invoice PDFs; only members can change it.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('branding', 'branding', true, 2097152, array['image/png', 'image/jpeg'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "members upload branding" on storage.objects
  for insert to authenticated with check (bucket_id = 'branding' and public.is_member());
create policy "members update branding" on storage.objects
  for update to authenticated using (bucket_id = 'branding' and public.is_member())
  with check (bucket_id = 'branding' and public.is_member());
create policy "members delete branding" on storage.objects
  for delete to authenticated using (bucket_id = 'branding' and public.is_member());
