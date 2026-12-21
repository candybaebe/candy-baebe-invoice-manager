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
