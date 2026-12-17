// ===== process-payment/stripe-customer.ts =====
// Stripe customer management (user via auth.getUser) + types + constants

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import Stripe from 'https://esm.sh/stripe@14'

export const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY')!, {
  apiVersion: '2024-04-10',
  httpClient: Stripe.createFetchHttpClient(),
  // D4 (2026-10-16): přerušené spojení / 5xx Stripe zopakuje SDK samo se STEJNÝM
  // idempotency klíčem → výsledek stržení uložené karty se dořeší, nevznikne druhá platba.
  maxNetworkRetries: 2,
})

export const SITE_URL = Deno.env.get('SITE_URL') || 'https://www.motogo24.cz'

export type PaymentType = 'booking' | 'shop' | 'extension' | 'sos'

const SUPPORTED_LANGS = ['cs', 'en', 'de', 'es', 'fr', 'nl', 'pl', 'uk'] as const
const DOMAIN_CS = 'https://www.motogo24.cz'
const DOMAIN_INTL = 'https://motogo24.com'

/**
 * Build the absolute origin used for Stripe redirect URLs.
 * Prefers what the browser sent (so .com users return to .com and keep their
 * mg_web_lang cookie), falls back to per-language canonical domain, then SITE_URL.
 */
export function resolveReturnOrigin(origin: string | null | undefined, locale: string | null | undefined): string {
  const lang = (locale || '').toLowerCase()
  if (origin) {
    try {
      const u = new URL(origin)
      // Jen naše domény a jejich subdomény přes https — `endsWith('motogo24.cz')` pustil i cizí
      // evilmotogo24.cz (session_id v návratové URL → údaje rezervace; bezpečnostní review 2026-10-23).
      const h = u.hostname.toLowerCase()
      const ours = (d: string) => h === d || h.endsWith('.' + d)
      if (u.protocol === 'https:' && (ours('motogo24.cz') || ours('motogo24.com'))) {
        return `${u.protocol}//${u.host}`
      }
    } catch { /* ignore */ }
  }
  if (lang === 'cs') return DOMAIN_CS
  if (SUPPORTED_LANGS.includes(lang as typeof SUPPORTED_LANGS[number])) return DOMAIN_INTL
  return SITE_URL
}

/** Jazyk webu/zákazníka (cs…uk) — pro uložené sloupce `language` (rezervace, objednávka); jinak 'cs'. */
export function resolveSiteLang(locale: string | null | undefined): string {
  const lang = (locale || '').toLowerCase().slice(0, 2)
  if (SUPPORTED_LANGS.includes(lang as typeof SUPPORTED_LANGS[number])) return lang
  return 'cs'
}

/** Stripe Checkout `locale`. Stripe ukrajinštinu nepodporuje (neplatná hodnota = chyba
 *  vytvoření session = zákazník nezaplatí) → 'auto' (jazyk prohlížeče). Bez jazyka 'cs'. */
export function resolveStripeLocale(locale: string | null | undefined): string {
  const lang = (locale || '').toLowerCase().slice(0, 2)
  if (!lang) return 'cs'
  if (lang === 'uk') return 'auto'
  if (SUPPORTED_LANGS.includes(lang as typeof SUPPORTED_LANGS[number])) return lang
  return 'auto'
}

/** Append `&lang=xx` to a Stripe redirect URL if non-default. Default cs/en stay clean. */
export function withLangParam(url: string, locale: string | null | undefined): string {
  const lang = (locale || '').toLowerCase()
  if (!lang || lang === 'cs' || lang === 'en') return url
  if (!SUPPORTED_LANGS.includes(lang as typeof SUPPORTED_LANGS[number])) return url
  const sep = url.includes('?') ? '&' : '?'
  return `${url}${sep}lang=${lang}`
}

export interface PaymentRequest {
  booking_id?: string
  order_id?: string
  incident_id?: string
  /** Optional bundled e-shop order to attach to a web booking checkout (single Stripe session, two invoices). */
  shop_order_id?: string
  amount: number
  currency?: string
  method?: string
  type?: PaymentType
  mode?: 'intent' | 'checkout'
  source?: string
  /** Browser origin (https://motogo24.cz / https://motogo24.com) — Stripe redirects back here. */
  origin?: string
  /** Active website language (cs/en/de/es/fr/nl/pl/uk) — propagates to thank-you page. */
  locale?: string
  /** Optional explicit Stripe redirect URLs — used by web extension flow to return to /upravit-rezervaci. */
  success_url?: string
  cancel_url?: string
  /** Off-session charge: existing Stripe Payment Method id (pm_…) saved on the customer.
   *  Backend creates PaymentIntent with confirm:true, off_session:true — žádný Payment
   *  Sheet, jen pokud Stripe vrátí requires_action (typicky 3DS), klient ho dotáhne přes
   *  Stripe SDK handleNextAction. Použito appkou pro „prioritní karta v profilu". */
  payment_method_id?: string
}

export const PRODUCT_NAMES: Record<PaymentType, string> = {
  booking: 'MotoGo24 — Pronájem motorky',
  shop: 'MotoGo24 — E-shop objednávka',
  extension: 'MotoGo24 — Prodloužení rezervace',
  sos: 'MotoGo24 — SOS náhradní motorka',
}

export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

// Get or create Stripe Customer for the authenticated user.
// BEZPEČNOST 2026-10-11: uživatele určuje VÝHRADNĚ auth.getUser (podpis ověří
// Auth server). Dřív se bral `sub` z nepodepsaně dekódovaného JWT — verify_jwt=false
// = gateway nic neověřuje, takže podvržený token s cizím `sub` dostal Stripe
// customer oběti (uložené karty, ephemeral key). Neplatný/expirovaný token → null.
export async function getOrCreateStripeCustomer(
  // deno-lint-ignore no-explicit-any
  supabase: ReturnType<typeof createClient<any>>,
  req: Request
): Promise<string | null> {
  try {
    const authHeader = req.headers.get('authorization') || ''
    const token = authHeader.replace(/^Bearer\s+/i, '').trim()
    if (!token) return null

    let userId: string | null = null
    let userEmail: string | null = null
    try {
      const { data: { user: authUser } } = await supabase.auth.getUser(token)
      if (authUser) {
        userId = authUser.id
        userEmail = authUser.email || null
      }
    } catch (e) {
      console.warn('getUser failed:', e)
    }

    if (!userId) return null

    const { data: profile } = await supabase
      .from('profiles')
      .select('stripe_customer_id, full_name, email, phone')
      .eq('id', userId)
      .single()

    if (profile?.stripe_customer_id) {
      return profile.stripe_customer_id
    }

    const customer = await stripe.customers.create({
      email: userEmail || profile?.email || undefined,
      name: profile?.full_name || undefined,
      phone: profile?.phone || undefined,
      metadata: { supabase_user_id: userId },
    })

    await supabase
      .from('profiles')
      .update({ stripe_customer_id: customer.id })
      .eq('id', userId)

    return customer.id
  } catch (e) {
    console.warn('getOrCreateStripeCustomer error:', e)
    return null
  }
}
