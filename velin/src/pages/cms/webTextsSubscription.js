// Texty webu: MotoGo24 Předplatné (/predplatne, koupě, správa, rezervace z předplatného) a platba kryptoměnou.
// Web čte KAŽDÝ text přes t('<klíč>') a řádek cms_variables s klíčem `web.layout.<klíč>` ho přebije (i18n.php →
// _i18nCmsOverlay; česky `value`, ostatní jazyky `translations`) — bez změny webu i bez SQL.
// Výchozí texty jsou vygenerované z českých jazykových souborů webu (velin/scripts/gen-web-texts-sub.mjs).
//
// Proč `fallback` místo `default`: tyto texty se do databáze NEPŘEDVYPLŇUJÍ („Naplnit výchozí“ je přeskočí, počítají
// se jako volitelné). Dokud text nikdo neupraví, platí jazykové soubory webu včetně ručně psaných překladů; úpravou
// vznikne řádek v databázi a jeho strojový překlad pak ruční překlad tohoto jednoho textu nahradí.
// Typ `plain`: web tyto texty vypisuje jako prostý text (HTML značky by se zobrazily doslova), proto bez editoru
// formátování. Zástupné texty ve složených závorkách ({price}, {date}…) dosazuje web — musí v textu zůstat.
import SUB_PAGE from './webTextsSubPageData'
import SUB_UI from './webTextsSubUiData'
import SUB_BUTTONS from './webTextsSubButtonsData'
import SUB_FLOWS from './webTextsSubFlowsData'
import CRYPTO from './webTextsCryptoPayData'

const short = (s) => (s.length > 64 ? s.slice(0, 61).trimEnd() + '…' : s)
const token = (key, strip) => (key.slice(strip.length).match(/^[a-zA-Z]+?(?=[_0-9A-Z]|$)/) || [''])[0]

/** rows [[klíč, text]] → sekce podle skupiny klíče; groups = [[id, popisek, umístění, 'tok1|tok2']], poslední bez tokenů = zbytek. */
function sections(rows, strip, groups) {
  const out = groups.map(([id, label, location]) => ({ id, label, location, fields: [] }))
  const idx = {}
  groups.forEach(([, , , toks], i) => String(toks || '').split('|').filter(Boolean).forEach(t => { idx[t] = i }))
  const rest = groups.findIndex(g => !g[3])
  for (const [key, text] of rows) {
    const i = idx[token(key, strip)] ?? (rest >= 0 ? rest : 0)
    out[i].fields.push({ key: 'web.layout.' + key, label: short(text), type: 'plain', default: '', fallback: text })
  }
  return out.filter(s => s.fields.length)
}

const NOTE = ' Texty jsou prostý text bez formátování; výrazy ve složených závorkách ({price}, {date}…) dosazuje web a musí v textu zůstat. Neupravený text se bere z jazykových souborů webu (včetně ručních překladů).'

export const PAGE_PREDPLATNE = {
  id: 'predplatne', label: 'Předplatné — stránka', icon: '🎫', url: '/predplatne',
  description: 'Stránka /predplatne, položky menu a upoutávky na předplatné na ostatních stránkách.' + NOTE,
  sections: sections(SUB_PAGE, 'sub.page.', [
    ['sub-menu', 'Menu a upoutávky', 'Položky menu a pásy s upoutávkou na úvodní stránce, u motorky a u poukazů', 'menu|band|breadcrumb'],
    ['sub-seo', 'SEO', 'Titulek a popis stránky pro vyhledávače', 'seo'],
    ['sub-hero', 'Úvod stránky', 'Horní část stránky a hlášky při pozastaveném prodeji', 'hero|closed|sold'],
    ['sub-how', 'Jak to funguje', 'Tři kroky pod úvodem', 'how'],
    ['sub-plans', 'Tarify a ceny', 'Karty tarifů, přepínač měsíčně / ročně', 'plans|toggle|popular|per|annual|plan|d|feat|cta|all|bill'],
    ['sub-cmp', 'Srovnání tarifů', 'Tabulka „Tarify vedle sebe“', 'cmp|cycle|unlimited|no|included|anytime'],
    ['sub-vs', 'Předplatné, nebo jednotlivé půjčení?', 'Srovnání s běžným půjčením', 'vs|which'],
    ['sub-pause', 'Jak funguje pauza', 'Vysvětlení pauzy mezi výpůjčkami', 'pause|leg'],
    ['sub-good', 'Co je dobré vědět', 'Seznam důležitých podmínek', 'good'],
    ['sub-faq', 'Časté dotazy', 'Otázky a odpovědi na stránce předplatného', 'faq'],
    ['sub-final', 'Závěr stránky a náhled smlouvy', 'Závěrečná výzva, leták, náhled smlouvy', 'final|leaflet|contract'],
    ['sub-rest', 'Ostatní', 'Další texty stránky', ''],
  ]),
}

export const PAGE_PREDPLATNE_UI = {
  id: 'predplatne-ui', label: 'Předplatné — koupě a správa', icon: '🎫', url: '/predplatne',
  description: 'Texty koupě předplatného, správy předplatného, rezervace z předplatného a úpravy rezervace (části stránek řízené skriptem).' + NOTE,
  sections: [
    ...sections(SUB_FLOWS, 'sub.ui.', [
      ['subui-buy', 'Koupě předplatného', 'Formulář koupě, shrnutí před uzavřením smlouvy, souhlasy, způsob platby', 'buy|pc|c|pay'],
      ['subui-manage', 'Správa předplatného', 'Přehled předplatného zákazníka', 'm'],
      ['subui-actions', 'Akce ve správě', 'Začít čerpat hned, změny, zrušení a další akce zákazníka', 'a'],
      ['subui-booking', 'Rezervační formulář', 'Rezervace motorky s předplatným', 'rz'],
      ['subui-edit', 'Úprava rezervace', 'Úprava výpůjčky z předplatného', 'ed'],
      ['subui-flows-rest', 'Ostatní (koupě a správa)', '', ''],
    ]),
    ...sections(SUB_BUTTONS, 'sub.ui.', [
      ['subui-buttons', 'Tlačítka', 'Tlačítka rezervace a nabídky dalších kroků', 'b|startnow'],
      ['subui-auth', 'Přihlášení a založení účtu', 'Přihlašovací okno u předplatného', 'auth'],
      ['subui-labels', 'Platby a popisky', 'Způsoby a druhy plateb, pobočky, uvítání', ''],
    ]),
    ...sections(SUB_UI, 'sub.ui.', [
      ['subui-states', 'Stavy', 'Stavy předplatného a výpůjček', 'st|bs'],
      ['subui-errors', 'Hlášky pravidel tarifu', 'Co zákazník uvidí, když akce nejde provést', 'e'],
      ['subui-hints', 'Nápovědy k hláškám', 'Samoobslužný další krok u hlášky', 'h'],
      ['subui-common', 'Společné', 'Načítání, obecné popisky', ''],
    ]),
  ],
}

export const PAGE_CRYPTOPAY = {
  id: 'cryptopay', label: 'Platba kryptoměnou', icon: '🪙', url: '',
  description: 'Texty platby kryptoměnou (volba platby, platební stránka) a stránky pro zadání adresy vratky.' + NOTE,
  sections: sections(CRYPTO, 'cryptopay.', [
    ['crypto-choose', 'Volba platby', 'Řádek „Kryptoměnou“ ve výběru platby a výběr mince', 'choose|opt|note|pick|net'],
    ['crypto-refund', 'Adresa pro vratku', 'Stránka /vratka-krypto', 'ref'],
    ['crypto-pay', 'Platební stránka', 'Částka, adresa, QR kód, stavy platby a hlášky', ''],
  ]),
}
