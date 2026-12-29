import Card from '../../components/ui/Card'
import { InfoRow } from './BookingUIHelpers'
import { describeModification, describeHistoryEntry, fmtDT, paymentMethodInfo, paymentStatusInfo, stripePaymentIntentUrl, stripeRefundUrl, cardLabel } from './bookingConstants'
import Button from '../../components/ui/Button'
import { mapyLinkUrl, mapyNavigateUrl } from '../../lib/mapyCz'
import { fmtTimeHM, DEFAULT_PICKUP_TIME, DEFAULT_RETURN_TIME } from './bookingModifyHelpers'
import { kioskReleaseGate, LATE_PICKUP_KIOSK_CHIP, fmtPragueDateTime, isLegacyNoPickupTime } from '../../lib/latePickup'
import { pickDoorCode } from '../../lib/branchGate'
import { isGearBooking, bookingBranchType } from '../../lib/bookingKind'
import CryptoPaymentLine from './CryptoPaymentLine'
import { STATUS_COLORS as SOS_STATUS } from '../SOSConstants'
import { subTotalNote, freeInSub, useSubPlanName } from '../subscriptions/SubPriceExplain'

export function SOSSection({ booking, sosIncidents, navigate }) {
  if (!booking.sos_replacement && !booking.ended_by_sos && sosIncidents.length === 0) return null
  const SOS_TYPE_LABELS = { theft: 'Krádež', accident_minor: 'Lehká nehoda', accident_major: 'Těžká nehoda', breakdown_minor: 'Lehká porucha', breakdown_major: 'Těžká porucha', defect_question: 'Dotaz na závadu', location_share: 'Sdílení polohy', other: 'Jiné' }
  // stejná slova jako panel SOS (SOSConstants) — dřív tu byla vlastní („Nahlášeno / Přijato“ × „Nový / Potvrzeno“)
  const SOS_STATUS_LABELS = Object.fromEntries(Object.entries(SOS_STATUS).map(([k, v]) => [k, v.label]))
  // Pozor: klíč musí být `background` (dřív `bg` → React ho ignoroval a pilulka byla bílý text bez pozadí).
  // Odstíny ztmavené tak, aby bílý text drobného písma byl čitelný (kontrast ≥ 4.5:1); neznámá závažnost = neutrální šedá s tmavým textem.
  const SOS_SEVERITY_COLORS = { critical: { background: '#dc2626', color: '#fff' }, high: { background: '#c2410c', color: '#fff' }, medium: { background: '#b45309', color: '#fff' }, low: { background: '#6b7280', color: '#fff' } }
  const SOS_SEVERITY_FALLBACK = { background: '#e5e7eb', color: '#1f2937' }
  const SOS_DECISION_LABELS = { replacement_moto: 'Náhradní motorka', end_ride: 'Ukončení jízdy + odtah', continue: 'Pokračuje v jízdě', waiting: 'Čeká na rozhodnutí' }
  const inc = sosIncidents[0]
  const rd = inc?.replacement_data || {}
  const isReplacement = booking.sos_replacement
  const isEnded = booking.ended_by_sos

  return (
    <Card className="md:col-span-2">
      <div className="p-4 rounded-lg" style={{ background: isReplacement ? '#dcfce7' : '#fee2e2', border: `2px solid ${isReplacement ? '#86efac' : '#fca5a5'}` }}>
        <div className="flex items-center justify-between mb-3 max-lg:flex-wrap max-lg:gap-2">
          <h3 className="text-sm font-extrabold" style={{ color: isReplacement ? '#1a8a18' : '#b91c1c' }}>
            {isReplacement ? '🏍️ Náhradní motorka (SOS)' : '🆘 Ukončeno kvůli SOS incidentu'}
          </h3>
          {(booking.sos_incident_id || inc?.id) && (
            <button onClick={() => navigate('/sos', { state: { openIncidentId: booking.sos_incident_id || inc?.id } })}
              className="text-sm font-extrabold cursor-pointer rounded-btn" style={{ padding: '4px 12px', background: '#b91c1c', color: '#fff', border: 'none' }}>
              🆘 Otevřít SOS incident →
            </button>
          )}
        </div>
        {inc && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2 text-sm mb-3" style={{ padding: '10px 12px', background: 'rgba(255,255,255,.6)', borderRadius: 8 }}>
            <InfoRow label="Typ incidentu" value={<span style={{ fontWeight: 800 }}>{SOS_TYPE_LABELS[inc.type] || inc.type}</span>} />
            <InfoRow label="Stav incidentu" value={
              <span className="inline-block rounded-full text-xs font-extrabold" style={{ padding: '2px 10px', ...(inc.status === 'resolved' || inc.status === 'closed' ? { background: '#dcfce7', color: '#1a8a18' } : { background: '#fee2e2', color: '#dc2626' }) }}>
                {SOS_STATUS_LABELS[inc.status] || inc.status}
              </span>
            } />
            {inc.severity && <InfoRow label="Závažnost" value={<span className="inline-block rounded-full text-xs font-extrabold" style={{ padding: '2px 10px', ...(SOS_SEVERITY_COLORS[inc.severity] || SOS_SEVERITY_FALLBACK) }}>{inc.severity.toUpperCase()}</span>} />}
            {inc.customer_decision && <InfoRow label="Rozhodnutí zákazníka" value={SOS_DECISION_LABELS[inc.customer_decision] || inc.customer_decision} />}
            <InfoRow label="Zavinění" value={inc.customer_fault === true ? '⚠️ Zákazník' : inc.customer_fault === false ? '✅ Nezaviněno' : '—'} />
            <InfoRow label="Nahlášeno" value={inc.created_at ? new Date(inc.created_at).toLocaleString('cs-CZ') : '—'} />
            {inc.resolved_at && <InfoRow label="Vyřešeno" value={new Date(inc.resolved_at).toLocaleString('cs-CZ')} />}
            {inc.damage_severity && <InfoRow label="Poškození" value={{ none: 'Žádné', cosmetic: 'Kosmetické', functional: 'Funkční', totaled: 'Totální škoda' }[inc.damage_severity] || inc.damage_severity} />}
            {inc.description && <div className="md:col-span-2"><InfoRow label="Popis" value={inc.description} /></div>}
            {inc.latitude && inc.longitude && (
              <div className="md:col-span-2">
                <InfoRow label="Poloha zákazníka" value={
                  <span className="inline-flex items-center flex-wrap gap-2">
                    <span className="text-xs font-mono" style={{ color: '#6b7280' }}>GPS: {Number(inc.latitude).toFixed(6)}, {Number(inc.longitude).toFixed(6)}</span>
                    <a href={mapyLinkUrl(inc.latitude, inc.longitude)} target="_blank" rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded-btn max-lg:min-h-[32px]" style={{ background: '#dbeafe', color: '#2563eb', textDecoration: 'none' }}>
                      📍 Mapy.cz ↗
                    </a>
                    <a href={mapyNavigateUrl(inc.latitude, inc.longitude)} target="_blank" rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded-btn max-lg:min-h-[32px]" style={{ background: '#dcfce7', color: '#1a8a18', textDecoration: 'none' }}>
                      Navigovat ↗
                    </a>
                  </span>
                } />
              </div>
            )}
          </div>
        )}
        {(rd.replacement_model || rd.payment_amount) && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2 text-sm mb-3" style={{ padding: '10px 12px', background: 'rgba(255,255,255,.6)', borderRadius: 8 }}>
            <div className="md:col-span-2 text-xs font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>Náhradní motorka</div>
            {rd.replacement_model && <InfoRow label="Model" value={rd.replacement_model} />}
            {rd.daily_price > 0 && <InfoRow label="Denní cena" value={`${Number(rd.daily_price).toLocaleString('cs-CZ')} Kč`} />}
            {(rd.original_end_date || rd.remaining_days) && (() => {
              const endDate = rd.original_end_date ? new Date(rd.original_end_date + (rd.original_end_date.includes('T') ? '' : 'T23:59:59')) : null
              if (endDate && !isNaN(endDate)) {
                const now = new Date()
                const remainMs = endDate - now
                if (remainMs <= 0) return <InfoRow label="Zbývající čas" value="Vypršelo" />
                const remainH = Math.floor(remainMs / 3600000)
                if (remainH < 24) return <InfoRow label="Zbývající čas" value={`${remainH} h ${Math.floor((remainMs % 3600000) / 60000)} min`} />
                const d = Math.ceil(remainMs / 86400000)
                return <InfoRow label="Zbývající dny" value={`${d} ${d === 1 ? 'den' : d < 5 ? 'dny' : 'dní'}`} />
              }
              const d = rd.remaining_days
              return d ? <InfoRow label="Zbývající dny" value={`${d} ${d === 1 ? 'den' : d < 5 ? 'dny' : 'dní'}`} /> : null
            })()}
            {rd.payment_amount > 0 && <InfoRow label="Zaplaceno celkem" value={<span style={{ fontWeight: 800, color: '#1a8a18' }}>{Number(rd.payment_amount).toLocaleString('cs-CZ')} Kč</span>} />}
          </div>
        )}
        <div className="flex flex-wrap gap-3 text-sm">
          {booking.replacement_for_booking_id && (
            <button onClick={() => navigate(`/rezervace/${booking.replacement_for_booking_id}`)} className="text-sm font-extrabold cursor-pointer rounded-btn" style={{ padding: '4px 12px', background: '#2563eb', color: '#fff', border: 'none' }}>
              📋 Původní rezervace #{booking.replacement_for_booking_id.slice(-8).toUpperCase()}
            </button>
          )}
          {isEnded && inc?.replacement_booking_id && (
            <button onClick={() => navigate(`/rezervace/${inc.replacement_booking_id}`)} className="text-sm font-extrabold cursor-pointer rounded-btn" style={{ padding: '4px 12px', background: '#1a8a18', color: '#fff', border: 'none' }}>
              🏍️ Náhradní rezervace #{inc.replacement_booking_id.slice(-8).toUpperCase()}
            </button>
          )}
        </div>
        {sosIncidents.length > 1 && (
          <div className="mt-3 pt-2" style={{ borderTop: '1px dashed #fca5a5' }}>
            <div className="text-xs font-extrabold uppercase tracking-wide mb-1" style={{ color: '#b91c1c' }}>Další incidenty ({sosIncidents.length - 1})</div>
            {sosIncidents.slice(1).map(i2 => (
              <div key={i2.id} className="py-1 flex items-center flex-wrap gap-x-2" style={{ fontSize: 13 }}>
                <button onClick={() => navigate('/sos', { state: { openIncidentId: i2.id } })}
                  className="font-bold cursor-pointer max-lg:min-h-[32px]" style={{ color: '#dc2626', background: 'none', border: 'none', fontFamily: 'monospace', fontSize: 13, padding: 0 }}>
                  #{i2.id.slice(-8).toUpperCase()}
                </button>
                <span>{SOS_TYPE_LABELS[i2.type] || i2.type}{i2.severity ? ` (${i2.severity})` : ''} — {SOS_STATUS_LABELS[i2.status] || i2.status}</span>
                {i2.title && <span>— {i2.title}</span>}
                <span style={{ color: '#1a2e22' }}>{fmtDT(i2.created_at)}</span>
                {i2.resolved_at && <span style={{ color: '#1a8a18' }}>→ vyřešeno {fmtDT(i2.resolved_at)}</span>}
              </div>
            ))}
          </div>
        )}
      </div>
    </Card>
  )
}

function mapUrl(address, lat, lng) {
  if (lat && lng) return mapyLinkUrl(lat, lng)
  if (address) return `https://mapy.cz/zakladni?q=${encodeURIComponent(address)}`
  return null
}

export function AddressBlock({ label, method, address, branchName, lat, lng, fee, time }) {
  // „Přistavení/svoz" vyhodnocujeme primárně podle method. Fee > 0 je další
  // jasný signál (admin občas nastaví adresu k pobočce bez method=delivery).
  // Mapový odkaz ukazujeme VŽDY, když máme adresu nebo GPS — i pro pobočku
  // (admin se rád proklikne na mapu, aby ji našel).
  const hasGps = !!(lat && lng)
  const isDelivery = method === 'delivery' || (fee > 0)
  const displayAddr = address || branchName || '—'
  const mapLink = hasGps ? mapyLinkUrl(lat, lng) : (address ? `https://mapy.cz/zakladni?q=${encodeURIComponent(address)}` : null)
  const navLink = hasGps ? mapyNavigateUrl(lat, lng) : null

  return (
    <div className="rounded-lg p-3" style={{ background: '#fff', border: `1px solid ${isDelivery ? '#bfdbfe' : '#d4e8e0'}` }}>
      <div className="flex items-center justify-between mb-1.5">
        <div className="text-xs font-extrabold uppercase tracking-wider" style={{ color: '#4a5a52' }}>{label}</div>
        {time && (
          <span className="text-xs font-extrabold rounded-btn" style={{ padding: '2px 8px', background: '#f1faf7', color: '#1a2e22' }}>
            {time}
          </span>
        )}
      </div>
      <div className="text-sm font-extrabold mb-1" style={{ color: isDelivery ? '#1d4ed8' : '#1a8a18' }}>
        {isDelivery ? '🚚 Přistavení / svoz na adresu' : '🏍️ Na pobočce'}
      </div>
      <div className="text-sm font-semibold leading-snug" style={{ color: '#0f1a14' }}>{displayAddr}</div>
      {hasGps && <div className="text-xs mt-1" style={{ color: '#6b7280', fontFamily: 'monospace' }}>GPS: {Number(lat).toFixed(6)}, {Number(lng).toFixed(6)}</div>}
      {fee > 0 && (
        <div className="mt-2 text-xs font-extrabold inline-block rounded-btn" style={{ padding: '2px 8px', background: '#fffbeb', color: '#92400e', border: '1px solid #fde68a' }}>
          Poplatek: {Number(fee).toLocaleString('cs-CZ')} Kč
        </div>
      )}
      {(mapLink || navLink) && (
        <div className="flex flex-wrap gap-2 mt-2">
          {mapLink && (
            <a href={mapLink} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-extrabold rounded-btn max-lg:min-h-[34px]" style={{ padding: '4px 10px', background: '#dbeafe', color: '#1d4ed8', textDecoration: 'none', border: '1px solid #bfdbfe' }}>
              📍 Mapy.cz ↗
            </a>
          )}
          {navLink && (
            <a href={navLink} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-extrabold rounded-btn max-lg:min-h-[34px]" style={{ padding: '4px 10px', background: '#dcfce7', color: '#166534', textDecoration: 'none', border: '1px solid #bbf7d0' }}>
              🧭 Navigovat ↗
            </a>
          )}
        </div>
      )}
    </div>
  )
}

// Důvod zadržení kódu šatny u rezervace bez zapůjčené výbavy (zapisuje DB trigger _sync_locker_code; hodnota
// v DB — NEMĚNIT) — není to chyba ani „zadržený“ kód, jen informace, že šatna se nevydává. Obsluze se ukazuje
// „Bez zapůjčené výbavy“: vlastní výbava i „nic nevybral“ (20261005g).
const OWN_GEAR_REASON = 'Vlastní výbava'

// `gateCode` = kód schránky s klíčem od vjezdové brány pobočky motorky (branch_gate_access, 2026-10-04) — jen pobočka
// s bránou; pak pořadí jako u zákazníka: brána → šatna → motorka. Bez brány beze změny (motorka, šatna).
// `extra` = obsah na konec karty (krátkodobé kódy TempCodesList, 2026-10-06).
// `docsGate` = backendová brána dokladů (get_docs_gate_checklist, načítá DetailTab jen při odeslaném kódu).
// Výpůjčka JEN výbavy (booking_kind 'gear'): jen brána → šatna (kód motorky neexistuje), pobočka = bookings.branch_id,
// „Čeká na protokol“ = aktivní kód šatny bez podpisu (protokol s velikostmi po zavření šatny, kód šatny = identita).
export function DoorCodesSection({ doorCodes, booking, gateCode = null, docsGate = null, extra = null }) {
  const b = booking || {}
  const gear = isGearBooking(b)
  // Přednost aktivní a nejnovější řádek — po změně motorky zůstávají v DB staré neaktivní kódy
  const motoCode = pickDoorCode(doorCodes, 'motorcycle')
  const gearCode = pickDoorCode(doorCodes, 'accessories')
  // Kód šatny dostane jen ten, kdo má v šatně co vyzvednout (§0 návrhu). Bez aktivního kódu šatny:
  // vlastní výbava (příznak own_gear nebo zadržený řádek) nebo žádný řádek šatny (bez nároku) → text místo pomlčky
  const gearActive = !!gearCode?.is_active
  const ownGearNoLocker = !gear && !gearActive && (b.own_gear === true || gearCode?.withheld_reason === OWN_GEAR_REASON || !gearCode)
  const liveCodes = doorCodes.filter(c => c.is_active)
  const forState = liveCodes.length ? liveCodes : doorCodes
  const allSent = forState.every(c => c.sent_to_customer)
  const withheld = forState.find(c => c.withheld_reason && c.withheld_reason !== OWN_GEAR_REASON)?.withheld_reason
  // Kódy už odešly, ale doklady podle aktuálního pravidla nejsou kompletní (kódy platí dál — vidět to musí obsluha)
  const docsIncomplete = liveCodes.length > 0 && allSent && docsGate?.ok === false
  // Stav předávacího protokolu (hradlo kódu motorky na displeji pobočky) — sloupce z migrace 20260925.
  // Hradlo má jen SAMOOBSLUŽNÁ pobočka (motorcycles.branches.type); na obslužné kódy vznikají také,
  // ale protokol podepisuje obsluha → „Čeká na protokol“ tam nesvítí.
  const branchType = bookingBranchType(b)   // motorka beze změny (pobočka motorky), výbava = pobočka rezervace
  const selfService = branchType === 'samoobslužná'
  const signed = b.handover_protocol_filled_at
  const anchorCode = gear ? gearCode : motoCode   // kód, na který čeká hradlo protokolu na displeji
  const awaitsProtocol = selfService && !signed && ['reserved', 'active'].includes(b.status) && !!anchorCode?.is_active
  // Sleva za vyzvednutí od 12:00 → kiosk vydá šatnu i motorku až od 12:00 v den začátku (SQL _kiosk_release_at)
  const releaseAt = kioskReleaseGate(b, branchType)
  const dt = v => v ? new Date(v).toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''
  const motoCell = <div><div className="text-xs font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>Kod k motorce</div><div className="text-lg font-black tracking-widest" style={{ color: '#0f1a14', fontFamily: 'monospace' }}>{motoCode?.door_code || '—'}</div></div>

  return (
    <Card className="md:col-span-2">
      <h3 className="text-sm font-extrabold uppercase tracking-wide mb-3" style={{ color: '#1a2e22' }}>Pristupove kody k pobocce</h3>
      <div className="p-4 rounded-lg" style={{ background: allSent ? '#dcfce7' : withheld ? '#fef3c7' : '#f1faf7', border: `1px solid ${allSent ? '#86efac' : withheld ? '#fcd34d' : '#d4e8e0'}` }}>
        <div className={`grid ${gear ? (gateCode ? 'grid-cols-2' : 'grid-cols-1') : gateCode ? 'grid-cols-3' : 'grid-cols-2'} gap-4 mb-3`}>
          {gateCode && <div title={gear ? 'Trvalý kód HORNÍ schránky s klíčem od visacího zámku vjezdové brány (pravý sloupek vrat). U výpůjčky výbavy ho zákazník dostává jako 1. kód (brána → šatna) spolu s vydaným kódem šatny. Mění se v Pobočky → Samoobsluha.' : 'Trvalý kód HORNÍ schránky s klíčem od visacího zámku vjezdové brány (pravý sloupek vrat). Zákazník ho dostává jako 1. kód (brána → šatna → motorka) spolu s vydaným kódem motorky. Mění se v Pobočky → Samoobsluha.'}><div className="text-xs font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>Kód brány (horní schránka)</div><div className="text-lg font-black tracking-widest" style={{ color: '#0f1a14', fontFamily: 'monospace' }}>{gateCode}</div></div>}
          {!gateCode && !gear && motoCell}
          <div>
            <div className="text-xs font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>Kód šatny</div>
            {gearActive
              ? <div className="text-lg font-black tracking-widest" style={{ color: '#0f1a14', fontFamily: 'monospace' }}>{gearCode.door_code}</div>
              : ownGearNoLocker
                ? <div className="text-sm font-extrabold" style={{ color: '#b45309' }} title="Zákazník nemá zapůjčenou výbavu (vlastní výbava nebo nic nevybral — žádná velikost výbavy řidiče, boty ani výbava spolujezdce) — kód šatny se nevydává a šatna mu nejde otevřít. Kód šatny vznikne sám, až zákazník zadá velikost výbavy (appka / web → Upravit rezervaci → Výbava); přepínač „Vlastní výbava: Ano“ kód šatny stáhne.">Bez zapůjčené výbavy — bez kódu šatny</div>
                : <div className="text-lg font-black tracking-widest" style={{ color: '#0f1a14', fontFamily: 'monospace' }}>—</div>}
          </div>
          {gateCode && !gear && motoCell}
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          {liveCodes.length === 0
            ? <span className="inline-block rounded-btn text-xs font-bold" style={{ padding: '3px 10px', background: '#f3f4f6', color: '#6b7280' }} title="Žádný aktivní kód (rezervace zrušena / dokončena nebo kódy zneplatněny) — kiosk je nepřijme.">Kódy zneplatněny — kiosk neprijme</span>
            : <span className="inline-block rounded-btn text-xs font-bold" style={{ padding: '3px 10px', background: allSent ? '#dcfce7' : '#fee2e2', color: allSent ? '#1a8a18' : '#dc2626' }} title={allSent ? 'Kódy byly zákazníkovi odeslány a kiosk je přijme (v termínu rezervace).' : 'Kód NEBYL zákazníkovi odeslán (zadržen) — kiosk ho NEPŘIJME, dokud se neodešle (doklady / „Odeslat“).'}>{allSent ? 'Odeslano zakaznikovi' : 'Neodeslano — kiosk zatim neprijme'}</span>}
          {anchorCode?.is_active && <span className="inline-block rounded-btn text-xs font-bold" style={{ padding: '3px 10px', background: '#dbeafe', color: '#2563eb' }}>Aktivní</span>}
          {anchorCode && !anchorCode.is_active && <span className="inline-block rounded-btn text-xs font-bold" style={{ padding: '3px 10px', background: '#f3f4f6', color: '#6b7280' }}>Neaktivní</span>}
          {withheld && <span className="inline-block rounded-btn text-xs font-bold" style={{ padding: '3px 10px', background: '#fef3c7', color: '#b45309' }}>Zadrzeno: {withheld}</span>}
          {docsIncomplete && <span className="inline-block rounded-btn text-xs font-bold" style={{ padding: '3px 10px', background: '#fee2e2', color: '#dc2626' }} title="Kódy už zákazník dostal a zůstávají platné, ale doklady podle aktuální kontroly nejsou kompletní — doplňte je (Dokumenty / detail zákazníka → Nahrát doklady).">Doklady neúplné: {docsGate.reason || 'doklady chybí'}</span>}
          {signed && <span className="inline-block rounded-btn text-xs font-bold" style={{ padding: '3px 10px', background: '#dcfce7', color: '#1a8a18' }} title={selfService ? (gear ? 'Předávací protokol výbavy je podepsaný (velikosti potvrzené kódem šatny). PDF je v Dokumentech.' : 'Předávací protokol je podepsaný — kód motorky kóji otevře. PDF je v Dokumentech.') : 'Předávací protokol je podepsaný (odbavení obsluhou). PDF je v Dokumentech.'}>📝 Protokol podepsán {dt(signed)}</span>}
          {releaseAt && <span className="inline-block rounded-btn text-xs font-bold" style={{ padding: '3px 10px', background: '#fef3c7', color: '#92400e' }} title={`Rezervace má slevu za vyzvednutí od 12:00 — kód šatny i motorky kiosk přijme až ${fmtPragueDateTime(releaseAt)} (dřív ukáže hlášku a výzvu k úpravě času vyzvednutí). Dřívější čas vyzvednutí = sleva zanikne, rozdíl se doplatí a kód platí hned.`}>{LATE_PICKUP_KIOSK_CHIP}</span>}
          {awaitsProtocol && <span className="inline-block rounded-btn text-xs font-bold" style={{ padding: '3px 10px', background: '#ede9fe', color: '#6d28d9' }} title={gear ? 'Po zavření šatny zákazník na displeji pobočky potvrdí velikosti výbavy a podepíše předávací protokol (identita = kód šatny).' : 'Kód motorky se na displeji ověří, ale kóje se otevře až po podpisu předávacího protokolu na displeji pobočky (po zavření šatny nebo hned po zadání kódu motorky).'}>📝 Čeká na protokol</span>}
        </div>
        {(b.gear_collected_at || (b.handover_protocol_prompted_at && !signed)) && (
          <div className="text-xs mt-2" style={{ color: '#4a5a52' }}>
            {b.gear_collected_at && <span>Šatna zavřena (výbava vyzvednuta) {dt(b.gear_collected_at)}</span>}
            {b.gear_collected_at && b.handover_protocol_prompted_at && !signed && <span> · </span>}
            {b.handover_protocol_prompted_at && !signed && <span>poslední výzva k podpisu z displeje {dt(b.handover_protocol_prompted_at)}</span>}
          </div>
        )}
      </div>
      {extra}
    </Card>
  )
}

export function LocationShareRow({ sosIncidents }) {
  const withLocation = (sosIncidents || []).filter(i => i.type === 'location_share' || (i.latitude && i.longitude))
  if (withLocation.length === 0) return null

  return (
    <div className="mt-3 pt-3" style={{ borderTop: '1px solid #d4e8e0' }}>
      {withLocation.map(inc => {
        const hasGps = inc.latitude && inc.longitude
        const isLocShare = inc.type === 'location_share'
        const link = hasGps ? mapyLinkUrl(inc.latitude, inc.longitude) : inc.address ? `https://mapy.cz/zakladni?q=${encodeURIComponent(inc.address)}` : null

        return (
          <div key={inc.id} className="flex items-center flex-wrap gap-2 py-1" style={{ fontSize: 13 }}>
            <span className="font-extrabold" style={{ color: '#2563eb' }}>{isLocShare ? '📍 Zákazník sdílí polohu' : '📍 Poloha při SOS'}</span>
            <span className="text-sm">{new Date(inc.created_at).toLocaleString('cs-CZ')}</span>
            {inc.address && <span className="text-sm font-medium">— {inc.address}</span>}
            {hasGps && <span className="text-xs" style={{ color: '#6b7280' }}>GPS: {Number(inc.latitude).toFixed(6)}, {Number(inc.longitude).toFixed(6)}</span>}
            {link && <a href={link} target="_blank" rel="noopener noreferrer" className="text-xs font-bold max-lg:inline-flex max-lg:items-center max-lg:min-h-[32px] max-lg:px-1" style={{ color: '#2563eb', textDecoration: 'none' }}>Mapa ↗</a>}
          </div>
        )
      })}
    </div>
  )
}

// Heuristika: vytáhne z booking_extras položku, která vypadá jako poplatek za
// přistavení nebo vrácení (admin si je v různých rezervacích pojmenoval různě).
// Sdíleno s BookingModifyModal (předvyplnění přistavení v úpravě rezervace).
export function findFeeExtra(extras, kind) {
  const re = kind === 'pickup'
    ? /(p[rř]istav|delivery|dovoz)/i
    : /(vr[aá]cen[ií]|return|svoz)/i
  return (extras || []).find(e => re.test(e?.name || e?.extras_catalog?.name || ''))
}

export function feeAmount(extra) {
  if (!extra) return 0
  const unit = Number(extra.unit_price || extra.extras_catalog?.price_per_day || 0)
  const qty = Number(extra.quantity || 1)
  return unit * qty
}

export function DatesAndPaymentSection({ booking, bookingExtras, sosIncidents, onModify, error, actions, onAction }) {
  const subPlan = useSubPlanName(booking)
  const _ld = d => d ? new Date(d).toLocaleDateString('sv-SE') : ''
  const hasModification = booking.original_start_date && booking.original_end_date &&
    (_ld(booking.start_date) !== _ld(booking.original_start_date) || _ld(booking.end_date) !== _ld(booking.original_end_date))

  // Pobočka rezervace (bookings.branch_id = kde zákazník převzal), u NULL pobočka motorky — lib/bookingBranch.js effBranch
  const branchName = (booking.branch || booking.motorcycles?.branches)?.name
  const pickupExtra = findFeeExtra(bookingExtras, 'pickup')
  const returnExtra = findFeeExtra(bookingExtras, 'return')
  const pickupFee = feeAmount(pickupExtra)
  const returnFee = feeAmount(returnExtra)

  const pmInfo = paymentMethodInfo(booking.payment_method)
  const payInfo = paymentStatusInfo(booking)
  const isRefunded = booking.payment_status === 'refunded' || booking.payment_status === 'partial_refund'
  const stripeUrl = stripePaymentIntentUrl(booking.stripe_payment_intent_id)
  const refundUrl = stripeRefundUrl(booking.stripe_refund_id)
  const cardText = cardLabel(booking.card_brand, booking.card_last4)
  // platba kryptoměnou: množství, kurz a transakce pod způsobem platby (bez SQL krypta nic)
  const isCryptoPay = booking.payment_method === 'crypto' || booking.chosen_payment_method === 'crypto'

  return (
    <Card className="md:col-span-2">
      <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
        <h3 className="text-base font-extrabold uppercase tracking-wider" style={{ color: '#0f1a14' }}>Termín a platba</h3>
        {!['cancelled', 'completed'].includes(booking.status) && (
          <button onClick={onModify} className="rounded-btn text-sm font-extrabold uppercase tracking-wide cursor-pointer"
            style={{ padding: '6px 16px', background: '#2563eb', color: '#fff', border: 'none', boxShadow: '0 2px 8px rgba(37,99,235,.25)' }}>Upravit rezervaci</button>
        )}
      </div>
      {(() => {
        const history = Array.isArray(booking.modification_history) ? booking.modification_history : []
        // Změna se hlásí i bez posunu termínu — historie eviduje i změnu času,
        // výbavy, motorky a místa (zapisuje ji i DB trigger track_booking_content_changes)
        if (!hasModification && history.length === 0) return null
        const mod = hasModification
          ? describeModification(booking.original_start_date, booking.original_end_date, booking.start_date, booking.end_date)
          : null
        const last = history.length > 0 ? describeHistoryEntry(history[history.length - 1]) : null
        const banner = mod || { bg: last?.bg || '#fef3c7', color: last?.color || '#d97706', type: last?.typeLabel || 'upraveno' }
        return (
          <div className="mb-3 space-y-1">
            <div className="p-2.5 rounded-lg flex items-center gap-3 flex-wrap" style={{ background: banner.bg, fontSize: 13, border: `1px solid ${banner.color}33` }}>
              <span className="font-extrabold uppercase tracking-wide text-xs rounded-btn" style={{ color: '#fff', background: banner.color, padding: '2px 8px' }}>{banner.type}</span>
              <span style={{ color: '#1a2e22' }}>
                {mod
                  ? `${mod.detail} · Původní: ${new Date(booking.original_start_date).toLocaleDateString('cs-CZ')} – ${new Date(booking.original_end_date).toLocaleDateString('cs-CZ')} (${mod.origDays}d)`
                  : (last ? last.changes.join(' · ') : 'Rezervace byla upravena')}
              </span>
            </div>
            {history.length > 0 && (
              <div className="text-sm px-2 py-1 rounded" style={{ background: '#f1faf7', color: '#1a2e22' }}>
                <span className="font-extrabold">Historie úprav ({history.length}×):</span>
                {history.map((h, i) => {
                  const m = describeHistoryEntry(h)
                  return (
                    <div key={i} className="ml-2">
                      {i + 1}. {new Date(h.at).toLocaleString('cs-CZ')} — <span className="font-bold" style={{ color: m.color }}>{m.typeLabel}</span> ({m.changes.join(' · ')}) — <span className="font-bold">{m.sourceLabel}</span>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )
      })()}

      {/* Termín — výrazné rámečky */}
      <div className="grid grid-cols-4 gap-3 p-3 rounded-lg" style={{ background: '#f1faf7', border: '1px solid #d4e8e0' }}>
        <KeyValueTile label="Od" value={booking.start_date ? new Date(booking.start_date + 'T00:00:00').toLocaleDateString('cs-CZ') : '—'} sub={isLegacyNoPickupTime(booking.pickup_time) ? 'kdykoliv během 1. dne' : `v ${fmtTimeHM(booking.pickup_time, DEFAULT_PICKUP_TIME)}`} />
        <KeyValueTile label="Do" value={booking.end_date ? new Date(booking.end_date + 'T00:00:00').toLocaleDateString('cs-CZ') : '—'} sub={`v ${fmtTimeHM(booking.return_time, DEFAULT_RETURN_TIME)}`} />
        <KeyValueTile label="Celkem k úhradě" value={`${Number(booking.total_price || 0).toLocaleString('cs-CZ')} Kč`} accent="#1a8a18" big
          sub={booking.subscription_id ? subTotalNote(booking.total_price, subPlan) : undefined} />
        <KeyValueTile label="Dní" value={(() => { const d = Math.max(1, Math.round((new Date(booking.end_date) - new Date(booking.start_date)) / 86400000) + 1); return `${d} ${d === 1 ? 'den' : d < 5 ? 'dny' : 'dní'}` })()} />
      </div>

      {/* Místo + pojištění */}
      <div className="mt-3 p-3 rounded-lg" style={{ background: '#f1faf7', border: '1px solid #d4e8e0' }}>
        {/* Telefon (< 640 px): adresy pod sebou — ve 2 sloupcích se adresa i tlačítka mapy lámaly po slovech */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <AddressBlock label="Přistavení" method={booking.pickup_method} address={booking.pickup_address} branchName={branchName} lat={booking.pickup_lat} lng={booking.pickup_lng} fee={pickupFee} time={isLegacyNoPickupTime(booking.pickup_time) ? 'kdykoliv 1. den' : fmtTimeHM(booking.pickup_time)} />
          <AddressBlock label="Vrácení" method={booking.return_method} address={booking.return_address} branchName={branchName} lat={booking.return_lat} lng={booking.return_lng} fee={returnFee} time={fmtTimeHM(booking.return_time)} />
          <div className="rounded-lg p-3" style={{ background: '#fff', border: '1px solid #d4e8e0' }}>
            <div className="text-xs font-extrabold uppercase tracking-wider mb-1.5" style={{ color: '#4a5a52' }}>Pojištění</div>
            <div className="text-sm font-extrabold" style={{ color: '#0f1a14' }}>
              {booking.insurance_type ? insuranceLabel(booking.insurance_type) : '—'}
            </div>
          </div>
        </div>
        <LocationShareRow sosIncidents={sosIncidents} />
      </div>

      {/* Platba — silně zvýrazněný blok */}
      <div className="mt-3 p-3 rounded-lg" style={{ background: '#f1faf7', border: '1px solid #d4e8e0' }}>
        <div className="text-xs font-extrabold uppercase tracking-wider mb-2" style={{ color: '#4a5a52' }}>Platba</div>
        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-lg p-2.5" style={{ background: '#fff', border: '1px solid #d4e8e0' }}>
            <div className="text-[11px] font-extrabold uppercase tracking-wider mb-1" style={{ color: '#4a5a52' }}>Stav platby</div>
            <div className="text-sm font-extrabold" style={{ color: payInfo.color }}>
              {payInfo.icon} {payInfo.label}
            </div>
          </div>
          <div className="rounded-lg p-2.5" style={{ background: '#fff', border: '1px solid #d4e8e0' }}>
            <div className="text-[11px] font-extrabold uppercase tracking-wider mb-1" style={{ color: '#4a5a52' }}>Způsob platby</div>
            <div className="text-sm font-extrabold flex items-center gap-1.5" style={{ color: pmInfo.tone }}>
              <span>{pmInfo.icon}</span>
              <span>{pmInfo.label}</span>
            </div>
            {cardText && (
              <div className="text-[11px] font-bold mt-0.5" style={{ color: '#4a5a52' }}>{cardText}</div>
            )}
            {booking.payment_reference && (
              <div className="text-[11px] font-bold mt-0.5" style={{ color: '#4a5a52' }}>Č. transakce: {booking.payment_reference}</div>
            )}
            {isCryptoPay && <CryptoPaymentLine bookingId={booking.id} paymentStatus={booking.payment_status} />}
            {stripeUrl && (
              <a href={stripeUrl} target="_blank" rel="noopener noreferrer" title={booking.stripe_payment_intent_id}
                className="inline-flex items-center gap-1 mt-1 text-[11px] font-extrabold rounded-btn max-lg:min-h-[30px]"
                style={{ padding: '2px 6px', background: '#ede9fe', color: '#6d28d9', textDecoration: 'none', border: '1px solid #ddd6fe' }}>
                Stripe ↗
              </a>
            )}
          </div>
          <div className="rounded-lg p-2.5" style={{ background: '#fff', border: '1px solid #d4e8e0' }}>
            <div className="text-[11px] font-extrabold uppercase tracking-wider mb-1" style={{ color: '#4a5a52' }}>Kauce</div>
            <div className="text-sm font-extrabold" style={{ color: '#0f1a14' }}>
              {booking.deposit > 0 ? `${Number(booking.deposit).toLocaleString('cs-CZ')} Kč` : '—'}
            </div>
          </div>
        </div>

        {isRefunded && (booking.stripe_refund_id || cardText) && (
          <div className="mt-3 rounded-lg p-2.5" style={{ background: '#fef2f2', border: '1px solid #fecaca' }}>
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div>
                <div className="text-[11px] font-extrabold uppercase tracking-wider mb-1" style={{ color: '#991b1b' }}>Refund (vrácení peněz)</div>
                <div className="text-sm font-extrabold" style={{ color: '#7f1d1d' }}>
                  ↩️ Vráceno na {cardText || 'původní kartu'}
                </div>
                <div className="text-[11px] font-bold mt-0.5" style={{ color: '#991b1b' }}>
                  Peníze obvykle dorazí do 5–7 pracovních dnů od refundu.
                </div>
              </div>
              {refundUrl && (
                <a href={refundUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[11px] font-extrabold rounded-btn"
                  style={{ padding: '4px 10px', background: '#ede9fe', color: '#6d28d9', textDecoration: 'none', border: '1px solid #ddd6fe' }}>
                  Stripe refund ↗
                </a>
              )}
            </div>
            {booking.stripe_refund_id && (
              <div className="text-[11px] font-mono mt-1" style={{ color: '#991b1b', wordBreak: 'break-all' }}>
                {booking.stripe_refund_id}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Příslušenství — přehledná tabulka */}
      {(bookingExtras?.length > 0 || booking.extras_price > 0 || booking.delivery_fee > 0) && (
        <div className="mt-3 p-3 rounded-lg" style={{ background: '#f1faf7', border: '1px solid #d4e8e0' }}>
          <div className="flex items-center justify-between mb-2">
            <div className="text-xs font-extrabold uppercase tracking-wider" style={{ color: '#4a5a52' }}>Příslušenství a poplatky</div>
            <div className="text-sm font-extrabold" style={{ color: '#0f1a14' }}>{Number(booking.extras_price || 0).toLocaleString('cs-CZ')} Kč</div>
          </div>
          {bookingExtras?.length > 0 && (
            <div className="rounded-lg" style={{ background: '#fff', border: '1px solid #d4e8e0' }}>
              {bookingExtras.map((ex, i) => {
                const name = ex.name || ex.extras_catalog?.name || `Extra ${i + 1}`
                const unit = Number(ex.unit_price || ex.extras_catalog?.price_per_day || 0)
                const qty = Number(ex.quantity || 1)
                return (
                  <div key={i} className="flex items-center justify-between px-3 py-1.5" style={{ borderTop: i === 0 ? 'none' : '1px solid #eef4f0', fontSize: 13 }}>
                    <span className="font-semibold" style={{ color: '#0f1a14' }}>{name}{qty > 1 ? ` × ${qty}` : ''}</span>
                    <span className="font-extrabold" style={{ color: '#1a2e22' }}>{(unit * qty).toLocaleString('cs-CZ')} Kč</span>
                  </div>
                )
              })}
            </div>
          )}
          {booking.subscription_id && (
            <div className="mt-2 text-xs font-bold" style={{ color: '#5b21b6' }}>
              Výpůjčka z předplatného: výbava je {freeInSub(subPlan)} (ceny u položek jsou běžný ceník); platí se jen přistavení / odvoz sazbou tarifu a dny navíc nad limit tarifu.
            </div>
          )}
          {booking.delivery_fee > 0 && (
            <div className="mt-2 text-xs font-bold" style={{ color: '#4a5a52' }}>
              Doručení (separátní pole): <span className="font-extrabold" style={{ color: '#0f1a14' }}>{Number(booking.delivery_fee).toLocaleString('cs-CZ')} Kč</span>
            </div>
          )}
        </div>
      )}

      {(() => {
        const cleanNotes = booking.notes ? booking.notes.replace(/Čas převzetí:\s*\d{1,2}:\d{2}\s*/gi, '').replace(/pickup_time[=:]\s*\S+\s*/gi, '').trim() : ''
        return cleanNotes ? (
          <div className="mt-3 p-3 rounded-lg" style={{ background: '#fffbeb', border: '1px solid #fde68a' }}>
            <div className="text-xs font-extrabold uppercase tracking-wider mb-1" style={{ color: '#92400e' }}>Poznámky</div>
            <div className="text-sm font-semibold" style={{ color: '#78350f' }}>{cleanNotes}</div>
          </div>
        ) : null
      })()}
      {error && <p className="mt-3 text-sm" style={{ color: '#dc2626' }}>{error}</p>}
      <div className="flex gap-3 mt-5 max-lg:flex-wrap">
        {actions.map(a => (
          <Button key={a.status} onClick={() => onAction(a)} green={a.green}
            style={a.danger ? { background: '#dc2626', color: '#fff', boxShadow: '0 4px 16px rgba(220,38,38,.25)' } : undefined}>
            {a.label}
          </Button>
        ))}
      </div>
    </Card>
  )
}

function KeyValueTile({ label, value, sub, accent, big }) {
  return (
    <div className="rounded-lg p-2.5" style={{ background: '#fff', border: '1px solid #d4e8e0' }}>
      <div className="text-[11px] font-extrabold uppercase tracking-wider mb-1" style={{ color: '#4a5a52' }}>{label}</div>
      <div className={big ? 'text-base font-extrabold' : 'text-sm font-extrabold'} style={{ color: accent || '#0f1a14' }}>{value}</div>
      {sub && <div className="text-xs font-bold mt-0.5" style={{ color: '#4a5a52' }}>{sub}</div>}
    </div>
  )
}

function insuranceLabel(t) {
  const map = { basic: 'Basic', standard: 'Standard', premium: 'Premium', plus: 'Plus' }
  return map[String(t).toLowerCase()] || t
}
