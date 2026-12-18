# Odchylky appky od KONTRAKTU / APP_SPEC (2026-12-17)

1. Firma se vyplňuje na platební obrazovce rezervace (ne v kontaktním kroku formuláře) — kontaktní krok se nemění.
2. Poukaz v e-shopu se ověří předem přes `validate_voucher_code`; o použití rozhoduje `create_shop_order`.
3. `message` ze serveru je jen česky — známé kódy odmítnutí má appka přeložené (8 jazyků), neznámé = obecná věta.
4. E-shop převodem „Zaplatím později“ = hláška + návrat do e-shopu (objednávka čeká, údaje přišly e-mailem).
5. Text „rezervace zrušena“ (`pdCancelledBody`) je bez čísla („včas“) — platí pro 30 min i 3 h.
6. Obnovení ročního předplatného převodem v appce není (jen úhrady: dluh, další rok, vyšší tarif) — stejně jako web.
7. Fakturační údaje: zápis nahradí všechny čtyři údaje (smazané DIČ / adresa se smaže) — SQL f upraveno
   (dřív prázdná hodnota údaj nepřepsala a smazané DIČ zůstávalo na dokladech).
8. Věta o platbě v „Co předplatné umí“ má variantu bez „na webu“, když server ohlásí převod pro roční předplatné.
