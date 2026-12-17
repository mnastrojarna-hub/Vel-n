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
import { P13, PAGE, BUTTONS, FLOWS, UI, CRYPTO, OFFER } from './webTextsSubData'

// Předvyplnění do databáze je vypnuté záměrně (viz výše). Zapnout (true) jde až poté, co web bude číst řádky
// `web.layout.*` po stránkách — dnes je čte jedním dotazem a nad 1000 řádků by část úprav přestala platit.
const SEED_DEFAULTS = false

const short = (s) => (s.length > 64 ? s.slice(0, 61).trimEnd() + '…' : s)
const token = (key, strip) => (key.slice(strip.length).match(/^[a-zA-Z]+?(?=[_0-9A-Z]|$)/) || [''])[0]
const field = (key, text) => ({ key: 'web.layout.' + key, label: short(text), type: 'plain', default: SEED_DEFAULTS ? text : '', fallback: text })

/** Sekce jedné stránky. defs = [[id, popisek, umístění, 'tok1|tok2']]; řádek [klíč, text] jde do sekce podle skupiny
 *  klíče (první slovo za předponou), jinak do sekce `rest`. Řádky s jinou předponou než `strip` se přeskočí. */
function builder(defs) {
  const secs = defs.map(([id, label, location]) => ({ id, label, location, fields: [] }))
  const byTok = {}
  defs.forEach(([, , , toks], i) => String(toks || '').split('|').filter(Boolean).forEach(t => { byTok[t] = i }))
  const api = {
    add(rows, strip, rest) {
      const ri = Math.max(0, secs.findIndex(x => x.id === rest))
      for (const [key, text] of rows) if (key.startsWith(strip)) secs[byTok[token(key, strip)] ?? ri].fields.push(field(key, text))
      return api
    },
    done: () => secs.filter(x => x.fields.length),
  }
  return api
}

const NOTE = ' Texty jsou prostý text bez formátování; výrazy ve složených závorkách ({price}, {date}…) dosazuje web a musí v textu zůstat. Neupravený text se bere z jazykových souborů webu (včetně ručních překladů).'

export const PAGE_PREDPLATNE = {
  id: 'predplatne', label: 'Předplatné', icon: '🎫', url: '/predplatne',
  description: 'Stránka /predplatne, položky menu a upoutávky na předplatné na ostatních stránkách.' + NOTE,
  sections: builder([
    ['sub-menu', 'Menu a upoutávky', 'Položky menu a pásy s upoutávkou na úvodní stránce, u motorky a u poukazů', 'menu|band|breadcrumb'],
    ['sub-seo', 'SEO', 'Titulek a popis stránky pro vyhledávače', 'seo'],
    ['sub-hero', 'Úvod stránky', 'Horní část stránky, hlášky při pozastaveném prodeji a po návratu z platby', 'hero|closed|sold|return'],
    ['sub-how', 'Jak to funguje', 'Tři kroky pod úvodem', 'how'],
    ['sub-plans', 'Tarify a ceny', 'Karty tarifů, přepínač měsíčně / ročně', 'plans|toggle|popular|per|annual|plan|d|feat|cta|all|bill'],
    ['sub-cmp', 'Srovnání tarifů', 'Tabulka „Tarify vedle sebe“', 'cmp|cycle|unlimited|no|included|anytime'],
    ['sub-vs', 'Předplatné, nebo jednotlivé půjčení?', 'Srovnání s běžným půjčením', 'vs|which'],
    ['sub-pause', 'Jak funguje pauza', 'Vysvětlení pauzy mezi výpůjčkami', 'pause|leg'],
    ['sub-good', 'Co je dobré vědět', 'Seznam důležitých podmínek', 'good'],
    ['sub-faq', 'Časté dotazy', 'Otázky a odpovědi na stránce předplatného', 'faq'],
    ['sub-offer', 'Věty z nastavení tarifů', 'Kousky vět, do kterých web dosazuje čísla a tarify z Velínu (tvary čísel, výčty tarifů, pobočky tarifů, přistavení, nadcházející rezervace, upomínky obnovení)', 'j|np|fu|h|ad|future|br|base|dlv|notice'],
    ['sub-final', 'Závěr stránky a náhled smlouvy', 'Závěrečná výzva, leták, náhled smlouvy', 'final|leaflet|contract'],
    ['sub-rest', 'Ostatní', 'Další texty stránky', ''],
  ]).add(PAGE, 'sub.page.', 'sub-rest').add(P13, 'sub.page.', 'sub-rest').add(OFFER, 'sub.page.', 'sub-rest').done(),
}

export const PAGE_PREDPLATNE_UI = {
  id: 'predplatne-ui', label: 'Předplatné — koupě a správa', icon: '🎫', url: '/predplatne',
  description: 'Texty koupě předplatného, správy předplatného, rezervace z předplatného a úpravy rezervace (části stránek řízené skriptem).' + NOTE,
  sections: builder([
    ['subui-buy', 'Koupě předplatného', 'Formulář koupě, shrnutí před uzavřením smlouvy, souhlasy, způsob platby', 'buy|pc|c|pay'],
    ['subui-manage', 'Správa předplatného', 'Přehled předplatného zákazníka', 'm'],
    ['subui-actions', 'Akce ve správě', 'Začít čerpat hned, přechod na měsíční platbu, změny, zrušení a další akce zákazníka', 'a'],
    ['subui-booking', 'Rezervační formulář', 'Rezervace motorky s předplatným', 'rz'],
    ['subui-edit', 'Úprava rezervace', 'Úprava výpůjčky z předplatného', 'ed'],
    ['subui-flows-rest', 'Ostatní (koupě a správa)', '', ''],
    ['subui-buttons', 'Tlačítka', 'Tlačítka rezervace a nabídky dalších kroků', 'b|startnow'],
    ['subui-auth', 'Přihlášení a založení účtu', 'Přihlašovací okno u předplatného', 'auth'],
    ['subui-labels', 'Platby a popisky', 'Způsoby a druhy plateb, pobočky, uvítání', ''],
    ['subui-states', 'Stavy', 'Stavy předplatného a výpůjček', 'st|bs'],
    ['subui-errors', 'Hlášky pravidel tarifu', 'Co zákazník uvidí, když akce nejde provést', 'e'],
    ['subui-hints', 'Nápovědy k hláškám', 'Samoobslužný další krok u hlášky', 'h'],
    ['subui-common', 'Společné', 'Načítání, obecné popisky', ''],
  ]).add(FLOWS, 'sub.ui.', 'subui-flows-rest').add(BUTTONS, 'sub.ui.', 'subui-labels').add(UI, 'sub.ui.', 'subui-common').add(P13, 'sub.ui.', 'subui-common').add(OFFER, 'sub.ui.', 'subui-common').done(),
}

export const PAGE_CRYPTOPAY = {
  id: 'cryptopay', label: 'Krypto platby', icon: '🪙', url: '',
  description: 'Texty platby kryptoměnou (volba platby, platební stránka) a stránky pro zadání adresy vratky.' + NOTE,
  sections: builder([
    ['crypto-choose', 'Volba platby', 'Řádek „Kryptoměnou“ ve výběru platby a výběr mince', 'choose|opt|note|pick|net'],
    ['crypto-refund', 'Adresa pro vratku', 'Stránka /vratka-krypto', 'ref'],
    ['crypto-pay', 'Platební stránka', 'Částka, adresa, QR kód, stavy platby a hlášky', ''],
  ]).add(CRYPTO, 'cryptopay.', 'crypto-pay').done(),
}

/** Počty klíčů (kontrola úplnosti proti jazykovým souborům webu). */
export const SUB_TEXT_COUNTS = { subscription: P13.length + PAGE.length + BUTTONS.length + FLOWS.length + UI.length + OFFER.length, crypto: CRYPTO.length }
