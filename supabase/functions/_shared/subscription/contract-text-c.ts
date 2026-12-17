// ===== _shared/subscription/contract-text-c.ts =====
// Smlouva o předplatném MotoGo24 — VESTAVĚNÁ kopie textu (čl. 11–16 a příloha) pro případ, že v document_templates chybí řádek
// `subscription_contract` (potvrzení koupě nikdy neodchází bez smlouvy — P13 A6). Text = P5a + P5b, shodný se šablonou
// v sql-navrhy/p17_smlouvy.sql po úpravě 20261217b_sub_contract_template_vars.sql (test hlídá shodu). Provozovatel je v textu DOSLOVA.
// Odstavce s `data-only="annual|monthly"` se tisknou jen u dané úhrady (docs.ts). NEUPRAVOVAT ručně jen na jednom místě.
export const CONTRACT_HTML_C = `<h2>11. Ukončení smlouvy</h2>
<p>11.1 Smlouva končí uplynutím Období, pokud se podle čl. 8 neobnoví.</p>
<p>11.2 Smlouvu lze kdykoli ukončit dohodou. Z vážných důvodů na straně Zákazníka (zejména dlouhodobá nemoc nebo pozbytí řidičského oprávnění) může Poskytovatel na jeho žádost souhlasit s předčasným ukončením nebo s přerušením Předplatného; na takový postup není právní nárok.</p>
<p>11.3 Poskytovatel může od smlouvy odstoupit, poruší‑li ji Zákazník podstatným způsobem, zejména pokud</p>
<p class="sub">a) užije motocykl způsobem, který Nájemní podmínky označují za hrubé porušení (například řízení pod vlivem alkoholu nebo jiné návykové látky, přenechání motocyklu jiné osobě, nevrácení motocyklu),</p>
<p class="sub">b) obchází pravidla čerpání nebo uvede nepravdivé údaje o své osobě či řidičském oprávnění,</p>
<p class="sub">c) je déle než 30 dnů po výzvě v prodlení s úhradou škody nebo jiného dluhu z nájemní smlouvy.</p>
<p>11.4 Odstoupí‑li Poskytovatel podle čl. 11.3, vrátí Zákazníkovi poměrnou část předem zaplacené ceny připadající na dobu po účinnosti odstoupení; je oprávněn započíst proti ní své splatné pohledávky za Zákazníkem.</p>
<p>11.5 Zákazník může od smlouvy odstoupit, poruší‑li ji Poskytovatel podstatným způsobem, zejména neumožní‑li mu v období od 1. dubna do 31. října z důvodů na své straně po dobu delší než 30 po sobě jdoucích dnů čerpat Předplatné na žádné pobočce zahrnuté v Tarifu. Poskytovatel mu v takovém případě vrátí poměrnou část ceny připadající na dobu po účinnosti odstoupení a Zákazník není povinen hradit další splátky.</p>
<p>11.6 Ukončením smlouvy nezanikají práva a povinnosti z již uskutečněných výpůjček.</p>
<h2>12. Dostupnost a provoz</h2>
<p>12.1 Poskytovatel může provoz poboček omezit nebo přerušit z důvodu sezónní uzavírky, údržby, nepříznivého počasí nebo okolností, které nemůže ovlivnit. Termíny plánovaných uzavírek zveřejňuje na webu a v aplikaci.</p>
<p>12.2 Zruší‑li Poskytovatel potvrzenou Výpůjčku z předplatného z důvodů na své straně, nabídne Zákazníkovi náhradní motocykl nebo termín; taková rezervace se do povinné pauzy nezapočítává.</p>
<p>12.3 Poskytovatel neodpovídá za to, že Zákazník Předplatné nevyužije nebo je využije v menším rozsahu, než zamýšlel.</p>
<h2>13. Změna podmínek</h2>
<p>13.1 Poskytovatel může tuto smlouvu v přiměřeném rozsahu změnit, vyžádá‑li si to změna právních předpisů, technické nebo provozní změny služby nebo rozšíření sítě poboček. Cenu za běžící Období a parametry Tarifu v neprospěch Zákazníka během Období měnit nelze.</p>
<p>13.2 Změnu oznámí Zákazníkovi e‑mailem nejméně 30 dnů před její účinností. Zákazník ji může odmítnout a smlouvu ke dni účinnosti změny vypovědět; Poskytovatel mu pak vrátí poměrnou část ceny připadající na dobu po ukončení a Zákazník není povinen hradit další splátky.</p>
<h2>14. Osobní údaje</h2>
<p>Poskytovatel zpracovává osobní údaje Zákazníka pro účely uzavření a plnění této smlouvy, vedení Zákaznického účtu, vyúčtování a plnění zákonných povinností. Platby kartou zpracovává poskytovatel platebních služeb. Podrobnosti včetně práv Zákazníka obsahují Zásady zpracování osobních údajů zveřejněné na www.motogo24.cz.</p>
<h2>15. Reklamace a řešení sporů</h2>
<p>15.1 Reklamace a stížnosti lze uplatnit e‑mailem na info@motogo24.cz nebo písemně na adrese sídla; Poskytovatel je vyřídí nejpozději do 30 dnů.</p>
<p>15.2 Spotřebitel má právo na mimosoudní řešení sporu u České obchodní inspekce, Štěpánská 567/15, 120 00 Praha 2, www.coi.cz, adr.coi.cz. Česká obchodní inspekce je zároveň orgánem dozoru.</p>
<h2>16. Závěrečná ustanovení</h2>
<p>16.1 Smlouva se řídí právem České republiky; spotřebitel s bydlištěm v jiném členském státě Evropské unie tím není zbaven ochrany, kterou mu poskytují kogentní předpisy jeho státu.</p>
<p>16.2 Smlouva je uzavřena elektronicky okamžikem, kdy Zákazník odešle objednávku s potvrzením, že se s touto smlouvou seznámil a souhlasí s ní, a kdy Poskytovatel obdrží první platbu. Poskytovatel smlouvu uchovává a zasílá ji Zákazníkovi e‑mailem v textové podobě; Zákazník ji má k dispozici i ve svém Zákaznickém účtu.</p>
<p>16.3 Smlouva se uzavírá v českém jazyce; případný překlad má jen informativní povahu.</p>
<p>16.4 Je‑li tato smlouva v rozporu s Nájemními podmínkami, má přednost tato smlouva, pokud jde o cenu a pravidla čerpání Předplatného; v ostatním mají přednost Nájemní podmínky.</p>
<p>16.5 Je‑li některé ustanovení neplatné nebo neúčinné, nedotýká se to ostatních ustanovení.</p>
<p>16.6 Strany si doručují e‑mailem na adresy uvedené v čl. 1; Zákazník je povinen udržovat své kontaktní údaje v Zákaznickém účtu aktuální.</p>
<p>V {{contract_place}} dne {{contract_date}} · MotoGo24 s.r.o. · {{customer_name}} (souhlas udělen elektronicky {{consent_at}})</p>
<h2>Příloha — Poučení o právu odstoupit a vzorový formulář</h2>
<p><strong>Poučení.</strong> Do {{withdrawal_days}} dnů ode dne uzavření smlouvy máte právo od ní odstoupit bez udání důvodu. O odstoupení nás informujte jednoznačným prohlášením — v Zákaznickém účtu, e‑mailem na info@motogo24.cz nebo dopisem na adresu MotoGo24 s.r.o., Mezná 9, 393 01 Mezná. Stačí, když je odešlete před uplynutím lhůty. Po odstoupení vám bez zbytečného odkladu, nejpozději do 14 dnů, vrátíme všechny přijaté platby stejným způsobem, jakým jste je uhradili. Pokud jste výslovně požádali o čerpání už během této lhůty, snížíme vracenou částku o poměrnou část ceny za dobu od vaší žádosti do odstoupení.</p>
<p><strong>Vzorový formulář.</strong> „Adresát: MotoGo24 s.r.o., Mezná 9, 393 01 Mezná, info@motogo24.cz. Oznamuji, že tímto odstupuji od smlouvy o předplatném MotoGo24 č. … uzavřené dne … . Jméno a příjmení: … Adresa: … Datum: … Podpis (jen při zaslání v listinné podobě): …“</p>`
