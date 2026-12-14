-- T100–T106: přepínače appky (iPhone = app A app_ios), Velín (pozastavení, nastavení), změna JEN místa přes staré RPC
DO $$
DECLARE v jsonb; t date := public._sub_today(); s5 uuid; b uuid; f numeric; m text;
BEGIN
  UPDATE feature_flags SET enabled = true WHERE key = 'subscription_app';
  PERFORM pg_temp.as_(NULL, 'anon');
  PERFORM pg_temp.ok('T100 app zapnuto, app_ios vypnuto → Android prodává, iPhone ne',
    (public.get_subscription_offer('app')->>'sales_open')::boolean AND NOT (public.get_subscription_offer('app_ios')->>'sales_open')::boolean, NULL);
  PERFORM pg_temp.as_(NULL, NULL);
  UPDATE feature_flags SET enabled = false WHERE key = 'subscription_app';
  -- Velín: nové PREMIUM pro u5 (předchozí skončilo), pozastavení / obnovení, nastavení
  PERFORM pg_temp.as_('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'authenticated');
  s5 := (public.admin_subscription_create('55555555-5555-5555-5555-555555555555', 'premium', 'annual', 'bank', true, NULL, 'bank', true, 't')
         ->>'subscription_id')::uuid;
  v := public.admin_subscription_action(s5, 'suspend', 'test');
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T101 Velín pozastaví předplatné', (SELECT status FROM subscriptions WHERE id = s5) = 'suspended', v::text);
  PERFORM pg_temp.as_('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'authenticated');
  v := public.admin_subscription_action(s5, 'resume', 'test');
  v := public.admin_subscription_save_settings('{"late_cancel_hours": 24}');
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T102 Velín obnoví + uloží nastavení (merge, ostatní klíče zůstanou)',
    (SELECT status FROM subscriptions WHERE id = s5) = 'active' AND (public._sub_cfg()->>'late_cancel_hours')::int = 24
    AND (public._sub_cfg()->>'withdrawal_days')::int = 14, v::text);
  PERFORM pg_temp.as_('55555555-5555-5555-5555-555555555555', 'authenticated');
  BEGIN v := public.admin_subscription_action(s5, 'end', 'x'); m := v::text;
  EXCEPTION WHEN OTHERS THEN m := SQLERRM; END;
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T103 zákazník admin RPC nespustí', (SELECT status FROM subscriptions WHERE id = s5) = 'active', m);
  -- změna jen místa (P10 §1.3): z pobočky na přistavení přes apply_booking_changes, sazba PREMIUM od pobočky motorky
  b := pg_temp.mkb('55555555-5555-5555-5555-555555555555', 'd0000000-0000-0000-0000-000000000003', t + 30, t + 31);
  PERFORM pg_temp.as_('55555555-5555-5555-5555-555555555555', 'authenticated');
  v := public.apply_subscription_to_booking(b);
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM public._delivery_ctx_for_booking(b);
  f := public._delivery_fee_floor(50.08, 14.42, 0);
  PERFORM public._delivery_ctx_set(NULL, NULL, NULL);
  PERFORM pg_temp.as_('55555555-5555-5555-5555-555555555555', 'authenticated');
  v := public.apply_booking_changes(b, NULL, NULL, NULL, 'delivery', 'Praha 1', 50.08, 14.42, f, NULL, NULL, NULL, NULL, NULL, NULL, true);
  PERFORM pg_temp.ok('T104 suchý běh: jen doprava, sazba tarifu (10 Kč/km), nic jiného se nemění',
    (v->>'success')::boolean AND (v->>'new_total')::numeric = f AND f < public._delivery_fee_floor(50.08, 14.42, 0), v::text || ' floor=' || f);
  v := public.apply_booking_changes(b, NULL, NULL, NULL, 'delivery', 'Praha 1', 50.08, 14.42, f - 300, NULL, NULL, NULL, NULL, NULL, NULL, true);
  PERFORM pg_temp.ok('T105 poplatek pod podlahou tarifu → server ho zvedne na podlahu tarifu (tolerance 2 km)',
    (v->>'new_delivery_fee')::numeric >= f - 20 AND (v->>'new_delivery_fee')::numeric < f + 1, v::text);
  PERFORM pg_temp.ok('T106 kontext dopravy po volání nezůstal v transakci', COALESCE(current_setting('motogo.dlv_rate', true), '') = ''
    AND COALESCE(current_setting('motogo.sub_no_late_pickup', true), '') = '', current_setting('motogo.dlv_rate', true));
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.ok('T100–T106 výjimka', false, SQLERRM);
END $$;

-- T107: pozdní platba dopravy u výpůjčky zrušené koncem předplatného → neoživí se, celá vratka (P11b 4.x)
DO $$
DECLARE v jsonb; t date := public._sub_today(); s5 uuid; b uuid;
BEGIN
  SELECT id INTO s5 FROM subscriptions WHERE user_id = '55555555-5555-5555-5555-555555555555' AND status = 'active';
  b := pg_temp.mkb('55555555-5555-5555-5555-555555555555', 'd0000000-0000-0000-0000-000000000003', t + 50, t + 51, 'pending', 'unpaid', 7000,
         '{"pickup_method":"delivery","pickup_address":"Praha 1","lat":50.08,"lng":14.42,"delivery_fee":3000}');
  PERFORM pg_temp.as_('55555555-5555-5555-5555-555555555555', 'authenticated');
  v := public.apply_subscription_to_booking(b);
  PERFORM pg_temp.as_('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'authenticated');
  v := public.admin_subscription_action(s5, 'end', 'test');
  PERFORM pg_temp.as_(NULL, NULL);
  DELETE FROM pg_temp.http_calls;
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.confirm_payment(b, 'card');
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T107 platba dorazila po zrušení → sub_not_revived, zůstává zrušená, zaplaceno + process-refund',
    v->>'error' = 'sub_not_revived' AND (SELECT status::text || '/' || payment_status::text FROM bookings WHERE id = b) = 'cancelled/paid'
    AND (SELECT count(*) FROM pg_temp.http_calls WHERE url LIKE '%process-refund' AND body->>'reason' = 'subscription_late_payment') = 1, v::text);
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.ok('T107 výjimka', false, SQLERRM);
END $$;
