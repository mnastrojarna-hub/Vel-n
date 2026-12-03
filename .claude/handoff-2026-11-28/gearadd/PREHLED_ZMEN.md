# „Přidat kus“ k výpůjčce výbavy — přehled pro majitele

Stav: **návrh ke schválení.** V databázi se zatím nic nezměnilo. SQL je připravené ve složce
`sql/` (tři soubory `20261204a–c`), do nasazení půjde až po vašem „ano“.

## Co zákazník nově může
U výpůjčky jen výbavy (web i appka, až si obrazovky dodělají) přidat **další druh výbavy**, který
v ní ještě nemá — helmu, bundu, kalhoty, rukavice nebo boty.

- Přidat jde jen druh, který v rezervaci ještě není. Druhé kalhoty = druhá rezervace (beze změny).
- Jde to jen do vyzvednutí výbavy (stejné okno jako dnešní změna velikostí).
- Hlídá se sklad pobočky a u samoobslužné pobočky rozsah velikostí — stejně jako u změny velikostí.

## Kolik to stojí
- Kus stojí cenu z ceníku za každý den rezervace. Když rezervace už běží (a výbava ještě není
  vyzvednutá), počítají se jen dny od dneška do konce.
- Pokud kusy po přidání tvoří komplet, platí cena kompletu — zákazník nikdy nezaplatí víc než za komplet.
  Příklad: helma + bunda + kalhoty stojí 550 Kč/den, přidání rukavic (80 Kč) dá komplet za 490 Kč/den
  → doplatek 0 Kč.
- Kus, který zákazník dřív z kompletu odebral bez vratky (komplet platí dál celý), si může vrátit zdarma.
- Slevy a poukazy na rezervaci zůstávají, jak jsou. Cena rezervace přidáním nikdy neklesne.

## Kdy se kus do rezervace zapíše
- **Zaplacená rezervace:** až po zaplacení doplatku. Web: kartou nebo QR / převodem. Appka: kartou.
  Stejná cesta jako dnešní doplatek za úpravu rezervace — včetně minima karty (doplatek pod 15 Kč se
  kartou platí 15 Kč, převodem přesně).
- **Nezaplacená rezervace (zákazník ji teprve platí):** hned, cena rezervace se zvedne.
- **Doplatek 0 Kč:** hned.

Po zápisu odejde jeden e-mail „Rezervace upravena“ (se seznamem kusů, u doplatku s dokladem o platbě)
a v historii úprav rezervace je záznam, co se přidalo a za kolik. U nezaplacené rezervace e-mail
nechodí (zákazník teprve platí celou částku).

## Když se to po zaplacení nepovede
Mezi naceněním a připsáním platby se může stát, že kus už není volný (vzal si ho někdo jiný), výbava
byla mezitím vyzvednuta, nebo se změnila cena. Pak se kus **nepřidá**, rezervace zůstane beze změny a
doplatek se vrací: u karty automaticky, u převodu ho vrací obsluha (dostane e-mail s důvodem) —
stejně jako dnes u jiných zaplacených úprav, které už nešly zapsat.

## Co je v balíčku
1. **SQL (ke schválení)** — tři soubory, jen nové funkce, žádná změna tabulek ani stávajících funkcí:
   výpočet ceny a kontrol, zápis do rezervace, a tři funkce pro web / appku / platby.
2. **Platební část (edge funkce)** — už je v kódu, ale **nic nedělá, dokud není SQL nasazené**:
   bez SQL se požadavek „přidat kus“ odmítne stejnou hláškou jako dnes a nic se nestrhne.
   Stávající platby a úpravy rezervací se nemění.
3. **Zadání pro web a appku** (`CONTRACT.md`) — přesný popis, co mají obrazovky volat.

Web a appka mohou vyjít dřív než SQL: tlačítko „Přidat kus“ se ukáže, až když funkce v databázi existuje.

## Ověřeno
- SQL návrhy jdou aplikovat dvakrát po sobě bez chyby a bez jakéhokoli rozdílu při druhém běhu
  (na kopii struktury ostré databáze).
- 78 kontrol nad databází (vlastník / cizí, druh už v rezervaci, špatná velikost, vyprodáno, vyzvednuto,
  nezaplacená rezervace, ceny vč. kompletu, zápis po platbě, dvojí zpracování téže platby, souběh
  dvou zákazníků o poslední kus) — všechny prošly.
- Testy platební části: přibylo 28 nových, všechny prošly; výsledek žádného dosavadního testu se nezměnil.

Neověřeno naostro: skutečná platba přes Stripe / Fio, skutečný e-mail a doklad, zobrazení v historii
úprav ve Velínu (obecné zobrazení úprav výbavy by mělo záznam ukázat, ale nezkoušeno).

## Otázky k rozhodnutí
1. **Komplet levnější než už placené kusy.** Když zákazník platí kusy jednotlivě dráž, než kolik stojí
   komplet, a přidáním kusu komplet vznikne, je nový kus zdarma — ale cena za den **neklesne** a nic se
   nevrací. Souhlasíte? (Držel jsem se pravidla „doplatek nikdy záporný“.)
2. **Vypnuté půjčování výbavy** (přepínač ve Velínu) přidání kusu blokuje, i když rezervace už existuje.
   Má to tak být, nebo má jít přidat kus i při vypnutém prodeji?
3. **Změna ceny mezi naceněním a platbou** (změna ceníku, půlnoc u už běžící rezervace): zaplacená částka
   pak nesedí → kus se nepřidá a doplatek se vrací. Je to přísné, ale bezpečné (nikdy se nepřidá kus za
   jinou cenu, než zákazník viděl). Vyhovuje?
4. **Potvrzená, ale nezaplacená rezervace** (stav „rezervováno“ bez platby): přidání kusu tam nejde.
   Týká se to jen výjimečných případů založených obsluhou. Stačí tak?
5. **Samoobslužná pobočka:** přidání kusu znovu nekontroluje přepínač „Samoobslužná pobočka“ pro výbavu
   (rezervace na ní už existuje). V pořádku?
6. **Název platby v appce** zůstává obecný („MotoGo24 — Prodloužení rezervace“, jako u všech doplatků
   z appky); na webové platební stránce je „Doplatek za výbavu“. Chcete v appce vlastní název?
7. **Technická poznámka k e-mailu:** aby neodešly dva e-maily (jeden jen s cenou, druhý s kusy), používá
   přidání stejnou „značku“ jako dnešní odebrání kusu. Funguje to a je to otestované; čistší řešení by
   znamenalo zásah do stávající funkce e-mailů o úpravě, do které jsem bez svolení nesahal.
