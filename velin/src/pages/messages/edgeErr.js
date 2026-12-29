// Chyba z edge funkce: supabase-js ji vrátí jako „non-2xx status code“ a skutečný důvod nechá v těle odpovědi.
import { staffErr } from '../../lib/staffError'

const KNOWN = [
  [/E\.164|Invalid "to"/i, 'Telefon zákazníka nemá mezinárodní tvar (+420…) — opravte ho v jeho kartě.'],
  [/not configured/i, 'Odesílání není na serveru nastavené — dejte vědět správci.'],
  [/Template .* not found/i, 'Server šablonu nenašel nebo je vypnutá.'],
  [/Unauthorized|Forbidden/i, 'Na odeslání nemáte oprávnění — přihlaste se znovu.'],
  [/^Twilio/i, 'Operátor zprávu odmítl — zkontrolujte číslo zákazníka.'],
  [/^Resend/i, 'Poštovní služba e-mail odmítla — zkontrolujte adresu zákazníka.'],
]

export async function edgeErr(e, fallback) {
  let raw = e?.message || ''
  try { const b = await e?.context?.json?.(); raw = b?.error || raw } catch { /* tělo není JSON */ }
  const hit = KNOWN.find(([re]) => re.test(raw))
  if (hit) return hit[1]
  return /non-2xx|Failed to send|fetch/i.test(raw) ? fallback : staffErr(raw, fallback)
}
