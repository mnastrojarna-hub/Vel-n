-- =============================================================================
-- 2026-12-15b3: Fio banka — „Jiná platba (není za rezervaci)“ a zařazení odchozích pohybů
--
-- NÁVRH — do supabase/migrations/ jde až po souhlasu majitele (zadání 2026-12-17).
-- Zadání: platba na účtu, která není za rezervaci / objednávku (vklad jednatele, prodej motocyklu…),
-- neměla ve Velínu kam patřit — zůstávala v „K vyřešení“, nebo se musela „ignorovat“ s volným textem.
-- Nově ji obsluha ZAŘADÍ do kategorie (+ nepovinná poznámka); odchozí pohyb lze zařadit stejně.
--
-- Co to dělá:
--   * příchozí pohyb: stav → 'ignored' (zmizí z „K vyřešení“ i z odznaku — admin_fio_overview se
--     nemění), kategorie v other_category, původní stav v other_prev_status (zrušení ho vrátí)
--   * odchozí pohyb: stav zůstává 'outgoing', jen se doplní kategorie
--   * NIKDY nesahá na rezervace, objednávky, faktury ani účetní záznamy; nic nepotvrzuje
--   * kdo / kdy: other_set_by, other_set_at + admin_audit_log (historie v detailu pohybu)
-- Potřebuje 20261130a1 + a3. Idempotentní, NEmaže data. Velín funkci pozná podle sloupce
-- fio_transactions.other_category (dokud není, akci neukáže).
-- STATE soubory po nasazení: 2 (sloupce), 3 (RPC), 4 (trigger), 6 (changelog).
-- =============================================================================

ALTER TABLE public.fio_transactions
  ADD COLUMN IF NOT EXISTS other_category    text,         -- kategorie „jiné platby“ / výdaje (NULL = nezařazeno)
  ADD COLUMN IF NOT EXISTS other_note        text,         -- nepovinná poznámka obsluhy k zařazení
  ADD COLUMN IF NOT EXISTS other_prev_status text,         -- stav před zařazením (pro „Zrušit zařazení“)
  ADD COLUMN IF NOT EXISTS other_set_by      uuid,         -- admin, který pohyb zařadil
  ADD COLUMN IF NOT EXISTS other_set_at      timestamptz;

CREATE INDEX IF NOT EXISTS idx_fio_transactions_other ON public.fio_transactions (other_category, tx_date DESC)
  WHERE other_category IS NOT NULL;

-- Číselník kategorií (zdroj pravdy; popisky drží Velín — bank/bankOther.js).
-- Výdaje přebírají kódy účetních kategorií Velína (financialEventsConstants.CATEGORY_LABELS).
CREATE OR REPLACE FUNCTION public._fio_other_categories(p_incoming boolean)
RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE WHEN p_incoming THEN ARRAY[
      'vklad_jednatele', 'prodej_motocyklu', 'prodej_majetku', 'vratka_dodavatel', 'pojistne_plneni',
      'dotace', 'urok', 'vlastni_prevod', 'pujcka_uver', 'ostatni_prijem']
    ELSE ARRAY[
      'phm', 'pojištění', 'servis_opravy', 'nájem', 'energie', 'telekomunikace', 'marketing', 'kancelar',
      'mzdy', 'dane_odvody', 'zbozi', 'material', 'dlouhodoby_majetek', 'vratka_zakaznikovi',
      'bankovni_poplatek', 'splatka_uveru', 'vyplata_jednateli', 'vlastni_prevod', 'ostatni_naklady']
    END;
$$;
REVOKE ALL ON FUNCTION public._fio_other_categories(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public._fio_other_categories(boolean) TO authenticated, service_role;

-- Zařadit pohyb jako „jinou platbu“ / výdaj (i změna kategorie už zařazeného pohybu).
--   příchozí: jen nevyřešený nebo ignorovaný pohyb (no_match, amount_mismatch, needs_review, error, ignored)
--   odchozí:  jen stav 'outgoing'
--   kategorie „ostatní“ (ostatni_prijem / ostatni_naklady) vyžaduje poznámku
CREATE OR REPLACE FUNCTION public.admin_fio_set_other_payment(p_fio_id bigint, p_category text, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t fio_transactions%ROWTYPE; v_in boolean; v_cat text := NULLIF(btrim(COALESCE(p_category, '')), '');
  v_note text := NULLIF(left(btrim(COALESCE(p_note, '')), 500), '');
BEGIN
  IF NOT COALESCE(public.is_admin(), false) THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  SELECT * INTO t FROM fio_transactions WHERE fio_id = p_fio_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  v_in := t.amount > 0;
  IF (v_in AND t.status NOT IN ('no_match', 'amount_mismatch', 'needs_review', 'error', 'ignored'))
     OR (NOT v_in AND t.status <> 'outgoing') THEN
    RETURN jsonb_build_object('success', false, 'error', 'wrong_status', 'status', t.status);
  END IF;
  IF v_cat IS NULL OR NOT (v_cat = ANY (public._fio_other_categories(v_in))) THEN
    RETURN jsonb_build_object('success', false, 'error', 'bad_category');
  END IF;
  IF v_cat IN ('ostatni_prijem', 'ostatni_naklady') AND v_note IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'note_required');
  END IF;

  UPDATE fio_transactions SET
         status = CASE WHEN v_in THEN 'ignored' ELSE status END,
         other_prev_status = CASE WHEN t.other_category IS NOT NULL THEN t.other_prev_status ELSE t.status END,
         other_category = v_cat, other_note = v_note, other_set_by = auth.uid(), other_set_at = now(),
         resolved_by = auth.uid(), resolved_at = now(), claimed_until = NULL
   WHERE fio_id = p_fio_id;
  INSERT INTO admin_audit_log (admin_id, action, entity_type, old_data, new_data)
  VALUES (auth.uid(), 'fio_transaction_other_set', 'fio_transaction',
    jsonb_build_object('fio_id', p_fio_id, 'status', t.status, 'reason_code', t.reason_code,
                       'other_category', t.other_category, 'other_note', t.other_note),
    jsonb_build_object('fio_id', p_fio_id, 'amount', t.amount, 'vs', t.vs, 'other_category', v_cat, 'note', v_note));
  RETURN jsonb_build_object('success', true, 'status', CASE WHEN v_in THEN 'ignored' ELSE t.status END, 'other_category', v_cat);
END $$;
REVOKE ALL ON FUNCTION public.admin_fio_set_other_payment(bigint, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_fio_set_other_payment(bigint, text, text) TO authenticated, service_role;

-- Zrušit zařazení: příchozí pohyb se vrátí do stavu před zařazením (typicky „K vyřešení“),
-- odchozí zůstane odchozí bez kategorie. Nic se znovu automaticky nepáruje.
CREATE OR REPLACE FUNCTION public.admin_fio_clear_other_payment(p_fio_id bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t fio_transactions%ROWTYPE; v_status text;
BEGIN
  IF NOT COALESCE(public.is_admin(), false) THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  SELECT * INTO t FROM fio_transactions WHERE fio_id = p_fio_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  IF t.other_category IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_categorised'); END IF;
  IF t.status NOT IN ('ignored', 'outgoing') THEN
    RETURN jsonb_build_object('success', false, 'error', 'wrong_status', 'status', t.status);
  END IF;
  v_status := CASE
    WHEN t.amount <= 0 THEN 'outgoing'
    WHEN t.other_prev_status IN ('no_match', 'amount_mismatch', 'needs_review', 'error', 'ignored') THEN t.other_prev_status
    ELSE 'no_match' END;
  UPDATE fio_transactions SET status = v_status, other_category = NULL, other_note = NULL, other_prev_status = NULL,
         other_set_by = NULL, other_set_at = NULL, resolved_by = auth.uid(), resolved_at = now()
   WHERE fio_id = p_fio_id;
  INSERT INTO admin_audit_log (admin_id, action, entity_type, old_data, new_data)
  VALUES (auth.uid(), 'fio_transaction_other_cleared', 'fio_transaction',
    jsonb_build_object('fio_id', p_fio_id, 'status', t.status, 'other_category', t.other_category, 'other_note', t.other_note),
    jsonb_build_object('fio_id', p_fio_id, 'amount', t.amount, 'status', v_status));
  RETURN jsonb_build_object('success', true, 'status', v_status);
END $$;
REVOKE ALL ON FUNCTION public.admin_fio_clear_other_payment(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_fio_clear_other_payment(bigint) TO authenticated, service_role;

-- Pojistka: když pohyb opustí stav 'ignored' / 'outgoing' jinou cestou (ruční spárování,
-- „vrátit ke zpracování“), zařazení se smaže — spárovaná platba nesmí zůstat vedená jako „jiná“.
CREATE OR REPLACE FUNCTION public._fio_other_cleanup()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.other_category IS NOT NULL AND NEW.status NOT IN ('ignored', 'outgoing') THEN
    NEW.other_category := NULL; NEW.other_note := NULL; NEW.other_prev_status := NULL;
    NEW.other_set_by := NULL; NEW.other_set_at := NULL;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public._fio_other_cleanup() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_fio_other_cleanup ON public.fio_transactions;
CREATE TRIGGER trg_fio_other_cleanup BEFORE UPDATE OF status ON public.fio_transactions
  FOR EACH ROW EXECUTE FUNCTION public._fio_other_cleanup();
