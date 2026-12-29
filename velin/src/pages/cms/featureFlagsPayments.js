// Popisy přepínačů sjednocení plateb web × appka (Texty webu → Přepínače funkcí). Řádky zakládá SQL 20261219a (výchozí
// vypnuto, chybějící řádek = vypnuto). Server (get_payment_capabilities, qr-payment, process-payment) je vynucuje sám.
const HOLD = 'Funguje jen se zapnutou jednotnou lhůtou na zaplacení (Finance → Banka → Lhůta na zaplacení).'

export const PAYMENT_FLAGS = {
  bank_payments_app: {
    title: 'Platba QR / převodem — aplikace (Android)',
    controls: 'Mobilní aplikace od verze 5.0.6: platba QR kódem / převodem u rezervace motorky, výbavy, doplatku, e-shopu, poukazu a roční úhrady předplatného; e-mail „nedokončená rezervace“ i pro rezervace z appky. Pro iPhone musí být zapnutý ZÁROVEŇ přepínač „(iPhone)“.',
    on: 'Appka nabízí QR / převod a rezervace z appky drží termín po celou lhůtu na zaplacení. ' + HOLD + ' Zapněte až po vydání appky 5.0.6 a zvednutí povinné verze.',
    off: 'Výchozí stav: appka platí jako dosud (karta, případně krypto), rezervace z appky drží 30 minut a server převod z appky odmítne.',
  },
  bank_payments_app_ios: {
    title: 'Platba QR / převodem — aplikace (iPhone)',
    controls: 'Jen iPhone (App Store), a to pouze když je zapnutý i přepínač „(Android)“.',
    on: 'Appka na iPhonu nabízí QR / převod. Zapněte až po schválení verze 5.0.6 v App Store.',
    off: 'Výchozí stav: iPhone převod nenabízí (samostatný vypínač kvůli kontrole Applu).',
  },
  checkout_parity_web: {
    title: 'Kódy, poukazy a firma všude — web',
    controls: 'Web: slevový kód i dárkový poukaz v pokladně e-shopu a u předplatného, firemní údaje na dokladech u e-shopu a předplatného.',
    on: 'Web je nabízí. Zapněte až po nahrání nového webu.',
    off: 'Výchozí stav: pokladna e-shopu a předplatné na webu jako dosud.',
  },
  checkout_parity_app: {
    title: 'Kódy, poukazy a firma všude — aplikace (Android)',
    controls: 'Aplikace od verze 5.0.6: slevový kód u výbavy a koupě poukazu, dárkový poukaz v e-shopu, firemní údaje u rezervace, e-shopu, poukazu a předplatného. Pro iPhone musí být zapnutý ZÁROVEŇ přepínač „(iPhone)“.',
    on: 'Appka je nabízí stejně jako web. Zapněte až po vydání appky 5.0.6 a zvednutí povinné verze.',
    off: 'Výchozí stav: appka jako dosud.',
  },
  checkout_parity_app_ios: {
    title: 'Kódy, poukazy a firma všude — aplikace (iPhone)',
    controls: 'Jen iPhone (App Store), a to pouze když je zapnutý i přepínač „(Android)“.',
    on: 'Appka na iPhonu je nabízí. Zapněte až po schválení verze 5.0.6 v App Store.',
    off: 'Výchozí stav: iPhone jako dosud.',
  },
}
