-- „Přeložit vše“ (edge translate-pages-master, only_missing) přeskakuje stránky, jejichž český text se od překladu nezměnil.
-- Výchozí stav = otisk české předlohy z 25. 12. 2026 (změněné texty doplnily migrace 20261225b–h přes cms_variables,
-- které mají přednost). Zapíše se jen k překladům, které v databázi jsou; existující otisk se nepřepisuje.
INSERT INTO public.app_settings (key, value, updated_at)
SELECT 'pages_overlay_src.' || p.page || '.' || l.lang, to_jsonb(p.h), now()
FROM (VALUES
  ('jak_pujcit_postup', '1c4ee075477e205386a7fa4b4540ace538f944bb559029469616aafa42f1ee46'),
  ('jak_pujcit_vyzvednuti', 'b3df1a312769259baeb66e47f31b22b68fc18a0af24c6053c1a98b26acf0d6f8'),
  ('jak_pujcit_vraceni_pujcovna', '87f8b53b668c0ddd2a632de2a82a3ef07d71b14c990697e5f9495c7fd4b5de9b'),
  ('jak_pujcit_vraceni_jinde', 'ac02a49a5fd454ab81bb980c8574d17e0511dcee646d407d0367483f6e559dfe'),
  ('jak_pujcit_cena', 'fb1c1605fa07d3d37736595978045d60581922930eaa582ade55892b41dc1c08'),
  ('jak_pujcit_pristaveni', '8efa932cf5ed445a3a8b611f9df4218776109efcaa08b1e7823abef383f0a9c8'),
  ('jak_pujcit_dokumenty', '18454c54ea377a995148de8e7a5d2cecd8662be47166927547763636d9600812'),
  ('home', '477260f26f694361762834edb2c760e35df4c7f37f2da3eb1296ffa55b69328c'),
  ('pujcovna', '1a67a2f82fb286f9e389b954b9efc2723f5189c63c668a2a35adf4baba211332'),
  ('kontakt', 'a9460b0e8c676380f532026866cdbcb9d280bc79ef8d4ab7e22b0c560c47af5b'),
  ('poukazy', '09fcd682ecb849069852d902ef97710331163c113d102ee96f573dd5f170f186')
) AS p(page, h)
CROSS JOIN (VALUES ('en'), ('de'), ('es'), ('fr'), ('nl'), ('pl'), ('uk')) AS l(lang)
WHERE EXISTS (SELECT 1 FROM public.app_settings a WHERE a.key = 'pages_overlay.' || p.page || '.' || l.lang)
ON CONFLICT (key) DO NOTHING;
