// JEDEN výsledek „doklady v pořádku“ pro seznamy, profil, rezervaci i aktivaci = pravidlo, podle kterého server
// opravdu vydá kódy (_docs_gate_checklist; kopie lib/docVerification.js, dotaz lib/docsGate.js).
// Vyplněná čísla a ověření čtečkou jsou jen DŮVOD nebo poznámka, nikdy jiný výsledek.
import { computeDocVerification, isChildMotoRow, identityMissing, licenseMissing } from '../../lib/docVerification'
import { bookingDocsVerdict } from '../../lib/docsGate'
import { isGearBooking, gearDocsVerdict } from '../../lib/bookingKind'

export const OPEN_BOOKING_STATUSES = ['pending', 'reserved', 'active']
const needsDocs = (b) => isGearBooking(b) || !isChildMotoRow(b?.motorcycles)
const forKind = (vs, b) => (isGearBooking(b) ? gearDocsVerdict(vs) : vs)

/** Výsledek pro jednu rezervaci (její motorka a termín); b = null → jen zákazník ke dnešku. Bez dotazu na server. */
export function docsVerdict(docs, profile, b = null) {
  return forKind(computeDocVerification(docs, profile, b?.motorcycles || null, { startDate: b?.start_date, endDate: b?.end_date }), b)
}

// Rozhodují rezervace, které doklady potřebují; jen dětské motorky = doklady netřeba; žádná rezervace = dnešek.
function relevant(bookings) {
  const open = (bookings || []).filter(b => OPEN_BOOKING_STATUSES.includes(b.status))
  const adult = open.filter(needsDocs)
  return adult.length ? adult : [open[0] || null]
}
// Nejhorší = nejde vydat a chybí nejvíc (ať je vidět celý seznam); když je vše v pořádku, přednost má motorka před výbavou
const worst = (list) => list.filter(v => !v.allOk).sort((a, b) => (b.missing?.length || 0) - (a.missing?.length || 0))[0]
  || list.find(v => !v.gearOnly) || list[0]

/** Výsledek zákazníka do seznamu: nejhorší přes jeho otevřené rezervace. */
export const customerVerdict = (docs, profile, bookings) => worst(relevant(bookings).map(b => docsVerdict(docs, profile, b)))

/** Totéž, ale verdikt vydá server (detail zákazníka, aktivace). → { vs, list: [{ booking, vs }] } */
export async function customerGateVerdict(docs, profile, bookings) {
  const list = await Promise.all(relevant(bookings).map(async booking =>
    ({ booking, vs: forKind(await bookingDocsVerdict(docs, profile, booking), booking) })))
  return { vs: worst(list.map(x => x.vs)), list }
}

/** Žádná otevřená rezervace nepotřebuje řidičák (jen výbava / dětské motorky). */
export const noLicenseNeeded = (bookings) => (bookings || []).length > 0 && bookings.every(b => isGearBooking(b) || isChildMotoRow(b.motorcycles))

/** Zkrácené důvody do štítku: „Chybí OP (líc a rub) nebo pas“ → „OP/pas“. */
export const shortMissing = (vs) => (vs?.missing || []).map(m => String(m)
  .replace('Chybí OP (líc a rub) nebo pas', 'OP/pas').replace('Chybí ŘP (líc a rub)', 'ŘP').replace('Zákazníkovi není 18 let', 'není 18 let')
  .replace(/^Skupina ŘP nestačí.*/, 'skupina ŘP nestačí').replace(/^ŘP propadlý.*/, 'ŘP propadlý').replace(/^Chybí /, ''))

/** Celá věta na dotyk: „chybí OP/pas, platnost ŘP · ŘP propadlý“. */
export function missingText(vs) {
  const full = vs?.missing || [], short = shortMissing(vs)
  const lacks = short.filter((_, i) => /^Chybí/.test(full[i])), rest = short.filter((_, i) => !/^Chybí/.test(full[i]))
  return [lacks.length && `chybí ${lacks.join(', ')}`, ...rest].filter(Boolean).join(' · ')
}

/** Doklad totožnosti a řidičský průkaz zvlášť (dlaždice v profilu): obě „v pořádku“ právě když je v pořádku celek. */
export function docsParts(vs) {
  if (!vs) return null
  if (vs.isChildMoto) return { id: { ok: true, text: 'Netřeba' }, dl: { ok: true, text: 'Netřeba' } }
  const isDl = (m) => /ŘP/.test(m)
  const idMiss = (vs.missing || []).find(m => !isDl(m)), dlMiss = (vs.missing || []).find(isDl)
  const idNote = identityMissing(vs) && vs.idOcrVerified ? 'číslo ověřeno čtečkou, fotka chybí' : vs.identityTypedOnly ? 'číslo jen vypsané' : vs.idOcrVerified ? 'ověřeno čtečkou' : ''
  const dlNote = licenseMissing(vs) && vs.licenseOcrVerified ? 'číslo ověřeno čtečkou, fotka chybí' : vs.licenseTypedOnly ? 'číslo jen vypsané' : vs.licenseOcrVerified ? 'ověřeno čtečkou' : ''
  return { id: { ok: !idMiss, text: idMiss || 'V pořádku', note: idNote },
    dl: vs.gearOnly ? { ok: true, text: 'Netřeba', note: 'výpůjčka jen výbavy' } : { ok: !dlMiss, text: dlMiss || 'V pořádku', note: dlNote } }
}
