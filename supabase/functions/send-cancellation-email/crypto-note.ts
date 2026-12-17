// ===== send-cancellation-email/crypto-note.ts =====
// Storno rezervace zaplacené KRYPTOMĚNOU (K3 §6): místo věty „vrátíme převodem na účet do 14 dnů“ věta
// „vrátíme v kryptoměně (stejná mince, kurz původní platby) do N dnů“ + odkaz na zadání adresy, pokud už
// vratka existuje (crypto_refunds.address_token; jinak „odkaz pošleme e-mailem“ — process-refund ji založí).
// Nečinné bez SQL krypta a u rezervací bez zaplaceného krypto požadavku (null → dnešní text). Nikdy nevyhodí.
import { refundUrl } from '../_shared/crypto/links.ts'
import { cryptoSettings } from '../_shared/crypto/request.ts'
import { CRYPTO_TEXTS, cryptoLang } from '../_shared/crypto/texts.ts'

// deno-lint-ignore no-explicit-any
type Sb = any

export async function cryptoCancelNote(sb: Sb, bookingId: string | null | undefined, lang: string): Promise<string | null> {
  if (!bookingId) return null
  try {
    const { data: paid, error } = await sb.from('crypto_payment_requests').select('id').eq('booking_id', bookingId).eq('status', 'paid').limit(1)
    if (error || !Array.isArray(paid) || !paid.length) return null
    const { data: f } = await sb.from('crypto_refunds').select('address_token').eq('booking_id', bookingId)
      .eq('status', 'awaiting_address').order('created_at', { ascending: false }).limit(1)
    const L = cryptoLang(lang)
    const token = Array.isArray(f) && f.length ? String((f[0] as { address_token?: string }).address_token || '') : ''
    const s = await cryptoSettings(sb)
    return CRYPTO_TEXTS[L].cancelNote(s.refund_days, token ? refundUrl(L, token) : null)
  } catch { return null }
}
