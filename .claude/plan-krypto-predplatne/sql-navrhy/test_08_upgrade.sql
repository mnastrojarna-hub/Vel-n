-- T90–T93: vyšší tarif přes objednávku, pozdní platba zrušeného předplatného (P2b §5, P11b 4.6, 5.5)
DO $$
DECLARE v jsonb; o jsonb; t date := public._sub_today(); s2 uuid; p4 uuid; r subscriptions;
BEGIN
  SELECT id INTO s2 FROM subscriptions WHERE user_id = '22222222-2222-2222-2222-222222222222' AND status = 'active';
  UPDATE subscriptions SET ends_at = t + 20 WHERE id = s2;        -- upozornění 30 dní zapíše next_price_monthly
  PERFORM pg_temp.as_(NULL, 'service_role');
  PERFORM public.subscription_tick();
  PERFORM pg_temp.as_('22222222-2222-2222-2222-222222222222', 'authenticated');
  v := public.subscription_upgrade_quote('standard');
  o := public.subscription_create_order(s2, 'upgrade', 'standard', 'bank');
  PERFORM pg_temp.ok('T90 objednávka vyššího tarifu = poměrný doplatek z nabídky', (o->>'amount')::numeric = (v->>'amount')::numeric, o::text);
  PERFORM pg_temp.as_(NULL, 'service_role');
  PERFORM public.confirm_shop_payment((o->>'order_id')::uuid, 'bank');
  PERFORM pg_temp.as_(NULL, NULL);
  SELECT * INTO r FROM subscriptions WHERE id = s2;
  PERFORM pg_temp.ok('T91 zaplaceno → STANDARD hned, konec období beze změny, událost upgraded',
    r.plan_code = 'standard' AND r.max_rental_days = 4 AND r.ends_at = t + 20
    AND EXISTS (SELECT 1 FROM subscription_events WHERE subscription_id = s2 AND type = 'upgraded'), row(r.plan_code, r.ends_at)::text);
  PERFORM pg_temp.ok('T91b cena dalšího období po upgradu není stará cena nižšího tarifu',
    r.next_price_monthly IS NULL OR r.next_price_monthly = 7790, COALESCE(r.next_price_monthly::text, 'NULL'));
  -- pozdní platba (pending už zrušené vypršením v test_06), zákazník má jiné běžící → vratka, neobnoví se (P13 C2)
  SELECT id INTO p4 FROM subscriptions WHERE user_id = '44444444-4444-4444-4444-444444444444' AND status = 'cancelled';
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_activate(p4, 'bank', 49570, NULL, NULL, NULL, now());
  PERFORM pg_temp.as_(NULL, NULL);
  PERFORM pg_temp.ok('T92 platba po vypršení, zákazník má mezitím jiné běžící předplatné: sub_not_revived + vratka čeká na obsluhu',
    v->>'error' = 'sub_not_revived' AND v->>'code' = 'other_subscription'
    AND (SELECT status FROM subscriptions WHERE id = p4) = 'cancelled'
    AND (SELECT amount FROM subscription_refunds WHERE id = (v->>'refund_id')::uuid) = 49570, v::text);
  PERFORM pg_temp.as_('44444444-4444-4444-4444-444444444444', 'authenticated');
  BEGIN v := public.subscription_activate(p4, 'bank', 1, NULL, NULL, NULL, now());
  EXCEPTION WHEN insufficient_privilege THEN v := jsonb_build_object('error', 'forbidden', 'detail', SQLERRM); END;
  PERFORM pg_temp.ok('T93 zákazník aktivaci nezavolá', v->>'error' = 'forbidden', v::text);
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.ok('T90–T93 výjimka', false, SQLERRM);
END $$;
