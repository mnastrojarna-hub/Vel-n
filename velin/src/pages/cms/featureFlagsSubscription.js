// Popisy přepínačů prodeje předplatného (Texty webu → Přepínače funkcí). Řádky zakládá SQL předplatného (p01, výchozí vypnuto,
// chybějící řádek = vypnuto). Server je vynucuje sám (get_subscription_offer, subscription_create_pending, _sub_sales_active).
const KEEP = 'Stávající předplatná při vypnutí doběhnou: čerpání, úpravy výpůjček, správa, odstoupení a Velín fungují dál.'
const RENEW = 'Obnovení, přechod na vyšší tarif, tarif dalšího období a rezervace za konec období fungují, když je zapnutý ASPOŇ jeden z přepínačů prodeje.'

export const SUBSCRIPTION_FLAGS = {
  subscription_web: {
    title: 'Předplatné — prodej na webu',
    controls: 'Web motogo24.cz (všechny jazykové domény): stránka /predplatne, položka „Poukazy a předplatné“ v menu, pásy na úvodní stránce, u poukazů a v detailu motorky, koupě předplatného. Testovací účty (Předplatné → Testeři) vidí prodej i při vypnutém přepínači.',
    on: 'Zákazníci na webu si mohou koupit předplatné (karta měsíčně i ročně, ročně i převodem / QR a kryptoměnou). Zapněte až po nahrání webu s předplatným, nastavení Stripe a schválení smlouvy advokátem. ' + RENEW,
    off: 'Výchozí stav: web předplatné nenabízí (stránka vrací 404, menu a pásy zmizí) a server novou koupi z webu odmítne. ' + KEEP,
  },
  subscription_app: {
    title: 'Předplatné — prodej v aplikaci (Android)',
    controls: 'Mobilní aplikace od verze 5.0.5 — tlačítko na Domů, karta v E-shopu, koupě předplatného. Pro iPhone musí být zapnutý ZÁROVEŇ přepínač „Předplatné — prodej v aplikaci (iPhone)“.',
    on: 'Appka na Androidu nabízí koupi předplatného. Zapněte až po vydání appky 5.0.5 v Google Play. ' + RENEW,
    off: 'Výchozí stav: appka předplatné neprodává (ani na iPhonu). Předplatitelé v appce dál vidí a spravují své předplatné. ' + KEEP,
  },
  subscription_app_ios: {
    title: 'Předplatné — prodej v aplikaci (iPhone)',
    controls: 'Jen iPhone (App Store), a to pouze když je zapnutý i přepínač „Předplatné — prodej v aplikaci (Android)“.',
    on: 'Appka na iPhonu nabízí koupi předplatného. Zapněte až po schválení verze 5.0.5 v App Store (ověřte pravidla Applu pro opakované platby).',
    off: 'Výchozí stav: iPhone předplatné neprodává (samostatný vypínač kvůli kontrole Applu). ' + KEEP,
  },
}
