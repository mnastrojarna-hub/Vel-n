// ===== process-refund/manual-cap.ts — strop ZÁKAZNICKÉ vratky u rezervace placené převodem / QR =====
// Vyčleněno z index.ts (2026-12-17) kvůli zkouškám; výpočet beze změny + oprava za ostatní části řetězu výměny
// motorky (chain.ts): `chainAdjCzk` = jejich peníze − co si drží; mimo řetěz 0 = čísla přesně jako dosud.
// deno-lint-ignore no-explicit-any
type Any = any

/** Převod / QR: příchozí platby rezervace (fio_transactions dle booking_id nebo VS)
 *  − ruční dobropisy − total_price (+ oprava za řetěz výměny motorky); Kč. Chyba = 0 (fail closed → vyřídí obsluha). */
export async function customerManualCapCzk(supabase: Any, bookingId: string, totalPrice: number, chainAdjCzk = 0): Promise<number> {
  try {
    const { data: bk } = await supabase.from('bookings')
      .select('payment_vs, mod_surcharge_vs').eq('id', bookingId).maybeSingle()
    const rows = new Map<string, number>()
    const { data: byId, error: e1 } = await supabase.from('fio_transactions')
      .select('fio_id, amount').eq('booking_id', bookingId).gt('amount', 0)
    if (e1) return 0
    for (const r of byId || []) rows.set(String(r.fio_id), Number(r.amount) || 0)
    const vses = [bk?.payment_vs, bk?.mod_surcharge_vs].filter(Boolean).map(String)
    if (vses.length) {
      const { data: byVs } = await supabase.from('fio_transactions')
        .select('fio_id, amount').in('vs', vses).gt('amount', 0)
      for (const r of byVs || []) rows.set(String(r.fio_id), Number(r.amount) || 0)
    }
    const paid = [...rows.values()].reduce((s, v) => s + v, 0)
    const { data: cns, error: e2 } = await supabase.from('invoices').select('total')
      .eq('booking_id', bookingId).eq('type', 'credit_note').neq('status', 'cancelled')
      .is('stripe_refund_id', null)
    if (e2) return 0
    const refunded = (cns || []).reduce((s: number, c: Any) => s + Math.abs(Number(c.total) || 0), 0)
    return Math.max(0, Math.round((paid - refunded - (Number(totalPrice) || 0) + (Number(chainAdjCzk) || 0)) * 100) / 100)
  } catch { return 0 }
}
