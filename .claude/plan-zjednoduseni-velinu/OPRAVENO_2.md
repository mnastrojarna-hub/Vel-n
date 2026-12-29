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
- Neopravené v databázi (čeká na SQL): `auto_check_service_parts` (součást návrhu Servis),
  `_create_gear_po` a `auto_order_gear_shortages` („Chybí kus“ → objednávka) používají stejný neexistující
  sloupec.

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
