-- T01–T12: podlaha dopravy, nabídka, koupě, aktivace objednávkou, začátek čerpání (P10 §1.2, P11b 4.6, 4.7, 5.1, 8.3)
DO $$
DECLARE n int;
BEGIN
  PERFORM pg_temp.as_(NULL, NULL);
  -- T01 podlaha bez kontextu = původní vzorec (1000 bodů, tolerance 0/2/NULL)
  PERFORM public._delivery_ctx_set(NULL, NULL, NULL);
  SELECT count(*) INTO n FROM (
    SELECT lat, lng, t, public._delivery_fee_floor(lat, lng, t) AS f,
      (SELECT CASE WHEN d > 2000 THEN 1000::numeric ELSE ROUND(1000 + 40 * GREATEST(0, d - COALESCE(t, 0))) END
         FROM (SELECT (2 * 6371 * asin(LEAST(1::double precision, sqrt(power(sin(radians(lat - 49.3464) / 2), 2)
              + cos(radians(49.3464)) * cos(radians(lat)) * power(sin(radians(lng - 15.2119) / 2), 2)))))::numeric AS d) s) AS g
      FROM (SELECT 47 + random() * 6 AS lat, 11 + random() * 9 AS lng, (ARRAY[0, 2, NULL])[1 + floor(random() * 3)::int]::numeric AS t
              FROM generate_series(1, 1000)) x) y WHERE f IS DISTINCT FROM g;
  PERFORM pg_temp.ok('T01 podlaha dopravy bez kontextu = původní (1000 bodů)', n = 0, 'rozdílů: ' || n);
  -- T02 kontext: sazba 20, výchozí pobočka Jihlava; jiný kontext v téže transakci se nepřenese
  PERFORM public._delivery_ctx_set(20, 1000, 'b0000000-0000-0000-0000-000000000001');
  PERFORM pg_temp.ok('T02 podlaha s kontextem 20 Kč/km od pobočky motorky',
    public._delivery_fee_floor(49.3961, 15.5912, 2) = 1000, public._delivery_fee_floor(49.3961, 15.5912, 2)::text);
  PERFORM public._delivery_ctx_set(NULL, NULL, NULL);
  PERFORM pg_temp.ok('T02b kontext vynulován → zase 40 Kč/km od Mezné',
    public._delivery_fee_floor(49.3961, 15.5912, 0) > 2000, public._delivery_fee_floor(49.3961, 15.5912, 0)::text);
END $$;

DO $$
DECLARE v jsonb;
BEGIN
  PERFORM pg_temp.as_(NULL, 'anon');
  v := public.get_subscription_offer('web');
  PERFORM pg_temp.ok('T03 nabídka web: prodej otevřen, 3 tarify', (v->>'sales_open')::boolean AND jsonb_array_length(v->'plans') = 3, left(v::text, 200));
  v := public.get_subscription_offer('app');
  PERFORM pg_temp.ok('T03b nabídka appka: přepínač vypnut → prodej ukončen (ne chyba)', NOT (v->>'sales_open')::boolean, v->>'sales_open');
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_create_pending('33333333-3333-3333-3333-333333333333', 'start', 'annual', 'bank', 'web');
  PERFORM pg_temp.ok('T04 mladší 18 let → underage', v->>'error' = 'underage', v::text);
  v := public.subscription_create_pending('44444444-4444-4444-4444-444444444444', 'start', 'annual', 'bank', 'web');
  PERFORM pg_temp.ok('T04b bez data narození → dob_required', v->>'error' = 'dob_required', v::text);
  v := public.subscription_create_pending('11111111-1111-1111-1111-111111111111', 'start', 'monthly', 'bank', 'web');
  PERFORM pg_temp.ok('T04c měsíčně jen kartou', v->>'error' = 'monthly_card_only', v::text);
  v := public.subscription_create_pending('11111111-1111-1111-1111-111111111111', 'start', 'annual', 'bank', 'app');
  PERFORM pg_temp.ok('T04d prodej v appce vypnut → sales_closed', v->>'error' = 'sales_closed', v::text);
  PERFORM pg_temp.as_('11111111-1111-1111-1111-111111111111', 'authenticated');
  BEGIN
    v := public.subscription_create_pending('11111111-1111-1111-1111-111111111111', 'start', 'annual', 'bank', 'web');
    PERFORM pg_temp.ok('T04e zákazník sám pending nezaloží', v->>'error' = 'forbidden', v::text);
  EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.ok('T04e zákazník sám pending nezaloží', true, SQLERRM); END;
END $$;

DO $$
DECLARE v jsonb; v2 jsonb; o jsonb; o2 jsonb; s subscriptions; n int; inv int; t date := public._sub_today();
BEGIN
  PERFORM pg_temp.as_(NULL, 'service_role');
  v := public.subscription_create_pending('11111111-1111-1111-1111-111111111111', 'start', 'annual', 'bank', 'web', 'cs', '{}');
  v2 := public.subscription_create_pending('11111111-1111-1111-1111-111111111111', 'start', 'annual', 'bank', 'web', 'cs', '{}');
  PERFORM pg_temp.ok('T05 druhá záložka koupě nahradí vlastní pending (P11b 4.6)',
    (v2->>'replaced_subscription_id')::uuid = (v->>'subscription_id')::uuid
    AND (SELECT status FROM subscriptions WHERE id = (v->>'subscription_id')::uuid) = 'cancelled', v2::text);
  PERFORM pg_temp.ok('T05b roční cena START = round(4490*12*0.92)', (v2->>'price_period')::numeric = round(4490 * 12 * 0.92), v2->>'price_period');
  PERFORM pg_temp.as_('11111111-1111-1111-1111-111111111111', 'authenticated');
  o := public.subscription_create_order((v2->>'subscription_id')::uuid, 'annual', NULL, 'bank');
  o2 := public.subscription_create_order((v2->>'subscription_id')::uuid, 'annual', NULL, 'bank');
  PERFORM pg_temp.ok('T06 objednávka roční platby; druhé volání použije tutéž (žádný druhý VS)',
    (o->>'success')::boolean AND o2->>'order_id' = o->>'order_id' AND (o2->>'reused')::boolean, o2::text);
  PERFORM pg_temp.ok('T06b název položky bez „poukaz/voucher“', NOT EXISTS (SELECT 1 FROM shop_order_items WHERE order_id = (o->>'order_id')::uuid
    AND (lower(product_name) LIKE '%poukaz%' OR lower(product_name) LIKE '%voucher%')), NULL);
  DELETE FROM pg_temp.http_calls;
  PERFORM pg_temp.as_(NULL, 'service_role');
  PERFORM public.confirm_shop_payment((o->>'order_id')::uuid, 'bank');
  SELECT * INTO s FROM subscriptions WHERE id = (v2->>'subscription_id')::uuid;
  PERFORM pg_temp.ok('T07 zaplacená objednávka → aktivní, contract_at, období 12 měsíců',
    s.status = 'active' AND s.contract_at IS NOT NULL AND s.ends_at = (s.starts_at + interval '12 months')::date - 1, row_to_json(s)::text);
  PERFORM pg_temp.ok('T07b bez souhlasu „čerpat hned“: usable_from = den po konci 14denní lhůty (P11b 5.1)',
    s.usable_from = t + 15, s.usable_from::text);
  PERFORM pg_temp.ok('T07c objednávka rovnou delivered (žádný e-mail e-shopu, jeden doklad shop_final)',
    (SELECT status FROM shop_orders WHERE id = (o->>'order_id')::uuid) = 'delivered'
    AND (SELECT count(*) FROM pg_temp.http_calls WHERE body->>'type' = 'shop_final') = 1
    AND (SELECT count(*) FROM pg_temp.http_calls WHERE url LIKE '%shop-order%' OR body->>'type' = 'shop_order_confirmed') = 0,
    (SELECT string_agg(url || ' ' || COALESCE(body->>'type', ''), '; ') FROM pg_temp.http_calls));
  PERFORM public.confirm_shop_payment((o->>'order_id')::uuid, 'bank');
  SELECT count(*) INTO n FROM subscription_payments WHERE subscription_id = s.id;
  PERFORM pg_temp.ok('T07d opakované potvrzení = jedna platba', n = 1, n::text);
  PERFORM pg_temp.as_('11111111-1111-1111-1111-111111111111', 'authenticated');
  v := public.subscription_check_booking('d0000000-0000-0000-0000-000000000001', t + 2, t + 3, NULL);
  PERFORM pg_temp.ok('T08 před koncem lhůty: sub_not_started s datem', v->>'code' = 'sub_not_started'
    AND (v->'params'->>'date')::date = t + 15, v::text);
  v := public.subscription_start_now();
  PERFORM pg_temp.ok('T08b „chci čerpat hned“ → usable_from dnes', (v->>'usable_from')::date = t, v::text);
  v := public.get_my_subscription('web');
  PERFORM pg_temp.ok('T08c get_my_subscription: aktivní, can_withdraw', (v->>'has_subscription')::boolean AND v->>'status' = 'active'
    AND (v->'withdrawal'->>'can_withdraw')::boolean, left(v::text, 300));
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.ok('T05–T08 výjimka', false, SQLERRM);
END $$;
