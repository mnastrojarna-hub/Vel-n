-- 20261228a_mkt_ad_builds.sql
-- Marketing — zakládání nových kampaní Google Ads z návrhu (zadání majitele 2026-12-26: „4 kampaně postavíme“).
-- Návrh kampaně (název, rozpočet, oblast, slova, texty reklam) se do Velínu nahraje ze souboru, majitel ho
-- schválí a pracovník kampaň založí VŽDY POZASTAVENOU (marketing-worker/src/ads/build.js; úloha ads_apply
-- s payload.build_id). Spuštění je další, samostatný krok majitele: vznikne běžný návrh „Zapnout kampaň“,
-- který před zápisem projde stropy útraty jako každá jiná změna. Zakládat i spouštět smí jen superadmin
-- a jen když je zapnutý zápis do reklamních systémů (Marketing → Nastavení). Idempotentní.

CREATE TABLE IF NOT EXISTS public.mkt_ad_builds (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  platform    text NOT NULL DEFAULT 'google_ads' CHECK (platform IN ('google_ads')),
  name        text NOT NULL CHECK (length(btrim(name)) BETWEEN 3 AND 120),
  spec        jsonb NOT NULL CHECK (jsonb_typeof(spec) = 'object'),
  status      text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'building', 'built', 'failed', 'rejected')),
  campaign_id text,                  -- číslo založené kampaně v Google Ads
  result      jsonb,                 -- počty založených částí, nebo důvody, proč se založení nepovedlo
  created_by  uuid,
  decided_by  uuid,
  decided_at  timestamptz,
  built_at    timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS mkt_ad_builds_name_idx ON public.mkt_ad_builds (lower(btrim(name))) WHERE status <> 'rejected';

ALTER TABLE public.mkt_ad_builds ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS mkt_ad_builds_manager_select ON public.mkt_ad_builds;
CREATE POLICY mkt_ad_builds_manager_select ON public.mkt_ad_builds FOR SELECT USING (public.mkt_is_manager());
REVOKE ALL ON public.mkt_ad_builds FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.mkt_ad_builds FROM authenticated;
GRANT SELECT ON public.mkt_ad_builds TO authenticated;
GRANT ALL ON public.mkt_ad_builds TO service_role;

-- Je zapnutý zápis do Google Ads? (stejná podmínka jako u schvalování návrhů změn)
CREATE OR REPLACE FUNCTION public._mkt_ads_write_on()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((value ->> 'write_enabled')::boolean, false)
     AND COALESCE(value ->> 'mode', 'shadow') <> 'shadow'
     AND COALESCE((value -> 'google_ads' ->> 'enabled')::boolean, false)
    FROM mkt_settings WHERE key = 'ads';
$$;
REVOKE ALL ON FUNCTION public._mkt_ads_write_on() FROM PUBLIC, anon, authenticated;

-- Nahrání návrhů ze souboru: nový název = nový návrh, rozpracovaný nebo nepovedený se přepíše,
-- schválený / zakládaný / založený zůstává beze změny.
CREATE OR REPLACE FUNCTION public.mkt_ad_build_import(p_items jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE it jsonb; v_name text; v_status text; v_new integer := 0; v_upd integer := 0; v_skip integer := 0;
BEGIN
  IF NOT COALESCE(public.mkt_is_manager(), false) THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  IF NOT COALESCE(public.is_superadmin(), false) THEN RETURN jsonb_build_object('success', false, 'error', 'superadmin_only'); END IF;
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 20
     OR length(p_items::text) > 400000 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_input');
  END IF;
  FOR it IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    IF jsonb_typeof(it) <> 'object' OR length(btrim(COALESCE(it ->> 'name', ''))) NOT BETWEEN 3 AND 120 THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_item');
    END IF;
  END LOOP;
  FOR it IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_name := btrim(it ->> 'name');
    SELECT status INTO v_status FROM mkt_ad_builds WHERE lower(btrim(name)) = lower(v_name) AND status <> 'rejected' FOR UPDATE;
    IF NOT FOUND THEN
      INSERT INTO mkt_ad_builds (name, spec, created_by) VALUES (v_name, it, auth.uid());
      v_new := v_new + 1;
    ELSIF v_status IN ('draft', 'failed') THEN
      UPDATE mkt_ad_builds SET name = v_name, spec = it, status = 'draft', result = NULL, updated_at = now()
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

-- Rozhodnutí: „approve“ = založit v Google Ads (pozastavenou), „reject“ = zahodit návrh.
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
  IF NOT COALESCE(public._mkt_ads_write_on(), false) THEN RETURN jsonb_build_object('success', false, 'error', 'write_disabled'); END IF;
  UPDATE mkt_ad_builds SET status = 'approved', result = NULL, decided_by = auth.uid(), decided_at = now(), updated_at = now() WHERE id = p_id;
  INSERT INTO mkt_jobs (kind, payload, created_by, max_attempts)
  VALUES ('ads_apply', jsonb_build_object('build_id', p_id), auth.uid(), 1);
  INSERT INTO admin_audit_log (admin_id, action, entity_type, new_data)
  VALUES (auth.uid(), 'mkt_ad_build_approved', 'mkt_ad_builds', jsonb_build_object('id', p_id, 'name', b.name));
  RETURN jsonb_build_object('success', true, 'queued', true);
END $$;

-- Spuštění založené kampaně: běžný návrh „Zapnout kampaň“ (před zápisem ho znovu zkontrolují stropy útraty).
CREATE OR REPLACE FUNCTION public.mkt_ad_build_launch(p_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b mkt_ad_builds%ROWTYPE; v_pid uuid;
BEGIN
  IF NOT COALESCE(public.mkt_is_manager(), false) THEN RETURN jsonb_build_object('success', false, 'error', 'forbidden'); END IF;
  IF NOT COALESCE(public.is_superadmin(), false) THEN RETURN jsonb_build_object('success', false, 'error', 'superadmin_only'); END IF;
  SELECT * INTO b FROM mkt_ad_builds WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_found'); END IF;
  IF b.status <> 'built' OR b.campaign_id IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'wrong_state', 'status', b.status); END IF;
  IF NOT COALESCE(public._mkt_ads_write_on(), false) THEN RETURN jsonb_build_object('success', false, 'error', 'write_disabled'); END IF;
  IF EXISTS (SELECT 1 FROM mkt_ad_proposals WHERE platform = 'google_ads' AND action = 'enable_campaign'
              AND status IN ('approved', 'applying') AND target ->> 'campaign_id' = b.campaign_id) THEN
    RETURN jsonb_build_object('success', true, 'already', true);
  END IF;
  INSERT INTO mkt_ad_proposals (account_id, platform, action, target, change, reason, tier, status, decided_by, decided_at)
  VALUES ((SELECT id FROM mkt_ad_accounts WHERE platform = 'google_ads' AND active ORDER BY created_at LIMIT 1), 'google_ads', 'enable_campaign',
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
