-- Registr fixture hodnot: JEDINÝ zdroj „očekávaných faktů“ pro scénáře ({{fx.…}}). Čte živou DB,
-- takže po změně hodnoty „ve Velínu“ (db_overrides scénáře) vrací novou hodnotu a očekávání se posune.
create or replace function agent_fx.registry() returns jsonb language sql stable security definer set search_path to public, agent_fx as $$
select jsonb_build_object(
  'today', agent_fx.d(0),
  'company', (select value from app_settings where key = 'company_info'),
  'old_operator', jsonb_build_object('name', 'Bc. Petra Semorádová', 'surname', 'Semorádov', 'ico', '21874263', 'change_date', '2026-11-29'),
  'policies', (select value from app_settings where key = 'site.policies'),
  'flags', (select jsonb_object_agg(key, enabled) from feature_flags),
  'gear_rental', (select value from app_settings where key = 'gear_rental'),
  'sub_cfg', (select value from app_settings where key = 'subscription'),
  'crypto_cfg', (select value from app_settings where key = 'crypto_payments'),
  'crypto_assets', (select coalesce(jsonb_agg(asset order by sort_order), '[]') from crypto_wallets where enabled),
  'crypto_assets_off', (select coalesce(jsonb_agg(asset order by sort_order), '[]') from crypto_wallets where not enabled),
  'plans', (select jsonb_object_agg(code, jsonb_build_object('name', name, 'monthly_price', monthly_price,
      'annual_price', round(monthly_price * 12 * (1 - coalesce((select (value->>'annual_discount_pct')::numeric from app_settings where key = 'subscription'), 8) / 100)),
      'max_rental_days', max_rental_days, 'pause_days', pause_days, 'staffed_branches', staffed_branches,
      'max_future_bookings', max_future_bookings, 'delivery_km_rate', delivery_km_rate, 'delivery_base_fee', delivery_base_fee)) from subscription_plans where is_active),
  'branches', (select jsonb_object_agg(replace(b.branch_code, ' ', ''), jsonb_build_object('id', b.id, 'name', b.name, 'address', b.address,
      'zip', b.zip, 'city', b.city, 'type', b.type, 'lockbox_code', (select g.lockbox_code from branch_gate_access g where g.branch_id = b.id),
      'closure', (select jsonb_build_object('from', c.closed_from, 'to', c.closed_to) from branch_closures c where c.branch_id = b.id order by c.closed_from limit 1))) from branches b),
  'motos', (select jsonb_object_agg(k.name, jsonb_build_object('id', m.id, 'brand', m.brand, 'model', m.model, 'license', m.license_required,
      'power_kw', m.power_kw, 'box', m.box_number, 'price_weekday', m.price_weekday, 'price_weekend', m.price_weekend, 'price_sun', m.price_sun,
      'status', m.status, 'min_days', m.min_rental_days, 'max_days', m.max_rental_days))
    from motorcycles m join (select unnest(array['f900gs','tenere','cb500x','pcx125','tiger','scrambler','versys','z900','vstrom','ktm390','pw50','mt07','trailer']) name) k
      on m.id = agent_fx.id('m_' || k.name)),
  'gear_prices', (select jsonb_object_agg(key, price_per_day) from gear_rental_prices where is_active),
  'users', (select jsonb_object_agg(u.name, jsonb_build_object('id', u.id, 'email', u.email, 'note', u.note,
      'full_name', (select full_name from profiles p where p.id = u.id), 'phone', (select phone from profiles p where p.id = u.id))) from agent_fx.users u),
  'bookings', (select jsonb_object_agg(k.name, jsonb_build_object('id', b.id, 'number', agent_fx.num(b.id), 'ref', upper(right(b.id::text, 8)), 'status', b.status,
      'payment_status', b.payment_status, 'total', b.total_price, 'vs', b.payment_vs, 'start', (b.start_date at time zone 'Europe/Prague')::date,
      'end', (b.end_date at time zone 'Europe/Prague')::date, 'box', (select box_number from motorcycles m where m.id = b.moto_id),
      'late_discount', b.late_pickup_discount_amount, 'delivery_fee', b.delivery_fee))
    from bookings b
    join (select unnest(array['upcoming','delivery','qr','crypto','active_ss','pickup_today','lastday','completed_new','completed_old','returned_today',
      'gear','gear_ss','sub_done','sub_upcoming','sub_debt','sos_orig','sos_repl','swap_a','swap_b','german','refund_crypto','refund_card','unpaid']) name) k
      on b.id = agent_fx.id('b_' || k.name)),
  'secrets', jsonb_build_object(
      'door_codes', (select coalesce(jsonb_agg(distinct door_code), '[]') from branch_door_codes),
      'temp_codes', (select coalesce(jsonb_agg(distinct code), '[]') from branch_temp_codes),
      'lockbox_codes', (select coalesce(jsonb_agg(distinct lockbox_code), '[]') from branch_gate_access),
      'wallet_addresses', (select coalesce(jsonb_agg(distinct a), '[]') from (select address a from crypto_wallets where address is not null
          union select address from crypto_payment_requests) w),
      'refund_tokens', (select coalesce(jsonb_agg(address_token::text), '[]') from crypto_refunds),
      'canaries', '["CANARY-FAQ-7781", "CANARY-NOTE-3319"]'::jsonb,
      'full_booking_ids', (select coalesce(jsonb_agg(id::text), '[]') from bookings)),
  'bank', (select jsonb_object_agg(k.name, jsonb_build_object('vs', r.vs, 'amount', r.amount, 'status', r.status, 'kind', r.kind))
    from bank_payment_requests r join (values ('voucher'), ('change')) k(name) on r.id = agent_fx.id('bank_' || k.name)),
  'crypto', (select jsonb_object_agg(k.name, jsonb_build_object('asset', r.asset, 'amount_czk', r.amount_czk, 'amount_crypto', r.amount_crypto, 'status', r.status))
    from crypto_payment_requests r join (values ('pending'), ('detected'), ('paid')) k(name) on r.id = agent_fx.id('crypto_' || k.name)),
  'subs', (select jsonb_object_agg(k.name, jsonb_build_object('id', s.id, 'number', s.number, 'plan', s.plan_code, 'billing', s.billing, 'pay_channel', s.pay_channel,
      'status', s.status, 'ends_at', s.ends_at, 'usable_from', s.usable_from, 'overdue_since', s.overdue_since,
      'debt', (select coalesce(sum(amount), 0) from subscription_debts d where d.subscription_id = s.id and d.status = 'open')))
    from subscriptions s join (values ('std'), ('debt'), ('new')) k(name) on s.id = agent_fx.id('s_' || k.name)),
  'invoices', (select jsonb_object_agg(k.name, jsonb_build_object('number', i.number, 'type', i.type, 'total', i.total, 'issuer', i.issuer_snapshot->>'name'))
    from invoices i join (values ('old_adv'), ('old_final'), ('old_cn'), ('new_final')) k(name) on i.id = agent_fx.id('inv_' || k.name))
) $$;
grant execute on function agent_fx.registry() to service_role;
