-- 20261231c_gdpr_meta_zaplacena_rezervace.sql
-- Zásady ochrany osobních údajů (document_templates, type 'gdpr') — do oddílu 9 „Cookies a podobné
-- technologie“ jeden odstavec (majitel 2026-12-27 „Ano“): po zaplacení rezervace návštěvníka, který přišel
-- z reklamy na Facebooku nebo Instagramu a souhlasil s marketingovými cookies, se společnosti Meta předá klik
-- na reklamu, částka, čas, číslo rezervace a typ prohlížeče (marketing-worker/src/ads/metaConversions.js,
-- edge mkt-admin akce meta_conv; hlášení je výchozí vypnuto a ve Velínu jde zapnout až s tímto odstavcem).
-- Odstavec se vloží před nadpis oddílu 10 (stejný vzor jako 20261229c); když ho v textu nenajde právě
-- jednou, nezmění nic a jen na to upozorní. Po změně českého znění jsou cizojazyčné překlady zásad zastaralé,
-- dokud se ve Velínu → Dokumenty nespustí překlad znovu. Idempotentní.
DO $$
DECLARE
  t      record;
  n      integer;
  k_mark constant text := 'z reklamy na Facebooku nebo Instagramu';
  k_pat  constant text := '((?:</h[1-6]>\s*)?<h[1-6][^>]*>(?:\s|<[^>]+>)*10\.\s*Marketingová sdělení)';
  k_p    constant text := '<p style="margin-bottom: 6.0pt; text-align: justify; line-height: 125%"><span style="font-weight: normal; font-size: medium;">';
  k_add  constant text := k_p
    || 'Pokud jste na web přišli z reklamy na Facebooku nebo Instagramu a udělili jste souhlas s marketingovými cookies, správce po zaplacení rezervace předá společnosti Meta Platforms Ireland Limited údaj o kliknutí na reklamu, částku a čas rezervace, číslo rezervace a typ Vašeho prohlížeče. Slouží to k vyhodnocení, která reklama rezervaci přinesla, a k jejímu lepšímu zacílení. Jméno, e-mail ani telefon se nepředávají. Souhlas lze kdykoli odvolat v nastavení cookies na webu.'
    || '</span></p>';
BEGIN
  FOR t IN SELECT id, content_html FROM public.document_templates WHERE type = 'gdpr' LOOP
    IF strpos(coalesce(t.content_html, ''), k_mark) > 0 THEN
      RAISE NOTICE 'zásady: odstavec už v textu je – beze změny';
      CONTINUE;
    END IF;
    SELECT count(*) INTO n FROM regexp_matches(coalesce(t.content_html, ''), k_pat, 'g');
    IF n <> 1 THEN
      RAISE WARNING 'zásady: nadpis oddílu 10 nalezen %× (čeká se 1×) – text beze změny, odstavec doplňte ve Velínu → Dokumenty', n;
      CONTINUE;
    END IF;
    UPDATE public.document_templates d
       SET content_html = regexp_replace(d.content_html, k_pat, k_add || '\1'),
           version = coalesce(d.version, 1) + 1, updated_at = now()
     WHERE d.id = t.id;
    RAISE NOTICE 'zásady: odstavec doplněn do oddílu 9';
  END LOOP;
END $$;
