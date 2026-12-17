// Doklad o platbě za doplatek VÝMĚNY motorky (source='edit').
// Od SQL 20261215b6 posílá e-mail „rezervace upravena“ u výměny rozdělením kladný `price_difference`
// (= `net` ze záznamu 'moto_swap_shorten'). Doklad o platbě smí vzniknout JEN za doplatek, který byl
// opravdu zaplacen — záznam výměny nese `payment_ref` jen tehdy, když ho zapsal server po platbě
// (webhook / process-payment). Výměna zapsaná bez platby (přímé volání RPC bez značky) doklad nedostane.
// deno-lint-ignore no-explicit-any
type Any = any
type Item = { description: string; qty: number; unit_price: number }

const SWAP_TYPES = new Set(['moto_swap_shorten', 'moto_swap_replace'])
const ms = (v: unknown) => { const t = v ? Date.parse(String(v)) : NaN; return Number.isFinite(t) ? t : 0 }

export type SwapEdit = { type: string; paid: boolean; ref: string | null; at: number; net: number; newMotoId: string | null; sub: boolean }

/** Poslední záznam historie = výměna motorky, ke které patří doplatek `priceDiff`? Jinak null (běžná úprava).
 *  Patří = `net` / `price_diff` záznamu odpovídá částce (samostatný doklad za dorovnání na minimální platbu
 *  kartou má jinou částku a jde dál běžnou cestou). */
export function swapEditOf(history: unknown, priceDiff: number): SwapEdit | null {
  const h = Array.isArray(history) ? history : []
  const last = h[h.length - 1] as Any
  if (!last || typeof last !== 'object' || !SWAP_TYPES.has(String(last.type || ''))) return null
  const at = ms(last.at)
  const net = Number(last.net || 0)
  const same = [net, Number(last.price_diff || 0)].some((v) => Number.isFinite(v) && v > 0 && Math.abs(Math.round(v) - Math.round(priceDiff)) <= 1)
  if (!same) return null
  const ref = String(last.payment_ref || '').trim() || null
  return { type: String(last.type), paid: !!ref, ref, at, net, newMotoId: last.new_moto_id ? String(last.new_moto_id) : null,
    sub: last.sub_swap === true || last.subscription === true }
}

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
