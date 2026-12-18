-- =====================================================================
-- 20261219b — Okno na zaplacení rezervace z appky + QR / převod pro rezervace z appky
-- =====================================================================
-- Schváleno majitelem 2026-12-18. Vyžaduje 20261219a. Po nasazení nečinné: okno si vyžádá jen NOVÁ appka (RPC booking_pay_window)
-- a jen když je kanál zapnutý (get_payment_capabilities → bank_transfer.enabled); stará appka RPC nevolá
-- → její rezervace se dál ruší po 30 min. set_booking_qr_payment(uuid) volaná dnešní edge funkcí qr-payment
-- se chová jako dosud (druhý parametr má výchozí false). Idempotentní.

-- 1) Do kdy server drží nezaplacenou rezervaci (zapisuje VÝHRADNĚ server)
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS pay_hold_until timestamptz;
COMMENT ON COLUMN public.bookings.pay_hold_until IS
  'Do kdy server drží nezaplacenou rezervaci (okno na zaplacení). Zapisuje jen server: booking_pay_window / set_booking_qr_payment. NULL = dnešní pravidla auto_cancel_expired_pending.';

-- Zákaznický JWT sloupec nezapíše (vlastní řádek rezervace zákazník přes PostgREST měnit smí)
CREATE OR REPLACE FUNCTION public._guard_pay_hold_until()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') OR COALESCE(public.is_admin(), false) THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN NEW.pay_hold_until := NULL;
  ELSE NEW.pay_hold_until := OLD.pay_hold_until; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_zzx_pay_hold_guard ON public.bookings;
CREATE TRIGGER trg_zzx_pay_hold_guard BEFORE INSERT OR UPDATE ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public._guard_pay_hold_until();

-- 2) Skutečný konec okna pro libovolnou nezaplacenou rezervaci (NULL = server ji sám neruší)
CREATE OR REPLACE FUNCTION public._booking_pay_expires_at(b public.bookings)
RETURNS timestamptz LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE
    WHEN b.status::text <> 'pending' OR b.payment_status::text <> 'unpaid' THEN NULL
    WHEN b.pay_hold_until IS NOT NULL AND b.pay_hold_until > COALESCE(b.restored_at, b.created_at) THEN b.pay_hold_until
    WHEN b.restored_at IS NOT NULL AND b.restored_by_source = 'app'
      THEN b.restored_at + make_interval(mins => public._pay_hold_minutes('booking_app'))
    WHEN b.restored_at IS NOT NULL THEN NULL
    WHEN b.booking_source = 'app' THEN b.created_at + make_interval(mins => public._pay_hold_minutes('booking_app'))
    WHEN b.booking_source = 'web'
      THEN GREATEST(b.created_at, COALESCE(b.qr_requested_at, b.created_at)) + make_interval(mins => public._pay_hold_minutes('booking'))
    ELSE NULL END
$$;

-- 3) Appka: vyžádat / přečíst okno na zaplacení. p_source 'app' | 'app_ios' = vyžádat (jen rezervace z appky,
--    čekající a nezaplacená, kanál zapnutý); bez p_source jen čtení (i pro web rezervace a AI agenty).
CREATE OR REPLACE FUNCTION public.booking_pay_window(p_booking_id uuid, p_source text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE b bookings%ROWTYPE; v_priv boolean; v_from timestamptz; v_to timestamptz; v_claimed boolean := false; v_min integer;
BEGIN
  v_priv := auth.role() IS NULL OR auth.role() = 'service_role' OR COALESCE(public.is_admin(), false);
  SELECT * INTO b FROM bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  IF NOT v_priv AND (auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM b.user_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;
  IF p_source IN ('app', 'app_ios') AND b.status::text = 'pending' AND b.payment_status::text = 'unpaid'
     AND (b.booking_source = 'app' OR b.restored_by_source = 'app')
     AND (b.restored_at IS NULL OR b.restored_by_source = 'app')
     AND COALESCE((public.get_payment_capabilities(p_source)->'bank_transfer'->>'enabled')::boolean, false) THEN
    v_min  := public._pay_hold_minutes('booking');
    v_from := COALESCE(b.restored_at, b.created_at);
    v_to   := v_from + make_interval(mins => v_min);
    IF b.pay_hold_until IS NULL OR b.pay_hold_until <= v_from THEN
      UPDATE bookings SET pay_hold_until = v_to WHERE id = b.id;
      b.pay_hold_until := v_to;
    END IF;
    v_claimed := true;
  END IF;
  v_to := public._booking_pay_expires_at(b);
  RETURN jsonb_build_object('success', true, 'booking_id', b.id, 'status', b.status, 'payment_status', b.payment_status,
    'pay_channel', b.pay_channel, 'window', b.pay_hold_until IS NOT NULL AND b.pay_hold_until > COALESCE(b.restored_at, b.created_at),
    'claimed', v_claimed, 'expires_at', v_to, 'expired', v_to IS NOT NULL AND v_to <= now(),
    'hold_minutes', CASE WHEN v_to IS NULL THEN NULL
                         ELSE round(extract(epoch FROM v_to - GREATEST(COALESCE(b.restored_at, b.created_at),
                                    COALESCE(b.qr_requested_at, b.created_at))) / 60)::integer END,
    'server_time', now());
END $$;

-- 4) QR / převod na řádku rezervace: nově i rezervace z appky (p_app = edge ověřila kanál a vlastníka).
--    Lhůta z nastavení (bez něj 4 h jako dosud), okno se zapisuje do pay_hold_until.
DROP FUNCTION IF EXISTS public.set_booking_qr_payment(uuid);
CREATE OR REPLACE FUNCTION public.set_booking_qr_payment(p_booking_id uuid, p_app boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_b  bookings%ROWTYPE;
  v_vs text;
  v_at timestamptz;
  v_min integer := public._pay_hold_minutes('booking');
  v_to timestamptz;
BEGIN
  SELECT * INTO v_b FROM bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found');
  END IF;
  IF COALESCE(v_b.booking_source, '') <> 'web'
     AND NOT (COALESCE(p_app, false) AND v_b.booking_source = 'app' AND public._pay_hold_unified()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_web_booking');
  END IF;
  IF v_b.payment_status = 'paid' THEN
    RETURN jsonb_build_object('success', false, 'error', 'already_paid');
  END IF;
  IF v_b.booking_source = 'app' AND v_b.status::text <> 'pending' THEN
    RETURN jsonb_build_object('success', false, 'error', 'wrong_status', 'status', v_b.status);
  END IF;

  v_at := COALESCE(v_b.qr_requested_at, now());            -- QR: lhůta od PRVNÍ volby QR
  IF v_b.restored_at IS NOT NULL AND v_at < v_b.restored_at THEN v_at := now(); END IF;  -- po obnovení nové okno
  v_to := v_at + make_interval(mins => v_min);

  IF v_b.payment_vs IS NULL THEN                 -- VS přidělit jen jednou
    v_vs := nextval('booking_vs_seq')::text;
    UPDATE bookings
       SET payment_vs             = v_vs,
           pay_channel            = 'qr',
           payment_method         = 'bank_transfer',
           qr_requested_at        = v_at,
           pay_hold_until         = v_to,
           abandoned_email_sent_at = COALESCE(abandoned_email_sent_at, now()), -- potlač abandoned mail
           updated_at             = now()
     WHERE id = p_booking_id;
  ELSE
    v_vs := v_b.payment_vs;
    UPDATE bookings
       SET pay_channel            = 'qr',
           qr_requested_at        = v_at,
           pay_hold_until         = v_to,
           abandoned_email_sent_at = COALESCE(abandoned_email_sent_at, now())
     WHERE id = p_booking_id;
  END IF;

  RETURN jsonb_build_object(
    'success',   true,
    'booking_id', p_booking_id,
    'vs',        v_vs,
    'amount',    v_b.total_price,
    'due_hours', ceil(v_min / 60.0)::integer,
    'hold_minutes', v_min,
    'expires_at', v_to
  );
END $$;

REVOKE ALL ON FUNCTION public._guard_pay_hold_until() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._booking_pay_expires_at(public.bookings) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.booking_pay_window(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_booking_qr_payment(uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._booking_pay_expires_at(public.bookings) TO service_role;
GRANT EXECUTE ON FUNCTION public.booking_pay_window(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_booking_qr_payment(uuid, boolean) TO service_role;
