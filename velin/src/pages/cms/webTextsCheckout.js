// Texty webu: Košík + Pokladna + Děkovací stránka (e-shop checkout flow)
// Stránky používají `t()` overlay přes `_i18nCmsOverlay` (cms_variables klíče
// `web.layout.<key>`). PHP renderuje shell, JS dotazy + dynamický obsah.
// /potvrzeni je čistě JS-driven (MOTOGO_CONFIRM_I18N payload z PHP),
// /kosik a /objednavka mají statické labely v PHP s `tc()` (admin inline edit OK).

export const PAGE_KOSIK = {
  id: 'kosik', label: 'Košík', icon: '🛒', url: '/kosik',
  description: 'Stránka košíku e-shopu — labely a tlačítka. Obsah košíku se rendruje z localStorage v JS.',
  sections: [
    {
      id: 'main', label: 'Hlavní texty',
      fields: [
        { key: 'web.layout.cart.title', label: 'H1 nadpis / titulek záložky', default: 'Košík' },
        { key: 'web.layout.cart.empty', label: 'Hláška „Prázdný košík"', type: 'textarea', default: 'Tvůj košík je prázdný.' },
        { key: 'web.layout.cart.continueShopping', label: 'Tlačítko „Pokračovat v nákupu"', default: 'Pokračovat v nákupu' },
        { key: 'web.layout.cart.loading', label: 'Hláška „Načítám…"', default: 'Načítám košík…' },
      ]
    },
    {
      id: 'summary', label: 'Souhrn košíku',
      fields: [
        { key: 'web.layout.cart.summaryTitle', label: 'Nadpis „Souhrn"', default: 'Souhrn objednávky' },
        { key: 'web.layout.cart.summaryAria', label: 'ARIA label souhrnu', default: 'Souhrn objednávky' },
        { key: 'web.layout.cart.subtotal', label: 'Label „Mezisoučet"', default: 'Mezisoučet' },
        { key: 'web.layout.cart.shipping', label: 'Label „Doprava"', default: 'Doprava' },
        { key: 'web.layout.cart.total', label: 'Label „Celkem"', default: 'Celkem' },
        { key: 'web.layout.cart.totalNow', label: 'Label „K platbě"', default: 'K platbě' },
        { key: 'web.layout.cart.shippingNote', label: 'Poznámka k dopravě', type: 'textarea', default: 'Cenu dopravy spočítáme v dalším kroku.' },
        { key: 'web.layout.cart.checkout', label: 'Tlačítko „Pokračovat k platbě"', default: 'Pokračovat k platbě' },
      ]
    },
  ]
}

import { OBJEDNAVKA_CODES_SECTIONS } from './webTextsCheckoutCodes'

export const PAGE_OBJEDNAVKA = {
  id: 'objednavka', label: 'Pokladna (objednávka)', icon: '💳', url: '/objednavka',
  description: 'E-shop pokladna: kontakt → doprava → souhrn → platba (Stripe).',
  sections: [
    {
      id: 'intro', label: 'Úvod stránky',
      fields: [
        { key: 'web.layout.checkout.title', label: 'H1 nadpis', default: 'Pokladna' },
        { key: 'web.layout.checkout.intro', label: 'Úvodní text', type: 'textarea', default: '' },
      ]
    },
    {
      id: 'contact', label: 'Sekce 1: Kontaktní údaje',
      fields: [
        { key: 'web.layout.checkout.contact.title', label: 'Nadpis sekce', default: 'Kontaktní údaje' },
        { key: 'web.layout.checkout.contact.sub', label: 'Podtitulek', type: 'textarea', default: '' },
        { key: 'web.layout.checkout.contact.name', label: 'Label „Jméno a příjmení"', default: 'Jméno a příjmení' },
        { key: 'web.layout.checkout.contact.email', label: 'Label „E-mail"', default: 'E-mail' },
        { key: 'web.layout.checkout.contact.phone', label: 'Label „Telefon"', default: 'Telefon' },
      ]
    },
    {
      id: 'shipping', label: 'Sekce 2: Doprava',
      fields: [
        { key: 'web.layout.checkout.shipping.title', label: 'Nadpis sekce', default: 'Doprava' },
        { key: 'web.layout.checkout.shipping.sub', label: 'Podtitulek', type: 'textarea', default: '' },
        { key: 'web.layout.checkout.shipping.free', label: 'Label „Zdarma"', default: 'Zdarma' },
        { key: 'web.layout.checkout.shipping.pickup', label: 'Karta „Vyzvednutí" — titulek', default: 'Osobní vyzvednutí v Pelhřimově' },
        { key: 'web.layout.checkout.shipping.pickupSub', label: 'Karta „Vyzvednutí" — podpis', type: 'textarea', default: '' },
        { key: 'web.layout.checkout.shipping.post', label: 'Karta „Pošta" — titulek', default: 'Česká pošta' },
        { key: 'web.layout.checkout.shipping.postSub', label: 'Karta „Pošta" — podpis', type: 'textarea', default: '' },
        { key: 'web.layout.checkout.shipping.postPrice', label: 'Karta „Pošta" — cena', default: '' },
        { key: 'web.layout.checkout.shipping.zasilkovna', label: 'Karta „Zásilkovna" — titulek', default: 'Zásilkovna' },
        { key: 'web.layout.checkout.shipping.zasilkovnaSub', label: 'Karta „Zásilkovna" — podpis', type: 'textarea', default: '' },
        { key: 'web.layout.checkout.shipping.zasilkovnaPrice', label: 'Karta „Zásilkovna" — cena', default: '' },
      ]
    },
    {
      id: 'address', label: 'Adresa doručení',
      fields: [
        { key: 'web.layout.checkout.address.street', label: 'Label „Ulice a č.p."', default: 'Ulice a č.p.' },
        { key: 'web.layout.checkout.address.zip', label: 'Label „PSČ"', default: 'PSČ' },
        { key: 'web.layout.checkout.address.city', label: 'Label „Město"', default: 'Město' },
        { key: 'web.layout.checkout.address.country', label: 'Label „Země"', default: 'Země' },
        { key: 'web.layout.checkout.address.country.cz', label: 'Země: Česko', default: 'Česko' },
        { key: 'web.layout.checkout.address.country.sk', label: 'Země: Slovensko', default: 'Slovensko' },
        { key: 'web.layout.checkout.address.country.de', label: 'Země: Německo', default: 'Německo' },
        { key: 'web.layout.checkout.address.country.at', label: 'Země: Rakousko', default: 'Rakousko' },
        { key: 'web.layout.checkout.address.country.pl', label: 'Země: Polsko', default: 'Polsko' },
      ]
    },
    {
      id: 'summary', label: 'Sekce 3: Souhrn + platba',
      fields: [
        { key: 'web.layout.checkout.summary.title', label: 'Nadpis sekce', default: 'Souhrn objednávky' },
        { key: 'web.layout.checkout.notes', label: 'Label „Poznámka"', default: 'Poznámka k objednávce (volitelně)' },
        { key: 'web.layout.checkout.notesPlaceholder', label: 'Placeholder „Poznámka"', default: 'Cokoli, co bychom měli vědět…' },
        { key: 'web.layout.checkout.backToCart', label: 'Tlačítko „Zpět do košíku"', default: 'Zpět do košíku' },
        { key: 'web.layout.checkout.pay', label: 'Tlačítko „Zaplatit"', default: 'Zaplatit a dokončit' },
      ]
    },
    ...OBJEDNAVKA_CODES_SECTIONS,
  ]
}

export const PAGE_POTVRZENI = {
  id: 'potvrzeni', label: 'Děkovací stránka', icon: '✅', url: '/potvrzeni',
  description: 'Stránka po platbě: úspěch / pending / chyba. JS-driven, texty přes _i18nCmsOverlay. Web bez ID platby spadne do error stavu — pro náhled používá CMS mock režim aktivovaný `cms_admin` tokenem (přepínač variant níže).',
  previewVariants: [
    { id: 'booking', label: 'Rezervace (obecná)', icon: '🏍️' },
    { id: 'booking_codes', label: 'Rezervace + kódy připraveny', icon: '🔑' },
    { id: 'booking_nocodes', label: 'Rezervace bez kódů (čeká na doklady)', icon: '⏳' },
    { id: 'paydocs', label: 'Platba přijata → doklady (krok 4)', icon: '💳' },
    { id: 'qrdocs', label: 'QR — doklady nahrány, čeká platba', icon: '📷' },
    { id: 'order', label: 'Objednávka', icon: '🛒' },
    { id: 'voucher', label: 'Poukaz', icon: '🎁' },
    { id: 'pending', label: 'Pending (rezervace)', icon: '⏳' },
    { id: 'pending_order', label: 'Pending (objednávka)', icon: '⏳' },
    { id: 'pending_voucher', label: 'Pending (poukaz)', icon: '⏳' },
    { id: 'payment_failed', label: 'Neúspěšná platba', icon: '❌' },
    { id: 'error', label: 'Chyba', icon: '⚠️' },
  ],
  sections: [
    {
      id: 'verify', label: 'Stav „Ověřuji platbu"',
      fields: [
        { key: 'web.layout.confirm.verifying', label: 'Hláška „Ověřuji platbu…"', default: 'Ověřujeme platbu, prosím vyčkej…' },
      ]
    },
    {
      id: 'success_titles', label: 'Úspěch — titulky podle typu',
      fields: [
        { key: 'web.layout.confirm.success.bookingTitle', label: 'Titulek po rezervaci motorky', default: 'Rezervace potvrzena' },
        { key: 'web.layout.confirm.success.orderTitle', label: 'Titulek po e-shop objednávce', default: 'Objednávka přijata' },
        { key: 'web.layout.confirm.success.voucherTitle', label: 'Titulek po koupi poukazu', default: 'Voucher zakoupen' },
        { key: 'web.layout.confirm.success.thanks', label: 'Poděkování (zákazník v DB)', type: 'textarea', default: 'Děkujeme {name}! Tvoje platba prošla v pořádku.' },
        { key: 'web.layout.confirm.success.thanksAnon', label: 'Poděkování (anonymní)', type: 'textarea', default: 'Děkujeme! Tvoje platba prošla v pořádku.' },
      ]
    },
    {
      id: 'success_summary', label: 'Souhrn po platbě',
      fields: [
        { key: 'web.layout.confirm.success.summaryTitle', label: 'Nadpis souhrnu', default: 'Souhrn' },
        { key: 'web.layout.confirm.success.period', label: 'Label „Termín"', default: 'Termín' },
        { key: 'web.layout.confirm.success.total', label: 'Label „Celkem"', default: 'Celkem' },
        { key: 'web.layout.confirm.success.paid', label: 'Label „Zaplaceno"', default: 'Zaplaceno' },
        { key: 'web.layout.confirm.success.email', label: 'Label „E-mail"', default: 'E-mail' },
        { key: 'web.layout.confirm.success.bookingNumber', label: 'Label „Číslo rezervace"', default: 'Číslo rezervace' },
        { key: 'web.layout.confirm.success.orderNumber', label: 'Label „Číslo objednávky"', default: 'Číslo objednávky' },
        { key: 'web.layout.confirm.success.voucherCode', label: 'Label „Kód voucheru"', default: 'Kód voucheru' },
        { key: 'web.layout.confirm.success.validUntil', label: 'Label „Platnost do"', default: 'Platnost do' },
      ]
    },
    {
      id: 'success_email', label: 'Hlášky o e-mailu',
      fields: [
        { key: 'web.layout.confirm.success.emailSentBooking', label: 'E-mail odeslán (rezervace)', type: 'textarea', default: 'Potvrzení a předvyplněnou nájemní smlouvu jsme ti poslali e-mailem.' },
        { key: 'web.layout.confirm.success.emailSentOrder', label: 'E-mail odeslán (objednávka)', type: 'textarea', default: 'Souhrn objednávky a doklad k přijaté platbě ti dorazí e-mailem.' },
        { key: 'web.layout.confirm.success.emailSentVoucher', label: 'E-mail odeslán (voucher)', type: 'textarea', default: 'Voucher ti dorazí na e-mail v PDF.' },
      ]
    },
    {
      id: 'success_next', label: 'Co dál',
      fields: [
        { key: 'web.layout.confirm.success.nextTitle', label: 'Nadpis „Co bude dál"', default: 'Co bude dál' },
        { key: 'web.layout.confirm.success.nextBookingDocs', label: 'Krok rezervace — doklady', type: 'textarea', default: '' },
        { key: 'web.layout.confirm.success.nextBookingCodes', label: 'Krok rezervace — kódy', type: 'textarea', default: '' },
        { key: 'web.layout.confirm.success.nextBookingPickup', label: 'Krok rezervace — vyzvednutí', type: 'textarea', default: '' },
        { key: 'web.layout.confirm.success.nextOrderShip', label: 'Krok objednávky — odeslání', type: 'textarea', default: '' },
        { key: 'web.layout.confirm.success.nextVoucherEmail', label: 'Krok voucheru — e-mail', type: 'textarea', default: '' },
        { key: 'web.layout.confirm.success.nextVoucherPrint', label: 'Krok voucheru — tisk', type: 'textarea', default: '' },
        { key: 'web.layout.confirm.success.nextContact', label: 'Krok — kontakt', type: 'textarea', default: '' },
        { key: 'web.layout.confirm.success.seeYouSoon', label: 'Závěrečná věta', default: 'Brzy nashledanou!' },
        { key: 'web.layout.confirm.success.backHome', label: 'Tlačítko „Zpět na úvod"', default: 'Zpět na úvod' },
        { key: 'web.layout.confirm.success.continueShopping', label: 'Tlačítko „Pokračovat v nákupu"', default: 'Pokračovat v nákupu' },
      ]
    },
    {
      // Štítky stavu dokladů v souhrnu + hlášky „Co dál" pro rezervaci.
      // Zobrazí se na děkovací stránce po platbě podle toho, zda jsou doklady
      // ověřené (✓) nebo chybí (⚠). Náhled: „Rezervace + kódy připraveny".
      id: 'docs_status', label: 'Rezervace — stav dokladů', preview: 'booking_codes',
      fields: [
        { key: 'web.layout.confirm.success.docsLabel', label: 'Štítek „Doklady"', default: 'Doklady' },
        { key: 'web.layout.confirm.success.docsVerified', label: 'Štítek „Ověřeny"', default: 'Ověřeny' },
        { key: 'web.layout.confirm.success.docsNotVerified', label: 'Štítek „Neověřeny"', default: 'Neověřeny' },
        { key: 'web.layout.confirm.success.nextBookingDocsDone', label: 'Hláška — doklady ověřeny (žádná akce)', type: 'textarea', default: 'Doklady jsme ověřili — žádná akce není potřeba.' },
        { key: 'web.layout.confirm.success.nextBookingDocsMissing', label: 'Hláška — doklady neověřeny (výzva)', type: 'textarea', default: 'Doklady zatím nejsou kompletní — doplň je v úpravě rezervace (líc i rub OP nebo stranu pasu s fotkou, líc i rub ŘP; nájemce 18+, ŘP platný do konce pronájmu se skupinou pro tuto motorku). Bez nich ti nepošleme přístupové kódy: na samoobslužné pobočce se bez nich dovnitř nedostaneš, na obslužné pobočce doklady zkontrolujeme při převzetí na místě.' },
        { key: 'web.layout.confirm.success.editReservation', label: 'Tlačítko „Upravit / zrušit rezervaci"', default: 'Upravit / zrušit rezervaci' },
      ]
    },
    {
      // Stránka C — po ONLINE (Stripe) platbě, když ještě chybí doklady:
      // „Platba přijata → pokračuj na krok 4 (doklady)". Tlačítko vede na
      // /rezervace?resume=<id> (krok dokladů). Náhled: „Platba přijata → doklady".
      id: 'paydocs', label: 'Platba přijata → doklady (krok 4)', preview: 'paydocs',
      fields: [
        { key: 'web.layout.confirm.paydocs.title', label: 'Nadpis', default: 'Platba přijata, děkujeme!' },
        { key: 'web.layout.confirm.paydocs.lead', label: 'Úvod (zákazník v DB, {name})', type: 'textarea', default: 'Děkujeme, {name}. Platba proběhla v pořádku. Zbývá poslední krok — vyplnit a nahrát doklady, ať ti můžeme rezervaci potvrdit a poslat přístupové kódy.' },
        { key: 'web.layout.confirm.paydocs.leadAnon', label: 'Úvod (anonymní)', type: 'textarea', default: 'Děkujeme. Platba proběhla v pořádku. Zbývá poslední krok — vyplnit a nahrát doklady, ať ti můžeme rezervaci potvrdit a poslat přístupové kódy.' },
        { key: 'web.layout.confirm.paydocs.emailInfo', label: 'Hláška o e-mailu (ZF+DP)', type: 'textarea', default: 'Doklad o přijaté platbě (zálohovou fakturu i doklad o platbě) jsme ti právě poslali e-mailem.' },
        { key: 'web.layout.confirm.paydocs.step1', label: 'Krok 1 — čísla dokladů', type: 'textarea', default: 'Vyplň čísla dokladu totožnosti (OP/pas) a řidičského průkazu.' },
        { key: 'web.layout.confirm.paydocs.step2', label: 'Krok 2 — foto dokladů', type: 'textarea', default: 'Nahraj fotky dokladů (OP/pas + ŘP). Bez jejich ověření ti nepošleme přístupové kódy — na samoobslužné pobočce je nahrání nezbytné, bez kódů se dovnitř nedostaneš. Na obslužné pobočce doklady případně zkontrolujeme při převzetí na místě.' },
        { key: 'web.layout.confirm.paydocs.step3', label: 'Krok 3 — potvrzení', type: 'textarea', default: 'Jakmile doklady vyplníš, potvrdíme rezervaci a pošleme smlouvu. Přístupový kód k motorce (máš-li zapůjčenou výbavu, i kód šatny) pošleme po nahrání líce i rubu OP (nebo pasu) i ŘP a kontrole údajů.' },
        { key: 'web.layout.confirm.paydocs.continueDocs', label: 'Tlačítko „Pokračovat na krok 4"', default: 'Pokračovat na krok 4 — doklady' },
        { key: 'web.layout.confirm.paydocs.later', label: 'Tlačítko „Doplním později"', default: 'Doplním doklady později' },
      ]
    },
    {
      // Stav po QR/převodu — zákazník nahrál doklady, ale platba ještě nedorazila
      // (potvrzuje se ručně ve Velíně). Náhled: „QR — doklady nahrány, čeká platba".
      id: 'qrdocs', label: 'QR/převod — doklady nahrány, čeká platba', preview: 'qrdocs',
      fields: [
        { key: 'web.layout.confirm.qrdocs.title', label: 'Nadpis', default: 'Doklady nahrány, děkujeme!' },
        { key: 'web.layout.confirm.qrdocs.lead', label: 'Úvod', type: 'textarea', default: 'Moc děkujeme za nahrání dokladů. Rezervaci dokončíme, jakmile dorazí vaše platba.' },
        { key: 'web.layout.confirm.qrdocs.payInfo', label: 'Info o platbě QR/převodem ({deadline} = lhůta na zaplacení ze serveru — značku ponechte)', type: 'textarea', default: 'Platíte QR kódem / bankovním převodem. Platbu prosím odešlete do {deadline} od vytvoření rezervace — jakmile se připíše, rezervaci potvrdíme.' },
        { key: 'web.layout.confirm.qrdocs.emailInfo', label: 'Info o e-mailu s platebními údaji', type: 'textarea', default: 'Platební údaje (QR kód, číslo účtu a variabilní symbol) i zálohovou fakturu najdete v e-mailu, který jsme vám poslali.' },
        { key: 'web.layout.confirm.qrdocs.codesInfo', label: 'Info o kódech po platbě', type: 'textarea', default: 'Po připsání platby vám e-mailem, SMS i WhatsAppem pošleme potvrzení rezervace a smlouvu. Přístupový kód k motorce (máte-li zapůjčenou výbavu, i kód šatny) pošleme, jakmile budou doklady kompletní a v pořádku.' },
      ]
    },
    // Pozn.: stav „Pending" má 4 nezávislé varianty. Každá se zobrazí v jiné situaci:
    //  • rezervace  → po platbě za rezervaci motorky, kterou banka ještě nepotvrdila
    //  • objednávka → po platbě e-shop objednávky (zboží), kterou banka ještě nepotvrdila
    //  • poukaz     → po platbě za dárkový poukaz, kterou banka ještě nepotvrdila
    //  • neúspěšná platba → JEN když Stripe platbu definitivně odmítne (shop_orders.payment_status='failed')
    // Texty jsou samostatné — úpravou jedné varianty NEZMĚNÍŠ ostatní.
    {
      // Pending stav děkovací stránky. Web (potvrzeni.php + pages-potvrzeni.js)
      // čte PLOCHÉ klíče `confirm.pending.*` a JS si je sám přemapuje do
      // booking/order/voucher zobrazení — proto je tu JEDNA sdílená sekce, ne
      // tři varianty (ty byly osiřelé, web je nečetl). Defaulty = přesně z
      // lang/cs.php (seed zapíše stejný text, děkovací stránka beze změny).
      // Náhled booking/order/voucher pending zůstává přes previewVariants výše.
      id: 'pending', label: 'Pending — „platba se zpracovává"', preview: 'pending',
      fields: [
        { key: 'web.layout.confirm.pending.title', label: 'Nadpis', default: 'Platba se zpracovává' },
        { key: 'web.layout.confirm.pending.text1', label: 'Text 1', type: 'textarea', default: 'Vaše platba byla odeslána a čeká na potvrzení od banky.' },
        { key: 'web.layout.confirm.pending.text2', label: 'Text 2', type: 'textarea', default: 'Jakmile banka platbu potvrdí, pošleme vám e-mailem zálohovou fakturu, návod na nahrání dokladů a po ověření také přístupové kódy k motorce.' },
        { key: 'web.layout.confirm.pending.nextTitle', label: 'Nadpis „Co se bude dít dál"', default: 'Co se bude dít dál' },
        { key: 'web.layout.confirm.pending.nextStep1', label: 'Krok 1', type: 'textarea', default: 'Banka platbu obvykle potvrdí během několika minut. Tuto stránku můžete zavřít — výsledek vám pošleme e-mailem.' },
        { key: 'web.layout.confirm.pending.nextStep2', label: 'Krok 2', type: 'textarea', default: 'Po potvrzení dostanete potvrzení rezervace a zálohovou fakturu. Pak nahrajte fotky dokladů (OP/pas + ŘP) v sekci „Upravit rezervaci".' },
        { key: 'web.layout.confirm.pending.nextStep3', label: 'Krok 3', type: 'textarea', default: 'Bez ověření dokladů systém nevydá přístupové kódy k motorce. Vyřešte je co nejdříve, ať vás u motorky nic nezdrží.' },
        { key: 'web.layout.confirm.pending.failIntro', label: 'Úvod „Možné důvody"', type: 'textarea', default: 'Platba se nezdařila? Klikněte pro zobrazení nejčastějších důvodů' },
        { key: 'web.layout.confirm.pending.reason1', label: 'Důvod 1', type: 'textarea', default: 'Nedostatek prostředků na účtu nebo překročený limit pro platby na internetu.' },
        { key: 'web.layout.confirm.pending.reason2', label: 'Důvod 2', type: 'textarea', default: 'Banka transakci zamítla z bezpečnostních důvodů (3D Secure, nezvyklá platba do zahraničí).' },
        { key: 'web.layout.confirm.pending.reason3', label: 'Důvod 3', type: 'textarea', default: 'Karta je expirovaná, blokovaná nebo nemá povolené online platby.' },
        { key: 'web.layout.confirm.pending.reason4', label: 'Důvod 4', type: 'textarea', default: 'Špatně zadané CVC, datum platnosti nebo jméno držitele.' },
        { key: 'web.layout.confirm.pending.reason5', label: 'Důvod 5', type: 'textarea', default: 'Přerušení internetového spojení během platby — peníze nebyly stržené.' },
        { key: 'web.layout.confirm.pending.reason6', label: 'Důvod 6', type: 'textarea', default: 'Zavřené platební okno (Stripe Checkout) před dokončením platby.' },
        { key: 'web.layout.confirm.pending.retry', label: 'Tlačítko „Opakovat platbu"', default: 'Opakovat platbu' },
      ]
    },
    {
      id: 'payment_failed', label: 'Neúspěšná platba (Stripe definitivně odmítl)', preview: 'payment_failed',
      fields: [
        { key: 'web.layout.confirm.failed.title', label: 'Nadpis', default: 'Platba se nezdařila' },
        { key: 'web.layout.confirm.failed.text1', label: 'Text 1', type: 'textarea', default: '' },
        { key: 'web.layout.confirm.failed.text2', label: 'Text 2', type: 'textarea', default: '' },
        { key: 'web.layout.confirm.failed.nextTitle', label: 'Nadpis „Co s tím"', default: 'Co s tím' },
        { key: 'web.layout.confirm.failed.nextStep1', label: 'Krok 1', type: 'textarea', default: '' },
        { key: 'web.layout.confirm.failed.nextStep2', label: 'Krok 2', type: 'textarea', default: '' },
        { key: 'web.layout.confirm.failed.nextStep3', label: 'Krok 3', type: 'textarea', default: '' },
        { key: 'web.layout.confirm.failed.failIntro', label: 'Úvod „Možné důvody"', type: 'textarea', default: 'Platba se nepodařila nejspíš z těchto důvodů:' },
        { key: 'web.layout.confirm.failed.reason1', label: 'Důvod 1', default: '' },
        { key: 'web.layout.confirm.failed.reason2', label: 'Důvod 2', default: '' },
        { key: 'web.layout.confirm.failed.reason3', label: 'Důvod 3', default: '' },
        { key: 'web.layout.confirm.failed.reason4', label: 'Důvod 4', default: '' },
        { key: 'web.layout.confirm.failed.reason5', label: 'Důvod 5', default: '' },
        { key: 'web.layout.confirm.failed.reason6', label: 'Důvod 6', default: '' },
        { key: 'web.layout.confirm.failed.retry', label: 'Tlačítko „Zkusit platbu znovu"', default: 'Zkusit platbu znovu' },
      ]
    },
    {
      id: 'error', label: 'Stav „Chyba"', preview: 'error',
      fields: [
        { key: 'web.layout.confirm.error.title', label: 'Nadpis', default: 'Něco se pokazilo' },
        { key: 'web.layout.confirm.error.contactPrefix', label: 'Prefix u kontaktu', default: 'Pokud potřebuješ pomoc, ozvi se:' },
        { key: 'web.layout.confirm.error.contactPhone', label: 'Telefonní číslo', default: '+420 774 256 271' },
        { key: 'web.layout.confirm.error.tryAgain', label: 'Tlačítko „Zkusit znovu"', default: 'Zkusit znovu' },
        { key: 'web.layout.confirm.error.missingId', label: 'Hláška „Chybí ID"', type: 'textarea', default: 'Chybí parametr identifikace platby. Zkus se vrátit na úvod a začít znovu.' },
      ]
    },
    {
      id: 'titles', label: 'Titulky stránky (záložka)',
      fields: [
        { key: 'web.layout.confirm.titleBooking', label: 'Title (rezervace)', default: 'Potvrzení rezervace | MotoGo24' },
        { key: 'web.layout.confirm.titleOrder', label: 'Title (objednávka)', default: 'Potvrzení objednávky | MotoGo24' },
      ]
    },
  ]
}
