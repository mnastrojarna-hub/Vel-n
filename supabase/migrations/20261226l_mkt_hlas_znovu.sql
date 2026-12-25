-- Marketing: první hledání hlasu skončilo na chybějícím právu klíče ElevenLabs. Pracovník teď umí vybrat
-- i z připraveného seznamu, proto se poslední nezdařená úloha vrátí do fronty (jen dokud Baba nemá hlas).
UPDATE public.mkt_jobs SET status = 'queued', attempts = 0, error = NULL, locked_at = NULL, locked_by = NULL, run_after = now()
 WHERE id = (SELECT id FROM public.mkt_jobs WHERE kind = 'voice' AND status = 'failed' ORDER BY created_at DESC LIMIT 1)
   AND EXISTS (SELECT 1 FROM public.mkt_assets WHERE key = 'baba' AND voice_id = '')
   AND NOT EXISTS (SELECT 1 FROM public.mkt_jobs WHERE kind = 'voice' AND status IN ('queued', 'running'));
