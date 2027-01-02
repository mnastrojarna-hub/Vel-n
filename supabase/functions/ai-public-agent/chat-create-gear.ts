// ===== ai-public-agent/chat-create-gear.ts =====
// Založení výpůjčky JEN VÝBAVY přímo v chatu (`create_gear_rental_request`). Běží JEN se zapnutým vypínačem
// `ai_chat_booking_gear` (Velín → CMS → Feature flags; chybí / vypnuto = chat nic nezakládá a posílá předvyplněný
// formulář). Stejná cesta jako stránka /pujceni-obleceni: RPC `create_web_gear_booking` — cenu, komplet, slevy,
// sklad i otevření pobočky počítá a hlídá server. Platba VŽDY na webu (tlačítko „Pokračovat k platbě“).
// deno-lint-ignore-file no-explicit-any
import { hasTieredLines, publicLine } from '../_shared/gear-price.ts'
import { normLang, siteUrl } from '../_shared/agent-knowledge/site-url.ts'

type Sb = any
type Row = Record<string, unknown>

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DATE = /^\d{4}-\d{2}-\d{2}$/
const yes = (v: unknown) => v === true || v === 'true'
const txt = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max)

const FORM = 'Nabídni dokončení přes formulář výpůjčky výbavy (redirect_to_booking, kind "gear" — bude předvyplněný).'
const NOT_CREATED = 'Výpůjčka NEBYLA vytvořena — netvrď opak a neposílej platební odkaz.'

/** Odmítnutí z `create_web_gear_booking` (vrací ho v datech) → srozumitelný pokyn pro model. */
export function gearRefusal(d: Row | null): { error: string; code: string } | null {
  if (d && d.success === true && d.booking_id) return null
  const code = String(d?.error || 'failed')
  const hints: Record<string, string> = {
    disabled: 'Výpůjčka samotné výbavy je teď vypnutá — řekni to zákazníkovi, nic neslibuj.',
    bad_branch: 'Pobočka neexistuje nebo není aktivní — vyber pobočku z get_gear_rental_offer.',
    branch_unavailable: 'Na této (samoobslužné) pobočce se výbava bez motorky zatím nepůjčuje — nabídni pobočku z get_gear_rental_offer.',
    bad_dates: 'Termín není platný (v minulosti, konec před začátkem nebo moc daleko dopředu) — domluv jiný termín podle get_gear_rental_offer.',
    too_long: `Výpůjčka je delší, než je povoleno (nejvýš ${d?.max_days ?? '?'} dní) — nabídni kratší termín.`,
    branch_closed: 'Pobočka má v tomto termínu zavřeno — nabídni jiný termín (get_branch_calendar).',
    no_items: 'Chybí kusy výbavy — doptej se, co si zákazník chce půjčit a v jaké velikosti.',
    too_many_items: d?.key
      ? `Doplňku „${d.key}“ jde vzít nejvýš ${d.max ?? '?'} ks — nabídni menší počet.`
      : 'V jedné výpůjčce může být nejvýš 12 kusů — domluv menší počet nebo druhou výpůjčku.',
    bad_item: `Kus „${d?.key ?? '?'}“ v ceníku není — klíče ber z get_gear_rental_offer (items[].key, doplňky extras[].key).`,
    bad_size: `Velikost kusu „${d?.key ?? '?'}“ chybí nebo ji nevedeme${d?.reason === 'self_service' ? ' na samoobslužné pobočce (jen sizes_self_service)' : ''} — doptej se na velikost ze seznamu z get_gear_rental_offer.`,
    out_of_stock: 'Některý kus v této velikosti a termínu není skladem — nabídni jinou velikost nebo termín (dostupnost z get_gear_rental_offer).',
    below_minimum: 'Částka k úhradě vychází pod 15 Kč (po odečtení poukazu) — takovou kartou zaplatit nejde; domluv výpůjčku bez poukazu nebo s dalším kusem.',
    bad_code: `Kód „${d?.code ?? ''}“ není platný${d?.in_use ? ' (poukaz už je použitý v jiné rozpracované rezervaci)' : ''} — zeptej se, jestli pokračovat bez něj, nebo ať kód zkontroluje.`,
    bad_voucher: 'Dárkový poukaz není platný nebo je už použitý — zeptej se, jestli pokračovat bez něj.',
    bad_customer: 'Chybí nebo je neplatné jméno, e-mail nebo telefon — doptej se a zavolej znovu.',
    consents_required: 'Chybí výslovný souhlas s obchodními podmínkami a se zpracováním osobních údajů — vyžádej si ho.',
    email_exists: `Na tento e-mail už účet existuje — výpůjčku dokončí po přihlášení. ${FORM}`,
    email_mismatch: `E-mail nesouhlasí s přihlášeným účtem. ${FORM}`,
    too_many: 'Na tento e-mail vzniklo za poslední hodinu příliš mnoho rozpracovaných výpůjček — ať zákazník dokončí některou z nich (odkaz má v e-mailu) nebo to zkusí později.',
  }
  return { code, error: `${NOT_CREATED} ${hints[code] || `Důvod: ${code}. ${FORM}`}` }
}

export async function createGearRental(sb: Sb, args: Row, lang: string): Promise<unknown> {
  const a = args
  if (!yes(a.consent_vop) || !yes(a.consent_gdpr)) {
    return { error: 'Chybí povinný souhlas. Nejdřív si od zákazníka vyžádej VÝSLOVNÝ souhlas s obchodními podmínkami a se zpracováním osobních údajů (GDPR), pak zavolej znovu s consent_vop=true a consent_gdpr=true.' }
  }
  const branch = txt(a.branch_id, 40), start = txt(a.start_date, 10), end = txt(a.end_date, 10)
  if (!UUID.test(branch)) return { error: 'Chybí pobočka (branch_id z get_gear_rental_offer → branches[].id). Výpůjčku jsem NEVYTVOŘIL.' }
  if (!DATE.test(start) || !DATE.test(end) || end < start) return { error: 'Neplatný termín (start_date / end_date ve tvaru YYYY-MM-DD, konec ne dřív než začátek). Výpůjčku jsem NEVYTVOŘIL.' }
  const items = (Array.isArray(a.items) ? (a.items as Row[]) : [])
    .filter((i) => i && typeof i.key === 'string').slice(0, 12)
    .map((i) => ({ key: txt(i.key, 40), size: i.size == null || i.size === '' ? null : txt(i.size, 8),
      ...(Number(i.qty) > 1 ? { qty: Math.trunc(Number(i.qty)) } : {}) }))
  if (!items.length) return { error: 'Chybí kusy výbavy (items [{key, size}]). Doptej se, co si chce půjčit a v jaké velikosti.' }
  const password = String(a.password ?? '')
  if (password.length < 8) return { error: 'Chybí heslo (nejméně 8 znaků) pro správu výpůjčky a přihlášení do aplikace. Doptej se a zavolej znovu.' }
  const bookLang = normLang(a.customer_language, normLang(lang))
  const codes = String(a.promo_code ?? '').split(/[,;\s]+/).map((c) => c.trim()).filter(Boolean).slice(0, 5)

  const { data, error } = await sb.rpc('create_web_gear_booking', {
    p_branch_id: branch, p_start: start, p_end: end, p_items: items,
    p_customer: { name: txt(a.name, 200), email: txt(a.email, 200).toLowerCase(), phone: txt(a.phone, 30),
      street: txt(a.street, 200), city: txt(a.city, 100), zip: txt(a.zip, 20), country: txt(a.country, 60) || 'CZ' },
    p_pickup_time: txt(a.pickup_time, 5) || null, p_return_time: txt(a.return_time, 5) || null,
    p_lang: bookLang, p_note: txt(a.note, 500) || 'Výpůjčka výbavy z AI asistenta',
    p_voucher_code: null, p_existing_booking_id: null, p_password: password,
    p_consents: { vop: true, gdpr: true, marketing: yes(a.marketing_consent) },
    ...(codes.length ? { p_codes: codes } : {}),
  })
  if (error) return { error: `${NOT_CREATED} Systém výpůjčku nepřijal (${String(error.message || '').slice(0, 160)}). ${FORM}` }
  const d = (data || {}) as Row
  const refused = gearRefusal(d)
  if (refused) return refused
  const id = String(d.booking_id)
  try { await sb.from('bookings').update({ created_via_ai: true }).eq('id', id) } catch { /* jen označení pro Velín */ }

  const tiered = hasTieredLines(d.lines) // nový ceník: průměr za den se neříká
  const total = Number(d.total ?? d.amount ?? 0)
  const qr = String(a.payment_method || 'card').toLowerCase() === 'qr'
  const existing = d.is_new_user !== true
  return {
    success: true, booking_id: id, booking_number: d.booking_number, kind: 'gear',
    days: d.days, ...(tiered ? {} : { per_day_kc: d.per_day }), subtotal_kc: d.subtotal, discount_kc: d.discount, amount_kc: total, lines: Array.isArray(d.lines) ? d.lines.map(publicLine) : d.lines,
    is_new_user: !existing, password_set: !existing,
    password_notice: existing ? 'Na tento e-mail už účet existoval — heslo se NEZMĚNILO, platí jeho dosavadní (případně „Zapomenuté heslo“). Netvrď, že je nové heslo nastavené.' : null,
    payment_method: qr ? 'qr' : 'card',
    payment_url: siteUrl(bookLang, `/pujceni-obleceni?resume=${id}${qr ? '&flow=qr' : ''}`),
    message: `Výpůjčka výbavy je založená a čeká na zaplacení. NEPIŠ URL do textu — systém k tvé odpovědi sám doplní tlačítko „Pokračovat k platbě“. Tvoje odpověď: krátké shrnutí (kusy a velikosti, termín, pobočka, celková cena z amount_kc) a věta, že po kliknutí na tlačítko se otevře stránka výpůjčky s ${qr ? 'platebními údaji pro převod a QR kódem (stejné údaje přijdou e-mailem; platbu se správným variabilním symbolem systém potvrdí sám)' : 'platbou kartou'}. Platí se jen předem online — na místě se neplatí nic. Po zaplacení zákazník ve stejné výpůjčce nahraje doklad totožnosti (občanský průkaz nebo pas; řidičský průkaz se u výbavy nevyžaduje) — bez něj nepřijde kód šatny. Další kroky (e-maily, kód šatny, vyzvednutí a vrácení) ber z get_knowledge (téma gear_rental), nic nedomýšlej.`,
  }
}
