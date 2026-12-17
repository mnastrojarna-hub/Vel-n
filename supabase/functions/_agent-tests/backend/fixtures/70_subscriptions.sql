-- Předplatné: tři předplatitelé (běžný, s dluhem, nový bez souhlasu „čerpat hned“) + vazba na rezervace.
set session_replication_role = replica;

insert into subscriptions(id, number, user_id, plan_code, plan_name, max_rental_days, pause_days, staffed_branches, max_future_bookings,
  monthly_price, annual_discount_pct, delivery_km_rate, delivery_base_fee, billing, pay_channel, price_period, status, period_no,
  valid_from, starts_at, ends_at, paid_until, installments_paid, overdue_since, auto_renew, contract_at, consent_at, early_start_at,
  usable_from, payment_method, language, source, activated_at, stripe_subscription_id)
select agent_fx.id('s_' || v.name), v.number, agent_fx.id('u_' || v.usr), p.code, p.name, p.max_rental_days, p.pause_days, p.staffed_branches,
  p.max_future_bookings, p.monthly_price, 8, p.delivery_km_rate, p.delivery_base_fee, v.billing, v.chan,
  case when v.billing = 'annual' then round(p.monthly_price * 12 * 0.92) else p.monthly_price end, 'active', 1,
  agent_fx.d(v.start_d), agent_fx.d(v.start_d), (agent_fx.d(v.start_d) + interval '12 months')::date - 1,
  case when v.billing = 'annual' then (agent_fx.d(v.start_d) + interval '12 months')::date - 1 else agent_fx.d(v.paid_d) end,
  v.inst, case when v.overdue then agent_fx.d(v.paid_d + 1) end, true,
  agent_fx.ts(v.start_d, '09:00'), agent_fx.ts(v.start_d, '09:00'), case when v.early then agent_fx.ts(v.start_d, '09:00') end,
  case when v.early then agent_fx.d(v.start_d) else agent_fx.d(v.start_d + 14) end,
  case v.chan when 'card' then 'stripe' when 'bank' then 'bank_transfer' else 'crypto' end, 'cs', 'web', agent_fx.ts(v.start_d, '09:05'),
  case when v.billing = 'monthly' then 'sub_fixture_' || v.name end
from (values
  ('std',  'PRE-T-0001', 'sub_std',  'standard', 'annual',  'bank',   -40,  0, 0, false, true),
  ('debt', 'PRE-T-0002', 'sub_debt', 'start',    'monthly', 'card',   -73, -13, 2, true,  true),
  ('new',  'PRE-T-0003', 'sub_new',  'premium',  'annual',  'crypto',  -1,  0, 0, false, false)
) v(name, number, usr, plan, billing, chan, start_d, paid_d, inst, overdue, early)
join subscription_plans p on p.code = v.plan;

insert into subscription_payments(id, subscription_id, period_no, seq, kind, amount, status, due_date, paid_at, method) values
 (agent_fx.id('sp_std'), agent_fx.id('s_std'), 1, 1, 'annual', (select price_period from subscriptions where id = agent_fx.id('s_std')), 'paid', agent_fx.d(-40), agent_fx.ts(-40, '09:05'), 'bank_transfer'),
 (agent_fx.id('sp_debt1'), agent_fx.id('s_debt'), 1, 1, 'installment', 4490, 'paid', agent_fx.d(-73), agent_fx.ts(-73, '09:05'), 'stripe'),
 (agent_fx.id('sp_debt2'), agent_fx.id('s_debt'), 1, 2, 'installment', 4490, 'paid', agent_fx.d(-43), agent_fx.ts(-43, '09:05'), 'stripe'),
 (agent_fx.id('sp_debt3'), agent_fx.id('s_debt'), 1, 3, 'installment', 4490, 'failed', agent_fx.d(-12), null, 'stripe'),
 (agent_fx.id('sp_new'), agent_fx.id('s_new'), 1, 1, 'annual', (select price_period from subscriptions where id = agent_fx.id('s_new')), 'paid', agent_fx.d(-1), agent_fx.ts(-1, '09:05'), 'crypto');
insert into subscription_debts(id, subscription_id, kind, amount, due_date, status, note)
values (agent_fx.id('debt_1'), agent_fx.id('s_debt'), 'installments', 4490, agent_fx.d(-12), 'open', 'neuhrazená 3. splátka (fixture)');

update bookings set subscription_id = agent_fx.id('s_std'), subscription_list_price = 5400, payment_method = 'subscription', pay_channel = null, chosen_payment_method = null
 where id in (agent_fx.id('b_sub_done'), agent_fx.id('b_sub_upcoming'));
update bookings set subscription_pause_counts = true where id = agent_fx.id('b_sub_done');
update bookings set subscription_id = agent_fx.id('s_debt'), subscription_list_price = 1800, payment_method = 'subscription', pay_channel = null, chosen_payment_method = null
 where id = agent_fx.id('b_sub_debt');
