/**
 * Štítky stavu dokladů — sdílené pro seznam rezervací, Odjezdy a návraty a seznam zákazníků:
 *  1. VÝSLEDEK „✓ v pořádku“ / „✗ OP/pas +1“ = stejné pravidlo, podle kterého server vydá kódy
 *     (pages/customer/docsResult.js): fotky, věk, platnost a skupina ŘP pro danou rezervaci.
 *  2. „Č“ = jestli jsou v profilu vypsaná ČÍSLA dokladů — jen poznámka (doplní se při odbavení), výsledek nemění.
 *
 * props: profile = řádek profiles, scan = položka z loadDocScans, booking = rezervace (motorka, termín, výbava),
 *        bookings = všechny rezervace zákazníka (seznam zákazníků — nejhorší výsledek přes otevřené).
 */
import { useIsMobile } from '../hooks/useIsMobile'
import DocsPillsTouch from '../pages/booking/DocsPillsTouch'
import { docSides } from '../lib/docVerification'
import { fetchAllRows } from '../lib/branchFleet'
import { bookingNeedsLicense } from '../lib/bookingKind'
import { docsVerdict, customerVerdict, shortMissing, missingText } from '../pages/customer/docsResult'

const filled = v => !!(v != null && String(v).trim() !== '')

const pill = (label, title, color, bg) => (
  <span title={title} className="inline-flex items-center text-[10px] font-extrabold rounded-btn"
    style={{ padding: '2px 6px', background: bg, color, whiteSpace: 'nowrap' }}>{label}</span>
)

/** Údaje obou štítků pro desktop i dotykovou variantu; null = ještě se načítá, { failed } = načtení selhalo. */
export function docsPillInfo({ profile, scan, booking = null, bookings = null, userId = null }) {
  if (!scan) return null
  if (scan.failed) return { failed: true }
  const p = { ...(profile || {}), id: userId || booking?.user_id || profile?.id }
  const vs = bookings ? customerVerdict(scan.docs, p, bookings) : docsVerdict(scan.docs, p, booking)
  const needsDl = !vs.gearOnly && !vs.isChildMoto && (!booking || bookingNeedsLicense(booking))
  const noNumber = [!filled(p.id_number) && 'OP/pas', needsDl && !filled(p.license_number) && 'ŘP'].filter(Boolean).join(' + ')
  const tone = vs.allOk ? ['#166534', '#dcfce7'] : (scan.licenseAny || scan.idAny || scan.passport) ? ['#b45309', '#fef3c7'] : ['#b91c1c', '#fee2e2']
  return {
    ok: vs.allOk, tone, short: shortMissing(vs), text: missingText(vs), noNumber,
    title: vs.isChildMoto ? 'Dětská motorka — doklady se nevyžadují'
      : vs.allOk ? `Doklady v pořádku — kódy půjde vydat${vs.gearOnly ? ' (výpůjčka jen výbavy: ŘP netřeba)' : ''}` : (vs.missing || []).join('; '),
    okLabel: vs.isChildMoto ? 'netřeba' : 'v pořádku',
  }
}

export default function DocsStatusPills(props) {
  const isMobile = useIsMobile()   // telefon/tablet: důvody celé přímo ve štítku (title na dotyku nejde přečíst)
  const i = docsPillInfo(props)
  if (!i) return <span className="text-[10px]" style={{ color: '#9ca3af' }}>…</span>
  if (i.failed) return pill('? nenačteno', 'Stav dokladů se nepodařilo načíst — obnovte stránku', '#475569', '#e2e8f0')
  if (isMobile) return <DocsPillsTouch info={i} />
  return (
    <div className="flex items-center gap-1">
      {pill(i.ok ? `✓ ${i.okLabel}` : `✗ ${i.short[0]}${i.short.length > 1 ? ` +${i.short.length - 1}` : ''}`, i.title, ...i.tone)}
      {i.noNumber
        ? pill('Č ✗', `Číslo dokladu není vypsané (${i.noNumber}) — na výsledek nemá vliv, doplní se při odbavení`, '#475569', '#e2e8f0')
        : pill('Č ✓', 'Čísla dokladů jsou v profilu vypsaná', '#475569', '#f1f5f9')}
    </div>
  )
}

/** Fotky dokladů pro seznam zákazníků → { user_id: { docs, idAny, licenseAny, passport } }; každý dotázaný má položku.
 *  Selhání = { failed: true } (ne „doklady chybí“). Strany a skutečné soubory posuzuje docSides jako server. */
export async function loadDocScans(supabase, userIds) {
  const ids = [...new Set((userIds || []).filter(Boolean))]
  if (!ids.length) return {}
  try {
    const docs = await fetchAllRows(() => supabase.from('documents').select('id, user_id, type, file_path, metadata')
      .in('user_id', ids).in('type', ['drivers_license', 'license_photo', 'id_card', 'id_photo', 'passport']).order('id'))
    const out = Object.fromEntries(ids.map(id => [id, { docs: [] }]))
    docs.forEach(d => out[d.user_id]?.docs.push(d))
    for (const [uid, s] of Object.entries(out)) {
      const v = docSides(s.docs, uid)
      Object.assign(s, { passport: v.passportOk, licenseAny: v.licFront || v.licBack, idAny: v.idFront || v.idBack })
    }
    return out
  } catch { return Object.fromEntries(ids.map(id => [id, { failed: true }])) }
}
