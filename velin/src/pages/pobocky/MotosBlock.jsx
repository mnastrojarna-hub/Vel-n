import { Link } from 'react-router-dom'
import Button from '../../components/ui/Button'
import { Empty, LoadError } from '../../components/ui/States'
import { STATUS_MAP } from '../../components/ui/StatusBadge'
import { kmText, plural } from '../../lib/format'
import { useIsMobile } from '../../hooks/useIsMobile'
import Group from './Group'
import { bayLimits, useMotoBays } from './useMotoBays'

// ─── Provoz: motorky na pobočce a v které kóji stojí ───
const Note = ({ red, children }) => <div className="rounded-lg mb-2 text-sm" style={{ padding: '8px 10px', background: red ? '#fee2e2' : '#fef3c7', color: red ? '#dc2626' : '#b45309' }}>{children}</div>
const bayList = set => [...set].map(n => `#${n}`).join(', ')

export default function MotosBlock({ motos, error, onRefresh, selfService, doors }) {
  const isMobile = useIsMobile()   // telefon a tablet: větší šipky, řádek motorky na víc řádků
  const { bays, limit } = bayLimits(selfService, doors)
  const { saving, sorted, commit, swap, autoAssign } = useMotoBays({ motos, limit, onRefresh })
  const used = sorted.map(m => m.box_number).filter(n => n != null)
  const dup = new Set(used.filter((n, i) => used.indexOf(n) !== i))       // dvě motorky v jedné kóji = špatné kódy i dveře
  const out = new Set(used.filter(n => n < 1 || n > limit))
  const known = new Set((doors || []).filter(d => d.door_kind === 'motorcycle').map(d => Number(d.box_number)))
  const noDoor = new Set(selfService && known.size ? used.filter(n => n >= 1 && n <= limit && !known.has(n)) : [])
  const arrow = isMobile ? { width: 36, height: 36, background: '#f1faf7', borderRadius: 8, lineHeight: '36px', fontSize: 14, padding: 0 } : { padding: 0, fontSize: 10, lineHeight: '12px' }

  return (
    <Group title="Motorky a kóje"
      summary={!error && <span className="text-[13px]" style={{ color: '#4a6357' }}>{selfService ? `${motos.length} z ${bays} kójí` : `${plural(motos.length, 'motorka', 'motorky', 'motorek')} (nejvýš ${bays})`}</span>}
      action={sorted.some(m => m.box_number == null) && <Button small disabled={saving} onClick={autoAssign}>Přidělit čísla kójí</Button>}>
      <LoadError error={error} what="motorky pobočky" onRetry={onRefresh} />
      {!error && motos.length === 0 && <Empty compact>Na pobočce teď nejsou žádné motorky.</Empty>}
      {motos.length > 0 && selfService && <p className="text-[13px] mb-2" style={{ color: '#4a6357' }}>Změna kóje kód nemění — zákazník zadá stejný kód a jednotka otevře novou kóji.</p>}
      {motos.length > limit && <Note red>Na pobočce je {motos.length} motorek, ale jen {limit} kójí. Přebytečné přesuňte na jinou pobočku.</Note>}
      {dup.size > 0 && <Note>V kóji {bayList(dup)} je zapsáno víc motorek — zákazník by dostal kód k cizím dveřím. Opravte čísla kójí.</Note>}
      {out.size > 0 && <Note>Kóje {bayList(out)} je mimo rozsah 1–{limit} této pobočky.</Note>}
      {noDoor.size > 0 && <Note>Kóje {bayList(noDoor)} nemá založené dveře, jednotka ji neotevře. Doplní se v části Technik → Dveře.</Note>}
      <div className="space-y-1">
        {sorted.map((m, i) => {
          const st = STATUS_MAP[m.status] || STATUS_MAP.active
          const empty = m.box_number == null
          return (
            <div key={m.id} className="flex items-center text-sm gap-1 max-lg:flex-wrap" style={{ padding: '6px 8px', background: i % 2 === 0 ? '#f8fcfa' : '#fff', borderRadius: 8 }}>
              {/* Telefon (max-sm:order-*): 1. řádek kóje + šipky + pole, 2. model + SPZ, 3. km + stav */}
              <div className="flex items-center gap-0.5 mr-1 max-sm:order-1" style={{ minWidth: 70 }}>
                <span className="font-mono font-extrabold text-sm" style={{ color: empty ? '#dc2626' : '#1a2e22', background: empty ? '#fee2e2' : '#dcfce7', padding: '2px 6px', borderRadius: 6, minWidth: 32, textAlign: 'center' }}>{empty ? '—' : `#${m.box_number}`}</span>
                <span className="flex flex-col max-lg:flex-row max-lg:gap-1 max-lg:ml-1" style={{ lineHeight: 0 }}>
                  <button type="button" onClick={() => swap(i, i - 1)} disabled={i === 0 || saving} aria-label="Posunout nahoru" title="Posunout nahoru"
                    className="cursor-pointer border-none bg-transparent" style={{ ...arrow, color: i === 0 ? '#ccc' : '#1a2e22' }}>▲</button>
                  <button type="button" onClick={() => swap(i, i + 1)} disabled={i === sorted.length - 1 || saving} aria-label="Posunout dolů" title="Posunout dolů"
                    className="cursor-pointer border-none bg-transparent" style={{ ...arrow, color: i === sorted.length - 1 ? '#ccc' : '#1a2e22' }}>▼</button>
                </span>
              </div>
              <Link to={`/flotila/${m.id}`} className="font-bold max-sm:order-4 hover:underline" style={{ color: '#0f1a14' }}>{m.model}</Link>
              <span className="ml-1 font-mono text-sm max-sm:order-5" style={{ color: '#1a2e22' }}>{m.spz || '—'}</span>
              <span className="hidden max-sm:block max-sm:order-3 basis-full h-0" aria-hidden />
              <span className="hidden max-sm:block max-sm:order-6 basis-full h-0" aria-hidden />
              <span className="ml-auto mr-2 text-sm max-sm:order-7 max-sm:ml-0" style={{ color: '#1a2e22' }}>{m.mileage ? kmText(m.mileage, m.tracking_unit) : ''}</span>
              <span className="inline-block rounded-btn text-[11px] font-extrabold tracking-wide uppercase max-sm:order-8" style={{ padding: '2px 8px', background: st.bg, color: st.color }}>{st.label}</span>
              <input key={`box-${m.id}-${m.box_number ?? 'x'}`} type="number" min="1" max={limit} placeholder="Kóje" defaultValue={m.box_number ?? ''} disabled={saving}
                aria-label={`Kóje motorky ${m.model}`} title={`Číslo kóje (1–${limit}). Prázdné = motorka bez kóje.`}
                className="rounded-btn text-sm outline-none font-mono ml-1 max-lg:min-h-[36px] max-sm:order-2 max-sm:ml-auto"
                style={{ width: isMobile ? 64 : 54, padding: '2px 4px', textAlign: 'center', background: empty ? '#fffbeb' : '#f1faf7', border: `1px solid ${empty ? '#fbbf24' : '#d4e8e0'}` }}
                onKeyDown={e => { if (e.key === 'Enter') e.target.blur() }}
                onBlur={e => { if (String(e.target.value ?? '').trim() !== (empty ? '' : String(m.box_number))) commit(m.id, e.target.value) }} />
            </div>
          )
        })}
      </div>
    </Group>
  )
}
