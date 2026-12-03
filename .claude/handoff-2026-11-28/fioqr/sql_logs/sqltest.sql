-- Rig test of sql_final/20261130*.sql (run on a --shim database after applyfinal.sh):
--   psql.sh <db> -v ON_ERROR_STOP=1 < sqltest.sql      → every line "ok: …", stops at the first FAIL
\set ON_ERROR_STOP 1
\pset format unaligned
\pset tuples_only on
create or replace function pg_temp.chk(c boolean, msg text) returns text language plpgsql as $$
begin if c is not true then raise exception 'FAIL: %', msg; end if; return 'ok: ' || msg; end $$;
create or replace function pg_temp.mails(p text default '%') returns integer language sql as $$
  select count(*)::int from net.http_request_queue where url like '%/send-email' and convert_from(body,'utf8')::jsonb->>'subject' like p $$;
select public.t_shim('^(_?fio_|auto_cancel_expired|set_booking_qr|expire_bank|create_bank|get_bank|cancel_bank|admin_fio|_next_bank)') > 0;
select public.t_set('2026-12-01 10:00+01');

-- ── fixtures ────────────────────────────────────────────────────────────────
set session_replication_role = replica;
delete from bank_payment_requests; delete from fio_transactions; delete from shop_orders; delete from bookings;
delete from debug_log; delete from admin_audit_log; delete from net.http_request_queue;
delete from fio_sync_state; insert into fio_sync_state (id) values (1);
insert into app_settings (key, value) values ('company_info', '{"name":"MotoGo24 s.r.o.","ico":"29909864","bank_account":"2303580494/2010","bank_iban":"CZ8320100000002303580494"}'::jsonb)
  on conflict (key) do update set value = excluded.value;
insert into bookings (id, user_id, moto_id, start_date, end_date, status, payment_status, total_price, booking_source, created_at) values
 ('b1000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-00000000000a','e0000000-0000-0000-0000-00000000000e', '2026-12-10', '2026-12-12','reserved','paid',3000,'web', '2026-11-30 10:00+01'),
 ('b2000000-0000-0000-0000-000000000002','a0000000-0000-0000-0000-00000000000a','e0000000-0000-0000-0000-00000000000e', '2026-12-15', '2026-12-16','pending','unpaid',1500,'web', '2026-12-01 05:30+01'),
 ('b3000000-0000-0000-0000-000000000003','a0000000-0000-0000-0000-00000000000a','e0000000-0000-0000-0000-00000000000e', '2026-12-19', '2026-12-20','pending','unpaid',1500,'web', '2026-12-01 05:00+01'),
 ('b4000000-0000-0000-0000-000000000004','a0000000-0000-0000-0000-00000000000a','e0000000-0000-0000-0000-00000000000e', '2026-12-22', '2026-12-23','pending','unpaid',1500,'web', '2026-12-01 05:30+01'),
 ('b5000000-0000-0000-0000-000000000005','a0000000-0000-0000-0000-00000000000a','e0000000-0000-0000-0000-00000000000e', '2026-12-25', '2026-12-26','pending','unpaid',1500,'app', '2026-12-01 09:45+01');
insert into shop_orders (id, order_number, customer_name, customer_email, status, payment_status, total, subtotal)
values ('c1000000-0000-0000-0000-000000000001','MG-T-1','Test','t@example.cz','new','pending',1000,1000);
insert into fio_transactions (fio_id, tx_date, amount, currency, vs, status, note) values
 (9001, current_date, 1000, 'CZK', '555', 'no_match', 'VS bez shody'), (9002, current_date, -50, 'CZK', null, 'outgoing', null),
 (9003, current_date, 20, 'CZK', null, 'no_match', null), (9004, current_date, 3000, 'CZK', '10000001', 'error', 'stará chyba'),
 (9005, current_date, 3500, 'CZK', '10000002', 'confirmed_booking', null), (9006, current_date, 700, 'CZK', null, 'new', null);
update fio_transactions set followup = 'overpaid', expected_amount = 3000, booking_id = 'b1000000-0000-0000-0000-000000000001' where fio_id = 9005;
set session_replication_role = origin;

select '== 1 bank_payment_requests: create / reuse / supersede / expire (service_role only)';
begin; set local role service_role; select set_config('request.jwt.claims','{"role":"service_role"}',true);
select public.create_bank_payment_request('shop_order', 1000, null, 'c1000000-0000-0000-0000-000000000001', 10080, null, null, null, 'cs', null) as r1 \gset
select public.create_bank_payment_request('shop_order', 1000, null, 'c1000000-0000-0000-0000-000000000001', 10080) as r1b \gset
select public.create_bank_payment_request('booking_change', 450.50, 'b1000000-0000-0000-0000-000000000001', null, 60, '{"p_new_end":"2026-12-13"}', '{"t":3450}', 'edit', 'cs', 'a0000000-0000-0000-0000-00000000000a') as r2 \gset
select public.create_bank_payment_request('booking_change', 900, 'b1000000-0000-0000-0000-000000000001', null, 60, '{"p_new_end":"2026-12-14"}', '{"t":3900}', 'edit', 'cs', null) as r3 \gset
select public.create_bank_payment_request('booking_change', 100, 'b2000000-0000-0000-0000-000000000002', null, 60, '{"x":1}') as r4 \gset
select public.create_bank_payment_request('booking_change', 0, 'b1000000-0000-0000-0000-000000000001', null, 60, '{"x":1}') as r5 \gset
commit;
select pg_temp.chk((:'r1'::jsonb->>'success')::boolean and (:'r1'::jsonb->>'reused') = 'false' and (:'r1'::jsonb->>'vs') ~ '^\d{8}$', 'request for an order created, 8-digit VS ' || (:'r1'::jsonb->>'vs'));
select pg_temp.chk((:'r1'::jsonb->>'expires_at')::timestamptz = timestamptz '2026-12-08 10:00+01', 'voucher request expires in exactly 7 days');
select pg_temp.chk((:'r1b'::jsonb->>'reused') = 'true' and :'r1b'::jsonb->>'vs' = :'r1'::jsonb->>'vs', 'same order again → same request, same VS (no second mail)');
select pg_temp.chk((:'r2'::jsonb->>'expires_at')::timestamptz = timestamptz '2026-12-01 11:00+01' and :'r2'::jsonb->>'vs' <> :'r1'::jsonb->>'vs', 'change request: 60 minutes, another VS');
select pg_temp.chk((:'r3'::jsonb->>'reused') = 'false' and (select count(*) from bank_payment_requests where booking_id = 'b1000000-0000-0000-0000-000000000001' and status = 'pending') = 1
  and (select status from bank_payment_requests where id = (:'r2'::jsonb->>'request_id')::uuid) = 'cancelled', 'different change → the previous pending request is cancelled (one pending per booking)');
select pg_temp.chk(:'r4'::jsonb->>'error' = 'wrong_status' and :'r5'::jsonb->>'error' = 'invalid_amount', 'unpaid booking / zero amount refused');
select pg_temp.chk((select count(distinct vs) from bank_payment_requests) = 3 and not exists (select 1 from bookings b join bank_payment_requests r on r.vs in (b.payment_vs, b.mod_surcharge_vs)), 'VS unique across requests and bookings');

select '== 2 rights: anon / customer / stranger / owner';
select pg_temp.chk(not has_function_privilege('anon','public.create_bank_payment_request(text,numeric,uuid,uuid,integer,text,text,text,text,uuid)','execute')
  and not has_function_privilege('authenticated','public.create_bank_payment_request(text,numeric,uuid,uuid,integer,text,text,text,text,uuid)','execute')
  and not has_function_privilege('authenticated','public.fio_sync_begin(integer)','execute') and not has_function_privilege('anon','public.fio_claim_transactions(integer,bigint,integer)','execute')
  and not has_function_privilege('authenticated','public._fio_ops_mail(text,text)','execute') and not has_function_privilege('authenticated','public.expire_bank_payment_requests()','execute')
  and not has_function_privilege('anon','public.admin_fio_pair_transaction(bigint,text,uuid,boolean,text)','execute') and not has_function_privilege('anon','public.cancel_bank_payment_request(uuid,text)','execute')
  and not has_function_privilege('authenticated','public.fio_health_alerts()','execute') and not has_function_privilege('authenticated','public.set_booking_qr_payment(uuid)','execute'),
  'server-only functions are not executable by anon / authenticated');
select pg_temp.chk(not has_table_privilege('anon','public.bank_payment_requests','select') and not has_table_privilege('anon','public.fio_sync_state','select')
  and not has_table_privilege('anon','public.fio_transactions','select') and not has_table_privilege('authenticated','public.fio_transactions','update')
  and not has_table_privilege('authenticated','public.fio_payment_orders','delete') and not has_table_privilege('authenticated','public.bank_payment_requests','insert')
  and has_table_privilege('authenticated','public.fio_transactions','select'), 'bank tables: anon nothing, authenticated SELECT only (rows filtered by RLS)');
begin; set local role anon; select set_config('request.jwt.claims','{"role":"anon"}',true);
select public.get_bank_payment_request(null, null, 'c1000000-0000-0000-0000-000000000001')->>'status' as a_order,
       public.get_bank_payment_request(null, 'b1000000-0000-0000-0000-000000000001', null)->>'error' as a_booking,
       public.get_bank_payment_request()->>'error' as a_none \gset
rollback;
select pg_temp.chk(:'a_order' = 'pending' and :'a_booking' = 'login_required' and :'a_none' = 'missing_identifier', 'anon: order status by UUID yes, booking no');
begin; set local role authenticated; select set_config('request.jwt.claims','{"sub":"b0000000-0000-0000-0000-00000000000b","role":"authenticated"}',true);
select public.get_bank_payment_request(null, 'b1000000-0000-0000-0000-000000000001', null)->>'error' as s_get,
       public.cancel_bank_payment_request((select (:'r3'::jsonb->>'request_id')::uuid))->>'error' as s_cancel,
       public.admin_fio_ignore_transaction(9003, 'x')->>'error' as s_ignore, public.admin_fio_overview()->>'error' as s_over,
       public.admin_fio_pair_transaction(9001, 'order', 'c1000000-0000-0000-0000-000000000001')->>'error' as s_pair,
       (select count(*) from fio_transactions) as s_tx, (select count(*) from fio_sync_state) as s_state, (select count(*) from bank_payment_requests) as s_req \gset
rollback;
select pg_temp.chk(:'s_get' = 'login_required' and :'s_cancel' = 'forbidden' and :'s_ignore' = 'forbidden' and :'s_over' = 'forbidden' and :'s_pair' = 'forbidden'
  and :s_tx = 0 and :s_state = 0 and :s_req = 0, 'another customer: no request, no cancel, no admin RPC, sees no bank rows');
begin; set local role authenticated; select set_config('request.jwt.claims','{"sub":"a0000000-0000-0000-0000-00000000000a","role":"authenticated"}',true);
select public.get_bank_payment_request(null, 'b1000000-0000-0000-0000-000000000001', null) as o_get,
       public.cancel_bank_payment_request((select (:'r1'::jsonb->>'request_id')::uuid), 'hack')->>'error' as o_cancel_order \gset
select public.cancel_bank_payment_request((select (:'r3'::jsonb->>'request_id')::uuid), 'zákazník nesmí psát poznámku') as o_cancel \gset
commit;
select pg_temp.chk((:'o_get'::jsonb->>'amount')::numeric = 900 and :'o_get'::jsonb->>'status' = 'pending' and :'o_get'::jsonb->>'change_kind' = 'edit' and not (:'o_get'::jsonb ? 'chg'),
  'owner polls his change request (no payload leaked)');
select pg_temp.chk(:'o_cancel_order' = 'forbidden' and (:'o_cancel'::jsonb->>'success')::boolean
  and (select status || '|' || note from bank_payment_requests where id = (:'r3'::jsonb->>'request_id')::uuid) = 'cancelled|zrušeno zákazníkem', 'owner cancels his change request; cannot cancel an order request; note is fixed');

select '== 3 expiry of requests with the clock';
select public.t_set('2026-12-08 09:59+01');
select pg_temp.chk(public.expire_bank_payment_requests() = 0, 'voucher request still valid one minute before 7 days');
select public.t_set('2026-12-08 10:00:01+01');
select public.expire_bank_payment_requests() as n_exp \gset
select pg_temp.chk(:n_exp = 1 and (select status from bank_payment_requests where order_id is not null) = 'expired'
  and (select status || payment_status from shop_orders) = 'newpending', 'after 7 days the request is expired, the order row is untouched (later payment still honoured)');
select public.t_set('2026-12-01 10:00+01');

select '== 4 admin RPCs + audit; direct writes impossible';
begin; set local role authenticated; select set_config('request.jwt.claims','{"sub":"d0000000-0000-0000-0000-00000000000d","role":"authenticated"}',true);
select public.admin_fio_ignore_transaction(9003, '  ')->>'error' as a1, public.admin_fio_ignore_transaction(9003, 'úrok')->>'success' as a2,
       public.admin_fio_ignore_transaction(9002, 'odchozí')->>'error' as a3, public.admin_fio_ignore_transaction(9005, 'x')->>'error' as a3b,
       public.admin_fio_pair_transaction(9001, 'order', 'c1000000-0000-0000-0000-000000000001', true, ' zákazník spletl VS ')->>'success' as a4,
       public.admin_fio_pair_transaction(9002, 'order', 'c1000000-0000-0000-0000-000000000001')->>'error' as a5,
       public.admin_fio_pair_transaction(9004, 'booking', 'c1000000-0000-0000-0000-000000000001')->>'error' as a6,
       public.admin_fio_pair_transaction(9004, 'nonsense', 'c1000000-0000-0000-0000-000000000001')->>'error' as a7,
       public.admin_fio_pair_transaction(9004, 'request', (:'r3'::jsonb->>'request_id')::uuid)->>'success' as a8,
       public.admin_fio_reopen_transaction(9003)->>'success' as a9, public.admin_fio_reopen_transaction(9005)->>'error' as a10,
       public.admin_fio_ack_followup(9001)->>'error' as a11, public.admin_fio_ack_followup(9005, 'vráceno 500 Kč')->>'success' as a12,
       public.admin_fio_ack_followup(9005)->>'error' as a13, public.admin_fio_ignore_transaction(424242, 'x')->>'error' as a14,
       public.admin_fio_set_token_expiry(date '2026-12-11', date '2027-01-15', true)->>'success' as a15 \gset
do $$ declare n int := 0; begin
  begin update fio_transactions set status = 'ignored' where fio_id = 9006; n := n + 1; exception when insufficient_privilege then null; end;
  begin delete from fio_transactions where fio_id = 9006; n := n + 1; exception when insufficient_privilege then null; end;
  begin insert into fio_transactions (fio_id, tx_date, amount) values (1, current_date, 1); n := n + 1; exception when insufficient_privilege then null; end;
  begin update fio_sync_state set token_valid_until = null; n := n + 1; exception when insufficient_privilege then null; end;
  begin update bank_payment_requests set status = 'paid'; n := n + 1; exception when insufficient_privilege then null; end;
  begin delete from fio_payment_orders; n := n + 1; exception when insufficient_privilege then null; end;
  perform set_config('test.direct_writes', n::text, false);
end $$;
select current_setting('test.direct_writes')::int as direct_writes \gset
select public.admin_fio_overview() as ov \gset
select count(*) as admin_tx, (select count(*) from fio_sync_state) as admin_state, (select count(*) from bank_payment_requests) as admin_req from fio_transactions \gset
commit;
select pg_temp.chk(:'a1' = 'note_required' and :'a2' = 'true' and :'a3' = 'wrong_status' and :'a3b' = 'wrong_status', 'ignore: note mandatory, only unresolved incoming movements');
select pg_temp.chk(:'a4' = 'true' and :'a5' = 'wrong_status' and :'a6' = 'target_not_found' and :'a7' = 'bad_target' and :'a8' = 'true', 'pair: target validated, outgoing refused');
select pg_temp.chk(:'a9' = 'true' and :'a10' = 'wrong_status' and :'a11' = 'nothing_to_ack' and :'a12' = 'true' and :'a13' = 'nothing_to_ack' and :'a14' = 'not_found' and :'a15' = 'true', 'reopen / ack follow-up / token dates');
select pg_temp.chk(:direct_writes = 0 and (select status from fio_transactions where fio_id = 9006) = 'new', 'admin cannot INSERT / UPDATE / DELETE bank rows directly (permission denied on all four tables)');
select pg_temp.chk(:admin_tx = 6 and :admin_state = 1 and :admin_req = 3, 'admin reads movements, state and requests');
select pg_temp.chk((select status || '|' || manual_target_type || '|' || manual_accept_amount || '|' || resolution_note || '|' || (resolved_by = 'd0000000-0000-0000-0000-00000000000d') from fio_transactions where fio_id = 9001)
  = 'new|order|true|zákazník spletl VS|true', 'paired movement is back in the queue with the manual target and the admin id');
select pg_temp.chk((select status || coalesce(manual_target_type,'-') from fio_transactions where fio_id = 9003) = 'new-' and (select followup_done_at is not null from fio_transactions where fio_id = 9005), 'reopened / follow-up ticked off');
select pg_temp.chk((select string_agg(action, ',' order by action) from admin_audit_log) = 'fio_followup_done,fio_token_expiry_set,fio_transaction_ignored,fio_transaction_paired,fio_transaction_paired,fio_transaction_reopened'
  and (select bool_and(admin_id = 'd0000000-0000-0000-0000-00000000000d') from admin_audit_log), 'six audited actions, all with the admin id');
select pg_temp.chk(:'ov'::jsonb->>'sync' = 'never' and (:'ov'::jsonb->>'todo_count')::int = 0 and (:'ov'::jsonb->>'token_days_left')::int = 10 and (:'ov'::jsonb->>'pay_token_days_left')::int = 45
  and :'ov'::jsonb->>'company_iban' = 'CZ8320100000002303580494' and (:'ov'::jsonb->'account_match') = 'null'::jsonb and (:'ov'::jsonb->'state'->>'token_auto_prolong') = 'true', 'overview: state, counts, days left');

select '== 5 claim: one process per movement';
begin; set local role service_role; select set_config('request.jwt.claims','{"role":"service_role"}',true);
select string_agg(fio_id::text, ',' order by fio_id) as c1 from public.fio_claim_transactions(10) \gset
select count(*) as c2 from public.fio_claim_transactions(10) \gset
commit;
select pg_temp.chk(:'c1' = '9001,9003,9004,9006' and :c2 = 0, 'claims new rows + the legacy error row once; a second run gets nothing');
select public.t_set('2026-12-01 10:02:31+01');
begin; set local role service_role;
select string_agg(fio_id::text, ',' order by fio_id) as c3 from public.fio_claim_transactions(1, 9003) \gset
select string_agg(fio_id::text, ',' order by fio_id) as c4 from public.fio_claim_transactions(2) \gset
commit;
select pg_temp.chk(:'c3' = '9003' and :'c4' = '9001,9004', 'a claim expires after 150 s (crashed run); claim by id; limit respected');
update fio_transactions set status = 'no_match', claimed_until = null, attempts = 0 where fio_id in (9001, 9003, 9004, 9006);
update fio_transactions set status = 'error', attempts = 1 where fio_id = 9004;
select pg_temp.chk((select count(*) from public.fio_claim_transactions(10)) = 0, 'an error row that was already retried is not claimed again');
select public.t_set('2026-12-01 10:00+01');

select '== 6 run lease + failure / recovery alarms (state changes only)';
update fio_sync_state set token_valid_until = null, pay_token_valid_until = null;
delete from debug_log; delete from net.http_request_queue;
select pg_temp.chk((public.fio_sync_begin(180)->>'acquired')::boolean and not (public.fio_sync_begin(180)->>'acquired')::boolean, 'second run is refused while the first holds the lease');
select public.t_set('2026-12-01 10:03:01+01');
select pg_temp.chk((public.fio_sync_begin(180)->>'acquired')::boolean, 'lease of a crashed run expires by itself (180 s)');
select public.fio_sync_end(false, 'fio_http_500', 500) \gset x_
select pg_temp.chk((public.fio_sync_begin()->>'acquired')::boolean, 'end releases the lease');
select public.fio_sync_end(false, 'fio_http_500', 500) \gset x_
select public.fio_sync_begin() \gset x_
select public.fio_sync_end(false, 'fio_http_500', 500) \gset x_
select pg_temp.chk(pg_temp.mails() = 0 and (select count(*) from debug_log where action = 'sync_failing') = 1 and (select consecutive_failures from fio_sync_state) = 3,
  'before go-live (never OK, no token date): three failures → one log row, NO mail');
-- go live: first success
select public.fio_sync_begin() \gset x_
select public.fio_sync_end(true, null, 200, '{"iban":"CZ8320100000002303580494","id_last_download":"123"}') \gset x_
select pg_temp.chk((select last_ok_at is not null and first_ok_at is not null and consecutive_failures = 0 and last_error is null and account_iban = 'CZ8320100000002303580494' and id_last_download = 123
  and reconcile_since is not null from fio_sync_state) and (select count(*) from debug_log where action = 'sync_recovered') = 1 and pg_temp.mails() = 0,
  'success: state reset, IBAN stored, recovery logged once, period download requested after the 3-run outage, still no mail');
-- outage in production: mail on the 3rd failure only, reminder after 24 h, recovery mail
select public.fio_sync_begin() \gset x_
select public.fio_sync_end(null::boolean, 'rate_limited', 409) \gset x_
select pg_temp.chk((select consecutive_failures = 0 and lease_until is null from fio_sync_state) and pg_temp.mails() = 0, 'HTTP 409 (bank limit) is not a failure');
select public.fio_sync_end(false, 'fio_http_500', 500); select public.fio_sync_end(false, 'fio_http_500', 500);
select pg_temp.chk(pg_temp.mails() = 0, 'two failures: no mail yet');
select public.fio_sync_end(false, 'fio_http_500', 500);
select pg_temp.chk(pg_temp.mails('🚨 Fio: synchronizace účtu selhává%') = 1 and (select convert_from(body,'utf8') like '%VYPRŠELÝ token%' from net.http_request_queue where url like '%/send-email'), 'third failure: one alarm mail; HTTP 500 explained as invalid / expired token');
select public.fio_sync_end(false, 'fio_http_500', 500) from generate_series(1, 40);
select pg_temp.chk(pg_temp.mails() = 1 and (select count(*) from debug_log where action = 'sync_failing') = 2, '40 more failing runs: no further mail, no further log row');
select public.t_set('2026-12-02 10:04+01');
select public.fio_sync_end(false, 'missing_fio_token', null);
select pg_temp.chk(pg_temp.mails('🚨%') = 2, 'reminder after 24 hours');
select public.fio_sync_end(true, null, 200, '{"iban":"CZ8320100000002303580494"}');
select pg_temp.chk(pg_temp.mails('✅ Fio: synchronizace účtu znovu běží') = 1 and (select failure_alert_at is null and consecutive_failures = 0 from fio_sync_state), 'recovery mail once');
-- token reads another account than customers pay to
select public.fio_sync_end(true, null, 200, '{"iban":"CZ6508000000192000145399"}'); select public.fio_sync_end(true, null, 200, '{"iban":"CZ6508000000192000145399"}');
select pg_temp.chk(pg_temp.mails('⚠️ Fio: token patří k jinému účtu%') = 1 and (select last_error from fio_sync_state) = 'account_mismatch', 'account mismatch: one mail a day');
select public.t_set('2026-12-03 10:05+01'); select public.fio_sync_end(true, null, 200, '{"iban":"CZ6508000000192000145399"}');
select pg_temp.chk(pg_temp.mails('⚠️ Fio: token patří k jinému účtu%') = 2, 'account mismatch repeated the next day');
select public.fio_sync_end(true, null, 200, '{"iban":"CZ83 2010 0000 0023 0358 0494"}');
select pg_temp.chk((select last_error is null from fio_sync_state) and (public.admin_fio_overview()->>'error') = 'forbidden', 'matching account clears the state (and overview stays admin-only for the postgres role without JWT)');

select '== 7 period download (reconcile): after a lost download, daily, bounded tries';
update fio_sync_state set reconcile_since = null, reconcile_tries = 0, reconcile_try_on = null, last_reconcile_on = current_date, lease_until = null, first_ok_at = '2026-11-20 10:00+01';
select public.t_set('2026-12-03 12:00+01');
update fio_sync_state set last_reconcile_on = date '2026-12-03';
select pg_temp.chk(not (public.fio_sync_begin()->>'reconcile_due')::boolean, 'nothing pending, daily check done → last');
select public.fio_sync_end(false, 'bad_response', 200, '{"recover":true}');
select public.fio_sync_begin() as rb \gset
select pg_temp.chk((:'rb'::jsonb->>'reconcile_due')::boolean and :'rb'::jsonb->>'reconcile_from' = '2026-11-28' and :'rb'::jsonb->>'reconcile_to' = '2026-12-03', 'invalid bank answer → next run downloads the last 5 days by period');
select public.fio_sync_end(null::boolean, 'rate_limited', 409, '{"reconcile":true}');
select public.fio_sync_begin() \gset x_
select public.fio_sync_end(false, 'fio_http_500', 500, '{"reconcile":true}'); select public.fio_sync_begin() \gset x_
select public.fio_sync_end(false, 'fio_http_500', 500, '{"reconcile":true}'); select public.fio_sync_begin() \gset x_
select public.fio_sync_end(false, 'fio_http_500', 500, '{"reconcile":true}');
select pg_temp.chk(not (public.fio_sync_begin()->>'reconcile_due')::boolean, 'after 3 failed period downloads a day the runs fall back to last (409 does not count)');
select public.fio_sync_end(true, null, 200, '{}');
select public.t_set('2026-12-04 02:30+01');
select pg_temp.chk((public.fio_sync_begin()->>'reconcile_due')::boolean, 'pending recovery is retried the next day');
select public.fio_sync_end(true, null, 200, '{"reconcile":true,"reconciled":true}');
select pg_temp.chk((select reconcile_since is null and last_reconcile_on = date '2026-12-04' and reconcile_tries = 0 from fio_sync_state), 'period stored → recovery finished');
select public.t_set('2026-12-05 02:59+01');
select pg_temp.chk(not (public.fio_sync_begin()->>'reconcile_due')::boolean, 'daily check not before 3:00'); select public.fio_sync_end(true);
select public.t_set('2026-12-05 03:00+01');
select public.fio_sync_begin() as rd \gset
select pg_temp.chk((:'rd'::jsonb->>'reconcile_due')::boolean and :'rd'::jsonb->>'reconcile_from' = '2026-11-30', 'daily check once after 3:00'); select public.fio_sync_end(true, null, 200, '{"reconciled":true}');
select pg_temp.chk(not (public.fio_sync_begin()->>'reconcile_due')::boolean, 'not twice a day'); select public.fio_sync_end(true);
update fio_sync_state set first_ok_at = '2026-12-04 10:00+01', last_reconcile_on = null;
select pg_temp.chk(public.fio_sync_begin()->>'reconcile_from' = '2026-12-04', 'period never reaches before the first successful sync (no import of old movements at go-live)'); select public.fio_sync_end(true, null, 200, '{"reconciled":true}');

select '== 8 health alerts in SQL: sync not running, token expiry thresholds';
delete from net.http_request_queue; delete from debug_log;
update fio_sync_state set last_ok_at = public.t_now() - interval '19 minutes', stale_alert_at = null, failure_alert_at = null, token_valid_until = null, pay_token_valid_until = null;
select public.t_set('2026-12-05 10:00+01'); update fio_sync_state set last_ok_at = timestamptz '2026-12-05 09:41+01';
select public.fio_health_alerts();
select pg_temp.chk(pg_temp.mails() = 0, '19 minutes without success: quiet');
update fio_sync_state set last_ok_at = timestamptz '2026-12-05 09:39+01';
select public.fio_health_alerts(); select public.fio_health_alerts();
select pg_temp.chk(pg_temp.mails('🚨 Fio: synchronizace účtu neběží%') = 1 and (select count(*) from debug_log where action = 'sync_stale') = 1, '21 minutes without success: one mail + one log row');
update fio_sync_state set stale_alert_at = null, failure_alert_at = public.t_now(); select public.fio_health_alerts();
select pg_temp.chk(pg_temp.mails() = 1, 'no „not running“ mail while the edge function itself reports failures');
update fio_sync_state set last_ok_at = public.t_now(), failure_alert_at = null, token_valid_until = date '2027-01-05', pay_token_valid_until = date '2026-12-15', token_warned_threshold = null, pay_token_warned_threshold = null, token_auto_prolong = false;
delete from net.http_request_queue;
select public.t_set('2026-12-05 03:00+01'); select public.fio_health_alerts();
select pg_temp.chk(pg_temp.mails() = 0, 'no token mail at night');
select public.t_set('2026-12-05 10:00+01'); select public.fio_health_alerts(); select public.fio_health_alerts();
select pg_temp.chk(pg_temp.mails() = 1 and (select coalesce(token_warned_threshold::text,'-') || '/' || pay_token_warned_threshold from fio_sync_state) = '-/14', 'read token 31 days: nothing; payment token 10 days: threshold 14 once');
select public.t_set('2026-12-06 10:00+01'); select public.fio_health_alerts();
select public.t_set('2026-12-08 10:00+01'); select public.fio_health_alerts(); select public.fio_health_alerts();
select public.t_set('2026-12-12 10:00+01'); select public.fio_health_alerts();
select public.t_set('2026-12-14 10:00+01'); select public.fio_health_alerts();
select public.t_set('2026-12-15 10:00+01'); select public.fio_health_alerts(); select public.fio_health_alerts();
select pg_temp.chk((select token_warned_threshold || '/' || pay_token_warned_threshold from fio_sync_state) = '30/0'
  and pg_temp.mails('⏳ Fio: API token pro platební příkazy vyprší%') = 4 and pg_temp.mails('🚨 Fio: API token pro platební příkazy VYPRŠEL') = 1 and pg_temp.mails('⏳ Fio: API token pro čtení účtu vyprší za 30 dní') = 1,
  'thresholds 14 / 7 / 3 / 1 / 0 for the payment token and 30 for the read token — each exactly once');
select public.t_set('2026-12-20 10:00+01'); select public.fio_health_alerts();
select pg_temp.chk(pg_temp.mails('%API token%') = 6 and pg_temp.mails('🚨 Fio: synchronizace účtu neběží%') >= 2, 'expired token is not repeated daily (6 token mails in total); the „not running“ alarm is repeated once per 24 h while it lasts');
begin; set local role authenticated; select set_config('request.jwt.claims','{"sub":"d0000000-0000-0000-0000-00000000000d","role":"authenticated"}',true);
select public.admin_fio_set_token_expiry(date '2027-06-18', date '2027-06-18', true)->>'success' as te \gset
commit;
select pg_temp.chk((select token_warned_threshold is null and pay_token_warned_threshold is null from fio_sync_state), 'new dates reset the thresholds');
select public.fio_health_alerts(); select pg_temp.chk(pg_temp.mails('%API token%') = 6, 'far-away dates: quiet');

select '== 9 QR hold from the QR choice + cancellation mail; tick';
delete from net.http_request_queue;
select public.t_set('2026-12-01 10:00+01');
begin; set local role service_role; select set_config('request.jwt.claims','{"role":"service_role"}',true);
select public.set_booking_qr_payment('b2000000-0000-0000-0000-000000000002') as q1 \gset
commit;
select pg_temp.chk((:'q1'::jsonb->>'expires_at')::timestamptz = timestamptz '2026-12-01 14:00+01' and (:'q1'::jsonb->>'due_hours')::int = 4 and :'q1'::jsonb->>'vs' ~ '^\d{8}$', 'QR chosen 4.5 h after the booking was created: 4 hours from NOW');
select public.t_set('2026-12-01 12:00+01');
begin; set local role service_role; select public.set_booking_qr_payment('b2000000-0000-0000-0000-000000000002') as q2 \gset
commit;
select pg_temp.chk(:'q2'::jsonb->>'expires_at' = :'q1'::jsonb->>'expires_at' and :'q2'::jsonb->>'vs' = :'q1'::jsonb->>'vs', 'choosing QR again does not extend the limit');
select public.t_set('2026-12-01 10:00+01');
update bookings set pay_channel = 'qr', payment_vs = '10009999', qr_requested_at = timestamptz '2026-12-01 05:55+01' where id = 'b3000000-0000-0000-0000-000000000003';
set session_replication_role = replica;  -- test only: no booking triggers (fixtures are minimal)
select public.auto_cancel_expired_pending();
set session_replication_role = origin;
select pg_temp.chk((select string_agg(right(id::text, 1) || ':' || status, ' ' order by id) from bookings) = '1:reserved 2:pending 3:cancelled 4:cancelled 5:pending',
  'QR chosen 5 min ago survives (created 4.5 h ago); QR chosen 4 h 05 ago cancelled; card booking older than 4 h cancelled as today; app booking 15 min untouched');
select pg_temp.chk((select count(*) from net.http_request_queue where url like '%/send-cancellation-email') = 1
  and (select convert_from(body,'utf8')::jsonb->>'booking_id' from net.http_request_queue where url like '%/send-cancellation-email') = 'b3000000-0000-0000-0000-000000000003',
  'cancellation mail only for the expired QR booking (card web booking none, as today)');
select public.t_set('2026-12-01 14:00:01+01');
set session_replication_role = replica; select public.auto_cancel_expired_pending(); set session_replication_role = origin;
select pg_temp.chk((select status from bookings where id = 'b2000000-0000-0000-0000-000000000002') = 'cancelled'
  and (select string_agg(left(convert_from(body,'utf8')::jsonb->>'booking_id', 2), ',' order by id) from net.http_request_queue where url like '%/send-cancellation-email') = 'b3,b5,b2',
  'and it is cancelled exactly 4 h after the QR choice, with the mail (the app booking gets its mail as today)');
delete from net.http_request_queue;
select public.fio_sync_tick();
select pg_temp.chk((select count(*) from net.http_request_queue where url like '%/functions/v1/fio-sync' and timeout_milliseconds = 55000) = 1, 'tick calls the edge function once with a 55 s timeout');
select pg_temp.chk((select schedule from cron.job where jobname = 'fio-bank-sync') = '* * * * *', 'cron every minute');
select 'ALL SQL CHECKS PASSED';
