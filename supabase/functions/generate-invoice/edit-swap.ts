// Doklad o platbě za doplatek VÝMĚNY motorky (source='edit').
// Od SQL 20261215b6 posílá e-mail „rezervace upravena“ u výměny rozdělením kladný `price_difference`
// (= `net` ze záznamu 'moto_swap_shorten'). Doklad o platbě smí vzniknout JEN za doplatek, který byl
// opravdu zaplacen — záznam výměny nese `payment_ref` jen tehdy, když ho zapsal server po platbě
// (webhook / process-payment). Výměna zapsaná bez platby (přímé volání RPC bez značky) doklad nedostane.
// deno-lint-ignore no-explicit-any
type Any = any
type Item = { description: string; qty: number; unit_price: number }

import { type SwapEdit } from '../_shared/swap-edit.ts'
export { type SwapEdit, swapEditOf } from '../_shared/swap-edit.ts'

/** Už vystavený doklad za tutéž výměnu (stejná částka, vznikl po zápisu výměny) — nikdy dvakrát. */
export async function swapEditDoc(sb: Any, bookingId: string, invoiceType: string, priceDiff: number, sw: SwapEdit): Promise<Any | null> {
  if (!sw.at) return null
  try {
    const { data } = await sb.from('invoices').select('id, number, pdf_path')
      .eq('booking_id', bookingId).eq('type', invoiceType).eq('source', 'edit')
      .neq('status', 'cancelled').eq('total', priceDiff)
      .gte('created_at', new Date(sw.at - 60_000).toISOString())
      .order('created_at', { ascending: false }).limit(1)
    return data?.length && data[0].pdf_path ? data[0] : null
  } catch { return null }
}

/** Název nové motorky (model + SPZ) — jen pro text řádku; nezjištěno = ''. */
export async function swapNewMotoLabel(sb: Any, sw: SwapEdit): Promise<string> {
  if (!sw.newMotoId) return ''
  try {
    const { data } = await sb.from('motorcycles').select('model, spz').eq('id', sw.newMotoId).maybeSingle()
    return data?.model ? `${data.model}${data.spz ? ' (' + data.spz + ')' : ''}` : ''
  } catch { return '' }
}

/** Řádek dokladu za doplatek výměny. `planName` = tarif předplatného (výpůjčka z předplatného), jinak ''. */
export function swapEditItem(sw: SwapEdit, o: { oldMoto: string; newMoto: string; amount: number; planName?: string }): { label: string; item: Item } {
  // Výměna celé rezervace (replace): rezervace už nese NOVOU motorku → starou neuvádíme.
  const rep = sw.type === 'moto_swap_replace'
  const to = rep ? '' : (o.newMoto ? ` za ${o.newMoto}` : '')
  if (rep) o = { ...o, oldMoto: o.newMoto ? `na ${o.newMoto}` : `na ${o.oldMoto}` }
  if (o.planName) {
    return { label: 'ÚPRAVA — doplatek za výměnu motorky (předplatné)', item: {
      description: `Doplatek za výměnu motorky ${o.oldMoto}${to} u výpůjčky z předplatného — dny navíc nad limit tarifu ${o.planName} `
        + `dle ceníku nové motorky; nájem v rámci tarifu je zdarma v rámci vašeho předplatného`, qty: 1, unit_price: o.amount } }
  }
  return { label: 'ÚPRAVA — doplatek za výměnu motorky', item: {
    description: `Doplatek za výměnu motorky ${o.oldMoto}${to} — rozdíl ceny pronájmu za zbývající dny`
      + (sw.type === 'moto_swap_shorten' ? ' (zbytek pronájmu vede navazující rezervace)' : ''), qty: 1, unit_price: o.amount } }
}
