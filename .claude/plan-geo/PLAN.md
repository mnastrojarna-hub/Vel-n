# Viditelnost MotoGo24 pro AI (ChatGPT, Gemini, Claude, Perplexity) — rozbor a plán

Stav k 2026-12-20. Jen plán — nic z toho není udělané. Pokračovat až po pokynu majitele.

## 1. Co už máme (ověřeno v repu a na živém webu)

| Věc | Stav |
|---|---|
| `robots.txt` s výslovným povolením 28 AI robotů | živé |
| `llms.txt` (12 kB), `llms-full.txt` (122 kB), `ai.txt` | živé, generuje se z DB |
| `.well-known/agent.json`, `ai-plugin.json`, `openapi.yaml` | živé |
| Strukturovaná data (Organization, LocalBusiness, Product, FAQ, HowTo…) | na stránkách |
| MCP server (edge `mcp-server`) — 9 nástrojů: hledání motorek, detail, dostupnost, cena, odkaz na rezervaci, pobočky, FAQ, kód, poukaz | živý, odpovídá |
| Veřejné API (edge `public-api`) | živé |
| Měření návštěv AI robotů (Velín → Analýza → AI) | živé |
| Webový AI asistent | živý |

Základ tedy je. Rada z ChatGPT počítá s tím, že MCP, API a strukturovaná data teprve vzniknou — ta už existují.

## 2. Co chybí (skutečné mezery)

1. **Trasy nejsou na webu vůbec.** `/trasy` vrací 404. V databázi je 1 174 tras a 49 948 míst, veřejně čitelných, ale žádná
   stránka, kterou by vyhledávač nebo AI mohl najít. Sitemap má jen 69 adres. Největší nevyužitá věc.
2. **Aplikace nemá vlastní stránku.** Záznam jízdy, trasy, místa, SOS — jen blok na úvodní stránce a jeden článek.
3. **MCP a API neumí:** trasy, místa, výpůjčku samotné výbavy, předplatné, funkce aplikace, podmínky jako samostatný nástroj.
4. **MCP není nikde zapsaný.** Chybí `/.well-known/mcp.json`, zápis v oficiálním registru MCP, v katalozích a balíček na npm.
   V tomto repu není žádný workflow s tokenem na npm — token je zřejmě v jiném repu (ověřit s majitelem).
5. **Texty pro AI jsou úzké.** `agent.json` říká „Půjčovna motorek Vysočina“, chybí krypto, QR / převod, předplatné,
   výpůjčka výbavy, záznam jízdy, počty tras a míst, připravované pobočky. `llms.txt` neuvádí krypto ani trasy.
6. **Nesrovnalosti mimo náš web** (popisy v obchodech s aplikacemi, starší články): 37 000 × 50 000 míst, „iOS se připravuje“,
   dřívější provozovatel, různé měny.
7. **Zmínky jinde.** AI doporučuje hlavně to, o čem píší cizí weby. Tohle kód nevyřeší — viz §4 etapa F.
8. **Neměříme, zda nás AI doporučuje.** Měříme jen návštěvy robotů.

## 3. Zásady

- **Jeden zdroj pravdy.** Vše pro AI (llms, agent.json, MCP, API, stránky) se generuje z DB a z `agent-knowledge`,
  nic natvrdo. Vypnutá funkce (krypto, předplatné — přepínače) se nepropaguje jako dostupná.
- **Žádná tvrzení, která neplatí.** „Největší v ČR“ napsat až bude; do té doby „síť samoobslužných poboček, dalších 5
  v přípravě“. Nepravdivé prvenství je klamavá reklama a AI ho při ověření označí za nepodložené.
- **Veřejné rozhraní jen čte** (rozhodnutí majitele). Rezervace = odkaz na předvyplněný formulář.
- **Žádné tisíce prázdných stránek.** Trasa dostane stránku jen s popisem, mapou a místy; místa samostatně ne
  (jen v rámci tras a krajů). 50 tisíc tenkých stránek by webu uškodilo.
- **Práva k datům.** Před zveřejněním tras a míst ověřit původ dat a fotek (OpenStreetMap = povinné uvedení zdroje;
  fotky jen s licencí).
- Web PHP 7.4 i 8.4, 8 jazyků, nahrává majitel ručně.

## 4. Etapy (pořadí podle poměru přínos / práce)

**Průběh (2026-12-20):** ~~0a soupis služeb~~ (`SOUPIS-1-sluzby.md`) · ~~0b aplikace a obsah~~ (`SOUPIS-2-aplikace.md`) ·
~~0c rozpory~~ (`SOUPIS-3-rozpory.md`) · 0d testy agentů z pravidel soupisu · ~~0e rozhodnutí majitele~~ (bez prvenství; „jedna z nejmodernějších“; předplatné od pol. 2027 smí ven).
**Etapy D/E (2026-12-20):** ~~MCP: trasy, místa, výbava, aplikace, search/fetch, oprava protokolu~~ (edge `mcp-server`, nasadí merge) ·
~~npm `motogo24` 1.0.0 odesláno~~ (čeká na schválení staged release majitelem na npmjs.com) · ~~server.json ověřen registrem~~ +
workflow `publish-mcp.yml` (spustit ručně po schválení npm) · ~~texty pro AI: llms.txt, ai.txt, agent.json, nový /.well-known/mcp.json~~
(web k nahrání) · ChatGPT aplikace / konektor — návod `CHATGPT.md` · zbývá: etapa B (/aplikace), C (/trasy), F, G, testy 0d.

**0. Soupis „co umíme a za jakých podmínek“ ověřený proti kódu (PŘED vším ostatním — pokyn majitele 2026-12-20).**
Nic se nezveřejní, dokud neexistuje přesný soupis, který odpovídá skutečnému chování kódu, ne textům.
Pro každou službu (motorka, jen výbava, předplatné, e-shop, poukazy, aplikace — trasy / záznam jízdy / SOS) řádek po řádku:
co jde, kde (web / Android / iPhone / kiosk), na které pobočce (obslužná × samoobslužná), pro koho (věk 18+, skupina
řidičáku, dětské motorky = vyřizuje rodič, doklady), kdy (lhůty, od 12:00 se slevou, storno, pozdní vrácení), jak se
platí (karta, QR / převod, krypto — dle kanálu a přepínače), zahraničí, přistavení, co je vypnuté přepínačem.
Každý řádek s odkazem na místo v kódu (RPC, trigger, edge, appka, web) a na smluvní text; rozpor kód × text × FAQ
vypsat zvlášť a nechat rozhodnout majitele. Zdroje: STATE_1–6, `agent-knowledge/*`, `document_templates`,
`get_payment_capabilities`, `_sub_rules`, CONTRACT kiosku, živé přepínače. Výstup = jedna tabulka pravdy, ze které se
pak generují texty pro AI, nástroje MCP i testy (každé pravidlo = test, že agent odpoví stejně).

**A. Sjednocení faktů (malé, až po etapě 0).** `agent.json`, `ai.txt`, `ai-plugin.json`, `llms*.txt`, strukturovaná data: celostátní
popis, platby (karta, Apple / Google Pay, QR / převod, krypto dle přepínače), výpůjčka výbavy, předplatné dle přepínače,
aplikace 5.0.7 (trasy, záznam jízdy, místa, SOS), počty z DB, připravované pobočky. Seznam oprav pro popisy v obchodech
a staré články. Přidat `/.well-known/mcp.json`.

**B. Stránka aplikace** `/aplikace` (+ 8 jazyků): pro majitele vlastní motorky — plánování trasy, záznam jízdy, místa,
zdarma, bez půjčení. Strukturovaná data `MobileApplication`. Odkazy do obchodů.

**C. Trasy na webu.** `/trasy` (přehled, filtr kraj / délka / typ), `/trasy/<kraj>`, `/trasy/<trasa>`: popis, délka, čas,
mapa, místa na trase, hodnocení, „Otevřít v aplikaci“, „Půjčit motorku na tuhle trasu“ (nejbližší pobočka).
Sitemap tras, strukturovaná data `TouristTrip`. Potřebuje: pěkné adresy tras (sloupec `slug` — SQL ke schválení),
kontrolu kvality popisů a překladů, kontrolu práv. Největší etapa, největší přínos.

**D. MCP a API — nové nástroje (jen čtení).** Trasy (hledání, detail), místa v okolí, výpůjčka výbavy (nabídka, cena,
dostupnost), předplatné (tarify, dle přepínače), funkce aplikace, podmínky, nápověda krok za krokem (stejné znalosti jako
naši agenti). Kontrola limitů proti zneužití.

**E. Zápis do katalogů.** Oficiální registr MCP, katalogy MCP serverů, npm balíček `@motogo24/mcp` (tenký most na náš
server — smysl má hlavně kvůli registru, sám o sobě málo), aplikace v ChatGPT (Apps SDK nad naším MCP; schvaluje OpenAI),
konektor pro Claude, Gemini. Potřebuje: token npm a rozhodnutí o názvu účtu.

**F. Zmínky mimo náš web (práce majitele, já připravím podklady).** Firemní profil Google u každé pobočky + recenze,
Bing Webmaster Tools a IndexNow (ChatGPT hledá přes Bing), Seznam, Mapy.cz, katalogy půjčoven a motorkářské weby,
tisková zpráva k novým pobočkám, Wikidata, popisy v App Store a Google Play, YouTube / sociální sítě se stejnými fakty.

**G. Měření.** Sada ~100 otázek (půjčení motorky, výbavy, aplikace na trasy, kraje, konkurence) pouštěná pravidelně
proti ChatGPT, Gemini, Claude a Perplexity: zmíní nás? na kolikátém místě? správně? Výsledek do Velínu. Běží v GitHub
Actions; potřebuje klíče OpenAI a Google (Anthropic máme) a stojí peníze za každé spuštění — schválit rozpočet.

## 4a. Odpovědi majitele (2026-12-20)

- **Cíl:** jednička pro AI agenty mezi půjčovnami v ČR — agent má vše vyřídit na dálku přes nástroje, bez klikání na webu.
  Dodělat vše, co chybí. Hlavní zájem: doporučování přímo v ChatGPT (aplikace MotoGo24 v ChatGPT nad naším MCP).
- **Jak o sobě psát:** držet se webu — jedna z nejvýznamnějších motopůjčoven v ČR, působnost Vysočina + Morava
  (jižní Morava). Konkrétní pořadí („3. největší“) jen pokud ho uvádí web.
- **Původ dat:** místa z Wikimedia, trasy dopočítané přes mapy.com. Před etapou C ověřit: u fotek z Wikimedia Commons
  licenci a uvedení autora u každé fotky; u textů z Wikipedie CC BY-SA (zdroj + stejná licence); u tras podmínky
  API mapy.com pro ukládání a zveřejnění vypočtené trasy (příp. zobrazovat jen přes jejich mapu s logem).
- **npm:** token je v prostředí této session jako `NPM_TOKEN` (ověřeno: funguje, účet `666satan666`). Název `motogo24`
  je volný, stejně `@motogo24/mcp` a `motogo24-mcp`. V popisu a klíčových slovech „motopůjčovna“ a „půjčovna motorek“.
  Doporučení: založit na npm organizaci `motogo24` (zdarma), ať balíček nese jméno firmy; autor na stránce balíčku
  bude jinak vidět jako `666satan666`. Publikovat z GitHub Actions → token přidat i do repo secrets (`NPM_TOKEN`).
- **Měření:** klíče OpenAI a Gemini majitel doplní později; není to první krok.
- Města nových poboček: zatím neuvedena → psát „5 nových poboček v přípravě“.

## 4b. Co znamená „agent vyřídí vše sám“ (doplnění etapy D)

Nástroje MCP navrhnout tak, aby agent prošel celý postup bez webu: výběr (motorka / výbava / tarif) → dostupnost →
přesná cena se vším (přistavení, výbava, sleva) → odkaz na předvyplněný formulář s platbou. Odpovědi nástrojů krátké,
strukturované, s odkazem a s jasnou chybou („termín obsazen, nejbližší volný …“). Rezervace přímo z chatu zůstává
odložená (rozhodnutí majitele, `.claude/plan-ai-rezervace/PLAN.md`) — veřejné rozhraní jen čte.
Aplikace v ChatGPT: stejný MCP + karty s motorkami / trasami (Apps SDK); podmínky schválení a dostupnost pro firmy
z EU ověřit v aktuální dokumentaci OpenAI před začátkem.

## 5. Otázky na majitele

1. Nové pobočky: která města a kdy lze zveřejnit? (Bez toho jen „5 v přípravě“.)
2. Odkud jsou trasy, místa a fotky — smíme je zveřejnit na webu?
3. Kde je token na npm a pod jakým jménem publikovat (`@motogo24`)?
4. Měření: založí klíče OpenAI a Google do repo secrets? Jaký měsíční rozpočet?
5. Pořadí: navrhuji A → B → C → D → E, F průběžně, G hned po A (ať máme stav „před“).
