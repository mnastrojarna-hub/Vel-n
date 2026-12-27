-- 20270101a_mkt_meta_ads.sql
-- Marketing — Facebook a Instagram ve správci kampaní (zadání majitele 2026-12-28: „rozpočet na Facebook
-- bude 150 000 měsíčně a nastav 2x týdně na Facebook to samé, co bude na Google … přidávat peníze tam,
-- kde přinesly výsledek, ubírat tam, kde ne“) a měření po bannerech.
--   1) nové kampaně (mkt_ad_builds) jdou zakládat i na Facebooku (platform „meta_ads“), vždy pozastavené
--   2) Facebook má vlastní měsíční strop útraty 150 000 Kč (ads.meta_ads.monthly_cap_czk); celkový měsíční
--      strop se o stejnou částku jednou zvedne, aby rozpočet Facebooku neubíral Googlu
--   3) k návštěvě a k rezervaci se ukládá i označení reklamy z odkazu (utm_content = název banneru)
--      a útrata se ukládá i po jednotlivých reklamách → přehled „rezervace a útrata po bannerech“
-- Pravidelné vyhodnocení (úloha ads_run, plánovač mkt_tick) se nemění: Facebook do něj vstoupí, jakmile
-- majitel ve Velínu zapne ads.meta_ads.enabled. Po nasazení je vše vypnuté. Idempotentní.

-- ── 1) Nové kampaně i na Facebooku ───────────────────────────────────────────────────────────────────
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT conname FROM pg_constraint
            WHERE conrelid = 'public.mkt_ad_builds'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) ILIKE '%platform%' LOOP
    EXECUTE format('ALTER TABLE public.mkt_ad_builds DROP CONSTRAINT %I', r.conname);
  END LOOP;
END $$;
ALTER TABLE public.mkt_ad_builds ADD CONSTRAINT mkt_ad_builds_platform_check CHECK (platform IN ('google_ads', 'meta_ads'));

-- Je zapnutý zápis do dané platformy? (zápis celkově + režim jiný než „shadow“ + platforma zapnutá)
CREATE OR REPLACE FUNCTION public._mkt_ads_write_on(p_platform text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p_platform IN ('google_ads', 'meta_ads')
     AND COALESCE((value ->> 'write_enabled')::boolean, false)
     AND COALESCE(value ->> 'mode', 'shadow') <> 'shadow'
     AND COALESCE((value -> p_platform ->> 'enabled')::boolean, false)
    FROM mkt_settings WHERE key = 'ads';
$$;
REVOKE ALL ON FUNCTION public._mkt_ads_write_on(text) FROM PUBLIC, anon, authenticated;

-- Nahrání návrhů ze souboru: platforma se bere z návrhu (chybí = Google Ads).
CREATE OR REPLACE FUNCTION public.mkt_ad_build_import(p_items jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE it jsonb; v_name text; v_platform text; v_status text; v_new integer := 0; v_upd integer := 0; v_skip integer := 0;
BEGIN
  IF NOT COALESCE(public.mkt_is_manager(), false) THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  IF NOT COALESCE(public.is_superadmin(), false) THEN RETURN jsonb_build_object('success', false, 'error', 'superadmin_only'); END IF;
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 20
     OR length(p_items::text) > 400000 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_input');
  END IF;
  FOR it IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    IF jsonb_typeof(it) <> 'object' OR length(btrim(COALESCE(it ->> 'name', ''))) NOT BETWEEN 3 AND 120
       OR COALESCE(NULLIF(btrim(it ->> 'platform'), ''), 'google_ads') NOT IN ('google_ads', 'meta_ads') THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_item');
    END IF;
  END LOOP;
  FOR it IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_name := btrim(it ->> 'name');
    v_platform := COALESCE(NULLIF(btrim(it ->> 'platform'), ''), 'google_ads');
    SELECT status INTO v_status FROM mkt_ad_builds WHERE lower(btrim(name)) = lower(v_name) AND status <> 'rejected' FOR UPDATE;
    IF NOT FOUND THEN
      INSERT INTO mkt_ad_builds (platform, name, spec, created_by) VALUES (v_platform, v_name, it, auth.uid());
      v_new := v_new + 1;
    ELSIF v_status IN ('draft', 'failed') THEN
      UPDATE mkt_ad_builds SET platform = v_platform, name = v_name, spec = it, status = 'draft', result = NULL, updated_at = now()
       WHERE lower(btrim(name)) = lower(v_name) AND status IN ('draft', 'failed');
      v_upd := v_upd + 1;
    ELSE
      v_skip := v_skip + 1;
    END IF;
  END LOOP;
  INSERT INTO admin_audit_log (admin_id, action, entity_type, new_data)
  VALUES (auth.uid(), 'mkt_ad_build_import', 'mkt_ad_builds', jsonb_build_object('added', v_new, 'updated', v_upd, 'skipped', v_skip));
  RETURN jsonb_build_object('success', true, 'added', v_new, 'updated', v_upd, 'skipped', v_skip);
END $$;

-- Rozhodnutí: „approve“ = založit v reklamním systému návrhu (pozastavenou), „reject“ = zahodit návrh.
CREATE OR REPLACE FUNCTION public.mkt_ad_build_decide(p_id uuid, p_verdict text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b mkt_ad_builds%ROWTYPE;
BEGIN
  IF NOT COALESCE(public.mkt_is_manager(), false) THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  IF NOT COALESCE(public.is_superadmin(), false) THEN RETURN jsonb_build_object('success', false, 'error', 'superadmin_only'); END IF;
  IF p_verdict NOT IN ('approve', 'reject') THEN RETURN jsonb_build_object('success', false, 'error', 'invalid_input'); END IF;
  SELECT * INTO b FROM mkt_ad_builds WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  IF b.status NOT IN ('draft', 'failed') THEN RETURN jsonb_build_object('success', false, 'error', 'wrong_state', 'status', b.status); END IF;
  IF p_verdict = 'reject' THEN
    UPDATE mkt_ad_builds SET status = 'rejected', decided_by = auth.uid(), decided_at = now(), updated_at = now() WHERE id = p_id;
    RETURN jsonb_build_object('success', true, 'queued', false);
  END IF;
  IF NOT COALESCE(public._mkt_ads_write_on(b.platform), false) THEN RETURN jsonb_build_object('success', false, 'error', 'write_disabled'); END IF;
  UPDATE mkt_ad_builds SET status = 'approved', result = NULL, decided_by = auth.uid(), decided_at = now(), updated_at = now() WHERE id = p_id;
  INSERT INTO mkt_jobs (kind, payload, created_by, max_attempts)
  VALUES ('ads_apply', jsonb_build_object('build_id', p_id), auth.uid(), 1);
  INSERT INTO admin_audit_log (admin_id, action, entity_type, new_data)
  VALUES (auth.uid(), 'mkt_ad_build_approved', 'mkt_ad_builds', jsonb_build_object('id', p_id, 'name', b.name, 'platform', b.platform));
  RETURN jsonb_build_object('success', true, 'queued', true);
END $$;

-- Spuštění založené kampaně: běžný návrh „Zapnout kampaň“ (před zápisem ho znovu zkontrolují stropy útraty).
CREATE OR REPLACE FUNCTION public.mkt_ad_build_launch(p_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b mkt_ad_builds%ROWTYPE; v_pid uuid; v_acc uuid;
BEGIN
  IF NOT COALESCE(public.mkt_is_manager(), false) THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  IF NOT COALESCE(public.is_superadmin(), false) THEN RETURN jsonb_build_object('success', false, 'error', 'superadmin_only'); END IF;
  SELECT * INTO b FROM mkt_ad_builds WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  IF b.status <> 'built' OR b.campaign_id IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'wrong_state', 'status', b.status); END IF;
  IF NOT COALESCE(public._mkt_ads_write_on(b.platform), false) THEN RETURN jsonb_build_object('success', false, 'error', 'write_disabled'); END IF;
  IF EXISTS (SELECT 1 FROM mkt_ad_proposals WHERE platform = b.platform AND action = 'enable_campaign'
              AND status IN ('approved', 'applying') AND target ->> 'campaign_id' = b.campaign_id) THEN
    RETURN jsonb_build_object('success', true, 'already', true);
  END IF;
  -- Facebook může mít víc reklamních účtů: bere se ten, do kterého byla kampaň založena
  SELECT id INTO v_acc FROM mkt_ad_accounts
   WHERE platform = b.platform AND active AND (b.platform <> 'meta_ads' OR external_id = b.result ->> 'account')
   ORDER BY created_at LIMIT 1;
  IF b.platform = 'meta_ads' AND v_acc IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'account_missing'); END IF;
  INSERT INTO mkt_ad_proposals (account_id, platform, action, target, change, reason, tier, status, decided_by, decided_at)
  VALUES (v_acc, b.platform, 'enable_campaign',
          jsonb_build_object('campaign_id', b.campaign_id, 'campaign_name', b.name), jsonb_build_object('from', 'paused', 'to', 'enabled'),
          'Spuštění nové kampaně majitelem (Kampaně → Nové kampaně).', 3, 'approved', auth.uid(), now())
  RETURNING id INTO v_pid;
  INSERT INTO mkt_jobs (kind, payload, created_by) VALUES ('ads_apply', jsonb_build_object('proposal_id', v_pid), auth.uid());
  INSERT INTO admin_audit_log (admin_id, action, entity_type, new_data)
  VALUES (auth.uid(), 'mkt_ad_build_launch', 'mkt_ad_builds', jsonb_build_object('id', p_id, 'name', b.name, 'proposal_id', v_pid));
  RETURN jsonb_build_object('success', true, 'proposal_id', v_pid);
END $$;

REVOKE ALL ON FUNCTION public.mkt_ad_build_import(jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_ad_build_decide(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_ad_build_launch(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_ad_build_import(jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.mkt_ad_build_decide(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.mkt_ad_build_launch(uuid) TO authenticated, service_role;

-- ── 2) Měsíční strop Facebooku 150 000 Kč; celkový strop se o tuto částku zvedne (jen jednou) ────────
-- Poznávací znamení „už provedeno“ = ads.meta_ads.monthly_cap_czk existuje. Celkový strop 0 = bez stropu → nemění se.
UPDATE public.mkt_settings
   SET value = jsonb_set(
         jsonb_set(value, '{meta_ads}', COALESCE(value -> 'meta_ads', '{}'::jsonb) || '{"monthly_cap_czk": 150000}'::jsonb),
         '{monthly_cap_czk}',
         CASE WHEN (value ->> 'monthly_cap_czk') ~ '^[0-9]+(\.[0-9]+)?$'
              THEN CASE WHEN (value ->> 'monthly_cap_czk')::numeric > 0
                        THEN to_jsonb((value ->> 'monthly_cap_czk')::numeric + 150000) ELSE value -> 'monthly_cap_czk' END
              ELSE COALESCE(value -> 'monthly_cap_czk', to_jsonb(0)) END),
       updated_at = now()
 WHERE key = 'ads' AND (value -> 'meta_ads' ->> 'monthly_cap_czk') IS NULL;

-- ── 3) Měření po bannerech ───────────────────────────────────────────────────────────────────────────
ALTER TABLE public.visitor_log ADD COLUMN IF NOT EXISTS utm_content text;
ALTER TABLE public.mkt_booking_sources ADD COLUMN IF NOT EXISTS utm_content text;

-- Útrata i po jednotlivých reklamách (level „ad“: external_id = číslo reklamy, parent_id = číslo kampaně, name = název reklamy).
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT conname FROM pg_constraint
            WHERE conrelid = 'public.mkt_ad_snapshots'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) ILIKE '%level%' LOOP
    EXECUTE format('ALTER TABLE public.mkt_ad_snapshots DROP CONSTRAINT %I', r.conname);
  END LOOP;
END $$;
ALTER TABLE public.mkt_ad_snapshots ADD CONSTRAINT mkt_ad_snapshots_level_check CHECK (level IN ('campaign', 'search_term', 'ad'));

-- Zdroj návštěvy k rezervaci — nově i označení reklamy (jinak beze změny).
CREATE OR REPLACE FUNCTION public.mkt_attach_visit(p_booking_id uuid, p_host text, p_visitor_hash text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_created timestamptz; v visitor_log%ROWTYPE;
BEGIN
  IF p_booking_id IS NULL OR p_host IS NULL OR length(p_host) > 100
     OR p_visitor_hash IS NULL OR p_visitor_hash !~ '^[0-9a-f]{64}$' THEN
    RETURN;
  END IF;
  SELECT created_at INTO v_created FROM bookings WHERE id = p_booking_id AND created_at > now() - interval '7 days';
  IF NOT FOUND OR EXISTS (SELECT 1 FROM mkt_booking_sources WHERE booking_id = p_booking_id) THEN RETURN; END IF;
  SELECT * INTO v FROM visitor_log
   WHERE host = p_host AND ts > v_created - interval '24 hours' AND ts <= v_created + interval '15 minutes'
     AND visitor_hash = p_visitor_hash AND (utm_source IS NOT NULL OR utm_campaign IS NOT NULL)
   ORDER BY ts DESC LIMIT 1;
  IF NOT FOUND THEN
    SELECT * INTO v FROM visitor_log
     WHERE host = p_host AND ts > v_created - interval '24 hours' AND ts <= v_created + interval '15 minutes'
       AND visitor_hash = p_visitor_hash
     ORDER BY ts ASC LIMIT 1;
  END IF;
  IF NOT FOUND THEN RETURN; END IF;
  INSERT INTO mkt_booking_sources (booking_id, channel, utm_source, utm_medium, utm_campaign, utm_content, referrer_type, referrer_domain, visit_at)
  VALUES (p_booking_id, 'web', left(v.utm_source, 120), left(v.utm_medium, 120), left(v.utm_campaign, 120), left(v.utm_content, 120),
          left(v.referrer_type, 40), left(v.referrer_domain, 200), v.ts)
  ON CONFLICT (booking_id) DO NOTHING;
END $$;
REVOKE ALL ON FUNCTION public.mkt_attach_visit(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mkt_attach_visit(uuid, text, text) TO anon, authenticated, service_role;

-- Přehled pro Velín: rezervace a útrata po bannerech (reklamách) v období. Páruje se číslem kampaně a názvem reklamy.
CREATE OR REPLACE FUNCTION public.mkt_sources_ads(p_from date, p_to date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public SET statement_timeout = '30s' AS $$
BEGIN
  IF NOT COALESCE(public.mkt_is_manager(), false) THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  IF p_from IS NULL OR p_to IS NULL OR p_to < p_from OR p_to - p_from > 800 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_input');
  END IF;
  RETURN jsonb_build_object('success', true, 'rows', COALESCE((
    SELECT jsonb_agg(to_jsonb(x) ORDER BY x.revenue DESC, x.spend DESC NULLS LAST, x.ad) FROM (
      WITH own AS (
        SELECT COALESCE(NULLIF(s.utm_campaign, ''), '') AS campaign, s.utm_content AS ad, count(*)::integer AS bookings,
               count(*) FILTER (WHERE b.payment_status::text IN ('paid', 'partial_refund'))::integer AS paid,
               COALESCE(sum(b.total_price) FILTER (WHERE b.payment_status::text IN ('paid', 'partial_refund')), 0) AS revenue
          FROM bookings b JOIN mkt_booking_sources s ON s.booking_id = b.id
         WHERE COALESCE(b.is_test, false) = false AND NULLIF(s.utm_content, '') IS NOT NULL
           AND b.created_at >= (p_from::timestamp AT TIME ZONE 'Europe/Prague')
           AND b.created_at <  ((p_to + 1)::timestamp AT TIME ZONE 'Europe/Prague')
         GROUP BY 1, 2),
      spent AS (
        SELECT COALESCE(a.parent_id, '') AS campaign, a.name AS ad, sum(a.cost_czk) AS spend, sum(a.clicks)::bigint AS clicks
          FROM mkt_ad_snapshots a
         WHERE a.level = 'ad' AND a.day BETWEEN p_from AND p_to AND a.name <> ''
         GROUP BY 1, 2)
      SELECT COALESCE(o.campaign, sp.campaign) AS campaign,
             (SELECT a.name FROM mkt_ad_snapshots a WHERE a.level = 'campaign' AND a.external_id = COALESCE(o.campaign, sp.campaign)
               ORDER BY a.day DESC LIMIT 1) AS campaign_name,
             COALESCE(o.ad, sp.ad) AS ad, COALESCE(o.bookings, 0) AS bookings, COALESCE(o.paid, 0) AS paid,
             COALESCE(o.revenue, 0) AS revenue, sp.spend, sp.clicks
        FROM own o FULL JOIN spent sp ON sp.campaign = o.campaign AND sp.ad = o.ad
    ) x), '[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.mkt_sources_ads(date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_sources_ads(date, date) TO authenticated, service_role;
