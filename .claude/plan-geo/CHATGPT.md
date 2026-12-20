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
