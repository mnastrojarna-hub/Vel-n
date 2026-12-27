-- 20261229b_gdpr_mereni_bez_cookies.sql
-- Zásady ochrany osobních údajů (document_templates, type 'gdpr') — do oddílu 9 „Cookies a podobné
-- technologie“ dva odstavce (zadání majitele 2026-12-26 „doplň to do GDPR“): web počítá návštěvy a zdroj
-- rezervace i bez cookies (visitor_log → mkt_booking_sources) a appka na Androidu se souhlasem s marketingem
-- zjišťuje, z jaké kampaně byla nainstalována. Odstavce se vloží před nadpis oddílu 10; když ho v textu
-- nenajde právě jednou (text mezitím někdo upravil), nezmění nic a jen na to upozorní.
-- Po změně českého znění jsou cizojazyčné překlady zásad zastaralé (web ukáže českou verzi s upozorněním),
-- dokud se ve Velínu → Dokumenty nespustí překlad znovu. Idempotentní.
DO $$
DECLARE
  t      record;
  n      integer;
  k_mark constant text := 'bez použití cookies a bez ukládání';
  k_pat  constant text := '(<h2[^>]*>(?:\s|<[^>]+>)*10\.\s*Marketingová sdělení)';
  k_p    constant text := '<p style="margin-bottom: 6.0pt; text-align: justify; line-height: 125%"><span style="font-weight: normal; font-size: medium;">';
  k_add  constant text := k_p
    || 'Návštěvnost webových stránek a to, odkud návštěva a případná rezervace přišla (například z které reklamní kampaně), správce vyhodnocuje také bez použití cookies a bez ukládání čehokoli do Vašeho zařízení. Neukládá přitom Vaši IP adresu, ale jen její nevratný otisk a otisk návštěvy, který se každý den mění; spolu s nimi zaznamenává navštívenou stránku, typ zařízení a prohlížeče, zemi, odkazující web a označení kampaně z adresy odkazu. Zpracování probíhá na základě oprávněného zájmu správce na vyhodnocování účinnosti vlastní propagace, slouží výhradně jeho vnitřní statistice a provozovatelům reklamních systémů se z něj nic nepředává.'
    || '</span></p>' || k_p
    || 'V mobilní aplikaci pro Android správce se souhlasem uživatele s marketingem zjišťuje, z jaké kampaně byla aplikace nainstalována, a tento údaj připojí k rezervaci vytvořené v aplikaci. Souhlas lze kdykoli odvolat v nastavení souhlasů v aplikaci.'
    || '</span></p>';
BEGIN
  FOR t IN SELECT id, content_html FROM public.document_templates WHERE type = 'gdpr' LOOP
    IF strpos(coalesce(t.content_html, ''), k_mark) > 0 THEN
      RAISE NOTICE 'zásady: odstavce už v textu jsou – beze změny';
      CONTINUE;
    END IF;
    SELECT count(*) INTO n FROM regexp_matches(coalesce(t.content_html, ''), k_pat, 'g');
    IF n <> 1 THEN
      RAISE WARNING 'zásady: nadpis oddílu 10 nalezen %× (čeká se 1×) – text beze změny, odstavce doplňte ve Velínu → Dokumenty', n;
      CONTINUE;
    END IF;
    UPDATE public.document_templates d
       SET content_html = regexp_replace(d.content_html, k_pat, k_add || '\1'),
           version = coalesce(d.version, 1) + 1, updated_at = now()
     WHERE d.id = t.id;
    RAISE NOTICE 'zásady: odstavce doplněny do oddílu 9';
  END LOOP;
END $$;
