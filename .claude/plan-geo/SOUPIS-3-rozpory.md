# Soupis 3 — rozpory a mezery (k rozhodnutí majitele / k opravě v etapě A)

Stav 2026-12-20. Řádek se škrtne (~~…~~), až bude opravený nebo rozhodnutý.

## A. Texty pro AI na našem webu (opravíme sami)
1. `/.well-known/agent.json` — „Půjčovna motorek Vysočina“, popis jen o Mezné; `regions` CZ, SK, AT, DE, PL bez vysvětlení;
   `currencies` CZK, EUR, USD. → celostátně, obě pobočky, měny podle `i18n_currency.php`.
2. `llms.txt` — „Měny: CZK, EUR, USD a další“; chybí kryptoměna, trasy / místa / záznam jízdy, výpůjčka výbavy
   na samoobsluze, výměna motorky, úpravy online, faktura na firmu, připravované pobočky.
3. `ai.txt` — „Address: Mezná 9, 393 01 Pelhřimov“ = adresa pobočky uvedená u právnické osoby (sídlo je 393 01 Mezná).
4. MCP server — nástroje jen pro motorky; chybí trasy, místa, výbava, poukazy (koupě = odkaz), aplikace, podmínky.
5. Chybí `/.well-known/mcp.json` a zápis MCP do registru; `/trasy` a `/aplikace` neexistují (404).
6. `sitemap.xml` 69 adres — bez tras.

## B. Mimo náš web (opraví majitel, já dodám přesné texty)
7. Popis v Google Play / App Store — sjednotit s 5.0.7 (záznam jízdy, místa, krypto, QR, výbava).
8. Starší články jinde (dle ChatGPT): 37 000 míst (dnes 49 948), „iOS se připravuje“, dřívější provozovatel (OSVČ).
9. Firemní profil Google: ověřit, že má obě pobočky jako samostatné záznamy s nonstop dobou.

## C. Tvrzení k ověření, než je napíšeme
10. „Jediná plně samoobslužná pobočka motopůjčovny v ČR“ — průzkum trhu (nejde ověřit v kódu).
11. „Jedna z nejvýznamnějších / 3. největší motopůjčovna v ČR“ — jen pokud to stojí na webu nebo jde doložit.
12. Předplatné „od poloviny 2027“ — potvrdit, zda smí být veřejně jako „připravujeme“.

## D. Rozpory v pravidlech samotných (už ošetřené v agentech, hlídat v nových textech)
13. VOP čl. 5 l) a smlouva o mytí / tankování formulují obecně — platí `owner-facts.ts` (netankovat, mýt jen na samoobsluze).
14. `get_policies` uvádí „dotankování za nákupní cenu“ — neplatné, neopakovat.
15. Starší FAQ: výbava bez motorky jen v Mezné — neplatí (samoobsluha podle přepínače).
16. Věrnostní sleva jen v appce, ne na webu — v marketingu nepsat „sleva pro stálé zákazníky“ bez upřesnění.
