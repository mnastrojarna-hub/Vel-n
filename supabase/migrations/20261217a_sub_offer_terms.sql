-- =============================================================================
-- Předplatné: nabídka vrací i podmínky z Velína (Předplatné → Nastavení), které web, appka
-- a AI agenti dřív psali natvrdo: hodiny pro pozdní storno, přistavení ze samoobslužné pobočky,
-- upozornění na obnovu, den stržení obnovy a lhůty po splatnosti. Jen přidané klíče — stávající
-- beze změny, klienti bez podpory nových klíčů fungují dál. Zdroj: 20261215a05 (beze změny jinde).
-- =============================================================================

CREATE OR REPLACE FUNCTION public.get_subscription_offer(p_source text DEFAULT 'web')
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE c jsonb := public._sub_cfg(); v_disc numeric := COALESCE((c->>'annual_discount_pct')::numeric, 8);
BEGIN
  RETURN jsonb_build_object(
    'sales_open', public._sub_sales_open(p_source, auth.uid()),
    'annual_discount_pct', v_disc,
    'period_months', COALESCE((c->>'period_months')::int, 12),
    'withdrawal_days', COALESCE((c->>'withdrawal_days')::int, 14),
    'cz_only', COALESCE((c->>'cz_only')::boolean, true),
    -- 2026-12-17: podmínky, které web / appka / AI agenti dřív psali natvrdo (Velín → Předplatné → Nastavení)
    'late_cancel_hours', COALESCE((c->>'late_cancel_hours')::int, 48),
    'self_service_delivery', public._sub_sd_enabled(),
    'renewal_notice_days', COALESCE(c->'renewal_notice_days', '[30,7]'::jsonb),
    'renewal_charge_days_before', COALESCE((c->>'renewal_charge_days_before')::int, 3),
    'overdue_grace_days', COALESCE((c->>'overdue_grace_days')::int, 3),
    'switch_grace_days', COALESCE((c->>'switch_grace_days')::int, 3),
    'free_cancel', true,          -- P13 A1 / F-APP4: storno zdarma platí pro všechny tarify
    'currency', 'CZK',
    'plans', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'code', p.code, 'name', p.name, 'monthly_price', p.monthly_price,
        'monthly_total', p.monthly_price * 12,
        'annual_price', round(p.monthly_price * 12 * (1 - v_disc / 100)),
        'annual_saving', p.monthly_price * 12 - round(p.monthly_price * 12 * (1 - v_disc / 100)),
        'max_rental_days', p.max_rental_days, 'pause_days', p.pause_days, 'staffed_branches', p.staffed_branches,
        'max_future_bookings', p.max_future_bookings, 'delivery_km_rate', p.delivery_km_rate,
        'delivery_base_fee', p.delivery_base_fee, 'translations', p.translations,
        'sold_out', (p.max_active_count IS NOT NULL AND (SELECT count(*) FROM subscriptions x WHERE x.plan_code = p.code
                      AND x.status IN ('pending','active','suspended','defaulted')) >= p.max_active_count),
        'branches', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', br.id, 'name', br.name, 'city', br.city, 'type', br.type)
                                ORDER BY br.name) FROM branches br
                               WHERE br.active IS NOT FALSE AND (p.staffed_branches OR br.type = 'samoobslužná')), '[]'::jsonb))
        ORDER BY p.sort_order) FROM subscription_plans p WHERE p.is_active), '[]'::jsonb));
END $$;
