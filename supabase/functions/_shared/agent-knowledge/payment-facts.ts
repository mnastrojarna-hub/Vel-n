// ===== _shared/agent-knowledge/payment-facts.ts =====
// JEDINÉ místo, které říká: (a) kde jde platit QR kódem / bankovním převodem, (b) jaké má převod lhůty,
// (c) které kódy bere pole v aplikaci u výpůjčky samotné výbavy. Sjednocení plateb (majitel 17. 12. 2026: QR / převod
// i v aplikaci, jedna lhůta 3 h, všechna pole berou kódy i poukazy): server to hlásí RPC get_payment_capabilities
// (SQL 20261219a) → `loadBankTransfer`. Bez SQL (RPC chybí) platí výchozí hodnoty = dnešní chování (QR / převod jen
// na webu; rezervace 4 h, doplatek 60 min, e-shop / poukaz 7 dní). Nástroj get_payment_options i stav platby
// rezervace čtou výhradně odtud; statické texty agentů čísla lhůt neříkají (jen „z nástroje“).

import type { AgentChannel } from './channel.ts'

type Row = Record<string, unknown>

/** Výchozí lhůty převodu = dnešní konstanty serveru (rezervace 4 h, doplatek úpravy 60 min, e-shop / poukaz 7 dní). */
export const BANK_DEADLINES = { bookingHours: 4, changeMinutes: 60, shopDays: 7 } as const

export interface BankTransfer {
  available: boolean; bookingHours: number; changeMinutes: number; shopDays: number; fromServer: boolean
  /** lhůty v minutách (rezervace motorky / výbavy, doplatek úpravy, e-shop / poukaz / předplatné) a zda je jednotná */
  bookingMinutes: number; orderMinutes: number; unified: boolean
}

const pos = (v: unknown, d: number): number => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : d }

/** Převod pro kanál. `srv` = údaj serveru (dnes žádný není → dnešní chování: web ano, aplikace ne). Pracovní klíče
 *  pro budoucí server: `bank_transfer` (true / false / { enabled }), `booking_hours`, `change_minutes`, `shop_days`. */
export function bankTransferFor(ch: AgentChannel, srv?: Row | null): BankTransfer {
  const d = BANK_DEADLINES
  let available = ch.kind === 'web', fromServer = false
  const raw = srv ? srv.bank_transfer : undefined
  const cfg: Row | null = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Row : null
  if (raw === true || raw === false) { available = raw; fromServer = true }
  else if (cfg && typeof cfg.enabled === 'boolean') { available = ch.kind === 'web' ? cfg.booking !== false : cfg.enabled; fromServer = true }
  const src = cfg || srv || {}
  // get_payment_capabilities: { hold: { unified, booking_minutes, change_minutes, order_minutes } }
  const hold = srv && srv.hold && typeof srv.hold === 'object' ? srv.hold as Row : null
  const bookingMinutes = hold ? pos(hold.booking_minutes, d.bookingHours * 60) : pos(src.booking_hours, d.bookingHours) * 60
  const changeMinutes = hold ? pos(hold.change_minutes, d.changeMinutes) : pos(src.change_minutes, d.changeMinutes)
  const orderMinutes = hold ? pos(hold.order_minutes, d.shopDays * 1440) : pos(src.shop_days, d.shopDays) * 1440
  return { available, fromServer: fromServer || !!hold, bookingHours: bookingMinutes / 60, changeMinutes, shopDays: orderMinutes / 1440,
    bookingMinutes, orderMinutes, unified: hold?.unified === true }
}

/** Převod a lhůty ze serveru (RPC get_payment_capabilities); bez RPC / při chybě dnešní chování. Nikdy nevyhodí. */
// deno-lint-ignore no-explicit-any
export async function loadBankTransfer(sb: any, ch: AgentChannel): Promise<BankTransfer> {
  try {
    const src = ch.kind === 'web' ? 'web' : ch.platform === 'ios' ? 'app_ios' : 'app'
    const { data, error } = await sb.rpc('get_payment_capabilities', { p_source: src })
    if (!error && data && typeof data === 'object' && data.hold) return bankTransferFor(ch, data as Row)
  } catch { /* RPC ještě není */ }
  return bankTransferFor(ch)
}

/** „3 hodiny“ / „60 minut“ / „7 dní“ — pro údaje nástrojů. */
export function spanCs(min: number): string {
  if (min >= 2880 && min % 1440 === 0) return `${min / 1440} dní`
  if (min % 60 === 0 && min >= 60) { const h = min / 60; return `${h} ${h === 1 ? 'hodina' : h < 5 ? 'hodiny' : 'hodin'}` }
  return `${min} minut`
}

/** Lhůty do výsledku get_payment_options (staré klíče zůstávají kvůli testům a záznamům konverzací). */
export function deadlinesOf(b: BankTransfer): Row {
  return { booking_hours: b.bookingHours, booking_change_minutes: b.changeMinutes, shop_order_days: b.shopDays,
    unified: b.unified, booking: spanCs(b.bookingMinutes), booking_change: spanCs(b.changeMinutes), shop_voucher_subscription: spanCs(b.orderMinutes) }
}

/** Pokyn do pravidel: dostupnost převodu ani lhůtu agent neříká z hlavy. */
export const BANK_TOOL_RULE_CS = 'Kde jde platit QR kódem / bankovním převodem a s jakou lhůtou, říká `get_payment_options` (`bank_transfer_qr.available`, `deadlines`); lhůtu KONKRÉTNÍ platby ber z nástroje nad rezervací (`expires_at` / `due_hours`). Dostupnost ani lhůtu neříkej z hlavy.'

/** Věta pro blok kanálu a témata: nabízí tento kanál převod? */
export function bankHereCs(ch: AgentChannel, b: BankTransfer = bankTransferFor(ch)): string {
  if (b.available) return 'QR kód / bankovní převod tento kanál NABÍZÍ — potvrzení samo po připsání platby se správným variabilním symbolem; lhůty z get_payment_options.'
  return `QR kód / bankovní převod tento kanál teď NENABÍZÍ (rozhoduje get_payment_options → bank_transfer_qr.available) — kdo chce platit převodem, zaplatí tutéž rezervaci ${ch.kind === 'app' ? 'na webu (Upravit rezervaci / odkaz „Dokončit rezervaci“ v e-mailu, krok platby)' : 'kartou'}.`
}

/** Čím jde platit místo vypnuté kryptoměny (do vět „teď to nejde, ale jde …“). */
export const payInsteadCs = (ch: AgentChannel, b: BankTransfer = bankTransferFor(ch)): string =>
  b.available ? 'kartou nebo QR kódem / převodem' : 'kartou (na webu i QR kódem / převodem)'

/** Pole pro kód u výpůjčky samotné výbavy V APLIKACI: dnes bere jen dárkový poukaz (gear_order_controller);
 *  web bere poukaz i slevový kód. Až appka pole sjednotí, změní se jen tahle konstanta. */
export const APP_GEAR_PROMO_CODES = false

export function gearCodesCs(): string {
  return APP_GEAR_PROMO_CODES
    ? 'Dárkový poukaz i slevový kód jdou uplatnit na webu i v aplikaci.'
    : 'Dárkový poukaz jde uplatnit na webu i v aplikaci; slevový kód dnes bere jen objednávka na webu (pole v aplikaci ho zatím nepřijímá — kdo ho chce uplatnit, objedná na webu; neslibuj, odkdy to v aplikaci půjde).'
}
