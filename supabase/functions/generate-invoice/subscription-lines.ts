// ===== generate-invoice/subscription-lines.ts =====
// Výpůjčka z předplatného (bookings.subscription_id) na dokladu (ZF / DP / faktura / doklad k doplatku úpravy):
// každý řádek říká, PROČ je zdarma nebo proč se platí (zadání majitele 2026-12-17 — „zdarma v rámci vašeho
// předplatného“). Dřív doklad rozepsal dny podle ceníku motorky a srovnal je záporným řádkem „Korekce ceny pronájmu“.
//   nájem v tarifu    „Pronájem … — zdarma v rámci vašeho předplatného (tarif X)“            N dní × 0 Kč
//   odpuštěné dny     „Dny navíc nad limit tarifu X — odpuštěno obsluhou“                    N dní × 0 Kč
//   dny navíc         „Dny navíc nad limit tarifu X — cena dle ceníku motorky“               N dní × cena
//   přistavení        „Přistavení / odvoz motorky — zvýhodněná sazba tarifu X“
//   výbava za 0 Kč    „… — zdarma v rámci vašeho předplatného (tarif X)“
// Rezervace bez předplatného / DB bez tabulek předplatného → null / beze změny (dnešní řádky). Už vystavené doklady
// se nepřepisují (řádky se skládají jen při vystavení nového dokladu).
// deno-lint-ignore no-explicit-any
type Any = any
export interface InvoiceItem { description: string; qty: number; unit_price: number }
export type SubPlan = { name: string }

export const SUB_FREE = (plan: string) => `zdarma v rámci vašeho předplatného${plan ? ` (tarif ${plan})` : ''}`
const r2 = (n: number) => Math.round(n * 100) / 100
const dny = (n: number) => `${n} ${n === 1 ? 'den' : n >= 2 && n <= 4 ? 'dny' : 'dní'}`
const tarif = (plan: string) => (plan ? `tarifu ${plan}` : 'tarifu')

/** Tarif předplatného, ze kterého rezervace je; null = není z předplatného (nebo ho nejde přečíst → dnešní řádky). */
export async function subPlanOf(sb: Any, booking: Any): Promise<SubPlan | null> {
  if (!booking?.subscription_id) return null
  try {
    const { data, error } = await sb.from('subscriptions').select('plan_name, plan_code').eq('id', booking.subscription_id).maybeSingle()
    if (error || !data) return null
    return { name: String(data.plan_name || data.plan_code || '').trim() }
  } catch { return null }
}

/** Dny výpůjčky včetně prvního i posledního (jako smlouva — generate-document/subscription-note.ts). */
export function subRentalDays(b: Any): number {
  const a = Date.parse(String(b?.start_date || '').slice(0, 10)), z = Date.parse(String(b?.end_date || '').slice(0, 10))
  return Number.isFinite(a) && Number.isFinite(z) && z >= a ? Math.round((z - a) / 86400000) + 1 : 1
}

/** Řádky nájmu výpůjčky z předplatného. `baseRental` = část ceny rezervace připadající na nájem (= placené dny navíc). */
export function subRentalItems(booking: Any, plan: SubPlan, o: { motoLabel: string; startDate: string; endDate: string; baseRental: number }): InvoiceItem[] {
  const all = Math.max(0, Number(booking?.subscription_extra_days) || 0)
  const waived = Math.min(all, Math.max(0, Number(booking?.subscription_extra_waived) || 0))
  const extra = all - waived
  const days = subRentalDays(booking)
  const covered = Math.max(0, days - all)
  const base = r2(Number(o.baseRental) || 0)
  const items: InvoiceItem[] = [{
    description: `Pronájem ${o.motoLabel} — ${o.startDate} – ${o.endDate} — ${SUB_FREE(plan.name)}`, qty: covered || days, unit_price: 0 }]
  if (waived > 0) items.push({ description: `Dny navíc nad limit ${tarif(plan.name)} — odpuštěno obsluhou (${dny(waived)})`, qty: waived, unit_price: 0 })
  if (Math.abs(base) >= 0.01) {
    if (extra > 0 && base > 0) {
      const unit = r2(base / extra)
      items.push({ description: `Dny navíc nad limit ${tarif(plan.name)} (${dny(extra)}) — cena dle ceníku motorky`, qty: extra, unit_price: unit })
      const rest = r2(base - unit * extra)
      if (Math.abs(rest) >= 0.01) items.push({ description: 'Zaokrouhlení ceny dnů navíc', qty: 1, unit_price: rest })
    } else {
      // cena nájmu bez evidovaných dnů navíc (ruční úprava ceny obsluhou) — pojmenovat, neschovávat do „korekce“
      items.push({ description: `Úprava ceny výpůjčky z předplatného (${tarif(plan.name)})`, qty: 1, unit_price: base })
    }
  }
  return items
}

/** Popisek přistavení: u předplatného se platí sazbou tarifu. */
export const subDeliveryLabel = (base: string, plan: SubPlan | null) => (plan ? `${base} — zvýhodněná sazba ${tarif(plan.name)}` : base)

/** Popisek položky za 0 Kč (výbava / služba v tarifu). */
export const subFreeExtraLabel = (label: string, unitPrice: number, plan: SubPlan | null) =>
  (plan && !(Math.abs(Number(unitPrice) || 0) >= 0.01) ? `${label} — ${SUB_FREE(plan.name)}` : label)

/** Řádek dokladu k doplatku úpravy výpůjčky z předplatného: proč se platí (nájem v tarifu zůstává zdarma). */
export function subEditItem(plan: SubPlan, o: { motoLabel: string; from: string; to: string; amount: number }): InvoiceItem {
  return { description: `Doplatek za úpravu výpůjčky z předplatného ${o.motoLabel} — ${o.from} – ${o.to}: dny navíc nad limit ${tarif(plan.name)} `
    + `a / nebo přistavení sazbou tarifu; nájem v rámci tarifu je ${SUB_FREE('')}`, qty: 1, unit_price: o.amount }
}

/** Rozpis ceny ze serveru (SQL `_sub_booking_breakdown`, 20261215b7a — jediný zdroj vět „zdarma v rámci vašeho
 *  předplatného (tarif X)“ i důvodů placených řádků) jako řádky dokladu. null = RPC není / rozpis nesedí na cenu
 *  rezervace (např. sleva) → volající složí řádky sám (subRentalItems). */
export async function subBreakdownItems(sb: Any, booking: Any): Promise<InvoiceItem[] | null> {
  if (!booking?.subscription_id) return null
  try {
    const { data, error } = await sb.rpc('_sub_booking_breakdown', { p_booking_id: booking.id })
    if (error || !data || !Array.isArray(data.lines)) return null
    return breakdownToItems(data.lines, Number(booking.total_price) || 0)
  } catch { return null }
}

export function breakdownToItems(lines: Any[], total: number): InvoiceItem[] | null {
  const items: InvoiceItem[] = []
  let sum = 0
  for (const l of lines) {
    const amount = r2(Number(l?.amount) || 0), text = String(l?.text_cs || '').trim()
    if (!text) return null
    sum = r2(sum + amount)
    if (l.code === 'gear' && amount === 0 && !(Number(l.items) > 0)) continue          // žádná výbava → řádek „zdarma“ by mátl
    const days = Math.round(Number(l?.days) || 0)
    if (l.code === 'extra_days' && days > 1 && amount > 0 && Number.isInteger(Math.round(amount * 100) / days)) {
      items.push({ description: text, qty: days, unit_price: r2(amount / days) })
    } else items.push({ description: text, qty: 1, unit_price: amount })
  }
  return items.length && Math.abs(sum - r2(total)) < 0.01 ? items : null
}
