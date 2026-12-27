-- 20261231a_customer_heard_from.sql
-- „Odkud o nás víte?“ (zadání majitele 2026-12-27): nový zákazník po zaplacení první rezervace jedním klepnutím
-- řekne, odkud MotoGo24 zná (web: stránka potvrzení, appka: obrazovka po platbě). Zachytí i lidi, kteří reklamu
-- viděli jinde a přišli jinudy — to měření kliků nevidí. Ptáme se JEN nových: kdo už odpověděl nebo má starší
-- zaplacenou rezervaci, toho se neptáme. Jedna odpověď na zákazníka; čte ji jen obsluha s přístupem do Marketingu.
-- Idempotentní.

CREATE TABLE IF NOT EXISTS public.customer_heard_from (
  user_id    uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  booking_id uuid REFERENCES public.bookings(id) ON DELETE SET NULL,
  source     text NOT NULL CHECK (source ~ '^[a-z0-9_]{2,40}$'),
  note       text CHECK (note IS NULL OR char_length(note) <= 120),
  channel    text NOT NULL DEFAULT 'web' CHECK (channel IN ('web', 'app')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_customer_heard_from_created ON public.customer_heard_from (created_at);

ALTER TABLE public.customer_heard_from ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS customer_heard_from_manager_select ON public.customer_heard_from;
CREATE POLICY customer_heard_from_manager_select ON public.customer_heard_from FOR SELECT USING (public.mkt_is_manager());
REVOKE ALL ON public.customer_heard_from FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.customer_heard_from FROM authenticated;
GRANT SELECT ON public.customer_heard_from TO authenticated;
GRANT ALL ON public.customer_heard_from TO service_role;

-- Nabízené odpovědi a jejich pořadí. Dá se změnit v app_settings.heard_from.options (pole kódů);
-- texty ke kódům mají web (lang/heard.php) a appka (překlady) — kód bez textu se nezobrazí.
CREATE OR REPLACE FUNCTION public._heard_from_options()
RETURNS text[] LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT COALESCE(
    (SELECT array_agg(x.code ORDER BY x.ord)
       FROM jsonb_array_elements_text(
              (SELECT CASE WHEN jsonb_typeof(value -> 'options') = 'array' THEN value -> 'options' END
                 FROM app_settings WHERE key = 'heard_from')) WITH ORDINALITY AS x(code, ord)
      WHERE x.code ~ '^[a-z0-9_]{2,40}$'),
    ARRAY['google', 'seznam', 'facebook', 'instagram', 'tiktok', 'youtube', 'ai', 'doporuceni', 'doslech',
          'nazivo', 'poukaz', 'kudyznudy', 'motoweb', 'jiny_web', 'radio', 'tisk', 'jinde']);
$$;
REVOKE ALL ON FUNCTION public._heard_from_options() FROM PUBLIC, anon, authenticated;

-- Komu se otázka ukáže: zaplacená, nezrušená rezervace mladší 30 dní, jejíž zákazník nemá starší zaplacenou
-- rezervaci. Vrací zákazníka, nebo NULL. Přihlášený smí jen ke své rezervaci (web bez přihlášení: číslo rezervace
-- z adresy stránky potvrzení — stejně jako get_web_booking_confirmation).
CREATE OR REPLACE FUNCTION public._heard_from_customer(p_booking_id uuid)
RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE b record;
BEGIN
  IF p_booking_id IS NULL THEN RETURN NULL; END IF;
  SELECT id, user_id, created_at, status::text AS status, payment_status::text AS pay INTO b
    FROM bookings WHERE id = p_booking_id;
  IF NOT FOUND OR b.user_id IS NULL OR b.created_at < now() - interval '30 days'
     OR b.pay NOT IN ('paid', 'partial_refund') OR b.status = 'cancelled'
     OR (auth.uid() IS NOT NULL AND auth.uid() <> b.user_id) THEN
    RETURN NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM bookings o
              WHERE o.user_id = b.user_id AND o.id <> b.id AND o.created_at < b.created_at
                AND o.payment_status::text IN ('paid', 'partial_refund', 'refunded')) THEN
    RETURN NULL;
  END IF;
  RETURN b.user_id;
END $$;
REVOKE ALL ON FUNCTION public._heard_from_customer(uuid) FROM PUBLIC, anon, authenticated;

-- Má se otázka ukázat? Vrací { ask, options[] }.
CREATE OR REPLACE FUNCTION public.heard_from_ask(p_booking_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_user uuid := public._heard_from_customer(p_booking_id);
BEGIN
  IF v_user IS NULL OR EXISTS (SELECT 1 FROM customer_heard_from WHERE user_id = v_user) THEN
    RETURN jsonb_build_object('ask', false);
  END IF;
  RETURN jsonb_build_object('ask', true, 'options', to_jsonb(public._heard_from_options()));
END $$;
REVOKE ALL ON FUNCTION public.heard_from_ask(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.heard_from_ask(uuid) TO anon, authenticated, service_role;

-- Uloží odpověď. Platí první; opravit ji jde jen ze stejné rezervace do 24 hodin (přehmátnutí).
-- Vlastní text (do 120 znaků) se ukládá jen u odpovědi „jinde“.
CREATE OR REPLACE FUNCTION public.heard_from_answer(p_booking_id uuid, p_source text, p_note text DEFAULT NULL,
                                                    p_channel text DEFAULT 'web')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_user uuid := public._heard_from_customer(p_booking_id);
        v_note text := NULLIF(btrim(left(regexp_replace(COALESCE(p_note, ''), '[[:cntrl:]]', ' ', 'g'), 120)), '');
BEGIN
  IF v_user IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_allowed'); END IF;
  IF p_source IS NULL OR NOT (p_source = ANY (public._heard_from_options())) THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_source');
  END IF;
  INSERT INTO customer_heard_from (user_id, booking_id, source, note, channel)
  VALUES (v_user, p_booking_id, p_source, CASE WHEN p_source = 'jinde' THEN v_note END,
          CASE WHEN p_channel = 'app' THEN 'app' ELSE 'web' END)
  ON CONFLICT (user_id) DO UPDATE SET source = EXCLUDED.source, note = EXCLUDED.note
   WHERE customer_heard_from.booking_id = EXCLUDED.booking_id
     AND customer_heard_from.created_at > now() - interval '24 hours';
  RETURN jsonb_build_object('success', true);
END $$;
REVOKE ALL ON FUNCTION public.heard_from_answer(uuid, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.heard_from_answer(uuid, text, text, text) TO anon, authenticated, service_role;

-- Přehled pro Velín (Marketing → Měření): odpovědi v období, kolik těch zákazníků platí a kolik utratili.
CREATE OR REPLACE FUNCTION public.heard_from_summary(p_from date, p_to date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public SET statement_timeout = '30s' AS $$
DECLARE v_from timestamptz; v_to timestamptz;
BEGIN
  IF NOT COALESCE(public.mkt_is_manager(), false) THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  IF p_from IS NULL OR p_to IS NULL OR p_to < p_from OR p_to - p_from > 800 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_input');
  END IF;
  v_from := p_from::timestamp AT TIME ZONE 'Europe/Prague';
  v_to := (p_to + 1)::timestamp AT TIME ZONE 'Europe/Prague';
  RETURN jsonb_build_object('success', true,
    'rows', COALESCE((
      SELECT jsonb_agg(to_jsonb(x) ORDER BY x.answers DESC, x.source) FROM (
        SELECT h.source, count(*)::integer AS answers,
               count(*) FILTER (WHERE p.cnt > 0)::integer AS paying,
               COALESCE(sum(p.cnt), 0)::integer AS bookings,
               COALESCE(sum(p.rev), 0) AS revenue
          FROM customer_heard_from h
          LEFT JOIN LATERAL (
            SELECT count(*) AS cnt, sum(b.total_price) AS rev FROM bookings b
             WHERE b.user_id = h.user_id AND COALESCE(b.is_test, false) = false
               AND b.payment_status::text IN ('paid', 'partial_refund')) p ON true
         WHERE h.created_at >= v_from AND h.created_at < v_to
         GROUP BY h.source) x), '[]'::jsonb),
    'notes', COALESCE((
      SELECT jsonb_agg(n.note ORDER BY n.created_at DESC) FROM (
        SELECT note, created_at FROM customer_heard_from
         WHERE source = 'jinde' AND note IS NOT NULL AND created_at >= v_from AND created_at < v_to
         ORDER BY created_at DESC LIMIT 50) n), '[]'::jsonb),
    'new_customers', (
      SELECT count(*)::integer FROM (
        SELECT b.user_id, min(b.created_at) AS first_at FROM bookings b
         WHERE b.user_id IS NOT NULL AND COALESCE(b.is_test, false) = false
           AND b.payment_status::text IN ('paid', 'partial_refund', 'refunded')
         GROUP BY b.user_id) f
       WHERE f.first_at >= v_from AND f.first_at < v_to));
END $$;
REVOKE ALL ON FUNCTION public.heard_from_summary(date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.heard_from_summary(date, date) TO authenticated, service_role;
