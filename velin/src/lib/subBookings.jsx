// Výpůjčky z předplatného v Analýze (P13 D). Rezervace čerpaná z předplatného má cenu 0 Kč (nebo jen přistavení /
// dny nad tarif) — do obsazenosti, počtů a nájezdu patří, ale do PRŮMĚRŮ ceny (Kč/den, obrat na zákazníka) ne:
// příjem za ni nese předplatné. Sloupce bookings.subscription_id / subscription_list_price existují až s SQL
// předplatného, proto se do dotazu přidávají jen když je nasazené (subscriptionProbe); bez něj vše jako dřív.
import { probeSubscriptions } from '../pages/subscriptions/subscriptionProbe'

const SUB_COLS = ', subscription_id, subscription_list_price'

/** Přípona seznamu sloupců pro dotaz na bookings ('' bez SQL předplatného). */
export async function subBookingCols() {
  try { return (await probeSubscriptions()).available ? SUB_COLS : '' } catch { return '' }
}
/** Dotaz se sloupci předplatného; kdyby s nimi selhal, zopakuje se bez nich (dnešní chování). */
export async function withSubCols(run) {
  const extra = await subBookingCols()
  const r = await run(extra)
  return extra && r && r.error ? run('') : r
}

export const isSubBooking = (b) => !!b && b.subscription_id != null
export const notSubBooking = (b) => !isSubBooking(b)

const dayCount = (b) => {
  const a = Date.parse(b.start_date), z = Date.parse(b.end_date)
  return Number.isFinite(a) && Number.isFinite(z) ? Math.max(1, Math.round((z - a) / 86400000) + 1) : 0
}
/** { count, days, listValue, paid } výpůjček z předplatného v seznamu (už vyfiltrovaném na období / stav). */
export function subBookingSummary(list, daysOf = dayCount) {
  const subs = (list || []).filter(isSubBooking)
  return {
    count: subs.length,
    days: subs.reduce((s, b) => s + (Number(daysOf(b)) || 0), 0),
    listValue: subs.reduce((s, b) => s + (Number(b.subscription_list_price) || 0), 0),
    paid: subs.reduce((s, b) => s + (Number(b.total_price) || 0), 0),
  }
}

const kc = (n) => `${Math.round(Number(n) || 0).toLocaleString('cs-CZ')} Kč`

/** Řádek „zvlášť“: kolik výpůjček z předplatného období obsahuje a jak se s nimi v číslech zachází. */
export function SubBookingsNote({ summary, children = null, className = 'mb-4' }) {
  if (!summary || !summary.count) return null
  return (
    <div className={className} data-sub-bookings={summary.count}
      style={{ background: '#f5f3ff', border: '1px solid #ddd6fe', borderRadius: 14, padding: '10px 14px', fontSize: 13, color: '#3b2a6b' }}>
      <strong>Výpůjčky z předplatného (zvlášť):</strong> {summary.count}× · {summary.days} dní
      {summary.listValue > 0 ? ` · ceníková hodnota ${kc(summary.listValue)}` : ''}
      {summary.paid > 0 ? ` · doplaceno ${kc(summary.paid)} (přistavení, dny nad tarif)` : ''}.{' '}
      {children || 'Zákazník je čerpá z předplatného za 0 Kč — příjem nese předplatné (stránka Předplatné), proto se do průměrů ceny nepočítají.'}
    </div>
  )
}
