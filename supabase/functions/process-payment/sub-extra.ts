// ===== process-payment/sub-extra.ts =====
// MotoGo24 Předplatné u úprav rezervace (P-E, P11a 2.6, 3.3–3.5, 3.11).
//  • Rezervace z předplatného (bookings.subscription_id): termín / motorka se platí JEN jako dny navíc přes
//    payload `_sub_change` / `_sub_swap` — částku určí dry-run subscription_change_booking / subscription_swap_moto
//    pod JWT zákazníka. Běžné payloady termínu / motorky / výbavy se odmítnou (bez platby by zapsaly ceník).
//    Změna jen místa (přistavení) jde dál dnešní cestou; u app formátu musí rozdíl ceny = rozdíl dopravy.
//  • Bez SQL předplatného (sloupec / funkce chybí) → `none` = dnešní chování beze změny.
import { subChangeOf, subDue, subRpcArgs } from '../_shared/extension-apply-sub.ts'

// deno-lint-ignore no-explicit-any
type Sb = any
export type SubDry = { state: 'none' } | { state: 'ok'; due: number } | { state: 'err'; code: string }

const missing = (e: { code?: string; message?: string } | null | undefined) =>
  !!e && /PGRST20[245]|42P01|42703|42883|could not find|does not exist/i.test(`${e.code || ''} ${e.message || ''}`)

/** subscription_id rezervace (null = běžná rezervace nebo SQL předplatného chybí). */
export async function bookingSubscriptionId(sb: Sb, bookingId: string): Promise<string | null> {
  try {
    const { data, error } = await sb.from('bookings').select('subscription_id').eq('id', bookingId).maybeSingle()
    if (error) return null
    return (data?.subscription_id as string | null) ?? null
  } catch { return null }
}

const DATE_MOTO_KEYS = ['p_new_start', 'p_new_end', 'p_new_moto_id', 'start_date', 'end_date', 'moto_id', '_swap', '_gear', '_gear_add']

/** Kontrola úpravy rezervace předplatného před platbou. `none` = pokračuje dnešní cesta (není předplatné / jen místo). */
export async function subExtraDry(sb: Sb, userClient: Sb, bookingId: string, c: Record<string, unknown>,
  cur: { total_price?: number | null; delivery_fee?: number | null } | null): Promise<SubDry> {
  const hasSubKey = '_sub_change' in c || '_sub_swap' in c
  const sid = await bookingSubscriptionId(sb, bookingId)
  if (!sid) return hasSubKey ? { state: 'err', code: 'not_subscription' } : { state: 'none' }
  const sc = subChangeOf(c)
  if (!sc) {
    if (hasSubKey) return { state: 'err', code: 'invalid_input' }
    if (DATE_MOTO_KEYS.some((k) => k in c)) return { state: 'err', code: 'sub_use_subscription_change' }
    // app formát (DB sloupce): u předplatného smí doplatek tvořit jen doprava (P11a 3.3)
    if (c.total_price != null && cur) {
      const dT = Number(c.total_price) - Number(cur.total_price || 0)
      const dF = Number(c.delivery_fee ?? cur.delivery_fee ?? 0) - Number(cur.delivery_fee || 0)
      if (!Number.isFinite(dT) || Math.abs(dT - dF) > 0.5) return { state: 'err', code: 'sub_change_not_allowed' }
    }
    return { state: 'none' }
  }
  const { fn, args } = subRpcArgs(bookingId, sc, true)
  try {
    const { data, error } = await userClient.rpc(fn, args)
    if (error) return { state: 'err', code: missing(error) ? 'validation_unavailable' : 'validation_unavailable' }
    if (data?.success !== true) return { state: 'err', code: String(data?.error || 'validation_unavailable') }
    const due = subDue(data)
    if (due == null) return { state: 'err', code: 'validation_unavailable' }
    // bez doplatku zákazník změnu zapíše sám přímo RPC (subscription_change_booking / _swap_moto, p_dry_run=false)
    if (due <= 0) return { state: 'err', code: 'sub_no_payment_needed' }
    return { state: 'ok', due }
  } catch { return { state: 'err', code: 'validation_unavailable' } }
}

/** Texty odmítnutí (cs) pro klienta — ostatní kódy SQL jdou s obecnou větou refusals.ts. */
export const SUB_DRY_TXT: Record<string, string> = {
  sub_use_subscription_change: 'Rezervace je z předplatného — termín nebo motorku změň v úpravě rezervace předplatného (dny navíc se doplácí zvlášť).',
  sub_change_not_allowed: 'U rezervace z předplatného se doplácí jen přistavení / odvoz — tuto změnu nejde zaplatit.',
  sub_no_payment_needed: 'Tato změna rezervace z předplatného se nedoplácí — ulož ji bez platby.',
  not_subscription: 'Rezervace není z předplatného.',
  sub_moto_unavailable: 'Motorka je v tomto termínu obsazená.',
  sub_too_long: 'Rezervace přesahuje limit předplatného.',
}

/** P11a 2.6: po zaplacení rezervace předplatitele idempotentně přepočítat přistavení sazbou tarifu. Nikdy nevyhodí. */
export async function applySubscriberDelivery(sb: Sb, bookingId: string | null | undefined): Promise<void> {
  if (!bookingId) return
  try {
    const { error } = await sb.rpc('apply_subscriber_delivery', { p_booking_id: bookingId })
    if (error && !missing(error)) {
      await sb.from('debug_log').insert({ source: 'process-payment', action: 'apply_subscriber_delivery', status: 'error',
        error_message: error.message, request_data: { booking_id: bookingId } })
    }
  } catch { /* ignore */ }
}
