-- FAQ: 10 kategorií podle zadání majitele 2026-12-28 (názvy + rozřazení stávajících otázek).
-- Otázky se jen přesouvají mezi kategoriemi (texty beze změny); další přesuny dělá obsluha ve Velínu.
-- Idempotentní; přesun jen u otázky, která je ještě v původní kategorii.
UPDATE public.faq_items SET category_key = 'gear' WHERE category_key IN ('borrowing','reservations','conditions') AND id IN (
  '9e5a0b6a-262b-4029-8349-0542310a879c',
  'f30c76f4-37d5-4d08-971d-598c5391edb7',
  '16fde840-124b-4d9b-9b28-8fef51f6cd63',
  '3bda08b6-a7ff-4a85-860c-44cbe92726a5',
  'f2c036d1-4aec-414c-b953-41d379a43277',
  '3dd75843-9961-4509-9386-2921ece7587a',
  '6e281a15-56fd-47e3-a152-5eb7146c9c8f',
  'dcfc87fd-08d6-4f5b-b77a-d5bbf2119853',
  '93ad6ae9-5f56-402b-b4f1-fbb64eaff382',
  '8f8eb104-3f74-4d0d-82cc-271c59ac3d70',
  '40352c8d-4080-42a0-bc8a-77264c850d7e',
  'c0f9f534-401c-462b-af49-04ca02b73f18',
  '40969fd2-8bf6-4987-ac27-62b32ea53c13',
  'ee1a5c2f-6eea-4db3-b012-b4d3d01ce0b6',
  '310136c2-cf0c-417e-aada-029b525c47c0',
  '8f73cfa8-a9ac-4cc2-af46-d9efd28bd744',
  'a4863ee4-9924-4334-bad7-85a50ba9e870',
  '4975240d-08a4-458b-9a21-3ec8fb9557b1',
  '77557a0b-8c40-431e-a966-34848e738b7b');
UPDATE public.faq_items SET category_key = 'app' WHERE category_key IN ('borrowing','reservations','conditions') AND id IN (
  'c81ffa71-82fb-4ee9-9171-9447d199583b',
  'bff7565d-63c4-44ab-9b3f-54274af813bc');
UPDATE public.faq_items SET category_key = 'insurance' WHERE category_key IN ('borrowing','reservations','conditions') AND id IN (
  '050e0db7-068d-4db7-b321-5a6d0f0efa3f',
  '959a1587-e28a-45dd-ac93-357743b88907',
  'a278501f-331d-4b53-a298-22eba57451ea',
  'b27221f5-dc55-4bf7-b320-c70b267c6a76');
UPDATE public.faq_items SET category_key = 'delivery' WHERE category_key IN ('borrowing','reservations','conditions') AND id IN (
  '6a4ef36b-d2b7-4b4a-bc3b-82b3a643a941',
  'dd9c3286-142c-4601-9060-f7bb1f78f4a7',
  'dac51062-20c0-4ea9-8422-54720f27b87e',
  '9b388e3a-bf29-4760-a948-937e88a2f447',
  '1e797601-b347-44e4-82a6-c7537273f218',
  '5444d2cf-0251-4a22-a373-0e361a36599f',
  'fdc85aa7-9aa6-4cab-a28b-6b0076cd10d9',
  '65e534e5-11a1-4cc9-bab5-f6b01862611c');
UPDATE public.faq_items SET category_key = 'conditions' WHERE category_key IN ('borrowing','reservations','conditions') AND id IN (
  '9446abc2-3308-484f-b255-bc425f3d3d52',
  'dd96d6c9-3b64-47b1-94aa-e9848d7777ac',
  'd87bbb0e-0cc1-43a0-9cc4-9a2dc3118aac',
  'b4bf8554-35d6-4bcc-a205-1d783d705615');
UPDATE public.faq_items SET category_key = 'self_service'
 WHERE category_key IN ('borrowing','conditions','delivery') AND question ILIKE '%samoobslužn%';
UPDATE public.faq_items SET category_label = 'Výpůjčka a vrácení motorky' WHERE category_key = 'borrowing' AND category_label IS DISTINCT FROM 'Výpůjčka a vrácení motorky';
UPDATE public.faq_items SET category_label = 'Rezervace, platby a storno' WHERE category_key = 'reservations' AND category_label IS DISTINCT FROM 'Rezervace, platby a storno';
UPDATE public.faq_items SET category_label = 'Podmínky pronájmu' WHERE category_key = 'conditions' AND category_label IS DISTINCT FROM 'Podmínky pronájmu';
UPDATE public.faq_items SET category_label = 'Výbava' WHERE category_key = 'gear' AND category_label IS DISTINCT FROM 'Výbava';
UPDATE public.faq_items SET category_label = 'Mobilní aplikace MotoGo24' WHERE category_key = 'app' AND category_label IS DISTINCT FROM 'Mobilní aplikace MotoGo24';
UPDATE public.faq_items SET category_label = 'Samoobslužná pobočka' WHERE category_key = 'self_service' AND category_label IS DISTINCT FROM 'Samoobslužná pobočka';
UPDATE public.faq_items SET category_label = 'Pojištění, škody a asistence' WHERE category_key = 'insurance' AND category_label IS DISTINCT FROM 'Pojištění, škody a asistence';
UPDATE public.faq_items SET category_label = 'Přistavení a odvoz motorky' WHERE category_key = 'delivery' AND category_label IS DISTINCT FROM 'Přistavení a odvoz motorky';
UPDATE public.faq_items SET category_label = 'Cestování do zahraničí' WHERE category_key = 'travel' AND category_label IS DISTINCT FROM 'Cestování do zahraničí';
UPDATE public.faq_items SET category_label = 'Dárkové poukazy' WHERE category_key = 'vouchers' AND category_label IS DISTINCT FROM 'Dárkové poukazy';
