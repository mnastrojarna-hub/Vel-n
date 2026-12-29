# Zjednodušení Velínu — CO JE HOTOVÉ, 2. část (od 2026-12-29)

Navazuje na `OPRAVENO.md`.

## 1. Servis jen podle km — obrazovky Velínu

Funguje s dnešní databází i s databází po schválené změně (`lib/serviceDue.js` → `kmOnlyDue`): z dnešní
databáze si vezme jen skutečné km a časové lhůty s odhady zahodí.

| Kde | Dřív | Teď |
|---|---|---|
| Servis | 6 záložek | 4: K řešení · V servisu · Servisní knížka (podle motorek / všechny záznamy) · STK & Emise. Staré odkazy fungují |
| K řešení | Přehled + Plánované, tři různé pohledy na totéž | jen motorky po termínu nebo do 1 000 km; „Naplánovat“ otevře výběr úkonů a den |
| Stavy | Po termínu / Blíží se / Neověřeno, podle km i dní | Po termínu / Do 1 000 km / V pořádku / Chybí km |
| Úkony bez km | samostatné lhůty po měsících | „Kontroluje se při velkém servisu“ — přidají se samy do velkého servisu |
| Nový plán, úprava intervalu, nová motorka | km i dny | jen km; bez km nejde uložit |
| „Pravidelný servis“ | každých X dní / X rezervací / měsíčně / km | jen km, pro více motorek najednou |
| Flotila → sloupec „Další servis“ | vždy prázdný (četl pole, do kterého nikdo nezapisuje) | nejbližší servis, stejné číslo jako v Servisu |
| Flotila → detail → Nájezd a servis | vlastní výpočet podle sezóny, hranice 20 %, vymyšlený „Velký zimní servis“ | stejná data jako Servis; skutečné km od nákupu místo sezónního odhadu měsíčního průměru |
| Odznak v menu, zvonek, čísla nahoře | jiný výpočet než seznam | stejné číslo jako seznam |
| AI asistent (briefing, servis) | četl prázdné pole → servis nikdy nenahlásil | stejná čísla jako Servis (`ai-copilot/service-due.ts`) |

Pryč: `ServiceSchedule.jsx`, `serviceScheduleUtils.js` (nepoužívaná sezónní logika), ruční termín u plánu —
nahrazuje ho naplánovaný servisní záznam na konkrétní den.

## 2. Jednoznačné chyby opravené přitom

- **Nákupní objednávky (Logistika)**: položky se ukládaly do neexistujícího sloupce `item_id` (správně
  `inventory_id`), takže objednávka s položkami spadla na chybě; „Označit odeslané“ zapisovalo stav `sent`,
  který tabulka nezná (správně `ordered`) — totéž po odeslání e-mailu dodavateli. „Potvrdit přijetí“ teď
  opravdu přičte kusy na sklad.
- **Naplánovat servis → Jednorázový**: konec příkazu byl omylem v komentáři, takže servisní objednávka
  vznikla bez vazby na servisní záznam a chyba uložení se neukázala.
- V databázi opraveno SQL `20270104b` a `20270104d` (`auto_check_service_parts`, `_create_gear_po`,
  `auto_order_gear_shortages` používaly stejný neexistující sloupec).

## 3. AI Ředitel → AI Copilot

- AI Copilot → záložka **Agenti** → „Agenti pro zákazníky“: nastavení SOS agenta, Web agenta a Správce zpráv
  (stejné formuláře, stejné místo uložení). Vidí je jen účet, který měl přístup do AI Ředitele; v seznamu
  oprávnění se to jmenuje „Nastavení AI agentů“.
- Briefing, priority a zdraví agentů = rychlá volba „Briefing & priority“ v chatu Copilota.
- AI Ředitel není v menu. Adresa `/orchestrator` funguje dál (nic se nesmazalo); vrácení = jedno slovo
  v `lib/velinSections.js`.
- Ověřeno v prohlížeči naslepo: majitel, zaměstnanec bez oprávnění (nastavení nevidí), telefon. 0 chyb.

## 4. Ověření Servisu

Sestavení, strojová kontrola (0 nálezů) a zkouška v prohlížeči na 27 skutečných motorkách s vymyšlenou
servisní historií, jednou nad dnešní a jednou nad novou databází: 11 kroků, 0 chyb, počítač i telefon.
Převod plánů zkoušen na místní kopii databáze, dvakrát po sobě. Živý Velín jsem neviděl.

## 5. Zápisy při pouhém otevření obrazovky (první polovina — bez změny databáze)

Zrušeno, protože to už dělá server: rušení nezaplacených a „aktivace“ rezervací (Rezervace), přepočet stavu
servisu (Flotila), vypínání vyčerpaných kódů (Slevové kódy), zneplatnění poukazů (Dárkové poukazy).

Opraveno:

- **Finance → Závazky mohlo smazat platné závazky.** Stránka při otevření mazala závazky, ke kterým se jí
  nepodařilo načíst doklad — stačil výpadek spojení. Mazání je pryč (závazek smazaného dokladu maže databáze
  sama), zapisuje se jen skutečný rozdíl proti dokladu.
- **Zaplacená rezervace zaseklá v „čeká na platbu“** se přepínala rovnou na aktivní s časem převzetí = teď,
  i když zákazník ještě nepřišel. Nově jen na rezervovanou; smlouva se nevytváří dvakrát.
- **Konečné faktury**: Velín je vystavoval i náhradní motorce po SOS, výpůjčce z předplatného za 0 Kč a ještě
  nevrácené motorce. Nově stejná pravidla jako server.
- **Skóre zákazníka**: ukládá se jen při změně; výpadek už nepřepíše poznámku a hodnocení v profilu a poznámka
  se skóre se navzájem nepřepisují.
- **SOS**: automatické potvrzení lehkého hlášení nepřepíše, co mezitím udělal kolega. Návod k motorce se
  zapisuje jen po nahrání.

Druhá polovina (SQL `20270104c–e`, majitel „ano“ 2026-12-29): návrat motorky po „nedostupná do“, zaseklé
zaplacené rezervace, chybějící konečné faktury, prošlé slevové kódy a závazky po splatnosti dělá každých 10 minut
server (`velin_upkeep`), závazky srovnává s dokladem databáze. Z prohlížeče je to pryč (při
otevření se ukládá už jen přepočtené skóre zákazníka a chybějící adresa návodu). Opravená objednávka z „Chybí kus“ a **časová osa SOS** (dřív se neuložil žádný krok obsluhy ani poznámka;
poznámky obsluhy zákazník nevidí).

Ověřeno: 25 obrazovek otevřeno naslepo nad podvrženým systémem s výpisem každého zápisu, Závazky a Skóre i při výpadku;
zdrojový kód všech obrazovek prohledán strojově na zápisy spouštěné otevřením.

## 6. Nalezeno, zatím beze změny

- **Rozesílky „VIP zákazníci“** nikdy nikoho nenajdou (hledají údaj `score`, uložený se jmenuje `total`). Skóre se
  navíc počítá jen zákazníkům, kterým někdo otevřel záložku Skóre → nejdřív počítat na serveru, pak opravit filtr.
- **Blokace motorky do budoucna** (hromadná akce ve Flotile) uloží jen důvod a datum, motorka jde dál půjčit.

## 7. Servis × výpůjčky (rozhodnutí majitele 2026-12-29)

Servis se přizpůsobuje výpůjčkám, ne naopak:

| Situace | Půjčování |
|---|---|
| servis vyskočil sám podle km / motohodin | jen svítí v „K řešení“, nic neblokuje (tak to bylo i dosud) |
| naplánovaný servis bez potvrzeného termínu | jen plán: neblokuje a sám se na „V servisu“ nepřepne; po termínu svítí v „Čeká na potvrzení termínu“ |
| „Potvrdit termín“ | server zkontroluje rezervace; kolize = nepotvrdí se, ukáže kdo a nabídne nejbližší volný termín; potvrzený termín blokuje a v daný den se motorka přepne do servisu |
| ruční přesun do servisu, urgentní servis | blokuje hned |
| motorka v dílně déle, než se čekalo, nebo bez zadaného návratu | blokuje dnešek a zítřek, dokud ji dílna nevrátí (dosud ji web a appka znovu nabízely) |

Velín je hotový a pozná, jestli databáze potvrzování umí — do nasazení SQL se chová jako dřív. **SQL čeká na „ano“**
(sloupec `maintenance_log.term_confirmed_at`, RPC `service_confirm_term`, jedna podmínka navíc ve funkcích, které
kontrolují servis). Hromadná blokace ve Flotile od pozdějšího dne se dřív jen tvářila jako uložená — teď to řekne
a pošle obsluhu do kalendáře motorky.
