-- =====================================================================
-- Texty B — appka: QR / převod a krypto i v aplikaci
-- =====================================================================
-- NÁVRH TEXTŮ (nepatří do supabase/migrations, dokud majitel neřekne „ano“; při přesunu dostane název
-- s datem spuštění, např. 2026MMDDx_payment_texts_app.sql). NEnasazovat dřív než zapnutím bank_payments_app + bank_payments_app_ios (appka 5.0.6 v obou obchodech a povinná verze), jinak by
-- texty slibovaly něco, co ještě nejde.
-- Každá změna je hlídaná otiskem (md5) dnešního textu: když majitel text mezitím upravil ve Velínu, řádek se
-- nezmění (zkontrolovat ručně). Změněné řádky mají smazané překlady → po nasazení Velín → CMS → Texty webu →
-- „Přeložit vše“ (stačí BEZ přepsání existujících — přeloží jen tyto řádky). Do přeložení cizí weby ukazují češtinu.
-- Idempotentní (podruhé už otisk nesedí → nic).
-- Navazuje na texty A (lhůta v payments.lead přijme dnešní text i text po A).

UPDATE faq_items SET answer = 'Online platební kartou, přes Apple Pay nebo Google Pay – přímo v rezervačním formuláři na webu nebo v naší aplikaci (v aplikaci na iPhonu i přes Apple Pay, na Androidu i přes Google Pay). Na webu i v aplikaci můžeš zaplatit také QR kódem / bankovním převodem na náš účet – platba musí dorazit ve lhůtě, kterou ti ukážeme u platby (obvykle 3 hodiny), jinak rezervaci zrušíme. Pokud u platby nabízíme kryptoměnu, můžeš zaplatit i tak. <span style="font-weight: bold;">Platba v hotovosti není možná.</span>',
       translations = '{}'::jsonb, updated_at = now()
 WHERE id = 'c54ab426-5f9e-499a-b4fd-6d0905ee42ef' AND md5(answer) = 'c95f3a6d87989001d589d6e8a2d3af16';

UPDATE cms_variables SET value = to_jsonb('<strong>Kauce:</strong>&nbsp;<em>nevyžadujeme</em>. Nájem zaplatíš předem online kartou (i přes Apple Pay nebo Google Pay), na webu i v aplikaci také QR platbou nebo bankovním převodem. Platba musí dorazit ve lhůtě, kterou ti ukážeme u platby a v e-mailu (obvykle 3 hodiny od odeslání rezervace), jinak rezervaci zrušíme.'::text),
       translations = '{}'::jsonb, updated_at = now()
 WHERE key = 'web.jak_pujcit_dokumenty.payments.lead' AND jsonb_typeof(value) = 'string' AND md5(value #>> '{}') IN ('f90c84e335d63cc3586d5df8604e87d4', 'cf54690235d1dcea72fef84007afdbd7');

UPDATE cms_variables SET value = to_jsonb('Zkontroluj shrnutí objednávky, odsouhlas podmínky a zaplať online kartou (i přes Apple Pay nebo Google Pay), na webu i v aplikaci také QR platbou nebo bankovním převodem.'::text),
       translations = '{}'::jsonb, updated_at = now()
 WHERE key = 'web.jak_pujcit_postup.process.steps.7.text' AND jsonb_typeof(value) = 'string' AND md5(value #>> '{}') IN ('c5d82dd80c27dcecc9dd17dd03e7f9e0');
