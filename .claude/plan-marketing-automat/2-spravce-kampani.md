# 2 — Správce kampaní

## V čem má být lepší než dosavadní správci

Agentura vidí jen čísla z Googlu. Tenhle správce vidí i Velín, a to dává šest výhod:

1. **Řídí podle tržeb a marže**, ne podle konverzí, které nahlásí Google.
2. **Řídí podle volné kapacity.** Neplatí za poptávku po termínech a motorkách, které
   jsou vyprodané; tlačí volné termíny, všední dny, méně vytížené stroje a pobočku,
   kde je místo. Tohle agentura bez přístupu do rezervací udělat neumí.
3. **Vrací Googlu pravdu.** Zaplacené rezervace s hodnotou (u návštěvníků se souhlasem)
   nahrává zpět, storna jako opravy. Automatické nabízení Googlu se pak učí na penězích.
4. **Zná sezónu a počasí.** Výsledek srovnává s očekáváním pro dané období
   (`3-mereni.md`), takže duben a červenec jdou porovnat.
5. **Dělá pokusy.** Vypnutí v části krajů nebo střídání po týdnech ukáže, co reklama
   opravdu přidala.
6. **Má paměť.** Deník rozhodnutí a jejich výsledků se přikládá ke každému běhu.

Poctivé omezení: při 10–40 rezervacích měsíčně nejde jednotlivé kampaně spolehlivě
rozlišit podle rezervací. Síla je v bodech 2, 3 a 5 a v tom, že správce nereaguje
na šum.

## Napojení na reklamní systémy (rozhodnutí 6)

| Cesta | Pro | Proti |
|---|---|---|
| **A. Přímo Google Ads API** | bez prostředníka, mantinely ve vlastním kódu, bez dalšího předplatného | developer token schvaluje Google (dny až týdny) |
| **B. Windsor.ai** (plugin je v Claude Code nainstalovaný, zatím nepřihlášený) | čte i mění Google Ads a Meta hned, hodí se na společný audit a první nastavení z chatu | placená služba třetí strany s přístupem k účtu; Sklik neumí |
| **C. Oficiální Google Ads MCP server** | od Googlu | pokud vím, jen čtení — ověřit |

Doporučení: o developer token požádat hned (A je cílový stav pro automat); pokud nechceš
čekat, první audit a nastavení udělat přes B. **Sklik:** vlastní API a token — vždy
vlastní napojení. Zvážit, jestli se Sklik vyplatí, až podle podílu Seznamu na návštěvách
(`visitor_log`).

## Běh dvakrát týdně (např. pondělí a čtvrtek ráno)

1. **Sběr z účtů:** kampaně, sestavy, klíčová slova, hledané výrazy, rozpočty, podíl
   zobrazení, skóre kvality, zamítnuté reklamy, historie změn.
2. **Pravda z Velína:** rezervace podle dne vytvoření (hodnota, zdroj, nový nebo
   vracející se zákazník, storna); obsazenost po dnech, pobočkách a motorkách na 60 dní;
   poukazy, výbava, e-shop.
3. **Kontext:** očekávaná poptávka a pásmo nejistoty, předpověď počasí, svátky
   a prázdniny, běžící pokusy, zveřejněná videa, změny cen a webu.
4. **Výpočet (kód):** odchylka od očekávání, náklad na rezervaci, mezní přínos, nejistota.
5. **Úsudek (model):** diagnóza a návrhy změn ve strukturovaném JSON — akce, cíl,
   stará a nová hodnota, důvod, očekávaný dopad, jistota, kdy vyhodnotit.
6. **Mantinely (kód):** každý návrh projde kontrolou; co neprojde, zahodí se a zapíše.
7. **Provedení** nebo zařazení do fronty ke schválení — podle stupně samostatnosti.
8. **Deník** a naplánované zpětné vyhodnocení každé změny.
9. **Zpráva do Velína:** co se stalo, co jsem změnil, co čeká na tebe. Krátce.

**Denní hlídač** (bez modelu nebo s nejlevnějším): přečerpání, výpadek měření, zamítnutá
reklama, nefunkční cílová stránka, vyprodané období → okamžité pozastavení a upozornění.

## Stupně samostatnosti

| Stupeň | Akce | Režim po rozjezdu |
|---|---|---|
| 1 | vylučující slova, pozastavení slov bez výsledku nad daný náklad, úprava nabídek v pásmu | sám, zpětně hlásí |
| 2 | přesun rozpočtu mezi kampaněmi v rámci stropu, nové texty reklam, nová klíčová slova | sám po odemčení, do té doby schválení |
| 3 | nová kampaň, změna strategie nabízení, změna cílení, spuštění pokusu | vždy schválení |
| ✕ | fakturace, přístupy, nastavení konverzí, mazání (jen pozastavit), zvýšení celkového stropu | nikdy |

Na začátku je vše ve stupni 3 („stínový režim“ — jen návrhy). Odemyká majitel
ve Velínu po druzích akcí.

## Mantinely v kódu

- Měsíční a denní strop útraty; celkový strop mění jen majitel.
- Největší změna rozpočtu kampaně na jeden běh (např. ±20 %) a největší počet změn.
- Klidové období: kampaň v pokusu nebo v učení se nemění (7–14 dní).
- Bez dat žádné změny: selže-li sběr nebo je odchylka podezřelá, běh jen hlásí.
- Každý zápis má uloženou původní hodnotu a tlačítko „vrátit“.
- Hlavní vypínač ve Velínu; výchozí stav vypnuto.

## Co bude dělat navíc (sezónní hra)

- **Zima:** dárkové poukazy (Vánoce, Valentýn), předprodej sezóny, výbava, později
  předplatné. **Jaro:** start sezóny. **Léto:** hlídat kapacitu, prodávat všední dny
  a delší výpůjčky. **Podzim:** babí léto, výprodej volných termínů.
- **Počasí:** zvýšit nabídky při dobré předpovědi — nejdřív na vlastních datech ověřit,
  že rezervace předpověď opravdu následují.
- **Cizí jazyky:** web má 7 domén → malé zkušební kampaně na turisty.
- **Hledané výrazy:** vylučující slova, nová slova, náměty pro web a pro Studio.
- **Kampaň na vlastní název:** pokus, jestli něco přidává, nebo jen platíme za lidi,
  kteří by přišli stejně.
- **Cílové stránky:** návrhy úprav jdou majiteli; web správce sám nemění.
- **Placená podpora videí** (Meta) až později, až budou díly a měření.

## První nastavení společně

1. Přístup k účtu Google Ads → přečíst loňské kampaně a historii změn.
2. Porovnat, co fungovalo podle Googlu a co podle rezervací ve Velínu.
3. Navrhnout novou stavbu účtu, cíle a stropy; majitel schválí.
4. Nastavit zpětné nahrávání konverzí s hodnotou a ověřit ho.
5. Teprve pak zapnout stínový režim.

## Velín → Marketing → Kampaně

- Přehled: útrata, rezervace a tržby proti očekávání, s pásmem nejistoty.
- Fronta návrhů: schválit / zamítnout / upravit, u každého důvod a očekávaný dopad.
- Deník změn s vyhodnocením („pomohlo / nepomohlo / nelze říct“) a tlačítkem vrátit.
- Pokusy: co běží, do kdy, výsledek.
- Nastavení: stropy, stupně samostatnosti, hlavní vypínač.

## Tabulky (návrh)

`mkt_ad_accounts`, `mkt_ad_snapshots` (stav účtů v čase), `mkt_ad_runs` (běhy a zprávy),
`mkt_ad_proposals`, `mkt_ad_changes` (deník, původní hodnota, vyhodnocení),
`mkt_ad_rules` (naučená pravidla účtu), `mkt_settings` (stropy, stupně, vypínače).
