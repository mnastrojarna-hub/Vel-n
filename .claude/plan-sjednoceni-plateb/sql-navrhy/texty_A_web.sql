-- =====================================================================
-- Texty A — web: jednotná lhůta, kódy / poukazy a firma v e-shopu a u předplatného
-- =====================================================================
-- NÁVRH TEXTŮ (nepatří do supabase/migrations, dokud majitel neřekne „ano“; při přesunu dostane název
-- s datem spuštění, např. 2026MMDDx_payment_texts_web.sql). NEnasazovat dřív než nahráním nového webu + nastavením lhůty 180 min ve Velínu + zapnutím checkout_parity_web, jinak by
-- texty slibovaly něco, co ještě nejde.
-- Každá změna je hlídaná otiskem (md5) dnešního textu: když majitel text mezitím upravil ve Velínu, řádek se
-- nezmění (zkontrolovat ručně). Změněné řádky mají smazané překlady → po nasazení Velín → CMS → Texty webu →
-- „Přeložit vše“ (stačí BEZ přepsání existujících — přeloží jen tyto řádky). Do přeložení cizí weby ukazují češtinu.
-- Idempotentní (podruhé už otisk nesedí → nic).

UPDATE faq_items SET answer = 'Ano. Slevový kód můžeš při nákupu dárkového poukazu uplatnit na webu i v aplikaci – zadáš ho do pole Slevový kód / dárkový poukaz. Poukaz ze Slevomatu se na nákup poukazu použít nedá.',
       translations = '{}'::jsonb, updated_at = now()
 WHERE id = '7b48cb60-ff0a-4093-bb01-a8b876684ff1' AND md5(answer) = 'd42ae026fd4ef000711e3b54bc0bc807';

UPDATE faq_items SET answer = 'Ano. Dárkový poukaz můžeš uplatnit na rezervaci kterékoliv motorky i samostatné výbavy, na předplatné i na nákup v našem e-shopu. Zadáš ho do pole Slevový kód / dárkový poukaz. Poukaz se uplatní celý – když je jeho hodnota vyšší než cena nákupu, zbytek propadá (před potvrzením tě na to upozorníme). Dárkovým poukazem se nedá zaplatit nákup jiného dárkového poukazu.',
       translations = '{}'::jsonb, updated_at = now()
 WHERE id = '78d4791f-d161-41eb-b754-6a3c732f2ea6' AND md5(answer) = '1ffda95a476fd65aaf464d5d8148c99b';

UPDATE faq_items SET answer = '<p>Ano – na pronájem motorky, nákup dárkového poukazu, nákup v e-shopu i na předplatné. <span style="font-weight: bold;">Při objednávce stačí vyplnit firemní údaje: název firmy, sídlo společnosti, IČO&nbsp;a případně DIČ</span> a doklady ti pošleme e-mailem. Zaplatit je potřeba předem (kartou, QR kódem / převodem nebo kryptoměnou, pokud ji u platby nabízíme). Jsme <strong>neplátci DPH</strong>, takže jsou doklady vystavovány bez DPH.&nbsp;</p>',
       translations = '{}'::jsonb, updated_at = now()
 WHERE id = '1fdac446-fa79-4629-ac42-9521d080beb0' AND md5(answer) = 'd25b8c143abe18b44380ad35c61f44a7';

UPDATE faq_items SET answer = 'Obdarovaný si jednoduše udělá online rezervaci motorky v rezervačním formuláři na webu nebo v aplikaci MotoGo24.<span style="font-weight: bold;"> V&nbsp; poli Slevový kód</span>/<span style="font-weight: bold;">Dárkový poukaz zadá svůj jedinečný kód z voucheru, který dostal.&nbsp;</span><div>Poukaz lze použít také na rezervaci samostatné výbavy (bez zapůjčení motorky), na předplatné nebo na nákup v našem e-shopu. Na nákup jiného dárkového poukazu ho použít nejde.&nbsp;</div>',
       translations = '{}'::jsonb, updated_at = now()
 WHERE id = 'c4bdc76c-4037-488b-a46d-7e15c3697664' AND md5(answer) = '8103c08c3dabb45c80e09db161157619';

UPDATE cms_variables SET value = to_jsonb('<strong>Kauce:</strong>&nbsp;<em>nevyžadujeme</em>. Nájem zaplatíš předem online kartou (i přes Apple Pay nebo Google Pay), při rezervaci na webu také QR platbou nebo bankovním převodem. Platba musí dorazit ve lhůtě, kterou ti ukážeme u platby a v e-mailu (obvykle 3 hodiny od odeslání rezervace), jinak rezervaci zrušíme.'::text),
       translations = '{}'::jsonb, updated_at = now()
 WHERE key = 'web.jak_pujcit_dokumenty.payments.lead' AND jsonb_typeof(value) = 'string' AND md5(value #>> '{}') IN ('f90c84e335d63cc3586d5df8604e87d4');

UPDATE cms_variables SET value = to_jsonb('Platíte QR kódem / bankovním převodem. Platbu prosím odešlete do {deadline} od vytvoření rezervace — jakmile se připíše, rezervaci potvrdíme.'::text),
       translations = '{}'::jsonb, updated_at = now()
 WHERE key = 'web.layout.confirm.qrdocs.payInfo' AND jsonb_typeof(value) = 'string' AND md5(value #>> '{}') IN ('a55cc279dc176e617cacca56651505b0');

UPDATE cms_variables SET value = to_jsonb('Vyplň údaje k doručení a pokračuj k platbě.'::text),
       translations = '{}'::jsonb, updated_at = now()
 WHERE key = 'web.layout.checkout.intro' AND jsonb_typeof(value) = 'string' AND md5(value #>> '{}') IN ('7b965963c082eea369d2b4314122d6a6');

-- ---------------------------------------------------------------------
-- E-mailové šablony (email_templates): „4 hodiny“ napevno → proměnná lhůty, kterou edge plní vždy
-- (qr-payment: {{hold}} = „3 hodin“ v tvaru po předložce „do“; send-booking-email u nedokončené rezervace:
-- {{hold_span}} = „3 hodiny“). Znění šablon v živé DB se může lišit od migrací (Velín je upravuje),
-- proto náhrada jen známých obratů na místě; co se změnilo, vypíše NOTICE — zkontrolovat ve Velínu →
-- E-mailové šablony. Uložené překlady změněných šablon se smažou (send-email je přeloží znovu při odeslání).
-- POZOR na pořadí: nasadit SPOLU s nastavením lhůty 180 min (dřív je „4 hodiny“ pravda, edge ho doplní taky).
DO $tpl$
DECLARE r record; v_new text;
BEGIN
  FOR r IN SELECT slug, body_html FROM email_templates
            WHERE slug IN ('booking_qr_payment', 'booking_qr_payment_gear', 'booking_qr_payment_surcharge')
  LOOP
    v_new := regexp_replace(r.body_html, 'do 4 hodin\M', 'do {{hold}}', 'g');
    IF v_new IS DISTINCT FROM r.body_html THEN
      UPDATE email_templates SET body_html = v_new, body_translations = '{}'::jsonb WHERE slug = r.slug;
      RAISE NOTICE 'šablona % — lhůta nahrazena {{hold}}', r.slug;
    END IF;
  END LOOP;
  FOR r IN SELECT slug, body_html FROM email_templates
            WHERE slug IN ('booking_abandoned', 'booking_abandoned_full', 'web_booking_abandoned',
                           'web_booking_abandoned_full', 'gear_booking_abandoned')
  LOOP
    v_new := regexp_replace(r.body_html, '\m4 hodiny\M', '{{hold_span}}', 'g');
    IF v_new IS DISTINCT FROM r.body_html THEN
      UPDATE email_templates SET body_html = v_new, body_translations = '{}'::jsonb WHERE slug = r.slug;
      RAISE NOTICE 'šablona % — lhůta nahrazena {{hold_span}}', r.slug;
    END IF;
    IF v_new ~ '\m4 hodin' THEN RAISE NOTICE 'šablona % — zůstal jiný tvar „4 hodin…“, upravit ručně', r.slug; END IF;
  END LOOP;
END $tpl$;
