-- =============================================================================
-- PŘEDPLATNÉ p16: e-mailové šablony předplatného (P6) pro Velín → Dokumenty → E-maily.
-- Edge subscription-cron posílá šablonu přes send-email (překlad do jazyka zákazníka jako ostatní šablony);
-- když řádek chybí / je neaktivní, pošle záložní text z _shared/subscription/texts-*.ts (8 jazyků).
-- Texty = záložní CS texty (vygenerováno z texts-a.ts). Idempotentní: existující šablonu NEPŘEPISUJE.
-- =============================================================================
INSERT INTO public.email_templates (slug, name, subject, body_html, variables, description)
VALUES
  ('subscription_confirmed', 'Předplatné — potvrzení a smlouva', 'Vítejte v MotoGo24 Předplatném — tarif {{plan_name}} je aktivní', '<p>Dobrý den {{first_name}},</p>
<p>děkujeme, že jste si vybral(a) MotoGo24 Předplatné. Tarif <strong>{{plan_name}}</strong>, číslo smlouvy {{subscription_number}}, platí od {{starts_at}} do {{ends_at}}. {{next_payment_line}}<br><br>V ceně máte všechny motorky, na které máte řidičské oprávnění, neomezený počet výpůjček bez limitu kilometrů, výbavu pro vás i spolujezdce a přistavení za {{delivery_km_rate}} za kilometr (v rámci ČR). Jedna výpůjčka trvá nejdéle {{max_rental_days}} dní, mezi výpůjčkami je pauza {{pause_days}} dní a dopředu můžete mít až {{max_future_bookings}} rezervace. {{start_note}}<br><br>V příloze najdete doklad o platbě a smlouvu o předplatném. Od smlouvy můžete do 14 dnů odstoupit ve správě předplatného.</p>
<p><a href="{{manage_url}}">Správa předplatného</a></p>
<p>Tým MotoGo24</p>', ARRAY['plan_name', 'subscription_number', 'starts_at', 'ends_at', 'next_payment_line', 'delivery_km_rate', 'max_rental_days', 'pause_days', 'max_future_bookings', 'start_note', 'first_name', 'manage_url']::text[], 'MotoGo24 Předplatné (P6) — edge subscription-cron; bez řádku posílá záložní text v jazyce zákazníka.'),
  ('subscription_payment_receipt', 'Předplatné — přijatá splátka', 'Splátka {{seq}}/12 zaplacena — MotoGo24 Předplatné', '<p>Dobrý den {{first_name}},</p>
<p>děkujeme, splátku {{amount}} za předplatné {{plan_name}} jsme přijali. Doklad je v příloze.</p>
<p><a href="{{manage_url}}">Správa předplatného</a></p>
<p>Tým MotoGo24</p>', ARRAY['seq', 'amount', 'plan_name', 'first_name', 'manage_url']::text[], 'MotoGo24 Předplatné (P6) — edge subscription-cron; bez řádku posílá záložní text v jazyce zákazníka.'),
  ('subscription_payment_failed', 'Předplatné — neúspěšná platba / upomínka', 'Platbu za předplatné se nepodařilo provést', '<p>Dobrý den {{first_name}},</p>
<p>splátku {{amount}} se nepodařilo strhnout z karty. Zkusíme to znovu; nejrychlejší je kartu zkontrolovat nebo splátku uhradit hned ve správě předplatného. Předplatné zatím běží dál.</p>
<p><a href="{{manage_url}}">Správa předplatného</a></p>
<p>Tým MotoGo24</p>', ARRAY['amount', 'first_name', 'manage_url']::text[], 'MotoGo24 Předplatné (P6) — edge subscription-cron; bez řádku posílá záložní text v jazyce zákazníka.'),
  ('subscription_reminder_2', 'subscription_reminder_2', 'Připomínáme neuhrazenou splátku', '<p>Dobrý den {{first_name}},</p>
<p>splátka předplatného {{plan_name}} je stále neuhrazená. Pokud ji neuhradíte do {{suspend_date}}, předplatné pozastavíme.</p>
<p><a href="{{manage_url}}">Správa předplatného</a></p>
<p>Tým MotoGo24</p>', ARRAY['plan_name', 'suspend_date', 'first_name', 'manage_url']::text[], 'MotoGo24 Předplatné (P6) — edge subscription-cron; bez řádku posílá záložní text v jazyce zákazníka.'),
  ('subscription_suspended', 'Předplatné — pozastavení', 'Předplatné jsme pozastavili — čeká na úhradu {{due_total}}', '<p>Dobrý den {{first_name}},</p>
<p>je nám to líto. Nové výpůjčky z předplatného teď nejdou vytvořit a vaše budoucí rezervace zrušíme vždy 24 hodin před začátkem, pokud dluh do té doby neuhradíte. Po úhradě vše hned poběží dál. Neuhradíte-li do {{accelerate_date}}, stanou se splatnými všechny zbývající splátky do konce období ({{remaining_total}}).</p>
<p><a href="{{manage_url}}">Správa předplatného</a></p>
<p>Tým MotoGo24</p>', ARRAY['due_total', 'accelerate_date', 'remaining_total', 'first_name', 'manage_url']::text[], 'MotoGo24 Předplatné (P6) — edge subscription-cron; bez řádku posílá záložní text v jazyce zákazníka.'),
  ('subscription_final_notice', 'Předplatné — výzva před zesplatněním', 'Poslední výzva před zesplatněním', '<p>Dobrý den {{first_name}},</p>
<p>splátky předplatného {{plan_name}} jsou stále neuhrazené ({{due_total}}). Neuhradíte-li je do {{accelerate_date}}, stanou se splatnými všechny zbývající splátky do konce období ({{remaining_total}}).</p>
<p><a href="{{manage_url}}">Správa předplatného</a></p>
<p>Tým MotoGo24</p>', ARRAY['plan_name', 'due_total', 'accelerate_date', 'remaining_total', 'first_name', 'manage_url']::text[], 'MotoGo24 Předplatné (P6) — edge subscription-cron; bez řádku posílá záložní text v jazyce zákazníka.'),
  ('subscription_accelerated', 'Předplatné — zesplatnění', 'Výzva k úhradě zbývající ceny předplatného', '<p>Dobrý den {{first_name}},</p>
<p>protože splátky zůstaly neuhrazené, staly se podle čl. 7.5 smlouvy splatnými všechny zbývající splátky: {{remaining_total}}, splatnost {{due_date}}. Po úhradě předplatné znovu zprovozníme do {{ends_at}}.{{payment_block}}</p>
<p><a href="{{manage_url}}">Správa předplatného</a></p>
<p>Tým MotoGo24</p>', ARRAY['remaining_total', 'due_date', 'ends_at', 'payment_block', 'first_name', 'manage_url']::text[], 'MotoGo24 Předplatné (P6) — edge subscription-cron; bez řádku posílá záložní text v jazyce zákazníka.'),
  ('subscription_resumed', 'Předplatné — úhrada dluhu', 'Hotovo — předplatné zase běží', '<p>Dobrý den {{first_name}},</p>
<p>děkujeme za úhradu {{amount}}. Předplatné {{plan_name}} zase běží a platí do {{ends_at}}.</p>
<p><a href="{{manage_url}}">Správa předplatného</a></p>
<p>Tým MotoGo24</p>', ARRAY['amount', 'plan_name', 'ends_at', 'first_name', 'manage_url']::text[], 'MotoGo24 Předplatné (P6) — edge subscription-cron; bez řádku posílá záložní text v jazyce zákazníka.'),
  ('subscription_renewal_notice', 'Předplatné — upozornění na obnovení', 'Vaše předplatné se {{ends_at}} obnoví na další rok', '<p>Dobrý den {{first_name}},</p>
<p>tarif {{next_plan_name}}, cena {{next_price_line}}. {{renewal_line}} Chcete-li změnit tarif nebo nepokračovat, stačí to do {{ends_at}} nastavit ve správě předplatného.</p>
<p><a href="{{manage_url}}">Správa předplatného</a></p>
<p>Tým MotoGo24</p>', ARRAY['ends_at', 'next_plan_name', 'next_price_line', 'renewal_line', 'first_name', 'manage_url']::text[], 'MotoGo24 Předplatné (P6) — edge subscription-cron; bez řádku posílá záložní text v jazyce zákazníka.'),
  ('subscription_renewal_off_notice', 'Předplatné — konec bez obnovení', 'Vaše předplatné končí {{ends_at}}', '<p>Dobrý den {{first_name}},</p>
<p>předplatné {{plan_name}} platí do {{ends_at}} a už se neobnoví ({{off_reason}}). Do té doby můžete jezdit jako dosud.</p>
<p><a href="{{manage_url}}">Správa předplatného</a></p>
<p>Tým MotoGo24</p>', ARRAY['ends_at', 'plan_name', 'off_reason', 'first_name', 'manage_url']::text[], 'MotoGo24 Předplatné (P6) — edge subscription-cron; bez řádku posílá záložní text v jazyce zákazníka.'),
  ('subscription_renewal_failed', 'Předplatné — obnovení se nezdařilo', 'Obnovení předplatného se nezdařilo', '<p>Dobrý den {{first_name}},</p>
<p>platbu za další období se nepodařilo strhnout z karty. Do {{grace_until}} to zkusíme znovu — zkontrolujte prosím kartu, nebo přejděte na měsíční platbu. Když platba neprojde, předplatné skončí; nic nám nedlužíte.</p>
<p><a href="{{manage_url}}">Správa předplatného</a></p>
<p>Tým MotoGo24</p>', ARRAY['grace_until', 'first_name', 'manage_url']::text[], 'MotoGo24 Předplatné (P6) — edge subscription-cron; bez řádku posílá záložní text v jazyce zákazníka.'),
  ('subscription_renewed', 'Předplatné — obnoveno', 'Předplatné obnoveno do {{ends_at}}', '<p>Dobrý den {{first_name}},</p>
<p>děkujeme! Předplatné {{plan_name}} pokračuje dalším obdobím od {{starts_at}} do {{ends_at}}.</p>
<p><a href="{{manage_url}}">Správa předplatného</a></p>
<p>Tým MotoGo24</p>', ARRAY['ends_at', 'plan_name', 'starts_at', 'first_name', 'manage_url']::text[], 'MotoGo24 Předplatné (P6) — edge subscription-cron; bez řádku posílá záložní text v jazyce zákazníka.'),
  ('subscription_ended', 'Předplatné — skončilo', 'Vaše předplatné skončilo', '<p>Dobrý den {{first_name}},</p>
<p>předplatné {{plan_name}} skončilo. Děkujeme, že jste jezdil(a) s námi. Běžné ceny pro vás platí dál a předplatné si můžete kdykoli pořídit znovu.</p>
<p><a href="{{manage_url}}">Správa předplatného</a></p>
<p>Tým MotoGo24</p>', ARRAY['plan_name', 'first_name', 'manage_url']::text[], 'MotoGo24 Předplatné (P6) — edge subscription-cron; bez řádku posílá záložní text v jazyce zákazníka.'),
  ('subscription_upgraded', 'Předplatné — vyšší tarif', 'Tarif změněn na {{plan_name}}', '<p>Dobrý den {{first_name}},</p>
<p>přechod na tarif {{plan_name}} je hotový (doplatek {{amount}}). Jedna výpůjčka nově až {{max_rental_days}} dní, pauza {{pause_days}} dní. Předplatné platí do {{ends_at}}.</p>
<p><a href="{{manage_url}}">Správa předplatného</a></p>
<p>Tým MotoGo24</p>', ARRAY['plan_name', 'amount', 'max_rental_days', 'pause_days', 'ends_at', 'first_name', 'manage_url']::text[], 'MotoGo24 Předplatné (P6) — edge subscription-cron; bez řádku posílá záložní text v jazyce zákazníka.'),
  ('subscription_withdrawn', 'Předplatné — odstoupení', 'Potvrzení odstoupení od smlouvy', '<p>Dobrý den {{first_name}},</p>
<p>potvrzujeme odstoupení od smlouvy o předplatném {{subscription_number}}. Poměrná část za čerpání: {{used_amount}}. Vracíme {{refund_amount}} {{refund_how}} do 14 dnů.</p>
<p><a href="{{manage_url}}">Správa předplatného</a></p>
<p>Tým MotoGo24</p>', ARRAY['subscription_number', 'used_amount', 'refund_amount', 'refund_how', 'first_name', 'manage_url']::text[], 'MotoGo24 Předplatné (P6) — edge subscription-cron; bez řádku posílá záložní text v jazyce zákazníka.'),
  ('subscription_conflict', 'Předplatné — kolize rezervace', 'Vaše rezervace {{booking_number}} potřebuje úpravu', '<p>Dobrý den {{first_name}},</p>
<p>motorka byla vrácena později, pauza se posunula. Rezervaci {{booking_number}} můžete ve správě rezervace zdarma přesunout, zdarma zrušit, nebo ponechat za běžnou cenu. Bez volby ji 24 hodin před začátkem zdarma zrušíme.</p>
<p><a href="{{manage_url}}">Správa předplatného</a></p>
<p>Tým MotoGo24</p>', ARRAY['booking_number', 'first_name', 'manage_url']::text[], 'MotoGo24 Předplatné (P6) — edge subscription-cron; bez řádku posílá záložní text v jazyce zákazníka.'),
  ('subscription_auto_renew_off', 'Předplatné — vypnuté obnovení', 'Obnovení vypnuto — předplatné platí do {{ends_at}}', '<p>Dobrý den {{first_name}},</p>
<p>automatické obnovení předplatného {{plan_name}} je vypnuté. Předplatné platí do {{ends_at}}; obnovení můžete kdykoli znovu zapnout ve správě předplatného.</p>
<p><a href="{{manage_url}}">Správa předplatného</a></p>
<p>Tým MotoGo24</p>', ARRAY['ends_at', 'plan_name', 'first_name', 'manage_url']::text[], 'MotoGo24 Předplatné (P6) — edge subscription-cron; bez řádku posílá záložní text v jazyce zákazníka.'),
  ('subscription_refund_sent', 'Předplatné — vratka odeslána', 'Vratka {{amount}} odeslána', '<p>Dobrý den {{first_name}},</p>
<p>vratku {{amount}} k předplatnému {{subscription_number}} jsme odeslali.</p>
<p><a href="{{manage_url}}">Správa předplatného</a></p>
<p>Tým MotoGo24</p>', ARRAY['amount', 'subscription_number', 'first_name', 'manage_url']::text[], 'MotoGo24 Předplatné (P6) — edge subscription-cron; bez řádku posílá záložní text v jazyce zákazníka.'),
  ('subscription_payment_request', 'Předplatné — výzva k platbě', 'Platba za předplatné {{plan_name}} — {{amount}}', '<p>Dobrý den {{first_name}},</p>
<p>pro pokračování předplatného uhraďte prosím {{amount}} do {{due_date}}.{{payment_block}}</p>
<p><a href="{{manage_url}}">Správa předplatného</a></p>
<p>Tým MotoGo24</p>', ARRAY['plan_name', 'amount', 'due_date', 'payment_block', 'first_name', 'manage_url']::text[], 'MotoGo24 Předplatné (P6) — edge subscription-cron; bez řádku posílá záložní text v jazyce zákazníka.')
ON CONFLICT (slug) DO NOTHING;
