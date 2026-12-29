// Popisy přepínačů plateb kryptoměnou (Texty webu → Přepínače funkcí). Řádky zakládá migrace 20261214a (výchozí vypnuto,
// chybějící řádek = vypnuto). Server (crypto-payment, get_crypto_payment_options) je vynucuje sám.
const BEFORE = 'Zapínejte až po nastavení a ověření peněženek (Finance → Krypto → Peněženky) a po zkušební platbě malou částkou.'

export const CRYPTO_FLAGS = {
  crypto_payments_web: {
    title: 'Platba kryptoměnou — web',
    controls: 'Web motogo24.cz (všechny jazykové domény): volba „Kryptoměnou“ u rezervace motorky, výpůjčky výbavy, doplatku úpravy, e-shopu a dárkového poukazu.',
    on: 'Zákazníci na webu mohou platit zapnutými mincemi (BTC, LTC, DGB, USDT, USDC — podle Finance → Krypto). ' + BEFORE + ' Zapněte až po nahrání webu s podporou krypta.',
    off: 'Výchozí stav: web volbu kryptoměny vůbec nenabízí a server nový požadavek na platbu odmítne. Rozpracované krypto platby se dál sledují a dokončí.',
  },
  crypto_payments_app: {
    title: 'Platba kryptoměnou — aplikace (Android)',
    controls: 'Mobilní aplikace od verze 5.0.5 — platba rezervace, doplatků, e-shopu a poukazů. Pro iPhone musí být zapnutý ZÁROVEŇ přepínač „Platba kryptoměnou — aplikace (iPhone)“.',
    on: 'Appka na Androidu nabízí platbu kryptoměnou. ' + BEFORE + ' Zapněte až po vydání appky 5.0.5 v obchodě.',
    off: 'Výchozí stav: appka krypto nenabízí (ani na iPhonu) a server požadavek z appky odmítne.',
  },
  crypto_payments_app_ios: {
    title: 'Platba kryptoměnou — aplikace (iPhone)',
    controls: 'Jen iPhone (App Store), a to pouze když je zapnutý i přepínač „Platba kryptoměnou — aplikace (Android)“.',
    on: 'Appka na iPhonu nabízí platbu kryptoměnou. Zapněte až po schválení verze 5.0.5 v App Store.',
    off: 'Výchozí stav: iPhone krypto nenabízí (samostatný vypínač kvůli kontrole Applu).',
  },
}
