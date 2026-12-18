// ===== ai-moto-agent/live-context.ts =====
// Doplňky kontextu přihlášeného zákazníka (2026-12-17): vlastní předplatné a způsob úhrady jeho rezervací
// (z předplatného / čeká převod / čeká krypto). Jen čtení service rolí pro user_id z ověřeného JWT.
// Chybějící tabulka nebo sloupec (SQL ještě nenasazené) = prázdný řetězec → kontext jako dosud.

// deno-lint-ignore no-explicit-any
type Sb = any
type Row = Record<string, unknown>

const SUB_STATUS_CS: Record<string, string> = {
  pending: 'čeká na první platbu', active: 'aktivní', suspended: 'pozastavené (neuhrazená platba)', defaulted: 'zesplatněné (dluh)',
}

/** Jedna věta do bloku KANÁL: má zákazník předplatné? ('' = nemá / nelze zjistit). */
export async function ownSubscriptionNote(sb: Sb, userId: string): Promise<string> {
  try {
    const { data, error } = await sb.from('subscriptions').select('plan_name, status, billing')
      .eq('user_id', userId).in('status', ['pending', 'active', 'suspended', 'defaulted']).limit(1)
    const s = !error && (data || [])[0] as Row | undefined
    if (!s) return ''
    return `ZÁKAZNÍK PŘEDPLATNÉ MÁ (tarif ${s.plan_name ?? '?'}, stav: ${SUB_STATUS_CS[String(s.status)] ?? s.status}, úhrada ${s.billing === 'annual' ? 'roční' : 'měsíční'}) → má nárok na PLNOU podporu k předplatnému bez ohledu na to, zda se právě prodává. Podrobnosti (zaplaceno do, další platba, dluh, čerpání) VŽDY z get_my_subscription.`
  } catch { return '' }
}

const short = (id: unknown) => '#' + String(id).slice(-8).toUpperCase()

/** Odstavec ke kontextu rezervace: co je hrazeno předplatným a kde se čeká na platbu převodem / kryptoměnou. */
export async function bookingPayNote(sb: Sb, userId: string): Promise<string> {
  let rows: Row[] | null = null
  for (const cols of ['id, status, payment_status, pay_channel, subscription_id', 'id, status, payment_status, pay_channel']) {
    try {
      const { data, error } = await sb.from('bookings').select(cols).eq('user_id', userId)
        .in('status', ['pending', 'reserved', 'active']).order('start_date', { ascending: false }).limit(10)
      if (!error) { rows = (data || []) as Row[]; break }
    } catch { /* další pokus bez sloupce předplatného */ }
  }
  if (!rows || !rows.length) return ''
  const lines: string[] = []
  for (const b of rows) {
    const parts: string[] = []
    if (b.subscription_id != null) parts.push('výpůjčka Z PŘEDPLATNÉHO (nájem hrazen předplatným; platí pro ni pravidla předplatného)')
    const unpaid = !['paid', 'partial_refund', 'refunded', 'refund_pending'].includes(String(b.payment_status))
    if (unpaid && String(b.pay_channel) === 'qr') parts.push('ČEKÁ NA PLATBU PŘEVODEM (zvoleno na webu) — stav a lhůtu ověř přes get_booking_payment_state')
    else if (unpaid && String(b.pay_channel) === 'crypto') parts.push('ČEKÁ NA PLATBU KRYPTOMĚNOU — stav ověř přes get_booking_payment_state')
    else if (unpaid && b.status === 'pending') parts.push('NEZAPLACENÁ — termín drží jen omezenou dobu; dokončit platbu v detailu rezervace')
    if (String(b.payment_status) === 'refund_pending') parts.push('vratka je zadaná a čeká na zpracování')
    if (parts.length) lines.push(`- ${short(b.id)}: ${parts.join('; ')}`)
  }
  return lines.length ? `\n\n## ÚHRADA REZERVACÍ ZÁKAZNÍKA (živě):\n${lines.join('\n')}` : ''
}
