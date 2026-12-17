// Finance → Banka: „Jiná platba (není za rezervaci)“ a zařazení odchozích pohybů do kategorie.
// Pohyb, který není platbou zákazníka (vklad jednatele, prodej motocyklu…), obsluha zařadí do kategorie:
// zmizí z „K vyřešení“ i z odznaku a v seznamu se ukazuje s kategorií. Na rezervace ani objednávky akce
// nesahá a nic nepotvrzuje. Kódy kategorií musí sedět s SQL `_fio_other_categories` (zdroj pravdy);
// výdaje přebírají kódy účetních kategorií Velína (financialEventsConstants.CATEGORY_LABELS).
// Dokud databázová část není nasazená (chybí sloupec fio_transactions.other_category), akce se neukazuje.
import { supabase } from '../../../lib/supabase'
import { safe, rpcAction } from './bankApi'
import { TODO_STATUSES, statusOf } from './bankFormat'

export const INCOMING_CATEGORIES = [
  ['vklad_jednatele', 'Vklad jednatele / společníka'],
  ['prodej_motocyklu', 'Prodej motocyklu'],
  ['prodej_majetku', 'Prodej majetku'],
  ['vratka_dodavatel', 'Vratka od dodavatele'],
  ['pojistne_plneni', 'Pojistné plnění'],
  ['dotace', 'Dotace'],
  ['urok', 'Úrok'],
  ['vlastni_prevod', 'Převod mezi vlastními účty'],
  ['pujcka_uver', 'Půjčka / úvěr'],
  ['ostatni_prijem', 'Ostatní příjem'],
]
export const OUTGOING_CATEGORIES = [
  ['phm', 'Pohonné hmoty'],
  ['pojištění', 'Pojištění'],
  ['servis_opravy', 'Servis / opravy'],
  ['nájem', 'Nájem'],
  ['energie', 'Energie'],
  ['telekomunikace', 'Telekomunikace'],
  ['marketing', 'Marketing'],
  ['kancelar', 'Kancelář'],
  ['mzdy', 'Mzdy'],
  ['dane_odvody', 'Daně / odvody'],
  ['zbozi', 'Zboží'],
  ['material', 'Materiál'],
  ['dlouhodoby_majetek', 'Nákup majetku / motocyklu'],
  ['vratka_zakaznikovi', 'Vratka zákazníkovi'],
  ['bankovni_poplatek', 'Bankovní poplatek'],
  ['splatka_uveru', 'Splátka půjčky / úvěru'],
  ['vyplata_jednateli', 'Výplata jednateli / společníkovi'],
  ['vlastni_prevod', 'Převod mezi vlastními účty'],
  ['ostatni_naklady', 'Ostatní výdaj'],
]
export const NOTE_REQUIRED = ['ostatni_prijem', 'ostatni_naklady']

const LABELS = Object.fromEntries([...OUTGOING_CATEGORIES, ...INCOMING_CATEGORIES])
export const categoryLabel = (code) => LABELS[code] || code || ''
export const isIncoming = (tx) => Number(tx?.amount) > 0
export const categoriesFor = (tx) => (isIncoming(tx) ? INCOMING_CATEGORIES : OUTGOING_CATEGORIES)
/** Všechny kategorie pro filtr seznamu (bez duplicit kódu). */
export const ALL_CATEGORIES = [...INCOMING_CATEGORIES, ...OUTGOING_CATEGORIES.filter(([c]) => !INCOMING_CATEGORIES.some(([i]) => i === c))]

/** Lze pohyb zařadit (nebo přeřadit)? Nikdy potvrzenou platbu ani pohyb ve zpracování. */
export function canCategorise(tx) {
  if (!tx) return false
  return isIncoming(tx) ? (TODO_STATUSES.includes(tx.status) || tx.status === 'ignored') : tx.status === 'outgoing'
}

/** Štítek stavu: zařazený pohyb ukazuje kategorii místo „Ignorováno“ / „Odchozí“. */
export function displayStatus(tx) {
  if (tx?.other_category) {
    const label = categoryLabel(tx.other_category)
    return isIncoming(tx) ? { label: `Jiná platba — ${label}`, color: '#1e40af', bg: '#dbeafe' } : { label: `Výdaj — ${label}`, color: '#1a2e22', bg: '#e5e7eb' }
  }
  return statusOf(tx?.status)
}

// ── Dostupnost (sloupec other_category) — jeden lehký dotaz, kladný výsledek se pamatuje ──
let available = null
export async function probeOther() {
  if (available === true) return true
  const r = await safe(() => supabase.from('fio_transactions').select('other_category').limit(1))
  if (r.ok) available = true
  return r.ok
}

export const setOtherPayment = (fioId, category, note) => rpcAction('other_set', 'admin_fio_set_other_payment',
  { p_fio_id: fioId, p_category: category, p_note: note || null })
export const clearOtherPayment = (fioId) => rpcAction('other_clear', 'admin_fio_clear_other_payment', { p_fio_id: fioId })
