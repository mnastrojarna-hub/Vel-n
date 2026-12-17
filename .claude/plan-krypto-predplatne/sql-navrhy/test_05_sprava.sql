-- T60–T68: obnovení zap/vyp s podmíněnými rezervacemi, vypnutý prodej, vyšší tarif, další tarif, odstoupení, smazání účtu
-- (P10 §2–3, P11b 5.1, 5.4, 5.5, 5.8, 5.11, 8.3)
DO $$
DECLARE v jsonb; b uuid; t date := public._sub_today(); s1 uuid; r subscriptions;
BEGIN
  SELECT id INTO s1 FROM subscriptions WHERE user_id = '11111111-1111-1111-1111-111111111111' AND status = 'active';
  UPDATE subscriptions SET ends_at = t + 5 WHERE id = s1;          -- období končí za 5 dní
  b := pg_temp.mkb('11111111-1111-1111-1111-111111111111', 'd0000000-0000-0000-0000-000000000001', t + 20, t + 21);
  PERFORM pg_temp.as_('11111111-1111-1111-1111-111111111111', 'authenticated');
  v := public.apply_subscription_to_booking(b);
  PERFORM pg_temp.ok('T60 rezervace za koncem období (do +60 dní, obnovení zapnuto) = podmíněná', (v->>'success')::boolean
    AND (v->>'conditional')::boolean, v::text);
  v := public.subscription_set_auto_renew(false);
  PERFORM pg_temp.ok('T61 vypnutí obnovení s podmíněnou rezervací → confirm_required + seznam', v->>'error' = 'confirm_required'
    AND v->'bookings'->0->>'booking_id' = b::text, v::text);
  v := public.subscription_set_auto_renew(false, true);
  PERFORM pg_temp.ok('T61b po potvrzení: obnovení vypnuto, podmíněná rezervace zrušena systémem', (v->>'success')::boolean
    AND (SELECT status::text || '/' || cancelled_by_source FROM bookings WHERE id = b) = 'cancelled/system', v::text);
  v := public.subscription_check_booking('d0000000-0000-0000-0000-000000000001', t + 20, t + 21, NULL);
  PERFORM pg_temp.ok('T61c bez obnovení nejde rezervovat za konec období → sub_outside_validity', v->>'code' = 'sub_outside_validity', v::text);
  -- vypnutý prodej (P11b 8.3): nic nového, stávající doběhnou
  PERFORM pg_temp.as_(NULL, NULL);
  UPDATE feature_flags SET enabled = false WHERE key = 'subscription_web';
  PERFORM pg_temp.as_('11111111-1111-1111-1111-111111111111', 'authenticated');
  v := public.subscription_set_auto_renew(true);
  PERFORM pg_temp.ok('T62 prodej vypnut: zapnout obnovení nejde → sales_closed', v->>'error' = 'sales_closed', v::text);
  v := public.subscription_upgrade_quote('standard');
  PERFORM pg_temp.ok('T62b prodej vypnut: vyšší tarif nejde → sales_closed', v->>'error' = 'sales_closed', v::text);
  v := public.get_my_subscription('web');
  PERFORM pg_temp.ok('T62c prodej vypnut: správa předplatného funguje', (v->>'has_subscription')::boolean, left(v::text, 120));
  v := public.subscription_check_booking('d0000000-0000-0000-0000-000000000001', t + 4, t + 5, NULL);
  PERFORM pg_temp.ok('T62d prodej vypnut: čerpání v období funguje', COALESCE((v->>'ok')::boolean, false)
    OR v->>'code' IN ('sub_pause', 'sub_pause_between'), v::text);
  PERFORM pg_temp.as_(NULL, 'anon');
  v := public.get_subscription_offer('web');
  PERFORM pg_temp.ok('T62e prodej vypnut: nabídka bez nákupu', NOT (v->>'sales_open')::boolean, v->>'sales_open');
  PERFORM pg_temp.as_(NULL, 'service_role');
  UPDATE subscriptions SET status = 'cancelled' WHERE id = s1;     -- dočasně: aby u1 mohl „koupit“
  v := public.subscription_create_pending('11111111-1111-1111-1111-111111111111', 'start', 'annual', 'bank', 'web');
  PERFORM pg_temp.ok('T62f prodej vypnut: nová koupě → sales_closed', v->>'error' = 'sales_closed', v::text);
  PERFORM pg_temp.as_(NULL, NULL);
  UPDATE subscriptions SET status = 'active' WHERE id = s1;
  INSERT INTO subscription_testers (user_id, note) VALUES ('11111111-1111-1111-1111-111111111111', 'test');
  PERFORM pg_temp.as_('11111111-1111-1111-1111-111111111111', 'authenticated');
  v := public.subscription_set_auto_renew(true);
  PERFORM pg_temp.ok('T62g tester smí i při vypnutém prodeji (tichý režim)', (v->>'success')::boolean, v::text);
  PERFORM pg_temp.as_(NULL, NULL);
  DELETE FROM subscription_testers WHERE user_id = '11111111-1111-1111-1111-111111111111';
  UPDATE feature_flags SET enabled = true WHERE key = 'subscription_web';
  PERFORM pg_temp.as_('11111111-1111-1111-1111-111111111111', 'authenticated');
  v := public.subscription_upgrade_quote('standard');
  PERFORM pg_temp.ok('T63 vyšší tarif: poměrný doplatek, převodem přes objednávku', (v->>'amount')::numeric > 0 AND v->>'via' = 'order', v::text);
  v := public.subscription_upgrade_quote('start');
  PERFORM pg_temp.ok('T63b stejný / nižší tarif → not_upgrade', v->>'error' = 'not_upgrade', v::text);
  -- odstoupení do 14 dní: čerpání od dneška (start_now) → poměr 1 den
  v := public.subscription_withdraw_quote();
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO r FROM subscriptions WHERE id = s1;
  PERFORM pg_temp.ok('T64 odstoupení: vrací zaplaceno − poměr za využité dny', (v->>'refund')::numeric
    = (v->>'paid')::numeric - round((v->>'paid')::numeric * (v->>'used_days')::int / (r.ends_at - r.starts_at + 1))
    AND (v->>'needs_bank_account')::boolean, v::text);
  PERFORM pg_temp.as_('11111111-1111-1111-1111-111111111111', 'authenticated');
  v := public.subscription_withdraw(NULL);
  PERFORM pg_temp.ok('T64b převodem zaplaceno → číslo účtu povinné', v->>'error' = 'bank_account_required', v::text);
  v := public.subscription_withdraw('123456789/0100');
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T64c odstoupení provedeno: zrušeno, rezervace zrušeny, vratka čeká na obsluhu', (v->>'success')::boolean
    AND (SELECT status FROM subscriptions WHERE id = s1) = 'cancelled'
    AND NOT EXISTS (SELECT 1 FROM bookings WHERE subscription_id = s1 AND status IN ('pending', 'reserved'))
    AND (SELECT status FROM subscription_refunds WHERE id = (v->>'refund_id')::uuid) = 'pending', v::text);
  PERFORM pg_temp.as_('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'authenticated');
  v := public.admin_open_refunds();
  PERFORM pg_temp.ok('T64d Velín: vratka předplatného v seznamu otevřených vratek', v::text LIKE '%subscription%', left(v::text, 160));
  PERFORM pg_temp.as_('66666666-6666-6666-6666-666666666666', 'authenticated');
  v := public.delete_customer_account('66666666-6666-6666-6666-666666666666');
  PERFORM pg_temp.ok('T65 smazání účtu se živým předplatným → active_subscription', v->>'error' = 'active_subscription', v::text);
  PERFORM pg_temp.as_('22222222-2222-2222-2222-222222222222', 'authenticated');
  v := public.subscription_set_next_plan('start');
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T66 další období na nižší tarif (platí od přetočení)', (v->>'success')::boolean
    AND (SELECT plan_code FROM subscriptions WHERE user_id = '22222222-2222-2222-2222-222222222222' AND status = 'active') = 'standard', v::text);
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.ok('T60–T66 výjimka', false, SQLERRM);
END $$;
