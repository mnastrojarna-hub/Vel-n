-- BEZPEČNOST 3 (2026-12-25): razítka ověření dokladů (`*_verified_at`, `*_verified_until`)
-- si zákazník přímým zápisem nastaví jen tehdy, když SERVER krátce předtím sám
-- zaznamenal úspěšné přečtení dokladu (edge `scan-document` → `doc_scan_ok`).
-- Zapne se samo prvním záznamem z edge funkce (do té doby dnešní chování).
-- Server (service role, RPC, edge `save-verification-document`) a Velín beze změny.

CREATE TABLE IF NOT EXISTS public.doc_scan_ok (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    uuid NOT NULL,
  doc_type   text NOT NULL,
  scanned_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS doc_scan_ok_user_idx ON public.doc_scan_ok (user_id, scanned_at DESC);
ALTER TABLE public.doc_scan_ok ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.doc_scan_ok FROM anon, authenticated;

-- Má přihlášený zákazník čerstvý (60 min) serverem zaznamenaný sken daného druhu?
-- NULL = hlídání ještě neběží (edge funkce zatím nic nezaznamenala).
CREATE OR REPLACE FUNCTION public._doc_scan_recent(p_types text[]) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN NOT EXISTS (SELECT 1 FROM doc_scan_ok) THEN NULL
    ELSE EXISTS (SELECT 1 FROM doc_scan_ok s
                 WHERE s.user_id = auth.uid() AND s.doc_type = ANY (p_types)
                   AND s.scanned_at > now() - interval '60 minutes')
  END
$$;
REVOKE ALL ON FUNCTION public._doc_scan_recent(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public._doc_scan_recent(text[]) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public._guard_customer_doc_stamps() RETURNS trigger
  LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_id boolean; v_dl boolean;
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') OR COALESCE(public.is_admin(), false) THEN RETURN NEW; END IF;

  IF (NEW.id_verified_at IS NOT NULL AND NEW.id_verified_at IS DISTINCT FROM OLD.id_verified_at)
     OR (NEW.passport_verified_at IS NOT NULL AND NEW.passport_verified_at IS DISTINCT FROM OLD.passport_verified_at)
     OR (NEW.id_verified_until IS NOT NULL AND NEW.id_verified_until IS DISTINCT FROM OLD.id_verified_until)
     OR (NEW.passport_verified_until IS NOT NULL AND NEW.passport_verified_until IS DISTINCT FROM OLD.passport_verified_until) THEN
    v_id := public._doc_scan_recent(ARRAY['id', 'passport']);
    IF v_id IS NOT DISTINCT FROM false THEN
      NEW.id_verified_at          := OLD.id_verified_at;
      NEW.passport_verified_at    := OLD.passport_verified_at;
      NEW.id_verified_until       := OLD.id_verified_until;
      NEW.passport_verified_until := OLD.passport_verified_until;
    END IF;
  END IF;

  IF (NEW.license_verified_at IS NOT NULL AND NEW.license_verified_at IS DISTINCT FROM OLD.license_verified_at)
     OR (NEW.license_verified_until IS NOT NULL AND NEW.license_verified_until IS DISTINCT FROM OLD.license_verified_until) THEN
    v_dl := public._doc_scan_recent(ARRAY['dl']);
    IF v_dl IS NOT DISTINCT FROM false THEN
      NEW.license_verified_at    := OLD.license_verified_at;
      NEW.license_verified_until := OLD.license_verified_until;
    END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS _trg_guard_customer_profile_stamps ON public.profiles;
CREATE TRIGGER _trg_guard_customer_profile_stamps BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public._guard_customer_doc_stamps();

-- úklid starých záznamů (stačí hodiny; držíme 7 dní pro dohledání)
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'doc-scan-ok-cleanup';
    PERFORM cron.schedule('doc-scan-ok-cleanup', '23 3 * * *', $c$DELETE FROM public.doc_scan_ok WHERE scanned_at < now() - interval '7 days'$c$);
  END IF;
END $$;
