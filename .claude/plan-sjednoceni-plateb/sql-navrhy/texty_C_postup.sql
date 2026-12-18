-- =====================================================================
-- Texty C — web: platba předem (i QR / převod), pořadí e-mailů po rezervaci, Slevomat
-- =====================================================================
-- NÁVRH TEXTŮ (do supabase/migrations až po „ano“ majitele). Platí hned — nezávisí na lhůtě ani přepínačích.
-- Hlídané otiskem (md5) dnešního živého textu (stav 2026-12-18): upravený řádek se nezmění. Změněné řádky mají
-- smazané překlady → Velín → CMS → Texty webu → „Přeložit vše“ (bez přepsání existujících).
-- Fakta: FÁZE e-mailů = agent-knowledge/topic-emails.ts; kódy Slevomatu jen u rezervace motorky
-- (get_payment_capabilities → codes.gear / voucher_order .slevomat = false). Idempotentní.

UPDATE faq_items SET answer = 'Ne. Platí se vždy předem online – kartou (i přes Apple Pay nebo Google Pay), nebo QR kódem / bankovním převodem. U převodu rezervace počká na platbu ve lhůtě, kterou uvidíš u platby a v e-mailu; když platba do té doby nedorazí, rezervace se zruší a termín se uvolní. Hotovost ani platbu na místě nepřijímáme.',
       translations = '{}'::jsonb, updated_at = now()
 WHERE id = 'eb9da018-552b-4c67-a224-e7b116c0c55f' AND md5(answer) = 'b0e24ccc25fc8f7d5ba474eb6e4b4cf2';

UPDATE faq_items SET answer = 'Přes <span style="font-weight: bold;">rezervační formulář</span>. Jeho <span style="font-weight: bold;">vyplnění </span>je <span style="font-weight: bold;">snadné </span>a zabere 2 minuty. Vyplníš základní údaje, zkontroluješ shrnutí a cenu a zaplatíš online.&nbsp;<div>Rezervaci můžeš udělat také přímo <span style="font-weight: bold;">v naší nové aplikaci</span>, která je k dispozici ke stažení na Google Play (Android) i v App Store (iPhone).</div><div><span style="font-weight: bold;">Pokud neholduješ online rezervacím, ozvi se nám telefonicky a domluv si schůzku na konkrétní čas přímo v motopůjčovně, kde si prohlédneš jednotlivé stroje a rezervaci můžeme provést společně.&nbsp;</span></div><div><div><br></div><div>Po zaplacení ti e-mailem přijde doklad o přijaté platbě. Pak v rezervaci nahraješ doklady (OP nebo pas a řidičský průkaz) – jakmile jsou kompletní, přijde potvrzení rezervace s nájemní smlouvou, u samoobslužné pobočky ve Velkých Němčicích i přístupové kódy. Smlouva platí od převzetí motorky (na samoobslužné pobočce podpisem předávacího protokolu na displeji).</div></div>',
       translations = '{}'::jsonb, updated_at = now()
 WHERE id = '9d0038c0-0839-4485-a900-123c816b98af' AND md5(answer) = '99b28f08e01d88b8069e098ecace5eb9';

UPDATE faq_items SET answer = '<blockquote><p>Jednoduše — termín, motorku i vše ostatní si vybereš přímo na našem webu (klikneš na tlačítko REZERVOVAT). V rezervačním formuláři vyplníš všechny potřebné údaje a poukaz uplatníš v poli <span style="font-weight: bold;">Slevový kód/dárkový poukaz.&nbsp;</span>Stačí zadat jeho kód. Nebo ještě jednodušeji: uplatni ho v aplikaci MotoGo24. Poukaz ze Slevomatu platí na rezervaci kterékoliv motorky – na samostatnou výbavu, předplatné, e-shop ani nákup dárkového poukazu ho použít nejde.&nbsp;</p></blockquote>',
       translations = '{}'::jsonb, updated_at = now()
 WHERE id = '745b52dd-712d-4bb8-b1ca-65204ef49b90' AND md5(answer) = 'df6515d4789649362680b2969995b5a3';

UPDATE cms_variables SET value = to_jsonb('Po zaplacení ti přijde e-mail s dokladem o platbě. Pak v rezervaci nahraješ doklady (OP nebo pas a řidičský průkaz) – jakmile jsou kompletní, přijde potvrzení rezervace s nájemní smlouvou a instrukcemi k vyzvednutí. U samoobslužné pobočky ve Velkých Němčicích dostaneš po ověření dokladů i přístupové kódy – v aplikaci, e-mailem a SMS.'::text),
       translations = '{}'::jsonb, updated_at = now()
 WHERE key = 'web.jak_pujcit_postup.process.steps.8.text' AND jsonb_typeof(value) = 'string' AND md5(value #>> '{}') = 'dd0ede6b7d0728259f0680a9441366f1';
