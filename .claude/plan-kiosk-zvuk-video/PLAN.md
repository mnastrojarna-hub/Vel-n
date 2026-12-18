# Plán: vlastní zvuky, hlášení a videa pro každou pobočku a kóji (NEIMPLEMENTOVÁNO)

Umístění: záměrně mimo `raspberry/motogo-box/` — změna tam po sloučení zaeviduje novou verzi jednotky.

Zadání majitele 2026-12-18. Zatím jen plán — nic z toho jednotka ani Velín neumí. Realizace = nová verze
motogo-box + Velín + SQL (vždy přes schválení SQL majitelem).

## 1. Co majitel chce
- **Hlášení / zvuky podle situace:** vyzvednutí motorky, vrácení motorky, vyzvednutí výbavy (šatna),
  vrácení výbavy. Každá situace má vlastní nahrávku. Další situace doplnit (návrh v §3).
- **Každá samoobslužná pobočka má vlastní texty a zvuky** (nářečí a jazyk podle místa: Plzeňsko plzeňsky,
  Morava moravsky, Slovensko slovensky…). Nahrávky jsou různé pro vyzvednutí i vrácení.
- **Zvuk v jednotlivých kójích:** dnes hraje vše v kóji 8 (šatna). Nově může hrát v kóji motorky
  (např. vyzvednutí jen motorky bez výbavy). **Když pro kóji nahrávka není, hraje jako dnes kóje 8.**
- **Video v kójích s motorkou:** videonávod k motorce a instruktáž (např. když si někdo půjčuje jen
  motorku). Jiné video při vyzvednutí a jiné při vrácení, a jiné podle pobočky.
- **Hardware (majitelem zatím nepotvrzeno, „něco slabšího, možná 3“):** na pobočce ~6× Raspberry Pi —
  Raspberry Pi 5 = hlavní jednotka (dnešní motogo-box), ostatní slabší (např. Pi 3) jako přehrávače
  v kójích, každý s vlastní zvukovou kartou (a displejem / výstupem na video tam, kde je motorka).

## 2. Návrh řešení (k odsouhlasení před realizací)
- **Velín → Pobočky → Samoobsluha → „Zvuky a videa“:** knihovna médií pobočky; řádek = situace × cíl
  (šatna / kóje N / všude) × jazyk (volitelně) → soubor. Nahrávání přetažením jako dnes „Hudba pobočky“
  (převod do jednotného formátu na serveru), náhled přehrání, stav „staženo na jednotku“.
- **Pořadí výběru:** kóje + situace → šatna (kóje 8) + situace → nic (jen hudba jako dnes). Hudba se po
  dobu hlášení ztlumí a pak vrátí (ducking).
- **Úložiště:** Supabase Storage (bucket pobočky), metadata v tabulce (pobočka, situace, cíl, verze,
  kontrolní součet). Jednotka si média stáhne dopředu do cache (funguje i offline, LTE šetří: stahovat
  jen změny, velká videa mimo špičku).
- **Satelitní přehrávače (slabší Raspberry):** žádný vlastní internet ani Velín — jen místní síť
  k hlavní jednotce (Pi 5 jim posílá příkaz „přehraj X“ a média). Pravidlo 0 z CLAUDE.md platí dál:
  internet jen přes LTE hlavní jednotky; zapojení satelitů do eth0 sítě modulů je síťová změna →
  jen s daty z jednotky a přes canary s rollbackem (`scripts/lib/netcanary.sh`).
- **Spouštění:** z dnešních událostí toku (kód šatny / kód motorky / protokol / vrácení — CONTRACT §28,
  §32, §33); hlášení se nesmí opakovat při znovuotevření dveří ve stejné relaci.
- **Diagnostika:** přehrávače a média v Kompletní diagnostice pobočky (dostupnost satelitu, zvuková
  karta, chybějící soubor) + zkušební přehrání z Velína.

## 3. Otázky na majitele (před realizací)
1. Konečný hardware satelitů (Pi 3 / Pi Zero 2 / jiné), displeje pro video (velikost, dotyk?), kolik kójí
   má mít video.
2. Další situace: přednostně návrh — „kód zadán moc brzy“, „dveře zůstaly otevřené“, „protokol podepsán“,
   „vrácení dokončeno / jen zaparkováno“, „zapomenutá věc (krátkodobý kód)“, „servisní otevření“.
3. Má video hrát samo po otevření kóje, nebo až po klepnutí? Se zvukem z reproduktoru kóje?
4. Jazyk nahrávky podle pobočky, nebo i podle jazyka zákazníka (cizinec na moravské pobočce)?
5. Kdo nahrávky vyrábí (dodá majitel jako soubory?) a jestli chce v knihovně i společné výchozí nahrávky.
