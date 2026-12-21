-- Behaviour tests for the database layer. Run against a fresh database after the
-- migrations (see scripts/test-db.sh). Any failed assertion aborts with an error.
\set ON_ERROR_STOP 1
set client_min_messages = warning;

-- Users: first becomes owner, second is a stranger.
insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'owner@example.test'),
  ('22222222-2222-2222-2222-222222222222', 'stranger@example.test');

do $$ begin
  assert (select count(*) from public.app_members) = 1, 'only first user is a member';
  assert (select role from public.app_members) = 'owner', 'first user is owner';
end $$;

create or replace function pg_temp.as_user(p uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p::text, ''), false);
end $$;

-- ---------- stranger sees nothing and can't write ----------
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
set role authenticated;
do $$ begin
  assert (select count(*) from public.services) = 0, 'stranger cannot read services';
  assert (select count(*) from public.profiles) = 0, 'stranger cannot read profile';
  begin
    insert into public.customers (customer_name) values ('Hacker');
    raise exception 'stranger insert should fail';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.dashboard_summary();
  exception when others then raise exception 'dashboard should not error for stranger';
  end;
end $$;
reset role;

-- ---------- anon has no access ----------
set role anon;
do $$ begin
  begin
    perform count(*) from public.customers;
    raise exception 'anon read should fail';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- ---------- owner flow ----------
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
set role authenticated;

update public.services set default_price = 1500000 where service_name = 'Visa Assistance';
update public.services set default_price = 250000 where service_name = 'Dummy Ticket';
insert into public.customers (id, customer_name, email, phone)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'Siti Rahma', 'siti@example.test', '+62 811 0000 0001');

-- direct writes to financial tables are blocked
do $$ begin
  begin
    insert into public.invoices (customer_id, invoice_date, due_date) values ('aaaaaaaa-0000-0000-0000-000000000001', '2027-01-02', '2027-01-09');
    raise exception 'direct invoice insert should fail';
  exception when insufficient_privilege then null;
  end;
end $$;

-- validation
do $$ begin
  begin
    perform public.save_invoice(null, 'aaaaaaaa-0000-0000-0000-000000000001', '2027-01-02', '2027-01-01', 0, null, null,
      '[{"description":"x","quantity":1,"unit_price":1}]', false, null);
    raise exception 'due before invoice date should fail';
  exception when sqlstate '22023' then null;
  end;
  begin
    perform public.save_invoice(null, 'aaaaaaaa-0000-0000-0000-000000000001', '2027-01-02', '2027-01-09', 999, null, null,
      '[{"description":"x","quantity":1,"unit_price":1}]', false, null);
    raise exception 'discount > subtotal should fail';
  exception when sqlstate '22023' then null;
  end;
  begin
    perform public.save_invoice(null, 'aaaaaaaa-0000-0000-0000-000000000001', '2027-01-02', '2027-01-09', 0, null, null,
      '[{"description":"x","quantity":-1,"unit_price":1}]', false, null);
    raise exception 'negative quantity should fail';
  exception when sqlstate '22023' then null;
  end;
end $$;

-- draft then issue
do $$
declare
  v_svc uuid := (select id from public.services where service_name = 'Visa Assistance');
  v_id uuid;
  v_id2 uuid;
  v_no text;
begin
  v_id := public.save_invoice(null, 'aaaaaaaa-0000-0000-0000-000000000001', '2027-01-02', '2027-01-09', 100000,
    'Note', 'Terms',
    jsonb_build_array(
      jsonb_build_object('service_id', v_svc, 'description', 'Schengen visa', 'quantity', 2, 'unit_price', 1500000),
      jsonb_build_object('service_id', null, 'description', 'Courier', 'quantity', 1, 'unit_price', 50000)
    ), false, 'cccccccc-0000-0000-0000-000000000001');

  -- duplicate submission returns same invoice
  v_id2 := public.save_invoice(null, 'aaaaaaaa-0000-0000-0000-000000000001', '2027-01-02', '2027-01-09', 0, null, null,
    '[{"description":"dup","quantity":1,"unit_price":1}]', false, 'cccccccc-0000-0000-0000-000000000001');
  assert v_id = v_id2, 'idempotent create';
  assert (select count(*) from public.invoices) = 1, 'no duplicate invoice';

  assert (select subtotal from public.invoices where id = v_id) = 3050000, 'subtotal';
  assert (select total_amount from public.invoices where id = v_id) = 2950000, 'total';
  assert (select status from public.invoices where id = v_id) = 'draft', 'draft status';
  assert (select invoice_number from public.invoices where id = v_id) is null, 'draft has no number';

  v_no := public.issue_invoice(v_id);
  assert v_no = 'INV-2027-0001', 'first number ' || v_no;

  -- change customer & price after issuance: snapshot unchanged
  update public.customers set customer_name = 'Siti R. (renamed)' where id = 'aaaaaaaa-0000-0000-0000-000000000001';
  update public.services set default_price = 2000000 where id = v_svc;
  assert (select customer_snapshot ->> 'customer_name' from public.invoices where id = v_id) = 'Siti Rahma', 'snapshot kept';
  assert (select unit_price from public.invoice_items where invoice_id = v_id and position = 0) = 1500000, 'item price kept';

  -- issued invoice is locked
  begin
    perform public.save_invoice(v_id, 'aaaaaaaa-0000-0000-0000-000000000001', '2027-01-02', '2027-01-09', 0, null, null,
      '[{"description":"x","quantity":1,"unit_price":1}]', false, null);
    raise exception 'editing issued invoice should fail';
  exception when sqlstate 'P0001' then null;
  end;
  begin
    perform public.delete_draft_invoice(v_id);
    raise exception 'deleting issued invoice should fail';
  exception when sqlstate 'P0001' then null;
  end;

  -- second invoice same year, issued directly
  v_id2 := public.save_invoice(null, 'aaaaaaaa-0000-0000-0000-000000000001', '2027-03-01', '2027-03-08', 0, null, null,
    '[{"description":"Itinerary","quantity":1,"unit_price":500000}]', true, null);
  assert (select invoice_number from public.invoices where id = v_id2) = 'INV-2027-0002', 'second number';

  -- different year restarts
  v_id2 := public.save_invoice(null, 'aaaaaaaa-0000-0000-0000-000000000001', '2028-01-01', '2028-01-08', 0, null, null,
    '[{"description":"Itinerary","quantity":1,"unit_price":500000}]', true, null);
  assert (select invoice_number from public.invoices where id = v_id2) = 'INV-2028-0001', 'new year number';
end $$;

-- payments
do $$
declare
  v_id uuid := (select id from public.invoices where invoice_number = 'INV-2027-0001');
  v_p uuid;
  v_p2 uuid;
begin
  -- 2027 due date is in the future relative to test date 2026-12 so not overdue yet
  assert (select status from public.invoice_overview where id = v_id) = 'unpaid', 'unpaid initially';

  v_p := public.record_payment(v_id, '2027-01-03', 1000000, 'bank_transfer', 'BCA-123', null, false, 'dddddddd-0000-0000-0000-000000000001');
  v_p2 := public.record_payment(v_id, '2027-01-03', 1000000, 'bank_transfer', 'BCA-123', null, false, 'dddddddd-0000-0000-0000-000000000001');
  assert v_p = v_p2, 'idempotent payment';
  assert (select amount_paid from public.invoices where id = v_id) = 1000000, 'paid 1m';
  assert (select balance_due from public.invoices where id = v_id) = 1950000, 'balance';
  assert (select status from public.invoice_overview where id = v_id) = 'partial', 'partial';

  begin
    perform public.record_payment(v_id, '2027-01-04', 5000000, 'e_wallet', null, null, false, null);
    raise exception 'overpayment should fail';
  exception when sqlstate 'P0001' then null;
  end;

  perform public.record_payment(v_id, '2027-01-04', 1950000, 'e_wallet', 'OVO', null, false, null);
  assert (select status from public.invoice_overview where id = v_id) = 'paid', 'paid';
  assert (select balance_due from public.invoices where id = v_id) = 0, 'zero balance';

  -- explicit overpayment
  perform public.record_payment(v_id, '2027-01-05', 50000, 'e_wallet', null, 'tip', true, null);
  assert (select balance_due from public.invoices where id = v_id) = -50000, 'overpaid shows excess';
  assert (select status from public.invoice_overview where id = v_id) = 'paid', 'still paid';

  -- delete a payment recalculates
  perform public.delete_payment(v_p);
  assert (select amount_paid from public.invoices where id = v_id) = 2000000, 'recalc after delete';
  assert (select status from public.invoice_overview where id = v_id) = 'partial', 'back to partial';

  -- payments on draft blocked
  begin
    perform public.record_payment(
      public.save_invoice(null, 'aaaaaaaa-0000-0000-0000-000000000001', '2027-02-01', '2027-02-02', 0, null, null,
        '[{"description":"draft","quantity":1,"unit_price":1}]', false, null),
      '2027-02-01', 1, 'e_wallet', null, null, false, null);
    raise exception 'payment on draft should fail';
  exception when sqlstate 'P0001' then null;
  end;
end $$;

-- overdue: an invoice dated in the past with balance
do $$
declare v uuid;
begin
  v := public.save_invoice(null, 'aaaaaaaa-0000-0000-0000-000000000001', '2026-11-01', '2026-11-08', 0, null, null,
    '[{"description":"Old","quantity":1,"unit_price":100000}]', true, null);
  assert (select status from public.invoice_overview where id = v) = 'overdue', 'overdue';
  assert (select invoice_number from public.invoices where id = v) = 'INV-2026-0001', '2026 number';
end $$;

-- customer with invoices cannot be hard deleted
do $$ begin
  begin
    delete from public.customers where id = 'aaaaaaaa-0000-0000-0000-000000000001';
    raise exception 'delete referenced customer should fail';
  exception when foreign_key_violation then null;
  end;
end $$;

-- reports run
select * from public.dashboard_summary();
select * from public.monthly_summary('2026-11-01', '2027-03-31');
select * from public.status_counts('2026-01-01', '2028-12-31');
select * from public.revenue_by_service('2026-01-01', '2028-12-31');
select * from public.customer_summary('2026-01-01', '2028-12-31');
reset role;

\echo 'ALL DB TESTS PASSED'
