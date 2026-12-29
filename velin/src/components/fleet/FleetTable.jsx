// Tabulka flotily na desktopu (telefon a tablet = karty, pages/FleetListMobile.jsx).
import { Table, TRow, TH, TD } from '../ui/Table'
import StatusBadge from '../ui/StatusBadge'
import { NextService, UtilCell, priceLabel } from '../../pages/FleetListMobile'
import { UTIL_HINT } from '../../lib/metrics'
import { kmText, dateText } from '../../lib/format'
import { UTIL_DAYS } from './fleetListQuery'

const box = { width: 16, height: 16 }
const NO_PHOTO = '<div style="width:48px;height:36px;border-radius:6px;background:#f1faf7;display:flex;align-items:center;justify-content:center;font-size:16px;color:#1a2e22">🏍️</div>'

export default function FleetTable({ motos, util, nextService, selected, setSelected, missingAssetDocs, catLabels, onOpen, onAction }) {
  const toggle = (list, on) => {
    const next = new Map(selected)
    list.forEach(m => { if (on) next.set(m.id, m); else next.delete(m.id) })
    setSelected(next)
  }
  return (
    <Table className="[&_th]:!px-[9px] [&_td]:!px-[9px]">
      <thead>
        <TRow header>
          <TH>
            <input type="checkbox" className="accent-[#1a8a18] cursor-pointer" style={box}
              checked={motos.length > 0 && motos.every(m => selected.has(m.id))} onChange={e => toggle(motos, e.target.checked)} />
          </TH>
          <TH>Foto</TH><TH>Model</TH><TH>SPZ</TH><TH>Kategorie</TH><TH>Pobočka</TH>
          <TH>Stav</TH><TH>Cena/den</TH><TH>Nájezd</TH><TH><span title={`${UTIL_HINT} Posledních ${UTIL_DAYS} dní.`} className="whitespace-nowrap" style={{ cursor: 'help' }}>Vytížení <span className="normal-case">ⓘ</span></span></TH><TH>Pořízeno</TH><TH>Další servis</TH><TH>Akce</TH>
        </TRow>
      </thead>
      <tbody>
        {motos.map(m => {
          const thumb = m.image_url || (m.images && m.images[0]) || null
          return (
            <tr key={m.id} onClick={() => onOpen(m)} className="cursor-pointer hover:bg-[#f1faf7] transition-colors"
              style={{ borderBottom: '1px solid #d4e8e0', background: selected.has(m.id) ? '#fef9c3' : undefined }}>
              <TD>
                <input type="checkbox" className="accent-[#1a8a18] cursor-pointer" style={box}
                  checked={selected.has(m.id)} onClick={e => e.stopPropagation()} onChange={e => toggle([m], e.target.checked)} />
              </TD>
              <TD>
                {thumb ? (
                  <img src={thumb} alt={m.model} loading="lazy" decoding="async" style={{ width: 48, height: 36, objectFit: 'cover', borderRadius: 6, background: '#f1faf7' }}
                    onError={e => { e.target.style.display = 'none'; e.target.parentElement.innerHTML = NO_PHOTO }} />
                ) : (
                  <div style={{ width: 48, height: 36, borderRadius: 6, background: '#f1faf7', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, color: '#1a2e22' }}>🏍️</div>
                )}
              </TD>
              <TD bold>
                {m.sort_order != null && (
                  <span className="mr-1.5 text-xs font-extrabold rounded" style={{ padding: '1px 5px', background: '#e8fde8', color: '#1a8a18' }} title="Pořadí zobrazení na webu">#{m.sort_order}</span>
                )}
                <span>{m.model}</span>
                {missingAssetDocs.has(m.id) && (
                  <span className="ml-1 text-xs font-bold" style={{ color: '#dc2626' }} title="Chybí doklad o nabytí v majetku">!</span>
                )}
              </TD>
              <TD mono>{m.spz}</TD>
              <TD>{catLabels[m.category] || m.category || '—'}</TD>
              <TD>{m.branches?.name || '—'}</TD>
              <TD><StatusBadge status={m.status} /></TD>
              <TD mono>{priceLabel(m)}</TD>
              <TD mono>{kmText(m.mileage, m.tracking_unit)}</TD>
              <TD><UtilCell util={util} id={m.id} /></TD>
              <TD>{dateText(m.acquired_at)}</TD>
              <TD><NextService due={nextService?.[m.id]} /></TD>
              <TD>
                <button onClick={e => { e.stopPropagation(); onAction(m) }} className="rounded-btn text-sm font-extrabold uppercase cursor-pointer"
                  style={{ padding: '4px 10px', background: '#dbeafe', color: '#2563eb', border: 'none' }}>
                  Správa
                </button>
              </TD>
            </tr>
          )
        })}
        {motos.length === 0 && <TRow><TD colSpan={13}>Žádné motorky</TD></TRow>}
      </tbody>
    </Table>
  )
}
