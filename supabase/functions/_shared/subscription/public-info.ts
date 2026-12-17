// ===== _shared/subscription/public-info.ts =====
// Předplatné pro AI asistenta, veřejné API a MCP (P11a 2.9, P13 D):
//  • výpůjčku Z PŘEDPLATNÉHO tyto kanály nezakládají (nemohou ověřit totožnost) — odkazují na přihlášení na webu / v appce;
//  • běžná rezervace založená pro zákazníka s aktivním předplatným dostane hned sazbu přistavení podle tarifu
//    (`apply_subscriber_delivery`), aby cena v odpovědi i v platbě seděla;
//  • znalost tarifů do promptu / FAQ se bere z `get_subscription_offer` a jen když se předplatné prodává.
// Bez SQL předplatného (RPC chybí) vše vrací prázdno = dnešní chování.

// deno-lint-ignore no-explicit-any
type Sb = any
type Row = Record<string, unknown>

/** Po založení běžné rezervace: sazba přistavení předplatitele. `total` = nová cena, když se změnila. */
export async function subscriberDeliveryAfterCreate(sb: Sb, bookingId: unknown): Promise<{ applied: boolean; total: number | null }> {
  if (!bookingId) return { applied: false, total: null }
  try {
    const { data, error } = await sb.rpc('apply_subscriber_delivery', { p_booking_id: String(bookingId) })
    if (error || !data || data.applied !== true) return { applied: false, total: null }
    const t = Number(data.total)
    return { applied: true, total: Number.isFinite(t) ? t : null }
  } catch { return { applied: false, total: null } }
}

async function offer(sb: Sb, source: 'web' | 'app' | 'app_ios' = 'web'): Promise<Row | null> {
  try {
    const { data, error } = await sb.rpc('get_subscription_offer', { p_source: source })
    if (error || !data || data.sales_open !== true || !Array.isArray(data.plans) || !data.plans.length) return null
    return data as Row
  } catch { return null }
}

const kc = (n: unknown) => new Intl.NumberFormat('cs-CZ').format(Number(n) || 0).replace(/\s/g, ' ')

function planLines(o: Row, en: boolean): string {
  return (o.plans as Row[]).filter((p) => p.sold_out !== true).map((p) => en
    ? `- ${p.name}: ${kc(p.monthly_price)} CZK / month (or ${kc(p.annual_price)} CZK once a year), one rental up to ${p.max_rental_days} days, then a ${p.pause_days}-day pause; ${p.staffed_branches ? 'all branches' : 'self-service branches only'}; delivery ${kc(p.delivery_km_rate)} CZK/km.`
    : `- ${p.name}: ${kc(p.monthly_price)} Kč měsíčně (nebo ${kc(p.annual_price)} Kč jednou ročně), jedna výpůjčka až ${p.max_rental_days} dní, pak pauza ${p.pause_days} dní; ${p.staffed_branches ? 'všechny pobočky' : 'jen samoobslužné pobočky'}; přistavení ${kc(p.delivery_km_rate)} Kč/km.`).join('\n')
}

/** Blok do systémového promptu AI asistenta (česky jako zbytek promptu). '' = předplatné se v kanálu neprodává
 *  (agent pak podle pravidla 46 předplatné nenabízí a ceny neuvádí). Čísla jsou živě z get_subscription_offer. */
export async function subscriptionPromptBlock(sb: Sb, source: 'web' | 'app' | 'app_ios' = 'web'): Promise<string> {
  const o = await offer(sb, source)
  if (!o) return ''
  const maxFuture = (o.plans as Row[]).map((p) => Number(p.max_future_bookings)).filter((n) => Number.isFinite(n) && n > 0)
  return `PŘEDPLATNÉ MotoGo24 — PRODEJ V TOMTO KANÁLU BĚŽÍ (živá nabídka; závazek ${o.period_months ?? 12} měsíců, platí se celé období — i v zimě):\n${planLines(o, false)}\n`
    + `Roční platba je o ${o.annual_discount_pct ?? ''} % levnější než 12 měsíčních splátek. V ceně je nájem motorky a půjčení výbavy; navíc se platí jen dny nad rámec tarifu (běžná cena) a přistavení / odvoz. Vozík má předplatitel za stejných podmínek jako u běžné rezervace.\n`
    + (maxFuture.length ? `Maximální počet nadcházejících rezervací najednou: ${Math.min(...maxFuture) === Math.max(...maxFuture) ? maxFuture[0] : `${Math.min(...maxFuture)}–${Math.max(...maxFuture)} podle tarifu`} (počet rezervací z předplatného, které ještě nezačaly — NE jak daleko do budoucna lze rezervovat).\n` : '')
    + `Přistavení za sazbu tarifu je možné ${o.cz_only === false ? 'bez omezení na Česko' : 'jen na území České republiky (týká se MÍSTA přistavení a odvozu, ne bydliště ani národnosti zákazníka — koupit si ho může i cizinec)'}.\n`
    + 'PRAVIDLA PRO TEBE: Předplatné NEPRODÁVÁŠ a výpůjčku Z PŘEDPLATNÉHO NEZAKLÁDÁŠ — nemůžeš ověřit totožnost zákazníka. Zájemce pošli na stránku Předplatné (koupě po přihlášení), '
    + 'předplatitele na Moje předplatné nebo do aplikace MotoGo24, kde si výpůjčku z předplatného vytvoří sám (odkazy v sekci ODKAZY NA WEB). Běžnou placenou rezervaci předplatiteli založit můžeš — přistavení se mu '
    + 'spočítá zvýhodněnou sazbou tarifu automaticky. Ceny a limity uváděj VÝHRADNĚ z tohoto bloku / get_subscription_info, pravidla (čerpání, platby, obnovení, odstoupení, storno) z get_knowledge("subscription").'
}

/** Položka FAQ pro MCP / veřejné API (anglicky; null = předplatné se neprodává). */
export async function subscriptionFaq(sb: Sb): Promise<{ q: string; a: string } | null> {
  const o = await offer(sb)
  if (!o) return null
  return { q: 'Does MotoGo24 offer a subscription?',
    a: `Yes — MotoGo24 Subscription (${o.period_months ?? 12}-month commitment):\n${planLines(o, true)}\nMotorcycle rent and gear hire are included; only days beyond the plan and delivery are charged separately (a trailer is available on the same terms as with a regular booking). `
      + 'The subscription can only be bought and used by a signed-in customer on the website (/predplatne, /moje-predplatne) or in the MotoGo24 app — it cannot be purchased or used through this API. '
      + 'A regular paid booking created here for a customer with an active subscription automatically gets the subscriber delivery rate.' }
}
