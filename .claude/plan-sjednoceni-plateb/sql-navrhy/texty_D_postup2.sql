-- =====================================================================
-- Texty D — web: platba jen předem online, smlouva až s doklady, věrnostní program a sleva po vrácení,
-- zahraničí, telefon denně 8–19, vratka stejnou cestou jako platba, kódy až po dokladech
-- =====================================================================
-- NÁVRH TEXTŮ (do supabase/migrations až po „ano“ majitele). Hlídané otiskem (md5) živého textu
-- (stav 2026-12-18): upravený řádek se nezmění. Změněné řádky mají smazané překlady → Velín → CMS →
-- Texty webu → „Přeložit vše“ (bez přepsání existujících). Idempotentní.
-- Fakta: kód VRACENI 200 Kč jen za první 3 dokončené výpůjčky motorky (generate_final_invoice_on_complete),
-- věrnost 1–20 % jen v aplikaci (loyalty_levels), telefon denně 8–19 (majitel 2026-12-18).

UPDATE faq_items SET answer = 'Ano. Helmu, bundu, kalhoty, rukavice i boty si bez motorky objednáš a zaplatíš online v sekci <a href="/pujceni-obleceni">Půjčení oblečení</a> – najdeš tam aktuální ceník i pobočky, na kterých je výpůjčka dostupná.<div><br></div><div>Rádi ti zapůjčíme také nepromoky, kotoučový zámek, síťku, tankvak apod. Cena je 100 Kč za celý set/den (je jedno, jestli si chceš půjčit vše nebo jen něco z toho). Tuhle doplňkovou výbavu půjčujeme jen na obslužné pobočce v Mezné u Pelhřimova – ozvi se nám předem, dohodneme se. Platí se vždy předem online – na místě se nic neplatí.</div>',
       translations = '{}'::jsonb, updated_at = now()
 WHERE id = '77557a0b-8c40-431e-a966-34848e738b7b' AND md5(answer) = 'f9b2fe90c5851cdcba220223f30df093';

UPDATE faq_items SET answer = 'Nic speciálního – malý technický průkaz a zelená karta jsou součástí motorky. Doporučujeme mít u sebe <strong>nájemní smlouvu</strong>, kterou ti pošleme e-mailem spolu s potvrzením rezervace, jakmile je zaplaceno a máš nahrané doklady.&nbsp;<div>Nájemní smlouva slouží jako doklad oprávněného užívání vozidla při případné policejní kontrole. Rovněž doporučujeme sjednání cestovního pojištění.</div>',
       translations = '{}'::jsonb, updated_at = now()
 WHERE id = 'bc998060-a598-433c-acc3-f0f03c32ca14' AND md5(answer) = 'ca91d033c1fd2ec167463223c65cc761';

UPDATE faq_items SET answer = '<p>Ano! Věrnostní program je součástí naší mobilní aplikace. Za každou dokončenou výpůjčku motorky sbíráš body a postupuješ na vyšší úroveň – každá úroveň znamená vyšší slevu (1 až 20 %) na další rezervace motorky udělané v aplikaci. Svou úroveň i to, kolik chybí do další, uvidíš v aplikaci po přihlášení. Aplikaci najdeš v Google Play (Android) i v App Store (iPhone).</p>
<p>A myslíme na tebe i mimo aplikaci — po každé z prvních tří dokončených výpůjček motorky ti e-mailem pošleme slevový kód 200 Kč na příští pronájem.</p>',
       translations = '{}'::jsonb, updated_at = now()
 WHERE id = '57912624-b5dd-4412-bbcc-e20d9c7a5938' AND md5(answer) = 'c6706b102d5aee6114f62023f621d475';

UPDATE faq_items SET answer = 'Ano, s motorkou můžeš bez problémů vyrazit i do zahraničí. Cesty mimo Česko neomezujeme, jen je potřeba dodržet územní platnost pojištění (zelená karta).<br>Pojištění se nevztahuje na Bělorusko, Írán, Rusko, Srbsko a Kypr ani na země, kde zelená karta neplatí vůbec (například státy Afriky) – jízda do těchto zemí je proto zakázána. Povolené státy jsou vyjmenované v nájemní smlouvě.',
       translations = '{}'::jsonb, updated_at = now()
 WHERE id = 'b0f644e0-643d-495f-b6db-7a752c02cbeb' AND md5(answer) = 'd49e2135724e5a608a4fde4ae50b9496';

UPDATE faq_items SET answer = 'Ano, <span style="font-weight: bold;">můžeš</span> <span style="font-weight: bold;">vyrazit </span>i do <span style="font-weight: bold;">zemí mimo EU</span>. Jen je potřeba dodržet územní platnost zelené karty kvůli povinnému ručení – povolené státy jsou vyjmenované v nájemní smlouvě. Do zemí, kde zelená karta neplatí (například státy Afriky), a do Běloruska, Íránu, Ruska, Srbska a na Kypr se s motorkou jezdit nesmí.&nbsp;',
       translations = '{}'::jsonb, updated_at = now()
 WHERE id = '1f0e38c0-35a8-4737-93ba-bde974234a9e' AND md5(answer) = '3e8ee689810fb5bcfbbc3a1136c0291e';

UPDATE cms_variables SET value = to_jsonb('Máš dotaz k <strong>půjčení motorky</strong>, potřebuješ poradit s výběrem?&nbsp;Zavolej nebo napiš. Telefonické dotazy vyřizujeme denně od 8:00 do 19:00 hodin; rezervace, výdej motorek i AI asistent fungují nonstop. Můžeš nás také sledovat na sociálních sítích.'::text),
       translations = '{}'::jsonb, updated_at = now()
 WHERE key = 'web.kontakt.intro' AND jsonb_typeof(value) = 'string' AND md5(value #>> '{}') = '219048026c023845e9e3c98a3b96be04';

UPDATE cms_variables SET value = to_jsonb('MotoGo24 sídlí v <strong>Mezné u Pelhřimova</strong>. Motorky tu vydáváme a přijímáme <strong>podle rezervace každý den</strong>, i o víkendu a ve svátek; telefonické dotazy vyřizujeme denně od 8:00 do 19:00. Druhou, samoobslužnou pobočku máme ve <strong>Velkých Němčicích u Brna</strong>.'::text),
       translations = '{}'::jsonb, updated_at = now()
 WHERE key = 'web.kontakt.seo_text.body' AND jsonb_typeof(value) = 'string' AND md5(value #>> '{}') = 'fa036af4fd58b351115373adf380205e';

UPDATE cms_variables SET value = to_jsonb('Stále se neorientuješ? Ozvi se nám telefonicky, e-mailem nebo přes naše sociální sítě — najdeš je v sekci <a href="/kontakt">Kontakt</a>. Telefonické dotazy vyřizujeme denně 8–19, AI asistent na webu ti poradí kdykoli — s výběrem motorky, termínem i s objednávkou dárkového poukazu.'::text),
       translations = '{}'::jsonb, updated_at = now()
 WHERE key = 'web.mapa_stranek.outro.body2' AND jsonb_typeof(value) = 'string' AND md5(value #>> '{}') = '5a00bd79de540e2dc3a36e1b966109a7';

UPDATE cms_variables SET value = to_jsonb('8. Sleva na příští jízdu – Po každé z prvních tří dokončených výpůjček ti automaticky zašleme slevový kód na další rezervaci.'::text),
       translations = '{}'::jsonb, updated_at = now()
 WHERE key = 'web.pujcovna.step.8' AND jsonb_typeof(value) = 'string' AND md5(value #>> '{}') = 'cc97937fcad7fd792aea0de8064c8be0';

UPDATE cms_variables SET value = to_jsonb('Po každé z prvních tří dokončených výpůjček ti automaticky zašleme slevový kód na další rezervaci.'::text),
       translations = '{}'::jsonb, updated_at = now()
 WHERE key = 'web.pujcovna.process.steps.7.text' AND jsonb_typeof(value) = 'string' AND md5(value #>> '{}') = '458436cbcd80ab8fd730dab549abc8da';

UPDATE cms_variables SET value = to_jsonb('Potvrzení a fakturu dostaneš e-mailem (po prvních třech výpůjčkách i slevový kód)'::text),
       translations = '{}'::jsonb, updated_at = now()
 WHERE key = 'web.jak_pujcit_vraceni_pujcovna.process.steps.3.title' AND jsonb_typeof(value) = 'string' AND md5(value #>> '{}') = 'b82bbc2575f3f647d847f1f2ac6924b9';

UPDATE cms_variables SET value = to_jsonb('Na tvůj e-mail jsme odeslali doklad o přijaté platbě. Potvrzení rezervace se smlouvou pošleme, jakmile budou nahrané doklady.'::text),
       translations = '{}'::jsonb, updated_at = now()
 WHERE key = 'web.layout.confirm.success.emailSentBooking' AND jsonb_typeof(value) = 'string' AND md5(value #>> '{}') = '403377d0ca989e06417c8edf4ab92432';

UPDATE cms_variables SET value = to_jsonb('Po připsání platby vám e-mailem pošleme doklad o platbě; potvrzení rezervace a smlouvu pošleme, jakmile budou nahrané doklady. Přístupový kód k motorce (máte-li zapůjčenou výbavu, i kód šatny) pošleme, jakmile budou doklady kompletní a v pořádku.'::text),
       translations = '{}'::jsonb, updated_at = now()
 WHERE key = 'web.layout.confirm.qrdocs.codesInfo' AND jsonb_typeof(value) = 'string' AND md5(value #>> '{}') = 'f2320307e1055e48f9a15913cca114a1';

UPDATE cms_variables SET value = to_jsonb('Jakmile doklady vyplníš, potvrdíme rezervaci a pošleme smlouvu. Přístupový kód k motorce (máš-li zapůjčenou výbavu, i kód šatny) pošleme po nahrání líce i rubu OP (nebo pasu) i ŘP a kontrole údajů.'::text),
       translations = '{}'::jsonb, updated_at = now()
 WHERE key = 'web.layout.confirm.paydocs.step3' AND jsonb_typeof(value) = 'string' AND md5(value #>> '{}') = '71ad9715483f645a030e04dfb8960acf';

UPDATE cms_variables SET value = to_jsonb('Rezervace byla stornována. Vrácení {amount} ({percent}%) jsme zahájili — peníze se vrátí stejnou cestou, jakou byla rezervace zaplacena (na kartu obvykle do 5–10 pracovních dnů).'::text),
       translations = '{}'::jsonb, updated_at = now()
 WHERE key = 'web.layout.editRez.cancel.success' AND jsonb_typeof(value) = 'string' AND md5(value #>> '{}') = '94af52cc36c64e42cab23a3fd521d210';

UPDATE cms_variables SET value = to_jsonb('Rezervace zkrácena. Vrácení {amount} ({percent}%) jsme zahájili — peníze se vrátí stejnou cestou, jakou byla rezervace zaplacena (na kartu obvykle do 5–10 pracovních dnů).'::text),
       translations = '{}'::jsonb, updated_at = now()
 WHERE key = 'web.layout.editRez.shorten.success' AND jsonb_typeof(value) = 'string' AND md5(value #>> '{}') = '070d3500b831a85ebf467e00a9d74e22';

UPDATE cms_variables SET value = to_jsonb('Vrácení proběhne stejnou cestou, jakou byla rezervace zaplacena (na kartu obvykle do 5–10 pracovních dnů).'::text),
       translations = '{}'::jsonb, updated_at = now()
 WHERE key = 'web.layout.editRez.storno.note' AND jsonb_typeof(value) = 'string' AND md5(value #>> '{}') = '7498fc94576207116f81063c8332f2e8';
