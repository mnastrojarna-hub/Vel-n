// ===== _shared/subscription/contract-text-d.ts =====
// VESTAVĚNÉ kopie dalších smluvních textů předplatného (shodné s sql-navrhy/p17_smlouvy.sql po úpravě 20261217b_sub_contract_template_vars.sql):
//  • dodatek při přechodu na vyšší tarif (`subscription_amendment`, P5b §B) — provozovatel DOSLOVA;
//  • úprava ceny v nájemní smlouvě / předávacím protokolu u výpůjčky z předplatného (`rental_contract_subscription_note`, R18).
export const AMENDMENT_HTML = `<h1>DODATEK ke smlouvě o předplatném MotoGo24</h1>
<p>č. {{subscription_number}} — dodatek ze dne {{amendment_date}}</p>
<h2>1. Smluvní strany</h2>
<p><strong>Poskytovatel:</strong> MotoGo24 s.r.o., IČO 29909864, se sídlem Mezná 9, 393 01 Mezná, zapsaná v obchodním rejstříku vedeném Krajským soudem v Českých Budějovicích, oddíl C, vložka 36876; není plátcem DPH; e‑mail info@motogo24.cz, tel. +420 774 256 271.</p>
<p><strong>Zákazník:</strong> {{customer_name}}, datum narození {{customer_dob}}, trvalé bydliště {{customer_address}}, e‑mail {{customer_email}}, tel. {{customer_phone}};<br>číslo OP/pasu {{customer_id_number}}, platnost do {{customer_id_expiry}}; číslo ŘP {{customer_license}}, skupina {{customer_license_group}}, platnost do {{customer_license_expiry}}.</p>
<h2>2. Změna Tarifu</h2>
<p>2.1 Zákazník přechází podle čl. 9 smlouvy o předplatném č. {{subscription_number}} z Tarifu {{previous_plan_name}} na vyšší Tarif <strong>{{plan_name}}</strong>. Změna je účinná dnem {{effective_date}}, kdy Poskytovatel obdržel doplatek.</p>
<p>2.2 Parametry Tarifu od účinnosti změny:</p>
<table class="info-table"><tr><th>Parametr</th><th>Hodnota</th></tr><tr><td>Tarif</td><td>{{plan_name}}</td></tr><tr><td>Nejdelší jedna výpůjčka</td><td>{{max_rental_days}} dní</td></tr><tr><td>Povinná pauza mezi výpůjčkami</td><td>{{pause_days}} dní</td></tr><tr><td>Pobočky</td><td>{{branches_label}}</td></tr><tr><td>Nadcházejících rezervací najednou (nejvýše)</td><td>{{max_future_bookings}}</td></tr><tr><td>Přistavení a odvoz motocyklu (jen v České republice)</td><td>{{delivery_base_fee_label}} + {{delivery_km_rate}} Kč za kilometr</td></tr></table>
<h2>3. Cena</h2>
<p>3.1 Doplatek za zbývající část Období (do {{period_end}}) činí {{upgrade_amount}} Kč a byl uhrazen dne {{effective_date}}.</p>
<p>3.2 Cena Tarifu {{plan_name}} za Období činí {{price_period}} Kč; při úhradě ve splátkách činí další splátky {{price_monthly}} Kč měsíčně. Délka Období se změnou Tarifu nemění.</p>
<h2>4. Závěrečná ustanovení</h2>
<p>4.1 Parametry vyššího Tarifu platí pro rezervace vytvořené nebo změněné po účinnosti změny. Ostatní ujednání smlouvy o předplatném zůstávají beze změny.</p>
<p>4.2 Dodatek je uzavřen elektronicky okamžikem, kdy Zákazník změnu Tarifu ve svém Zákaznickém účtu potvrdil a Poskytovatel obdržel doplatek. Poskytovatel dodatek uchovává a zasílá jej Zákazníkovi e‑mailem.</p>
<p>V {{contract_place}} dne {{amendment_date}} · MotoGo24 s.r.o. · {{customer_name}} (souhlas udělen elektronicky)</p>`;
export const RENTAL_SUB_NOTE_HTML = `<div class="subscription-note" style="border:1px solid #1a8a18;border-radius:6px;padding:8px 10px;margin:10px 0;font-size:12px">
<p style="margin:0 0 4px"><strong>Výpůjčka z předplatného MotoGo24</strong> — tarif {{sub_plan_name}}, smlouva o předplatném č. {{sub_number}}.</p>
<p style="margin:0 0 4px">Nájemné za motocykl a půjčovné za výbavu v rozsahu tarifu ({{sub_covered_days}} dní) je <strong>hrazeno předplatným — 0 Kč</strong>.</p>
<p style="margin:0 0 4px">Dny nad rámec tarifu: {{sub_extra_days}} — {{sub_extra_price}} Kč (běžná cena). Přistavení a odvoz: {{delivery_fee}} Kč (zvýhodněná sazba předplatitele). Další placené služby: {{extras_price}} Kč.</p>
<p style="margin:0"><strong>Celkem k úhradě za tuto výpůjčku: {{total_price}} Kč.</strong> Ostatní ujednání nájemní smlouvy a obchodních podmínek platí beze změny.</p>
</div>`;
