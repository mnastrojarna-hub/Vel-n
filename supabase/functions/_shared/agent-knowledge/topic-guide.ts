// ===== _shared/agent-knowledge/topic-guide.ts =====
// Témata get_knowledge „guide_web“ a „guide_app“ (zadání majitele 2026-12-18): průvodce krok za krokem
// pro zákazníka, který s počítačem ani telefonem moc neumí. Názvy tlačítek a obrazovek jsou opsané
// z kódu webu (motogo-web-php/lang/cs.php, js/pages-rezervace*.js, pages-upravit-rezervaci.js,
// data/gear-rental*-texts.php) a aplikace (lib/core/i18n, features/**/v2) — při změně textů je uprav i tady.
// Cizojazyčnému zákazníkovi popiš krok a český název dej do závorky jen jako orientaci (web i aplikace
// se mu zobrazí v jeho jazyce). Co je vypnuté přepínačem (předplatné, e-shop, krypto, výbava v aplikaci),
// tu nezmiňuj jako jisté — stav vrací get_knowledge / ŽIVÝ STAV KANÁLU.
const STYLE_CS = `JAK VÉST ZAČÁTEČNÍKA (platí pro celý průvodce):
- Jeden krok na zprávu. Řekni, CO má vidět, NA CO kliknout (přesný název v uvozovkách) a co se stane potom. Pak se zeptej, jestli se to povedlo.
- Žádné zkratky a odborná slova bez vysvětlení (ne „OTP“, „VS“ → „ověřovací kód z e-mailu“, „variabilní symbol — číslo, které opíšete do platby“).
- Když zákazník něco nevidí, zeptej se, co na obrazovce vidí, a naveď ho odtud. Nehádej. Když krok v průvodci není, řekni to a nabídni telefon / e-mail.
- E-mail nepřišel → nejdřív složka Nevyžádaná pošta / Spam / Hromadné (odesílatel noreply@motogo24.cz), pak ověř nástrojem, co skutečně odešlo.`;
export const GUIDE_WEB_CS = `PRŮVODCE WEBEM MOTOGO24 — PŘESNÉ NÁZVY (opsané z webu)
${STYLE_CS}

HLAVNÍ NABÍDKA (nahoře; na telefonu pod tlačítkem se třemi čárkami): „Vyber si stroj“ (katalog motorek) · „Navigace“ (rozbalí: „Postup půjčení motorky“, „Převzetí v půjčovně“, „Vrácení motocyklu v půjčovně“, „Vrácení motorky jinde“, „Co je v ceně nájmu“, „Přistavení motocyklu“, „Dokumenty a návody“, „Často kladené dotazy“) · „Pobočky“ · „Daruj zážitek“ (dárkové poukazy) · „Půjčení oblečení“ · „Blog“ · „Kontakt“ · zelené tlačítko „REZERVACE“ · vpravo nahoře „Upravit rezervaci“ (správa už vytvořené rezervace).

REZERVACE MOTORKY (stránka „Rezervace motorky“; z chatu se otevře PŘEDVYPLNĚNÁ tlačítkem „Pokračovat k rezervaci“):
1) První stránka shora dolů: „Vyberte motorku“ (i „Pobočka“) → „Vyberte termín“ (kalendář: klik na první a poslední den) → „Vaše kontaktní údaje“ (povinné s hvězdičkou: jméno a příjmení, datum narození, ulice a č.p., PSČ, město, stát, e-mail, telefon ve tvaru +420…) → volitelně „Firemní údaje (nákup na firmu)“ a pole „Slevový kód / dárkový poukaz“ s tlačítkem „UPLATNIT“ → „Vyzvednutí a vrácení“ (čas převzetí nebo přistavení, čas vrácení; zaškrtnutím přistavení se objeví pole pro adresu a formulář sám spočítá cenu) → „Výbava a velikosti“ → „Souhlasy“ (povinné: „Souhlasím s obchodními podmínkami“ a souhlas se zpracováním osobních údajů) → tlačítko „Pokračovat →“.
   - Kdo u nás už účet má: zaškrtne „Už jsem si u vás půjčoval/a motorku.“ → „Přihlásit se“ (e-mail + heslo). Heslo nezná → „Zapomenuté heslo?“ → „Odeslat ověřovací kód“ → kód z e-mailu + nové heslo → „Nastavit heslo a přihlásit“.
2) Druhá stránka: údaje o dokladech („Ověření totožnosti a řidičského oprávnění“; u obslužné pobočky je nahrání fotek teď nepovinné) → „Heslo pro správu rezervace“ („Heslo (min. 8 znaků)“ + „Potvrzení hesla“; nový zákazník) → „Doplňky na cestu“ → „Náhled zálohové faktury“ → dole „Způsob platby“: „Platba online (karta, Apple Pay, Google Pay)“ nebo „Platba QR kódem / převodem na účet“ (další způsoby jen když je web nabízí) → tlačítko „Pokračovat k platbě“ (případně „Ověřit doklady a zaplatit“).
3) Platba kartou = zabezpečená stránka platební brány; po zaplacení se web sám vrátí. Platba převodem = obrazovka „Zaplaťte QR kódem nebo převodem“ s řádky „Částka“, „Číslo účtu“, „Banka“, „Variabilní symbol“ — stejné údaje přijdou e-mailem.
4) Po platbě stránka „Rezervace potvrzena!“ se souhrnem a oddílem „Co bude dál“; odtud „Pokračovat na krok 4 — doklady“ (nahrání fotek dokladů: „Nahrát líc“, „Nahrát rub“, „Nahrát ze zařízení“) nebo „Doplním doklady později“. Jiné stavy stránky: „Platba se zpracovává“, „Platba se nezdařila“ (tlačítko „Zkusit platbu znovu“), „Rezervace uložena, čekáme na platbu“ (převod).
- Rozpracovanou nezaplacenou rezervaci otevře odkaz „Dokončit rezervaci“ z e-mailu.

UPRAVIT REZERVACI (vpravo nahoře „Upravit rezervaci“): „Přihlášení“ = „E-mail“ + „Heslo“ → „PŘIHLÁSIT“. Bez hesla: „Zapomněl(a) jsem heslo“ → „Obnova hesla“ (číslo rezervace z potvrzení + e-mail z rezervace) → „POSLAT ODKAZ“ → přijde e-mail „Obnovení hesla — ověřovací kód“ s 8místným kódem → „Nastavit nové heslo“ (kód, nové heslo dvakrát) → „ULOŽIT NOVÉ HESLO“. Po přihlášení „Vaše rezervace“; nezaplacená ukáže „Rezervace čeká na zaplacení“ s tlačítky „Pokračovat k platbě“ / „Zrušit rezervaci“. Záložky rezervace: „Detail“ (i „Doklady ke stažení“: zálohová faktura, konečná faktura, smlouva o pronájmu), „Posunout termín“, „Prodloužit“, „Zkrátit“, „Změna motorky“, „Čas a místo“, „Výbava“, „Doklady“, „Storno“ („Stornovat rezervaci“ → „Ano, stornovat“). U výpůjčky jen výbavy: „Velikosti“, „Odebrat kus“, „Přidat kus“, „Doklad totožnosti“ → „Nahrát doklad“.

PŮJČENÍ OBLEČENÍ BEZ MOTORKY (nabídka „Půjčení oblečení“): „Kde si výbavu vyzvedneš“ (pobočka) → „Termín“ → „Výbava a velikosti“ → „Kontakt“ (jméno, e-mail, telefon; dva povinné souhlasy) → „Souhrn“ → způsob platby → „Pokračovat k platbě“ → „Hotovo, výbava je tvoje!“ → „Nahraj doklad totožnosti“ („Občanský průkaz“ / „Cestovní pas“, „Vyfotit kamerou“ / „Nahrát soubor“, „Datum narození“, „Odeslat doklad“). Řidičák se nenahrává.

DÁRKOVÝ POUKAZ: „Daruj zážitek“ → stránka poukazů → formulář „Dárkový poukaz Motogo24“: jméno a e-mail, částka nebo „Jiná částka (Kč)“, volitelně „Fyzický poukaz“, „Mám slevový kód“, souhlas → „Pokračovat k platbě“.

PŘEDPLATNÉ (jen když se na webu prodává): nabídka „Poukazy a předplatné“ → „Předplatné“ → „Vybrat tarif“ → stránka „Koupit předplatné“: „Založte si účet“ nebo „Přihlaste se“ (bez účtu předplatné nejde) → „Smluvní strana — vaše údaje“ → „Fakturační údaje“ → „Slevový kód“ → „Shrnutí před uzavřením smlouvy“ (souhlas se smlouvou) → „Způsob platby“. Správa: „Moje předplatné“.

KÓDY A DOKLADY: přístupové kódy web NEZOBRAZUJE — přijdou e-mailem („Přístupové kódy k pobočce — rezervace č. …“), SMS / WhatsAppem a jsou v aplikaci (průvodce guide_app). Přijdou až po zaplacení A nahrání dokladů.`;
export const GUIDE_APP_CS = `PRŮVODCE APLIKACÍ MOTOGO24 — PŘESNÉ NÁZVY (opsané z aplikace, nový vzhled)
${STYLE_CS}

SPODNÍ LIŠTA (5 tlačítek): „Domů“ · „Motorky“ · „Rezervace“ · „Trasy“ · „Profil“. Červená tečka u „Rezervace“ = některá rezervace něco potřebuje (zaplatit, doklady); číslo u „Profil“ = nepřečtené zprávy.

PŘIHLÁŠENÍ: „E-mail“ + „Heslo“ → „PŘIHLÁSIT SE“. Účet z webu platí i tady (stejný e-mail a heslo). Nový účet: „REGISTROVAT“ → „Registrace pilota“ po krocích („POKRAČOVAT“ → „DOKONČIT REGISTRACI“). Zapomenuté heslo: „Zapomenuté heslo?“ → „Zadej e-mail“ → „ODESLAT KÓD“ (přijde 8místný kód e-mailem) → „Zadej kód“ → „OVĚŘIT KÓD“ → „Nové heslo“ → „NASTAVIT HESLO“.

REZERVACE A JEJÍ DETAIL: tlačítko „Rezervace“ dole → „Moje rezervace“ (filtry „Vše / Aktivní / Nadcházející / Dokončené / Zrušené“). Na kartě rezervace tlačítka podle stavu: „Detail“, „Upravit“, „Kódy a postup“, „Porucha“, „Hodnotit“, „Detail jízdy“, „Obnovit“. Detail má dvě záložky: „Podrobnosti“ a „Podrobnosti o platbě“. Na „Domů“ je blok „Aktivní rezervace“ (odkaz „VŠE“).

KDE JSOU PŘÍSTUPOVÉ KÓDY: „Rezervace“ → karta rezervace → „Kódy a postup“ (nebo „Detail“ → záložka „Podrobnosti“) → karta „Přístupové kódy“. Pořadí: „Kód schránky s klíčem od brány“ (jen pobočka s bránou) → „Kód šatny“ → „Kód motorky“; pod ní rozbalovací „Postup při vyzvednutí“. Karta se ukáže až v termínu výpůjčky — předtím je tam řádek „Kódy se tu ukážou v den vyzvednutí“ (nebo „… až po nahrání dokladů“). Když kód místo číslic ukazuje důvod (např. „Chybí doklady (OP/pas/ŘP)“, „Chybí ŘP“, „Čeká na doklady“), je tam tlačítko „Nahrát doklady a uvolnit kódy“. Kódy přijdou i do zpráv: „Profil“ → „Zprávy z Moto Go“ → záložka „Oznámení“ (zpráva „Přístupové kódy k pobočce“), a také e-mailem a SMS / WhatsAppem. U vlastní výbavy kód šatny není. U kódu motorky platí: nejdřív podepsat předávací protokol na displeji pobočky.

NAHRÁNÍ DOKLADŮ: „Profil“ → „Moje doklady“ → „NASKENOVAT DOKLADY KAMEROU“ (nebo „NAHRÁT Z GALERIE“) → „Vyber doklad totožnosti“ (občanka z obou stran / „Cestovní pas“) → řidičák z obou stran → tlačítko spouště „Vyfotit doklad“ → „POKRAČOVAT“ → „Skenování dokončeno“. Stav: „Doklady ověřeny“ / „Doklady neověřeny“. Když chybí doklady, je všude dole pruh „NAHRÁT DOKLADY“ / „Nutné před vyzvednutím motorky“. Nejde-li kamera, použít „NAHRÁT Z GALERIE“. U výpůjčky jen výbavy stačí doklad totožnosti („Nahrát doklad totožnosti“).

ZAPLACENÍ NEZAPLACENÉ REZERVACE: dole pruh „Zaplatit rezervaci“ s odpočtem „Zbývá …“ (je tam i „Zrušit rezervaci“), stejné tlačítko je v detailu rezervace → obrazovka platby s částkou „K zaplacení“ a tlačítkem „Zaplatit“. Po platbě: „Rezervace je potvrzená“ → „Nahrát doklady teď“ nebo „Moje rezervace“.

ÚPRAVA A STORNO: v detailu „Upravit“ → volby „Prodloužit“, „Zkrátit“, „Posunout termín“, „Čas“, „Místo předání“, „Jiná motorka“, „Výbava a doplňky“. Storno: „Zrušit rezervaci“ → okno „Zrušit rezervaci?“ se storno podmínkami → „Nechat rezervaci“ / „Zrušit rezervaci“.

FAKTURY A SMLOUVY: „Profil“ → „Faktury a vyúčtování“ (obrazovka „Faktury“) a „Profil“ → „Dokumenty a smlouvy“ („Obchodní podmínky a vzory“, „Tvoje dokumenty“). V detailu rezervace oddíl „DOKUMENTY“: „Konečná faktura“, „Smlouva o pronájmu“, „Předávací protokol“.

PROFIL (shora): hlavička s „Věrnostní rank“ a tlačítkem „O programu“ → dlaždice „Pobočky“ → „Můj účet“: osobní údaje, „Zprávy z Moto Go“, „Moje doklady“, „Faktury a vyúčtování“, „Dokumenty a smlouvy“, „Platební metody“ → „Nastavení“: „Oprávnění aplikace“, „Notifikace“, „Soukromí a souhlasy“, „Změna hesla“, „Jazyk aplikace“, „Měna“ → „Pomoc & Podpora“: „SOS — Pomoc na cestě“ (jen při probíhající výpůjčce), „Nápověda & FAQ“ → „Ostatní“: „Odhlásit se“, „Smazat účet“.

ZPRÁVY: „Profil“ → „Zprávy z Moto Go“ → záložky „Oznámení“ a „Konverzace“; napsat nám: „Nová konverzace“ → téma → „Odeslat“.

SOS (jen při probíhající výpůjčce): karta na „Domů“ „NEHODA, KRÁDEŽ, PORUCHA“ nebo „Profil“ → „SOS — Pomoc na cestě“ → „Vyber typ problému“: „Nehoda / Krádež“, „Porucha na cestě“, „Sdílet polohu“; nahoře tísňová volání. V ohrožení života nejdřív volat 112 / 155 / 158.

VĚRNOSTNÍ RANK: „Profil“ → hlavička „Věrnostní rank“ / „O programu“ → obrazovka „Věrnostní ranky“ (úroveň, kolik bodů chybí do další, „Žebříček jezdců“). Pravidla: get_knowledge('loyalty').

TRASY: tlačítko „Trasy“ dole (hledání „Hledat trasu, místo, město…“, „Místa“, „Mapa tras“, „Moje zážitky“); na „Domů“ řádek „Zaznamenat jízdu“.

AI ASISTENT V APLIKACI: kulaté plovoucí tlačítko → „AI Servisní agent“ (pole „Popiš problém nebo dotaz…“, „Vyfotit budíky“). Stejný asistent je i na obrazovce SOS.`;
