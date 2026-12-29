// Panel vybraného dne v kalendáři všech rezervací: obsazenost poboček, rezervace dne, volné motorky a motorky mimo provoz.
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import StatusBadge, { displayBookingStatus } from '../../components/ui/StatusBadge'
import Card from '../../components/ui/Card'
import { effBranchId } from '../../lib/bookingBranch'
import { isGearBooking } from '../../lib/bookingKind'
import { czk } from '../../lib/format'
import { GearItemCell } from './GearBookingParts'

const dm = (v, y) => (v ? new Date(v).toLocaleDateString('cs-CZ', { day: 'numeric', month: 'numeric', ...(y ? { year: 'numeric' } : {}) }) : '')

function MotoRow({ m, free, onOpen }) {
  return (
    <div onClick={onOpen} className="p-3 rounded-lg cursor-pointer hover:ring-2 hover:ring-[#74FB71] transition-all"
      style={free ? { background: '#f0fdf4', border: '1px solid #bbf7d0' } : { background: '#fffbeb', border: '1px solid #fde68a' }}>
      <div className="flex items-center gap-2 max-lg:flex-wrap max-lg:gap-y-0.5">
        <span className="font-bold text-sm">{m.model}</span>
        <span className="text-sm font-mono" style={{ color: '#1a2e22' }}>{m.spz}</span>
      </div>
      {/* mobil/tablet: zalomit (pobočka a „Detail flotily“ se jinak mačkaly do 2 řádků) */}
      <div className="flex items-center gap-2 mt-1 max-lg:flex-wrap max-lg:gap-y-1">
        {free ? <span className="inline-block rounded-btn text-[9px] max-lg:text-[11px] font-extrabold tracking-wide uppercase" style={{ padding: '2px 6px', background: '#dcfce7', color: '#15803d' }}>Volná</span>
          : <StatusBadge status={m.status} />}
        {m.branches?.name && <span className="text-sm" style={{ color: '#1a2e22' }}>{m.branches.name}</span>}
        <span className="text-sm ml-auto max-lg:whitespace-nowrap" style={{ color: '#3dba3a' }}>Detail flotily →</span>
      </div>
    </div>
  )
}

const Heading = ({ children, color }) => <div className="text-sm font-extrabold uppercase tracking-wide mt-3 mb-1" style={{ color }}>{children}</div>

/** `perBranch` = [{ id, name, busy, total, off }]; `free` / `off` = motorky dne bez rezervace; `motoStatus` = stav motorky dne (jen dnes a dál). */
export default function GlobalCalendarDay({ title, bookings, perBranch, free, off, motoStatus, branchId, branchNameOf }) {
  const navigate = useNavigate()
  const [showFree, setShowFree] = useState(false)
  return (
    <Card>
      <h3 className="text-sm font-extrabold mb-3" style={{ color: '#0f1a14' }}>{title}</h3>
      {perBranch.length > 0 && (
        <div className="flex flex-wrap gap-2 mb-3">
          {perBranch.map(x => (
            <span key={x.id} className="inline-block rounded-btn text-sm font-bold" style={{ padding: '3px 10px', background: '#f1faf7', border: '1px solid #d4e8e0', color: '#1a2e22' }}>
              {x.name}: <b>{x.busy}/{x.total}</b> obsazeno{x.off > 0 && <span style={{ color: '#b45309' }}> · {x.off} mimo provoz</span>}
            </span>
          ))}
        </div>
      )}
      <label className="flex items-center gap-2 cursor-pointer mb-3 pb-3" style={{ borderBottom: '1px solid #d4e8e0' }}>
        <input type="checkbox" checked={showFree} onChange={e => setShowFree(e.target.checked)} className="accent-[#1a8a18]" />
        <span className="text-sm font-extrabold uppercase tracking-wide" style={{ color: showFree ? '#1a8a18' : '#1a2e22' }}>Zobrazit volné motorky{off.length > 0 ? ' a motorky v servisu' : ''}</span>
      </label>
      {bookings.length === 0 && !showFree && <p className="mb-2" style={{ color: '#1a2e22', fontSize: 13 }}>Žádné rezervace v tento den</p>}
      <div className="space-y-2">
        {bookings.map(b => (
          <div key={b.id} className="p-3 rounded-lg" style={{ background: '#f1faf7' }}>
            <div className="flex items-center gap-2 mb-1 max-lg:flex-wrap max-lg:gap-y-1">
              {isGearBooking(b) ? <GearItemCell b={b} /> : (<>
                <span className="font-bold text-sm">{b.motorcycles?.model || '—'}</span>
                <span className="text-sm font-mono" style={{ color: '#1a2e22' }}>{b.motorcycles?.spz}</span>
              </>)}
              <StatusBadge status={displayBookingStatus(b)} />
              {/* rezervace na motorce, která je teď v servisu / dočasně vyřazená */}
              {motoStatus(b.moto_id) && <span title="Současný stav motorky"><StatusBadge status={motoStatus(b.moto_id)} /></span>}
              {!branchId && effBranchId(b) && <span className="text-[11px] font-extrabold px-1.5 py-0.5 rounded-btn" style={{ background: '#e0f2fe', color: '#0369a1' }}>{branchNameOf[effBranchId(b)] || 'Pobočka'}</span>}
              {b.is_test && <span className="text-[9px] font-extrabold px-1.5 py-0.5 rounded-btn" title="Testovací rezervace (obsazenost kalendáře)" style={{ background: '#f3e8ff', color: '#7c3aed' }}>TEST</span>}
            </div>
            <div className="text-sm" style={{ color: '#1a2e22' }}>
              {b.profiles?.full_name || 'Zákazník'}
              <span className="ml-2" style={{ color: '#1a2e22' }}>{dm(b.start_date)} → {dm(b.end_date, true)}</span>
            </div>
            {b.trailer_moto_id && <div className="text-sm mt-1" style={{ color: '#1a2e22' }}>🛻 + Vozík: {b.trailer?.model || '—'} {b.trailer?.spz || ''}</div>}
            {!!b.total_price && <div className="text-sm font-bold mt-1" style={{ color: '#3dba3a' }}>{czk(b.total_price)}</div>}
          </div>
        ))}
        {showFree && (free.length === 0
          ? <p style={{ color: '#1a2e22', fontSize: 12, marginTop: 8 }}>Žádné volné motorky</p>
          : <><Heading color="#1a8a18">Volné motorky ({free.length})</Heading>
            {free.map(m => <MotoRow key={m.id} m={m} free onOpen={() => navigate(`/flotila/${m.id}`)} />)}</>)}
        {/* seznam se rozbalí spolu s volnými, jinak jen počet (v zimě je v servisu většina flotily) */}
        {off.length > 0 && <>
          <Heading color="#b45309">🔧 V servisu nebo vyřazené: {off.length}</Heading>
          {showFree && off.map(m => <MotoRow key={m.id} m={m} onOpen={() => navigate(`/flotila/${m.id}`)} />)}
        </>}
      </div>
    </Card>
  )
}
