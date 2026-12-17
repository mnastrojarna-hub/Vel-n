// ===== _shared/agent-knowledge/payment-facts.ts =====
// JEDINÉ místo, které říká: (a) kde jde platit QR kódem / bankovním převodem, (b) jaké má převod lhůty,
// (c) které kódy bere pole v aplikaci u výpůjčky samotné výbavy. Server tyhle údaje DNES nevrací
// (QR / převod jen na webu; lhůty jsou konstanty SQL 20261130c a bank_payment_requests; appka má u výbavy jen pole
// pro poukaz) → výchozí hodnoty = dnešní chování. Rozestavěné sjednocení (majitel 17. 12. 2026: QR / převod i
// v aplikaci, jedna lhůta, všechna pole berou kódy i poukazy) se doplní JEN TADY — texty agentů, nástroj
// get_payment_options i stav platby rezervace čtou výhradně odtud. Do znalostí se nic z toho nepíše jako hotové.

import type { AgentChannel } from './channel.ts'

type Row = Record<string, unknown>

/** Výchozí lhůty převodu = dnešní konstanty serveru (rezervace 4 h, doplatek úpravy 60 min, e-shop / poukaz 7 dní). */
export const BANK_DEADLINES = { bookingHours: 4, changeMinutes: 60, shopDays: 7 } as const

export interface BankTransfer { available: boolean; bookingHours: number; changeMinutes: number; shopDays: number; fromServer: boolean }

const pos = (v: unknown, d: number): number => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : d }

/** Převod pro kanál. `srv` = údaj serveru (dnes žádný není → dnešní chování: web ano, aplikace ne). Pracovní klíče
 *  pro budoucí server: `bank_transfer` (true / false / { enabled }), `booking_hours`, `change_minutes`, `shop_days`. */
export function bankTransferFor(ch: AgentChannel, srv?: Row | null): BankTransfer {
  const d = BANK_DEADLINES
  let available = ch.kind === 'web', fromServer = false
  const raw = srv ? srv.bank_transfer : undefined
  const cfg: Row | null = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Row : null
  if (raw === true || raw === false) { available = raw; fromServer = true }
  else if (cfg && typeof cfg.enabled === 'boolean') { available = cfg.enabled; fromServer = true }
  const src = cfg || srv || {}
  return { available, fromServer, bookingHours: pos(src.booking_hours, d.bookingHours), changeMinutes: pos(src.change_minutes, d.changeMinutes), shopDays: pos(src.shop_days, d.shopDays) }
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
