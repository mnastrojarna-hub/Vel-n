import { Table, TRow, TH, TD } from '../components/ui/Table'
import { kmText } from '../lib/format'
import { SmallBtn } from './BranchHelpers'

/** Seznam tras na počítači; na telefonu a tabletu místo něj TrasyRouteCards (stejné vlastnosti). */
export default function TrasyTabulka({ rows, filtered, selected, setSelected, toggleSel, poiCounts, reviewStats, openingRoute, onOpen, onToggleActive, onDelete, onReviews, typeLabel, emptyText }) {
  return (
    <Table>
      <thead>
        <TRow header>
          <TH>
            <input type="checkbox" title="Vybrat vše (dle filtru)"
              checked={filtered.length > 0 && filtered.every(r => selected.has(r.id))}
              onChange={e => setSelected(e.target.checked ? new Set(filtered.map(r => r.id)) : new Set())} />
          </TH>
          <TH>Náhled</TH><TH>Název</TH><TH>Typ</TH><TH>Délka</TH>
          <TH>Body zájmu</TH><TH>Recenze</TH><TH>Stav</TH><TH>Akce</TH>
        </TRow>
      </thead>
      <tbody>
        {rows.map(r => (
          <tr key={r.id}
            className="cursor-pointer hover:bg-[#f1faf7] transition-colors"
            style={{ borderBottom: '1px solid #d4e8e0', opacity: r.is_active ? 1 : 0.5 }}
            onClick={() => onOpen(r)}>
            <TD>
              <input type="checkbox" checked={selected.has(r.id)}
                onClick={e => e.stopPropagation()}
                onChange={() => toggleSel(r.id)} />
            </TD>
            <TD>
              {r.cover_image ? (
                <img src={r.cover_image} alt={r.name} loading="lazy"
                  style={{ width: 56, height: 38, objectFit: 'cover', borderRadius: 8, border: '1px solid #d4e8e0' }}
                  onError={e => { e.target.style.opacity = 0.3 }} />
              ) : (
                <div style={{ width: 56, height: 38, borderRadius: 8, background: '#e2f5ec', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18 }}>🛣️</div>
              )}
            </TD>
            <TD bold>
              {r.name}
              {Array.isArray(r.countries) && r.countries.length > 0 && (
                <div className="flex gap-1 flex-wrap mt-1">
                  {r.countries.map(c => (
                    <span key={c} className="inline-block rounded-btn text-[9px] font-bold"
                      style={{ padding: '1px 6px', background: '#eef2ff', color: '#4338ca' }}>{c}</span>
                  ))}
                </div>
              )}
            </TD>
            <TD>{typeLabel[r.route_type] || r.route_type || '—'}</TD>
            <TD bold>{r.distance_km ? kmText(r.distance_km) : '—'}</TD>
            <TD>
              <span className="font-bold" style={{ color: poiCounts[r.id] > 0 ? '#8b5cf6' : '#1a2e22' }}>
                {poiCounts[r.id] || 0}
              </span>
            </TD>
            <TD>
              <button onClick={e => { e.stopPropagation(); onReviews(r) }}
                className="cursor-pointer text-sm font-bold" style={{ background: 'none', border: 'none', color: reviewStats[r.id] ? '#f59e0b' : '#6b8f7b' }}
                title="Zobrazit / moderovat recenze">
                {reviewStats[r.id] ? `★ ${reviewStats[r.id].avg} (${reviewStats[r.id].count})` : '—'}
              </button>
            </TD>
            <TD>
              <span className="inline-block rounded-btn text-[9px] font-extrabold tracking-wide uppercase"
                style={{ padding: '3px 8px', background: r.is_active ? '#dcfce7' : '#fee2e2', color: r.is_active ? '#1a8a18' : '#dc2626' }}>
                {r.is_active ? 'Publikováno' : 'Skryto'}
              </span>
            </TD>
            <TD>
              <div className="flex gap-1" onClick={e => e.stopPropagation()}>
                <SmallBtn color="#2563eb" onClick={() => onOpen(r)}>
                  {openingRoute === r.id ? 'Otevírám…' : 'Upravit'}
                </SmallBtn>
                <SmallBtn color={r.is_active ? '#b45309' : '#1a8a18'} onClick={() => onToggleActive(r)}>
                  {r.is_active ? 'Skrýt' : 'Publikovat'}
                </SmallBtn>
                <SmallBtn color="#dc2626" onClick={() => onDelete(r)}>Smazat</SmallBtn>
              </div>
            </TD>
          </tr>
        ))}
        {!rows.length && <TRow><TD colSpan={9}>{emptyText}</TD></TRow>}
      </tbody>
    </Table>
  )
}
