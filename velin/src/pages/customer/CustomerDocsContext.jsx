// Doklady zákazníka: přehled otevřených rezervací (co která potřebuje) a výsledek kontroly.
import { isChildMotoRow } from '../../lib/docVerification'
import { isGearBooking, GEAR_TITLE } from '../../lib/bookingKind'
import { dateText } from '../../lib/format'

const formatBookingRange = (b) => `${dateText(b?.start_date)} – ${dateText(b?.end_date)}`

// Verdikt dokladů PER rezervace (backend get_docs_gate_checklist) — `verdicts` = Map booking_id → vs
export function BookingContextBanner({ upcomingBookings, allChildOnly, hasAdultBooking, noUpcoming, verdicts }) {
  if (noUpcoming) {
    return (
      <div className="p-3 mb-3 rounded-lg text-xs" style={{ background: '#f1faf7', border: '1px solid #d4e8e0', color: '#1a2e22' }}>
        ℹ️ Zákazník nemá žádnou aktivní ani nadcházející rezervaci. Doklady ŘP + OP/Pas budou potřeba u motorek vyžadujících ŘP. Pro dětské motorky doklady nejsou potřeba, k výpůjčce výbavy stačí OP nebo pas.
      </div>
    )
  }
  return (
    <div className="p-3 mb-3 rounded-lg text-xs" style={{ background: '#f1faf7', border: '1px solid #d4e8e0', color: '#1a2e22' }}>
      <div className="font-bold mb-1">Aktivní / nadcházející rezervace ({upcomingBookings.length}):</div>
      <ul className="space-y-0.5">
        {upcomingBookings.map(b => {
          const v = verdicts?.get(b.id)
          const gear = isGearBooking(b), isChild = !gear && (v ? v.isChildMoto : isChildMotoRow(b.motorcycles))
          return (
            <li key={b.id}>
              {gear ? '👕' : isChild ? '🧒' : '🏍️'} {gear ? GEAR_TITLE : b.motorcycles?.model || 'Motorka'} · {formatBookingRange(b)} · {' '}
              <span style={{ color: isChild ? '#1a8a18' : '#1a2e22' }}>
                {gear ? 'stačí OP/pas a 18 let' : isChild ? 'dětská — bez dokladů' : 'vyžaduje ŘP + OP/Pas'}
              </span>
              {!isChild && v && (
                <span style={{ color: v.allOk ? '#1a8a18' : '#b45309' }}>
                  {' · '}{v.allOk ? '✅ doklady v pořádku' : `⚠️ ${v.reason || 'doklady neúplné'}`}
                </span>
              )}
            </li>
          )
        })}
      </ul>
      {allChildOnly && (
        <div className="mt-2" style={{ color: '#1a8a18' }}>
          🧒 Pouze dětské motorky — kódy ke kóji se uvolnily automaticky bez nutnosti dokladů.
        </div>
      )}
      {hasAdultBooking && (
        <div className="mt-2" style={{ color: '#b45309' }}>
          🏍️ Pro dospělou motorku je potřeba OP (líc + rub) nebo pas, ŘP (líc + rub), věk 18+, platnost ŘP do konce pronájmu a skupina ŘP pro motorku — jinak kódy NELZE uvolnit.
        </div>
      )}
    </div>
  )
}

const PanelBox = ({ bg, border, icon, color, title, children }) => (
  <div className="p-3 rounded-lg" style={{ background: bg, border: `1px solid ${border}` }}>
    <div className="flex items-center gap-2 max-sm:items-start">
      <span style={{ fontSize: 16 }}>{icon}</span>
      <span className="text-sm font-bold" style={{ color }}>{title}</span>
    </div>
    {children}
  </div>
)
const Note = ({ children }) => <div className="text-xs mt-2" style={{ color: '#1a2e22' }}>{children}</div>

/** Výsledek „doklady v pořádku / co chybí“ — stejný jako štítek v seznamu zákazníků, profil a rezervace (docsResult.js). */
export function DocsResultPanel({ vs, verdicts, allChildOnly, noUpcoming, motoGroupOk }) {
  const missing = Array.isArray(vs.missing) ? vs.missing : []
  const offline = vs.source === 'client' && (
    <div className="text-xs mt-2" style={{ color: '#5a6b63' }}>Kontrola na serveru je nedostupná — stav spočítán ve Velíně (bez ověření, že soubory v úložišti existují).</div>
  )
  if (allChildOnly) return (
    <PanelBox bg="#dcfce7" border="#86efac" icon="🧒" color="#1a8a18" title="Aktuální rezervace jen na dětskou motorku — kódy ke kóji byly uvolněny automaticky">
      <Note>Pro dětskou motorku není potřeba ŘP ani doklad totožnosti — kódy se uvolnily bez kontroly dokladů. Pokud si zákazník později rezervuje dospělou motorku, doklady bude muset doplnit.</Note>
    </PanelBox>
  )
  if (noUpcoming) return (
    <PanelBox bg="#f1faf7" border="#d4e8e0" icon={vs.allOk ? '✅' : 'ℹ️'} color="#1a2e22"
      title={!vs.allOk ? 'Žádná aktuální rezervace — kódy ke kóji se nyní neřeší'
        : motoGroupOk ? 'Doklady v pořádku — zákazník je připraven na jakoukoliv budoucí rezervaci' : 'Doklady v pořádku — skupiny ŘP ale stačí jen na motorky pro AM / B'}>
      {!(vs.allOk && motoGroupOk) && (
        <Note>
          Pro budoucí rezervaci dospělé motorky bude potřeba: OP (líc + rub) nebo pas, ŘP (líc + rub) s platností do konce pronájmu a skupinou pro danou motorku, datum narození (18+). Pro dětské motorky doklady nejsou potřeba.
          {missing.length > 0 && <> Teď chybí: {missing.join('; ')}.</>}
        </Note>
      )}
      {offline}
    </PanelBox>
  )
  return (
    <PanelBox bg={vs.allOk ? '#dcfce7' : '#fef3c7'} border={vs.allOk ? '#86efac' : '#fcd34d'} icon={vs.allOk ? '✅' : '⚠️'} color={vs.allOk ? '#1a8a18' : '#b45309'}
      title={vs.allOk ? 'Doklady v pořádku — kódy ke kóji mohou být uvolněny' : 'Doklady neúplné — kódy ke kóji NELZE uvolnit'}>
      {/* Co chybí = backend missing[] (get_docs_gate_checklist); u více rezervací per rezervace */}
      {!vs.allOk && (
        <ul className="mt-2 space-y-1" style={{ fontSize: 12, color: '#92400e' }}>
          {verdicts.length > 1
            ? verdicts.filter(x => !x.vs.allOk).map(x => (
              <li key={x.booking?.id || 'none'}>• {isGearBooking(x.booking) ? GEAR_TITLE : x.booking?.motorcycles?.model || 'Rezervace'} · {formatBookingRange(x.booking)}: {x.vs.reason || 'doklady neúplné'}</li>
            ))
            : missing.map(m => <li key={m}>• {m}</li>)}
          {(vs.licenseTypedOnly || vs.identityTypedOnly || vs.licenseDataOnly || vs.identityDataOnly) && (
            <li>• Čísla dokladů vypsaná ručně nebo přečtená čtečkou fotky nenahrazují — je potřeba nahrát fotky dokladů</li>
          )}
        </ul>
      )}
      {offline}
    </PanelBox>
  )
}
