// ===== process-payment/gear-add.ts =====
// „Přidat kus“ k výpůjčce JEN výbavy (2026-12-04) — doplatek za další druh výbavy u ZAPLACENÉ
// rezervace (type 'extension', change = { _gear_add: { key, size }, _base?, new_total? }).
// Cenu i proveditelnost určuje server: dry-run RPC customer_add_gear_item pod JWT zákazníka
// (vlastník, okno úprav, velikost, sklad, cena kompletu). Platba pak jde STEJNOU cestou jako
// každý doplatek úpravy (karta: PaymentIntent appky / hosted Checkout webu; web navíc QR / převod)
// a kus zapíše až apply_paid_gear_add po připsání peněz (_shared/extension-apply-gear-add.ts).
// BEZ nasazeného SQL (funkce chybí → 'missing') zůstává dnešní chování: index.ts použije
// gearChangeBlock → change_not_applicable / gear_app_format, nic se nestrhne.
import { gearAddOf, type GearAdd } from '../_shared/extension-apply-gear-add.ts'
import { isMissingFunction } from '../_shared/extension-apply-types.ts'

export { gearAddOf }
export type { GearAdd }

export type GearAddDry =
  | { state: 'missing' }                 // SQL ještě nenasazené → dnešní odmítnutí
  | { state: 'error'; code: string }     // nejde přidat / nejde ověřit → nic se nestrhne
  | { state: 'ok'; due: number }         // doplatek v Kč (server)

// deno-lint-ignore no-explicit-any
type Sb = any

/** Dry-run přidání kusu — `userClient` = klient s JWT volajícího (vlastníka hlídá RPC sama).
 *  Fail closed: cokoli nečitelného = validation_unavailable. */
export async function gearAddDryRun(userClient: Sb, bookingId: string, add: GearAdd): Promise<GearAddDry> {
  try {
    const { data, error } = await userClient.rpc('customer_add_gear_item', {
      p_booking_id: bookingId, p_key: add.key, p_size: add.size || null, p_dry_run: true,
    })
    if (error) return isMissingFunction(error) ? { state: 'missing' } : { state: 'error', code: 'validation_unavailable' }
    if (data && data.success === true) {
      // Nezaplacená rezervace / doplatek 0: kus se přidává bez platby přímo přes RPC, tady není co platit.
      if (data.payment_required !== true) return { state: 'error', code: 'gear_add_free' }
      const due = Number(data.amount_due)
      return Number.isFinite(due) && due > 0 ? { state: 'ok', due } : { state: 'error', code: 'validation_unavailable' }
    }
    const code = data && typeof data.error === 'string' && data.error ? String(data.error) : 'validation_unavailable'
    return { state: 'error', code: code === 'failed' ? 'validation_unavailable' : code }
  } catch { return { state: 'error', code: 'validation_unavailable' } }
}

// Český text odmítnutí (tykání, bez kontaktů — D5). Kód pro klienty je `change_not_applicable`
// (+ reason = kód z RPC), stejně jako u ostatních úprav výpůjčky výbavy.
export const GEAR_ADD_TXT: Record<string, string> = {
  already_has_item: 'Tenhle druh výbavy už ve výpůjčce máš — přidat jde jen druh, který v ní ještě není. Platba doplatku zrušena, nic jsme nestrhli.',
  out_of_stock: 'Tahle velikost už v termínu tvojí výpůjčky není volná. Zvol prosím jinou velikost. Platba doplatku zrušena, nic jsme nestrhli.',
  bad_size: 'Tuhle velikost nemáme v nabídce. Zvol prosím jinou. Platba doplatku zrušena, nic jsme nestrhli.',
  bad_item: 'Tenhle kus výbavy teď přidat nejde. Platba doplatku zrušena, nic jsme nestrhli.',
  not_editable: 'Výpůjčku už nejde upravit — výbava je vyzvednutá, nebo výpůjčka skončila. Platba doplatku zrušena, nic jsme nestrhli.',
  not_found: 'Výpůjčku se nepodařilo najít. Obnov prosím stránku a zkus to znovu — nic jsme nestrhli.',
  unauthenticated: 'Přihlas se prosím znovu a přidání kusu zopakuj — nic jsme nestrhli.',
  disabled: 'Půjčování výbavy je teď pozastavené, kus proto přidat nejde. Platba doplatku zrušena, nic jsme nestrhli.',
  gear_add_free: 'Tenhle kus se přidává bez doplatku — potvrď ho prosím přímo v úpravě výpůjčky. Nic jsme nestrhli.',
}
