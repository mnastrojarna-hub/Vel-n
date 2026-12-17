# Odchylky webu od KONTRAKTU (2026-12-17)

1. „Zrušit platbu převodem“ u objednávky e-shopu / poukazu na webu NENÍ. Web nemá jinou cestu, jak tutéž
   objednávku zaplatit (karta jen při vytvoření), zrušený požadavek by objednávku jen nechal viset nezaplacenou.
   Předplatné má „Zrušit objednávku“ v Moje předplatné (`subscription-checkout` `cancel_pending`). Server zrušení
   dovoluje (SQL e) — využije ho appka („Zaplatit jinak“).
2. Firma u předplatného: `js/subscription-company.js` (koupě). Údaje jdou k účtu (`set_my_billing_company`),
   smlouva zůstává na jméno. Ve správě předplatného zvlášť karta není — údaje se mění v profilu / při další koupi.
3. Věta o lhůtě v Dokumentech (`data/dokumenty-content-1.php`) je bez čísla („lhůta, kterou ti ukážeme u platby
   a v e-mailu“) — platí pro 4 h i 3 h, nahrát lze kdykoli.
4. Balíček k nahrání: `motogo-web-sjednoceni-plateb.zip` = všechny soubory webu změněné od `8dc4b1d7~1`
   (obsahuje i dříve připravený balíček „předplatné v4“), nic se nemaže.
