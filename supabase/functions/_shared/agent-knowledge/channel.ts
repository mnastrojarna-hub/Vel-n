// ===== _shared/agent-knowledge/channel.ts =====
// Kanál konverzace jako VSTUP agentů (2026-12-17): web / aplikace Android / aplikace iPhone.
// Z kanálu se odvozuje `source` pro serverové přepínače (get_subscription_offer, get_crypto_payment_options,
// gear_rental.app_visible) a živý stav přepínačů. Chybí-li údaj z aplikace (starší klient), agent se chová
// bezpečně jako dosud: source 'app', o věcech závislých na iPhonu / verzi nemluví jako o jistých.

// deno-lint-ignore no-explicit-any
type Sb = any
type Row = Record<string, unknown>

export type AgentSource = 'web' | 'app' | 'app_ios'
export type AgentChannel = {
  kind: 'web' | 'app'
  platform: 'android' | 'ios' | null
  appVersion: string | null
  /** true = klient umí výpůjčku jen výbavy (5.0.2+); null = neznámo (starší klient nic neposlal). */
  supportsGear: boolean | null
  source: AgentSource
}

export const WEB_CHANNEL: AgentChannel = { kind: 'web', platform: null, appVersion: null, supportsGear: null, source: 'web' }

/** Porovnání verzí „5.0.2“ / „5.0.2+120“ (jen číselné části před „+“). */
export function versionAtLeast(v: string | null | undefined, min: string): boolean {
  const parse = (s: string) => s.split('+')[0].split('.').map((x) => parseInt(x, 10) || 0)
  if (!v || !/^\d+(\.\d+){0,3}(\+\d+)?$/.test(String(v).trim())) return false
  const a = parse(String(v).trim()), b = parse(min)
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] || 0, y = b[i] || 0
    if (x !== y) return x > y
  }
  return true
}

/** Kanál aplikace z těla požadavku (`platform`, `app_version`, `supports_gear` jsou nepovinné). */
export function appChannel(body: Row | null | undefined): AgentChannel {
  const p = String(body?.platform ?? '').trim().toLowerCase()
  const platform = p === 'ios' || p === 'iphone' || p === 'ipados' ? 'ios' : p === 'android' ? 'android' : null
  const raw = String(body?.app_version ?? '').trim().slice(0, 24)
  const appVersion = /^\d+(\.\d+){0,3}(\+\d+)?$/.test(raw) ? raw : null
  const supportsGear = body?.supports_gear === true ? true
    : appVersion ? versionAtLeast(appVersion, '5.0.2')
    : body?.supports_gear === false ? false : null
  return { kind: 'app', platform, appVersion, supportsGear, source: platform === 'ios' ? 'app_ios' : 'app' }
}

export function channelLabelCs(ch: AgentChannel): string {
  if (ch.kind === 'web') return 'webový chat na motogo24.cz (zákazník není přihlášený)'
  const p = ch.platform === 'ios' ? 'iPhone' : ch.platform === 'android' ? 'Android' : 'platforma neznámá'
  return `aplikace MotoGo24 (${p}${ch.appVersion ? `, verze ${ch.appVersion}` : ''}; zákazník je přihlášený)`
}

export type ChannelFlags = {
  /** Prodej předplatného v tomto kanálu (přepínače subscription_<kanál>; iPhone = app A ZÁROVEŇ app_ios). */
  subscription: boolean
  /** Platba kryptoměnou v tomto kanálu (crypto_payments_<kanál>; iPhone = oba). */
  crypto: boolean
  eshop: boolean
  gear: { enabled: boolean; appVisible: boolean; selfService: boolean }
  /** Zakládání přímo v chatu na WEBU (přepínače ai_chat_booking_*; chybí řádek / jiný kanál = vypnuto → předvyplněný formulář). */
  chatBooking: { moto: boolean; gear: boolean; subscription: boolean }
  /** false = stav přepínačů se nepodařilo načíst → vše vypnuto (bezpečné chování). */
  loaded: boolean
}

export const FLAGS_OFF: ChannelFlags = {
  subscription: false, crypto: false, eshop: true, gear: { enabled: true, appVisible: false, selfService: false },
  chatBooking: { moto: false, gear: false, subscription: false }, loaded: false,
}

export const CHAT_BOOKING_KEYS = ['ai_chat_booking_moto', 'ai_chat_booking_gear', 'ai_chat_booking_subscription']

const keysFor = (base: string, source: AgentSource): string[] =>
  source === 'web' ? [`${base}_web`] : source === 'app' ? [`${base}_app`] : [`${base}_app`, `${base}_app_ios`]

/** Živý stav přepínačů pro kanál. Chybějící řádek / tabulka / chyba = vypnuto. Nikdy nevyhazuje. */
export async function loadChannelFlags(sb: Sb, source: AgentSource): Promise<ChannelFlags> {
  const out: ChannelFlags = { ...FLAGS_OFF, gear: { ...FLAGS_OFF.gear }, chatBooking: { ...FLAGS_OFF.chatBooking } }
  try {
    const subK = keysFor('subscription', source), cryK = keysFor('crypto_payments', source)
    const shopK = source === 'web' ? 'eshop_visible_web' : 'eshop_visible'
    const [ff, gs] = await Promise.all([
      sb.from('feature_flags').select('key, enabled').in('key', [...subK, ...cryK, shopK, ...CHAT_BOOKING_KEYS]),
      sb.from('app_settings').select('value').eq('key', 'gear_rental').maybeSingle(),
    ])
    const rows = (!ff?.error && Array.isArray(ff?.data) ? ff.data : []) as Row[]
    const on = (k: string) => rows.some((r) => r.key === k && r.enabled === true)
    out.subscription = subK.every(on)
    out.crypto = cryK.every(on)
    // E-shop: chybějící řádek = dnešní chování (viditelný); jen výslovné false ho skryje.
    out.eshop = !rows.some((r) => r.key === shopK && r.enabled === false)
    const g = (!gs?.error && gs?.data?.value && typeof gs.data.value === 'object' ? gs.data.value : {}) as Row
    out.gear = { enabled: g.enabled !== false, appVisible: g.app_visible === true, selfService: g.self_service_enabled === true }
    if (source === 'web') {
      out.chatBooking = { moto: on('ai_chat_booking_moto'), gear: on('ai_chat_booking_gear'), subscription: on('ai_chat_booking_subscription') }
    }
    out.loaded = !ff?.error
  } catch { /* vše vypnuto */ }
  return out
}
