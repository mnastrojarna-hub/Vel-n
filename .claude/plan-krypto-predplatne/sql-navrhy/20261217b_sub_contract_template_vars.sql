-- =============================================================================
-- 20261217b_sub_contract_template_vars.sql — NÁVRH (čeká na „ano“ majitele; patří do supabase/migrations až po schválení)
-- Smlouva o předplatném + dodatek: čísla, která řídí Velín, už nejsou v textu natvrdo, ale jako proměnné; zákazník
-- se stejnými osobními údaji jako ve smlouvě o pronájmu; bez sezóny; obnovení strhávané N dní před koncem období.
--
-- Zadání majitele 2026-12-17: „všechno, co přepíšu ve Velínu, se automaticky přepisuje do aplikace i na web
-- a všechny smlouvy chodí s proměnnými“ + přejmenovat „rezervace dopředu“ → „nadcházející rezervace najednou“
-- + „ve smlouvě o předplatném musí být všechno — číslo ŘP, číslo občanky, platnost… jako ve smlouvě o pronájmu“
-- + „nepiš nic o sezóně — jede se celý rok, v zimě mohou být některé stroje omezeny kvůli údržbě, případně počasí“
-- + obnovení se strhává {{renewal_charge_days_before}} dní před koncem období (tak to dělá server, 20261215a28).
--
-- Mění se (živě verze 1 ze 20261215a39, ověřeno proti textu a39):
--   smlouva (subscription_contract + případná vlastní znění _annual / _monthly):
--     čl. 1 zákazník: stejné proměnné jako nájemní smlouva — {{customer_dob}}, {{customer_id_number}},
--       {{customer_id_expiry}}, {{customer_license}}, {{customer_license_group}}, {{customer_license_expiry}}
--     čl. 6.4, 11.5, 12.1: bez sezóny / sezónní uzavírky / „1. dubna – 31. října“ (celoroční provoz, omezení údržbou a počasím)
--     čl. 8.4: karta se strhává {{renewal_charge_days_label}} před koncem období (nebo před výpůjčkou zasahující
--       do dalšího období), opakuje se do konce období; nová karta pro další období → první den + {{switch_grace_days_label}};
--       převod / krypto: výzva {{renewal_charge_days_label}} před koncem
--     čl. 2.4 a 6.2 b) „12“ měsíců / splátek → {{period_months}}          (Předplatné → Nastavení: Délka období)
--     čl. 4.1 a 4.4 „základní poplatek podle ceníku“ → {{delivery_base_fee_label}}   (tarif: Základ dopravy)
--     čl. 4.1 „; i ze samoobslužných poboček“ → {{self_service_delivery_text}}       (Nastavení: Přistavení ze samoobsluhy)
--     čl. 4.6 věta o přistavení ze samoobslužných poboček → {{self_service_delivery_clause}}
--     čl. 4.1 a 5.5 „budoucí rezervace“ → „nadcházející rezervace najednou“ (přejmenování)
--     čl. 5.7 „48 hodin“ → {{late_cancel_hours}}; čl. 5.8 a 7.3 „24 hodin“ → {{booking_cancel_hours}}
--     čl. 7.2/7.3 „30 dnů“, „třikrát“ → {{dunning_suspend_day}}, {{dunning_reminders_label}}
--     čl. 7.5 „30 dnů“, „15 dnů“ → {{dunning_accelerate_after_days}}, {{dunning_accelerated_due_days}}
--     čl. 7.7 „7 dnů“ → {{pending_days}}; čl. 8.3 „30 dnů a znovu 7 dnů“ → {{renewal_notice_days_label}}
--     čl. 10 + příloha „14 dnů“ → {{withdrawal_days}}, „patnáctým“ → {{first_use_day}}.
--   dodatek (subscription_amendment): zákazník jako ve smlouvě, „budoucí rezervace“ → „nadcházející rezervace najednou“,
--     základ dopravy → proměnná.
--   Beze změny zůstávají zákonné a smluvní lhůty, které Velín neřídí (vrácení plateb do 14 dnů, reklamace 30 dnů,
--   oznámení změny 30 dnů, výzva 30 dnů) a provozovatel psaný DOSLOVA (žádné {{company_*}}).
--
-- Hodnoty proměnných dosazuje: edge _shared/subscription/contract-terms.ts (smlouva / dodatek zákazníka, z _sub_cfg()
-- a kopie tarifu na předplatném), web pages/podminky-predplatneho.php (náhled) a Velín (náhled se vzorovými údaji).
-- Edge, web i Velín umí OBĚ znění (staré bez proměnných i nové). Nasadit AŽ s edge / po edge, který proměnné plní
-- (commit s contract-terms.ts) a s webem (náhled) — starší edge by nové proměnné vytiskl prázdné.
--
-- Jak: NOVÁ VERZE šablony (version + 1, stejně jako uložení ve Velínu → Dokumenty → Smluvní texty; vzor 20261129d4).
-- Už vystavené smlouvy se nemění (jsou uložené jako soubor v generated_documents). Každá pasáž se nahradí jen tehdy,
-- když je v textu přesně v dosavadním znění (1 výskyt); co mezitím někdo upravil ve Velínu, se přeskočí s NOTICE.
-- Překlady se nemění (závazná je čeština, čl. 16.3; po změně textu nemají platný otisk a nezobrazí se).
-- Idempotentní (2. běh nic nezmění, verze se znovu nezvyšuje). Bez BEGIN/COMMIT.
-- =============================================================================

DO $$
DECLARE
  t       record;
  r       record;
  v_new   text;
  cnt     integer;
  n_ch    integer;
  n_done  integer;
  n_skip  integer;
BEGIN
  FOR t IN
    SELECT id, type, version, content_html
      FROM public.document_templates
     WHERE type = ANY (ARRAY['subscription_contract', 'subscription_contract_annual', 'subscription_contract_monthly',
                             'subscription_amendment'])
     ORDER BY type
     FOR UPDATE
  LOOP
    v_new := coalesce(t.content_html, ''); n_ch := 0; n_done := 0; n_skip := 0;
    -- skupina: 'C' = smlouva o předplatném (všechna znění), 'A' = dodatek
    FOR r IN
      SELECT * FROM (VALUES
        ('C', 1, $o$<p><strong>Zákazník:</strong> {{customer_name}}, nar. {{customer_birth_date}}, bytem {{customer_address}}, e‑mail {{customer_email}}, tel. {{customer_phone}}.</p>$o$,
          $n$<p><strong>Zákazník:</strong> {{customer_name}}, datum narození {{customer_dob}}, trvalé bydliště {{customer_address}}, e‑mail {{customer_email}}, tel. {{customer_phone}};<br>číslo OP/pasu {{customer_id_number}}, platnost do {{customer_id_expiry}}; číslo ŘP {{customer_license}}, skupina {{customer_license_group}}, platnost do {{customer_license_expiry}}.</p>$n$, 'čl. 1 údaje zákazníka (jako nájemní smlouva)'),
        ('C', 2, $o$<p>2.4 <strong>Období</strong> — 12 po sobě jdoucích měsíců$o$,
          $n$<p>2.4 <strong>Období</strong> — {{period_months}} po sobě jdoucích měsíců$n$, 'čl. 2.4 délka období'),
        ('C', 3, $o$<td>základní poplatek podle ceníku + {{delivery_km_rate}} Kč za kilometr; i ze samoobslužných poboček</td>$o$,
          $n$<td>{{delivery_base_fee_label}} + {{delivery_km_rate}} Kč za kilometr{{self_service_delivery_text}}</td>$n$, 'čl. 4.1 přistavení'),
        ('C', 4, $o$<tr><td>Nejvýše současně vedených budoucích rezervací</td>$o$,
          $n$<tr><td>Nadcházejících rezervací najednou (nejvýše)</td>$n$, 'čl. 4.1 nadcházející rezervace'),
        ('C', 5, $o$za které Zákazník hradí základní poplatek podle ceníku a zvýhodněnou cenu$o$,
          $n$za které Zákazník hradí {{delivery_base_fee_label}} a zvýhodněnou cenu$n$, 'čl. 4.4 základní poplatek'),
        ('C', 6, $o$podle čl. 4.1 a může si přistavení a odvoz objednat i z poboček samoobslužných, ze kterých je jinak Poskytovatel nenabízí.$o$,
          $n$podle čl. 4.1{{self_service_delivery_clause}}.$n$, 'čl. 4.6 samoobslužné pobočky'),
        ('C', 7, $o$<strong>Počet rezervací.</strong> Zákazník může mít současně nejvýše {{max_future_bookings}} budoucí Výpůjčky z předplatného$o$,
          $n$<strong>Nadcházející rezervace najednou.</strong> Zákazník může mít najednou nejvýše {{max_future_bookings}} nadcházející Výpůjčky z předplatného$n$, 'čl. 5.5'),
        ('C', 8, $o$později než 48 hodin před jejím začátkem$o$,
          $n$později než {{late_cancel_hours}} hodin před jejím začátkem$n$, 'čl. 5.7 pozdní storno'),
        ('C', 9, $o$nejpozději 24 hodin před začátkem dotčené rezervace$o$,
          $n$nejpozději {{booking_cancel_hours}} hodin před začátkem dotčené rezervace$n$, 'čl. 5.8 kolize'),
        ('C', 10, $o$rozložena do 12 měsíčních splátek po {{price_monthly}} Kč$o$,
          $n$rozložena do {{period_months}} měsíčních splátek po {{price_monthly}} Kč$n$, 'čl. 6.2 b) splátky'),
        ('C', 11, $o$Zákazník bere na vědomí, že provoz poboček je sezónní a že mimo motocyklovou sezónu (zpravidla od listopadu do března) mohou být pobočky uzavřeny nebo v omezeném provozu. Cena je stanovena s ohledem na to; splátky jsou rozložením ceny za celé Období, nikoli úhradou za jednotlivé měsíce, a z důvodu sezónní uzavírky ani menšího rozsahu čerpání se nesnižují.$o$,
          $n$Předplatné lze čerpat po celý rok. V zimním období může být nabídka některých motocyklů omezena z důvodu údržby; čerpání může být omezeno také s ohledem na počasí. Splátky jsou rozložením ceny za celé Období, nikoli úhradou za jednotlivé měsíce, a z důvodu takového omezení ani menšího rozsahu čerpání se nesnižují.$n$, 'čl. 6.4 bez sezóny'),
        ('C', 12, $o$<p>7.2 Po dobu prvních 30 dnů prodlení$o$,
          $n$<p>7.2 Po dobu prvních {{dunning_suspend_day}} dnů prodlení$n$, 'čl. 7.2'),
        ('C', 13, $o$Trvá‑li prodlení déle než 30 dnů a byl‑li Zákazník nejméně třikrát upomenut$o$,
          $n$Trvá‑li prodlení déle než {{dunning_suspend_day}} dnů a byl‑li Zákazník nejméně {{dunning_reminders_label}} upomenut$n$, 'čl. 7.3 pozastavení'),
        ('C', 14, $o$se ruší vždy 24 hodin před svým začátkem$o$,
          $n$se ruší vždy {{booking_cancel_hours}} hodin před svým začátkem$n$, 'čl. 7.3 rušení výpůjček'),
        ('C', 15, $o$ani do 30 dnů od pozastavení$o$,
          $n$ani do {{dunning_accelerate_after_days}} dnů od pozastavení$n$, 'čl. 7.5 zesplatnění'),
        ('C', 16, $o$a to do 15 dnů od doručení výzvy$o$,
          $n$a to do {{dunning_accelerated_due_days}} dnů od doručení výzvy$n$, 'čl. 7.5 splatnost'),
        ('C', 17, $o$není‑li cena zaplacena do 7 dnů od objednávky$o$,
          $n$není‑li cena zaplacena do {{pending_days}} dnů od objednávky$n$, 'čl. 7.7'),
        ('C', 18, $o$nejméně 30 dnů a znovu 7 dnů před koncem Období$o$,
          $n$nejméně {{renewal_notice_days_label}} před koncem Období$n$, 'čl. 8.3 upozornění'),
        ('C', 19, $o$<p>8.4 Obnovení nastává zaplacením první platby dalšího Období. Při platbě kartou strhne Poskytovatel první den nového Období z uložené karty cenu dalšího Období, při úhradě ve splátkách jeho první splátku; částku a den stržení Zákazníkovi předem sdělí v upozorněních podle čl. 8.3. Nepodaří‑li se platbu strhnout ani do 3 dnů, smlouva se neobnovuje a končí uplynutím dosavadního Období; Zákazníkovi z toho nevzniká žádný dluh. Při jednorázové úhradě bankovním převodem nebo kryptoměnou se smlouva obnovuje zaplacením ceny dalšího Období na základě výzvy Poskytovatele; není‑li cena zaplacena do konce Období, smlouva uplynutím Období končí bez dluhu. Po obnovení při úhradě ve splátkách pokračují měsíční splátky a platí pro ně čl. 7.</p>$o$,
          $n$<p>8.4 Obnovení nastává zaplacením první platby dalšího Období. Při platbě kartou strhne Poskytovatel z uložené karty cenu dalšího Období, při úhradě ve splátkách jeho první splátku, {{renewal_charge_days_label}} před koncem Období; zasahuje‑li do dalšího Období již rezervovaná Výpůjčka z předplatného, {{renewal_charge_days_label}} před jejím začátkem. Částku a den stržení Zákazníkovi předem sdělí v upozorněních podle čl. 8.3. Nepodaří‑li se platbu strhnout, Poskytovatel pokus opakuje, a to až do konce Období; zadal‑li Zákazník kartu nově až pro další Období, strhne se první splátka první den nového Období a pokusy se opakují ještě {{switch_grace_days_label}}. Nepodaří‑li se platbu strhnout ani v této lhůtě, smlouva se neobnovuje a končí uplynutím dosavadního Období; Zákazníkovi z toho nevzniká žádný dluh. Při jednorázové úhradě bankovním převodem nebo kryptoměnou zašle Poskytovatel výzvu k zaplacení ceny dalšího Období {{renewal_charge_days_label}} před koncem Období a smlouva se obnovuje jejím zaplacením; není‑li cena zaplacena do konce Období, smlouva uplynutím Období končí bez dluhu. Po obnovení při úhradě ve splátkách pokračují měsíční splátky a platí pro ně čl. 7.</p>$n$, 'čl. 8.4 stržení obnovení'),
        ('C', 20, $o$<h2>10. Právo spotřebitele odstoupit od smlouvy do 14 dnů</h2>$o$,
          $n$<h2>10. Právo spotřebitele odstoupit od smlouvy do {{withdrawal_days}} dnů</h2>$n$, 'nadpis čl. 10'),
        ('C', 21, $o$bez udání důvodu do 14 dnů ode dne jejího uzavření$o$,
          $n$bez udání důvodu do {{withdrawal_days}} dnů ode dne jejího uzavření$n$, 'čl. 10.1'),
        ('C', 22, $o$nejdříve patnáctým dnem ode dne uzavření smlouvy$o$,
          $n$nejdříve {{first_use_day}}. dnem ode dne uzavření smlouvy$n$, 'čl. 10.3'),
        ('C', 23, $o$zejména neumožní‑li mu v období od 1. dubna do 31. října z důvodů na své straně$o$,
          $n$zejména neumožní‑li mu z důvodů na své straně$n$, 'čl. 11.5 bez sezóny'),
        ('C', 24, $o$<p>12.1 Poskytovatel může provoz poboček omezit nebo přerušit z důvodu sezónní uzavírky, údržby, nepříznivého počasí nebo okolností, které nemůže ovlivnit. Termíny plánovaných uzavírek zveřejňuje na webu a v aplikaci.</p>$o$,
          $n$<p>12.1 Poskytovatel může provoz poboček omezit nebo přerušit z důvodu údržby, nepříznivého počasí nebo okolností, které nemůže ovlivnit. Plánovaná omezení provozu zveřejňuje na webu a v aplikaci.</p>$n$, 'čl. 12.1 bez sezónní uzavírky'),
        ('C', 25, $o$<strong>Poučení.</strong> Do 14 dnů ode dne uzavření smlouvy$o$,
          $n$<strong>Poučení.</strong> Do {{withdrawal_days}} dnů ode dne uzavření smlouvy$n$, 'příloha — poučení'),
        ('A', 1, $o$<p><strong>Zákazník:</strong> {{customer_name}}, nar. {{customer_birth_date}}, bytem {{customer_address}}, e‑mail {{customer_email}}.</p>$o$,
          $n$<p><strong>Zákazník:</strong> {{customer_name}}, datum narození {{customer_dob}}, trvalé bydliště {{customer_address}}, e‑mail {{customer_email}}, tel. {{customer_phone}};<br>číslo OP/pasu {{customer_id_number}}, platnost do {{customer_id_expiry}}; číslo ŘP {{customer_license}}, skupina {{customer_license_group}}, platnost do {{customer_license_expiry}}.</p>$n$, 'čl. 1 údaje zákazníka (jako nájemní smlouva)'),
        ('A', 2, $o$<tr><td>Nejvýše současně vedených budoucích rezervací</td>$o$,
          $n$<tr><td>Nadcházejících rezervací najednou (nejvýše)</td>$n$, 'čl. 2.2 nadcházející rezervace'),
        ('A', 3, $o$<td>základní poplatek podle ceníku + {{delivery_km_rate}} Kč za kilometr</td>$o$,
          $n$<td>{{delivery_base_fee_label}} + {{delivery_km_rate}} Kč za kilometr</td>$n$, 'čl. 2.2 přistavení')
      ) AS x(grp, ord, old, new, label)
      WHERE x.grp = CASE WHEN t.type = 'subscription_amendment' THEN 'A' ELSE 'C' END
      ORDER BY ord
    LOOP
      cnt := (length(v_new) - length(replace(v_new, r.old, ''))) / length(r.old);
      IF cnt = 1 THEN
        v_new := replace(v_new, r.old, r.new);
        n_ch := n_ch + 1;
      ELSIF cnt = 0 AND strpos(v_new, r.new) > 0 THEN
        n_done := n_done + 1;
      ELSE
        n_skip := n_skip + 1;
        RAISE NOTICE '%: pasáž „%“ nenalezena v dosavadním znění (výskytů %) – přeskočeno, upravte ve Velínu', t.type, r.label, cnt;
      END IF;
    END LOOP;

    IF v_new IS DISTINCT FROM coalesce(t.content_html, '') THEN
      UPDATE public.document_templates d
         SET content_html = v_new, version = coalesce(d.version, 1) + 1, updated_at = now()
       WHERE d.id = t.id;
    END IF;
    RAISE NOTICE '%: pasáží změněno %, už hotovo %, přeskočeno %; nová verze: %', t.type, n_ch, n_done, n_skip,
      CASE WHEN v_new IS DISTINCT FROM coalesce(t.content_html, '') THEN (coalesce(t.version, 1) + 1)::text ELSE 'ne (beze změny)' END;
    IF v_new ~ '\{\{\s*company_(name|ico|address)\s*\}\}' THEN
      RAISE WARNING '%: v šabloně je proměnná provozovatele – ve smlouvách se provozovatel píše doslova', t.type;
    END IF;
  END LOOP;
END $$;
