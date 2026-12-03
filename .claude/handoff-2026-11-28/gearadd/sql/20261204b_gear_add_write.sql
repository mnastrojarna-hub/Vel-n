-- =============================================================================
-- 2026-12-04 (b/3): „Přidat kus“ k výpůjčce JEN výbavy — zápis do rezervace.
--  • _gear_add_write(p_booking_id, p_calc, p_round, p_pay, p_source): zapíše kus naceněný
--    funkcí _gear_add_calc (SQL 20261204a) — velikost, řádky a cena/den, cena rezervace
--    (+ doplatek, + dorovnání platby kartou), záznam v historii úprav (type 'gear_add')
--    a JEDEN e-mail „Rezervace upravena“ s řádkem kusů (jako customer_remove_gear_item):
--      - cena se mění → stopa pro trigger úprav (ten svůj mail jen s cenou nepošle),
--        mail s kusy + doplatkem (doklad o platbě v příloze) a zpráva do appky odsud;
--      - cena beze změny → _gear_notify_modified (mail s kusy, bez dokladu).
--    Nezaplacený koncept (pending) mail nedostává — zákazník teprve platí celou rezervaci.
--    Slevy / poukazy (discount_amount) se nemění.
--  Volá se JEN z customer_add_gear_item a apply_paid_gear_add (SQL 20261204c) nad
--  zamčeným řádkem rezervace. Idempotentní.
-- =============================================================================

CREATE OR REPLACE FUNCTION public._gear_add_write(p_booking_id uuid, p_calc jsonb, p_round numeric DEFAULT 0,
  p_pay jsonb DEFAULT '{}'::jsonb, p_source text DEFAULT 'web')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  b bookings%ROWTYPE; v_key text := p_calc->>'key'; v_size text := p_calc->>'size';
  v_gross numeric := COALESCE((p_calc->>'surcharge')::numeric, 0); v_r numeric := round(COALESCE(p_round, 0), 2);
  v_old_total numeric; v_new_total numeric; v_diff numeric; v_now timestamptz := now();
  v_mail boolean := false; v_marker uuid; v_url text; v_srk text; v_email text; v_name text;
BEGIN
  SELECT * INTO b FROM bookings WHERE id = p_booking_id;
  IF NOT FOUND OR v_key IS NULL OR v_size IS NULL THEN RAISE EXCEPTION 'gear_add_write_bad_input'; END IF;
  v_old_total := COALESCE(b.total_price, 0);
  -- nezaplacený koncept: dřívější odpuštění do 1 Kč (card_rounding) přeceněním zaniká
  -- (sloupec vynuluje trg_reset_card_rounding_on_reprice) → cena se vrací na plnou + nový kus
  v_new_total := CASE WHEN b.payment_status = 'unpaid' THEN v_old_total - COALESCE(b.card_rounding, 0) + v_gross
                      ELSE v_old_total + v_gross + v_r END;
  v_diff := v_new_total - v_old_total;

  -- Jeden mail: mění-li se cena, trigger úprav (trg_booking_modified_email) by poslal vlastní mail
  -- jen s cenou. Stejná stopa jako u odebrání kusu (via 'gear_remove' — jedinou ji trigger u změny
  -- ceny respektuje) zapsaná PŘED zápisem → trigger mail přeskočí a pošleme ho níže sami i s kusy.
  IF b.status IN ('reserved', 'active') AND v_diff <> 0 THEN
    v_mail := NOT EXISTS (SELECT 1 FROM message_log WHERE booking_id = b.id AND template_slug LIKE 'booking_modified%'
                            AND status = 'sent' AND created_at > now() - interval '5 minutes')
          AND NOT EXISTS (SELECT 1 FROM debug_log WHERE created_at > now() - interval '60 seconds'
                            AND source = 'trg_booking_modified_email' AND action = 'http_post_queued'
                            AND request_data->>'booking_id' = b.id::text);
    IF v_mail THEN
      INSERT INTO debug_log(source, action, status, request_data)
      VALUES ('trg_booking_modified_email', 'http_post_queued', 'info',
              jsonb_build_object('booking_id', b.id, 'via', 'gear_remove', 'op', 'gear_add'))
      RETURNING id INTO v_marker;
    END IF;
  END IF;

  PERFORM set_config('motogo.gear_rpc', '1', true);
  UPDATE bookings SET
    helmet_size = CASE WHEN v_key = 'helmet' THEN v_size ELSE helmet_size END,
    jacket_size = CASE WHEN v_key = 'jacket' THEN v_size ELSE jacket_size END,
    pants_size  = CASE WHEN v_key = 'pants'  THEN v_size ELSE pants_size  END,
    gloves_size = CASE WHEN v_key = 'gloves' THEN v_size ELSE gloves_size END,
    boots_size  = CASE WHEN v_key = 'boots'  THEN v_size ELSE boots_size  END,
    gear_lines = p_calc->'lines', gear_per_day = (p_calc->>'new_per_day')::numeric, total_price = v_new_total,
    card_rounding = CASE WHEN v_r <> 0 AND b.payment_status <> 'unpaid' THEN COALESCE(card_rounding, 0) + v_r ELSE card_rounding END,
    modification_history = (CASE WHEN jsonb_typeof(modification_history) = 'array' THEN modification_history ELSE '[]'::jsonb END)
      || jsonb_build_array(jsonb_build_object(
        'at', v_now, 'source', COALESCE(p_source, 'web'), 'type', 'gear_add', 'key', v_key, 'size', v_size,
        'from', p_calc->'from', 'to', p_calc->'to',
        'gear_changes', jsonb_build_object(v_key, jsonb_build_object('from', NULL, 'to', v_size)),
        'from_per_day', p_calc->'old_per_day', 'to_per_day', p_calc->'new_per_day',
        'from_total', v_old_total, 'to_total', v_new_total, 'charged_days', p_calc->'charged_days',
        'surcharge', v_gross, 'price_diff', v_diff, 'forms_set', p_calc->'forms_set')
        || CASE WHEN v_r <> 0 AND b.payment_status <> 'unpaid' THEN jsonb_build_object('card_rounding', v_r) ELSE '{}'::jsonb END
        || COALESCE(p_pay, '{}'::jsonb))
  WHERE id = b.id;
  PERFORM set_config('motogo.gear_rpc', '', true);
  -- Trigger už stopu viděl → vlastní akce helperu (60s dedup triggeru nepotlačí mail o NÁSLEDNÉ úpravě)
  IF v_marker IS NOT NULL THEN
    UPDATE debug_log SET action = 'gear_post_queued', request_data = request_data || jsonb_build_object('via', 'gear_add')
     WHERE id = v_marker;
  END IF;

  IF b.status IN ('reserved', 'active') AND v_diff = 0 THEN
    -- cena beze změny → trigger úprav nic neposílá; mail s kusy pošle helper
    BEGIN
      PERFORM public._gear_notify_modified(b.id, jsonb_build_object('gear', jsonb_build_object('from', p_calc->'from', 'to', p_calc->'to')));
    EXCEPTION WHEN OTHERS THEN
      INSERT INTO debug_log(source, action, status, error_message, request_data)
      VALUES ('gear_add', 'notify_failed', 'error', SQLERRM, jsonb_build_object('booking_id', b.id));
    END;
  ELSIF v_mail THEN
    BEGIN
      SELECT value #>> '{}' INTO v_url FROM app_settings WHERE key = 'supabase_url';
      SELECT value #>> '{}' INTO v_srk FROM app_settings WHERE key = 'service_role_key';
      SELECT email, full_name INTO v_email, v_name FROM profiles WHERE id = b.user_id;
      IF COALESCE(v_url, '') = '' OR COALESCE(v_srk, '') = '' OR COALESCE(v_email, '') = '' THEN
        DELETE FROM debug_log WHERE id = v_marker;
        INSERT INTO debug_log(source, action, status, request_data)
        VALUES ('gear_booking_modified', CASE WHEN COALESCE(v_email, '') = '' THEN 'skipped_no_email' ELSE 'app_settings_missing' END,
                CASE WHEN COALESCE(v_email, '') = '' THEN 'info' ELSE 'error' END, jsonb_build_object('booking_id', b.id));
      ELSE
        -- tělo jako customer_remove_gear_item (slug web_booking_modified, gear šablona) + doplatek → doklad v příloze
        PERFORM net.http_post(url := v_url || '/functions/v1/send-booking-email',
          headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_srk),
          body := jsonb_build_object('type', 'booking_modified', 'booking_id', b.id, 'booking_kind', 'gear',
            'customer_email', v_email, 'customer_name', COALESCE(v_name, ''), 'source', 'web', 'motorcycle', '',
            'start_date', b.start_date, 'end_date', b.end_date, 'total_price', v_new_total, 'price_difference', v_diff,
            'pickup_time', COALESCE(b.pickup_time::text, ''), 'return_time', COALESCE(b.return_time, ''),
            'original_start_date', b.start_date, 'original_end_date', b.end_date, 'original_total_price', v_old_total,
            'changes', jsonb_build_object('gear', jsonb_build_object('from', p_calc->'from', 'to', p_calc->'to'))));
        UPDATE debug_log SET request_data = request_data || jsonb_build_object('recipient', v_email) WHERE id = v_marker;
        -- zpráva do appky — stejný text jako trigger úprav
        INSERT INTO admin_messages (user_id, booking_id, title, message, type)
        VALUES (b.user_id, b.id, 'Rezervace upravena',
          'Vaše rezervace č. ' || UPPER(RIGHT(b.id::text, 8)) || ' byla upravena.'
          || CASE WHEN v_diff > 0 THEN ' Doplatek ' || ROUND(v_diff)::text || ' Kč — doklad o platbě najdete v aplikaci v Profilu → Faktury a vyúčtování.' ELSE '' END
          || ' Upravenou rezervaci najdete v záložce Rezervace, aktualizovanou smlouvu v Profilu → Dokumenty a smlouvy. Kopii jsme poslali i e-mailem.', 'info');
      END IF;
    EXCEPTION WHEN OTHERS THEN
      DELETE FROM debug_log WHERE id = v_marker;
      INSERT INTO debug_log(source, action, status, error_message, request_data)
      VALUES ('gear_booking_modified', 'http_post_failed', 'error', SQLERRM, jsonb_build_object('booking_id', b.id, 'via', 'gear_add'));
    END;
  END IF;

  RETURN jsonb_build_object('new_total', v_new_total, 'old_total', v_old_total, 'price_diff', v_diff,
    'surcharge', v_gross, 'card_rounding', CASE WHEN b.payment_status <> 'unpaid' THEN v_r ELSE 0 END);
END $$;

REVOKE ALL ON FUNCTION public._gear_add_write(uuid, jsonb, numeric, jsonb, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._gear_add_write(uuid, jsonb, numeric, jsonb, text) TO service_role;
