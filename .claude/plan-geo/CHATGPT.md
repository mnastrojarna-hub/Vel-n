# MotoGo24 v ChatGPT, Claude a dalších AI — postup pro majitele

Náš MCP server: `https://vnwnqteskbykeucanlhk.supabase.co/functions/v1/mcp-server` (jen čtení, bez přihlášení).
Nové nástroje (trasy, místa, výbava, aplikace, search/fetch) a oprava protokolu platí až po merge větve do `main`.

1. **ChatGPT — vyzkoušet hned (vlastní účet):** Nastavení → Aplikace a konektory → Pokročilé → zapnout režim vývojáře →
   Vytvořit → název „MotoGo24“, adresa výše, ověření „Žádné“. V konverzaci pak zvolit MotoGo24 a zeptat se
   např. „Najdi mi motorku na A2 na příští víkend u Brna“.
2. **ChatGPT — veřejně v katalogu aplikací:** odeslání aplikace ke schválení OpenAI (platforma OpenAI → Apps). Před tím
   ověřit aktuální podmínky (ověření firmy, zásady, ikonka, popis, testovací dotazy). Podklady: tento soubor + `SOUPIS-1/2`.
   Další krok vývoje: karty s motorkami a trasami (Apps SDK, vlastní komponenty) — etapa E2.
3. **Claude:** Nastavení → Konektory → Přidat vlastní konektor → stejná adresa. Claude Desktop / Cursor: `npx -y motogo24`.
4. **Registr MCP serverů:** po schválení verze na npmjs.com spustit v GitHubu Actions → „Publish MCP“ → Run workflow.
   Z registru čerpají katalogy (VS Code, Cursor, PulseMCP, Smithery…).
5. **Gemini:** zatím nemá veřejný katalog MCP pro zákazníky; Gemini a Google AI Overviews čerpají z webu
   (strukturovaná data, Firemní profil Google, recenze) — etapa F.

## Karty s motorkami a trasami přímo v chatu (etapa E2 — plán, 2026-12-20)

Standard **MCP Apps** (rozšíření MCP: nástroj vrátí data + odkaz na HTML šablonu `ui://…`, klient ji vykreslí
v konverzaci). Podporují ho ChatGPT (Apps SDK) i Claude (aplikace v konektorech); jeden kód pro oba.
Před implementací ověřit aktuální specifikaci (MIME typ šablony, `_meta` klíče; ChatGPT měl dřív vlastní
`openai/outputTemplate` + `text/html+skybridge`) — server pak pošle obojí.

1. Šablony (jen HTML+CSS+JS, bez frameworku, světlý i tmavý režim):
   `ui://motogo/motorcycles` (karty: foto, název, ŘP, kW, cena od / den, „Rezervovat“ → booking_url),
   `ui://motogo/quote` (rozpis ceny + tlačítko), `ui://motogo/routes` (karty tras: foto, km, čas, „Otevřít v aplikaci“),
   `ui://motogo/route` (mapa s body), `ui://motogo/gear` (ceník výbavy).
2. Nástroje `motogo_search_motorcycles`, `motogo_quote`, `motogo_search_routes`, `motogo_get_route`, `motogo_gear_rental`
   dostanou v definici odkaz na šablonu a vrací `structuredContent` (data pro kartu) + krátký text (pro klienty bez karet).
3. Bezpečnost: šablona jen zobrazuje veřejná data; odkazy jen na motogo24.cz / obchody s aplikací; žádné osobní údaje.
4. Test: ChatGPT režim vývojáře + Claude vlastní konektor (oba proti živé adrese), MCP Inspector.
5. Zveřejnění: ChatGPT — odeslat aplikaci ke schválení OpenAI (ověření firmy, zásady ochrany údajů, ikona, popis,
   testovací dotazy, snímky). Claude — formulář pro adresář konektorů Anthropic. Gemini — veřejný katalog vlastních
   konektorů pro zákazníky zatím nemá (MCP umí jen Gemini CLI pro vývojáře) → Gemini ovlivníme webem a profilem Google.
