# Marketing — rozbor obrazovek (2026-12-29)

Zadání majitele: Marketing je nepřehledný; zjednodušit a sjednotit podle Rezervací.

Zdroj: všech 37 souborů `velin/src/pages/marketing/`, SQL Marketingu, kód pracovníka
(`marketing-worker/src/`). Značky: **✔** = zkontrolováno podruhé, bez značky = nalezeno průzkumem v kódu,
**?** = podezření. `M/` = `velin/src/pages/marketing/`.

**Co se nemění:** pojistky kampaní, stropy útraty ani schvalování majitelem. Návrhy níže jsou jen
přeuspořádání, potvrzení navíc a srozumitelnější popisky.

## 1. Jak je to dnes poskládané

8 záložek, 27 sbalitelných bloků, 12 karet, detail dílu jako okno. Asi 65 nastavení (23 přepínačů)
roztroušených na 5 záložkách: Nastavení 54, Sítě 7, Měření 2, Předlohy 2 a přepínač u každého pravidla.

- **Přehled**: Čeká na vás · Chystá se ke zveřejnění · Náklady tento měsíc · Co se právě děje
- **Videa**: nový díl, seznam → okno dílu (kroky, záběry, rozhodnutí až 6 tlačítek, texty a zveřejnění)
- **Příspěvky**: zveřejnit hned / zkusit znovu
- **Sítě**: Instagram a Facebook, YouTube, označení AI
- **Kampaně**: Správce kampaní · Nové kampaně · Návrhy změn · Zpráva správce · Kampaně za 28 dní ·
  zálohy Google Ads · podklady z Facebooku · Pravidla
- **Měření**: dlaždice, graf, 7 podrobných bloků, 2 nastavení
- **Předlohy**: bible, styl, postavy / rekvizity / místa, kánon
- **Nastavení**: hlavní vypínač, přístupy, přihlášení Google, Výroba videí (19 polí), Správce kampaní
  (34–42 polí), poslední práce

## 2. Hlavní vady

1. **Akce, které stojí peníze nebo něco zveřejní, vypadají jako každé jiné tlačítko.**
   - „Schválit a vyrobit video“ — nejdražší krok, bez potvrzení a bez odhadu ceny (`M/MktEpisode.jsx:56–59`).
   - „Naplánovat“ veřejné zveřejnění — bez potvrzení (`M/MktSchedule.jsx:33–37`).
   - „Spustit kampaň“ vypadá stejně jako „Založit pozastavenou“ (`M/MktBuilds.jsx:137, 139`).
   - „Vyhodnotit teď“ platí rozbor bez potvrzení (`M/MktAds.jsx:88`).
   - Změna režimu a zvýšení stropů se uloží jedním „Uložit kampaně“.
2. **Chyba načtení se tváří jako „nic“.** Přehled napíše „Nic nečeká.“, Videa „Žádné díly.“, Předlohy
   „Zatím prázdné“; jiné bloky při chybě prostě zmizí.
3. **Kdo smí schvalovat, není vidět.** Scénář, obrázky, video, naplánování a návrhy změn kampaní smí
   schválit každý účet s přístupem do sekce; jen majitel smí nové kampaně, spuštění, nastavení kampaní a
   hlavní vypínač. Obrazovka to neukazuje (otázka M1).
4. **Nová kampaň vzniká nahráním souboru.** Obrazovka neříká, kde se soubor vezme; postup nemá ukazatel
   kroků; výsledek spuštění je v jiném bloku.
5. **Formulář „Správce kampaní“ má 34–42 polí bez členění**; počasí pro měření je ve formuláři výroby videí.
6. **Technické výrazy**: názvy klíčů (`MKT_GITHUB_TOKEN` …), „Supabase → Edge Functions → Secrets“,
   „pracovník“, „stínový režim“, „Voice ID“, názvy modelů, anglická zadání, syrové kódy chyb.
7. **Přepínače dvojího druhu**: někde uloží hned, jinde až tlačítkem dole a bez upozornění na neuložené.
8. **Stejná věc ze dvou míst**: hlavní vypínač (pruh nahoře × Nastavení), „Zveřejnit hned“ (díl × Příspěvky),
   stav přístupů (Sítě × Nastavení), dva různé bloky jménem „Správce kampaní“, hlas postavy 4 cestami.
9. **Vlastní prvky místo sdílených**: 7 ručních tabulek bez karet na mobilu, 6 map stavů, asi 20 ručních
   odkazových tlačítek, dvojí barva aktivního filtru, „Zahodit“ jednou červené a jednou šedé.
10. **Detail dílu je okno**, ne stránka; skupiny v seznamu nejdou v pořadí výroby.
11. **Marketing nemá odznak v menu** — čekající schválení není mimo sekci vidět.
12. Vidět je i to, co je vypnuté nebo jednorázové (zálohy mezi denními bloky, přihlášení Google po uložení,
    „Synchronizace rtů (zkušební)“, Sklik **?**).

## 3. Rozpory

Jsou v `ROZPORY.md`. Nejzávažnější:
- **Strop 0 Kč** ✔ — obrazovka píše „stropy 0 Kč denně / 0 Kč měsíčně“, pojistka bere nulu jako „bez stropu“
  (`marketing-worker/src/ads/guard.js:48–55`). Čte se to opačně, než to platí. Řešení jen se zadáním
  majitele (otázka M2) — pojistky se bez něj nemění.
- **Spuštěná kampaň** se v „Nových kampaních“ dál ukazuje jako pozastavená s tlačítkem „Spustit kampaň“.
- **„Zaplacené rezervace“** mají v Měření dvě definice na jedné stránce a třetí v Analýze.
- **Období**: nahoře 30 dní / 3 měsíce / rok, bloky pod tím vlastní (30, 30, 90), Kampaně pevně 28 dní.

## 4. Cílový stav

**5 záložek místo 8:**
1. **Přehled** — jediný seznam „Čeká na vás“ (díly, příspěvky s chybou, návrhy změn, nové kampaně)
   + odznak v menu.
2. **Videa** — pohledy Díly / Zveřejněné příspěvky / Předlohy seriálu. Díl jako stránka s pevným ukazatelem
   Scénář → Obrázky → Video → Zveřejnění; v každém kroku jedno hlavní tlačítko, ostatní pod „Další možnosti“.
3. **Kampaně** — průvodce novou kampaní (Nahrát návrh → Zkontrolovat → Založit pozastavenou → Spustit)
   se stavem včetně „Spuštěna“; návrhy změn; jedna tabulka kampaní s volbou období. Zpráva správce,
   pravidla, zálohy a podklady pod „Pokročilé“.
4. **Výsledky** (dnes Měření) — jedno období pro celou stránku, jedna vysvětlená definice zaplacené
   rezervace (stejná jako v Analýze). Přebírá z Analýzy zdroje rezervací a návštěvnost.
5. **Nastavení** — tři části: Základní (vypínač, sítě, délka dílu, rozpočet, stropy s jasným „bez stropu“)
   · Pokročilé (modely, pokusy, známky, náběh, hodiny) · Připojení služeb, jen pro majitele.

**Sjednotit:** sdílená tabulka s kartami na mobilu, jedna mapa stavů, sdílená tlačítka, jeden vzhled pro
„stojí peníze / zveřejní“ — vždy s potvrzením a částkou, přepínače jednoho druhu, jeden formát data a
částek (jen Kč), stavy načítání / prázdna / chyby s „Zkusit znovu“.

**Přejmenovat:** „Stínový režim“ → „Jen navrhuje“, „Kánon“ → „Co v seriálu platí“, „Bible“ → „Popis
seriálu“, „pracovník“ → „zpracování na pozadí“.
