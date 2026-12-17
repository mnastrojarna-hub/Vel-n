# Sjednocení plateb — OTÁZKY PRO MAJITELE

Lhůta je rozhodnutá (3 h všude) — tady není. U každé otázky je doporučení a co uděláme, když odpověď nepřijde.

**1. Má rezervace z appky držet motorku 3 hodiny i tehdy, když zákazník nakonec platí kartou?**
Dnes drží 30 minut. „Stejně jako web“ znamená 3 h pro celou rezervaci bez ohledu na způsob platby — každá
nedokončená rezervace z appky pak blokuje termín šestkrát déle než dnes (zákazník ji může zrušit sám z panelu).
Doporučení: ano, 3 h pro celou rezervaci (jinak by e-mail „nedokončená rezervace“ chodil 15 minut před zrušením).
Bez odpovědi: uděláme 3 h pro celou rezervaci.

**2. „Platba na fakturu“ = jen firemní údaje na dokladech, nebo i placení až po vystavení faktury se splatností?**
Připravené je první: firma (název, IČO, DIČ, adresa) na dokladech, platí se vždy předem kartou / převodem /
kryptem. Placení dodatečně na fakturu se splatností v návrhu není.
Doporučení: jen firemní údaje. Bez odpovědi: jen firemní údaje.

**3. Co s nezaplacenou objednávkou e-shopu po vypršení lhůty?**
Zboží se odečítá ze skladu už při objednání a dnes ho nic nevrací — objednávka zůstává viset, dokud ji obsluha
nezruší. Při lhůtě 7 dní to tolik nevadilo, při 3 hodinách bude takových objednávek víc.
Doporučení: objednávku zboží automaticky zrušit a zboží vrátit na sklad 24 hodin po vypršení lhůty (rezerva pro
převod z jiné banky); platba, která dorazí ještě později, půjde k obsluze. Bez odpovědi: zůstane jako dnes
(ruší obsluha ručně).

**4. Poukaz ze Slevomatu — jen na půjčení motorky, nebo i na výbavu, e-shop a koupi poukazu?**
U předplatného jste Slevomat vyloučil. Doporučení: jen půjčení motorky (jako dnes). Bez odpovědi: jen půjčení
motorky.

**5. Smí se dárkovým poukazem zaplatit koupě jiného dárkového poukazu?**
Dnes to nejde na webu ani v appce (dal by se tak prodlužovat platnost a dělit hodnota). Je to jediné políčko, které
by poukaz nebralo. Doporučení: ne. Bez odpovědi: ne.

**6. Dárkový poukaz v e-shopu se uplatní celý — zbytek hodnoty propadá (stejně jako u rezervace a předplatného).
Souhlasíte?**
Příklad: poukaz 2 000 Kč na tričko za 500 Kč → poukaz je vyčerpaný. Zákazník na to bude před potvrzením upozorněn.
Doporučení: ano (jinak by bylo potřeba vést zůstatky poukazů — samostatná větší práce). Bez odpovědi: uplatní se
celý, s upozorněním.

**7. Slevový kód nebo poukaz u doplatku za úpravu rezervace a u „Přidat kus“?**
Pole tam dnes není na webu ani v appce. Doporučení: nepřidávat (doplatek je rozdíl ceny už slevněné rezervace;
kód by šel uplatnit podruhé). Bez odpovědi: nepřidáváme.

**8. Firemní údaje se ukládají k zákazníkovi a platí pro všechny jeho další doklady — i pro měsíční doklady
předplatného a příští rezervace. Souhlasíte?**
Tak to funguje u rezervací na webu už dnes. Zákazník uvidí uložené údaje a může fakturaci na firmu vypnout.
Doporučení: ano. Bez odpovědi: ano.

## Na vědomí (není otázka)

- **Velín dnes sám ruší nezaplacené rezervace** při otevření stránky Rezervace: z appky po 10 minutách, z webu po
  4 hodinách od založení (i když zákazník později zvolil QR nebo čeká krypto). Je to v rozporu s pravidly serveru
  už teď; ve fázi 2 to z Velínu odstraníme — rušení dělá server sám každé 2 minuty.
- Aby odkaz z e-mailu otevřel appku i na iPhonu, musí na web přibýt jeden soubor a stránka `/app` (součást
  zadání webu). Do té doby odkaz na iPhonu otevře stránku s návodem.
- Krypto v appce drží rezervaci jen 30 minut od první žádosti; srovnání s webem připravím jako samostatný malý
  návrh SQL po schválení.
