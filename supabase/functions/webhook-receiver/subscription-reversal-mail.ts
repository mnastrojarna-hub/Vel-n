// ===== webhook-receiver/subscription-reversal-mail.ts =====
// Krátký e-mail zákazníkovi, když se platba předplatného vrátila mimo MotoGo24 (vratka přímo ve Stripe, reklamace
// u banky) a SQL kvůli tomu předplatné změnilo: splátka / další období je zase nezaplacené, nebo vznikla pohledávka
// a předplatné je pozastavené. Bez něj by se zákazník o pozastavení dozvěděl až u rezervace nebo u kiosku (kódy dveří
// se pozastavenému nevydávají). SQL událost `payment_reversed` e-mail neposílá (P12c §3) → posílá ho webhook, právě
// jednou (klíč idempotence = předplatné + id vratky / reklamace ve Stripe). Nikdy nevyhodí.
import { fmtCzk, type Row, type Sb, subLang } from '../_shared/subscription/core.ts'
import { baseVars, line, sendSubMail } from '../_shared/subscription/mail.ts'
import { REVERSED_SLUG } from '../_shared/subscription/texts-g.ts'

/** Výsledky SQL, po kterých má zákazník co zaplatit (ostatní: naše vlastní vratka / předplatné už neběží → bez e-mailu). */
export const REVERSAL_MAIL_ACTIONS = new Set(['installment_unpaid', 'renewal_unpaid', 'debt'])

export async function mailPaymentReversed(sb: Sb, sub: Row, a: { ref: string; amount: number; action: string; suspended: boolean }): Promise<'sent' | 'skip' | 'failed'> {
  if (!REVERSAL_MAIL_ACTIONS.has(a.action)) return 'skip'
  try {
    const { data: p } = await sb.from('profiles').select('id, email, full_name, language').eq('id', sub.user_id).maybeSingle()
    if (!p?.email) return 'skip'
    const lang = subLang(sub.language || p?.language)
    const note = a.suspended ? '_rev_suspended' : a.action === 'renewal_unpaid' ? '_rev_renewal' : '_rev_unpaid'
    const m = await sendSubMail({ slug: REVERSED_SLUG, lang, to: String(p?.email || ''), customerId: String(sub.user_id || '') || null,
      vars: { ...baseVars(sub, p as Row | null, lang), amount: fmtCzk(a.amount, lang), reversed_note: line(lang, note) },
      idemKey: `sub-reversed-${String(sub.id)}-${a.ref}` })
    return m.ok ? 'sent' : 'failed'
  } catch { return 'failed' }
}
