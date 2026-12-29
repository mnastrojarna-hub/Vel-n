import { useState, useCallback } from 'react'
import MktFunnel from '../marketing/MktFunnel'
import { num } from '../marketing/mktUi'
import { pct1 } from '../marketing/mktStats'

// Cesta k rezervaci na webu — kde zákazníci odpadají (společný základ marketing/MktFunnel.jsx).
//
// Od 6. 7. 2026 se na webu platí PŘED nahráním dokladů. Dřívější rezervace prošly opačným postupem, proto jde
// obě skupiny ukázat zvlášť — jinak se v jednom přehledu míchají a čísla nejsou srovnatelná.
const CHANGE_AT = new Date('2026-07-06T00:00:00')
const PHASES = [
  { key: 'all', label: 'Vše' },
  { key: 'before', label: 'Před 6. 7. 2026 (doklady před platbou)' },
  { key: 'after', label: 'Od 6. 7. 2026 (platba před doklady)' },
]
const T = {
  started: 'Zahájené rezervace', empty: 'Žádná rezervace na webu', whereTitle: 'Na jakém zařízení nedokončili', byTitle: 'Stav podle zařízení', docsSub: 'krok 3 — doklady po platbě',
  steps: m => [
    { label: 'Krok 1: vybral motorku a termín', value: m.total, color: '#1a2e22' },
    { label: 'Krok 2: zvolil platbu', value: m.gateway, color: '#f59e0b' },
    { label: 'Krok 2 dokončen: zaplatil', value: m.paid, color: '#7c3aed' },
    { label: 'Krok 3 dokončen: zaplatil a nahrál doklady', value: m.byStage.paid_docs_done, color: '#16a34a', missing: 'zatím nenahrálo' },
  ],
  tile: m => ({ label: 'Z těch, kdo zvolili platbu, zaplatilo', value: pct1(m.paid, m.gateway), sub: `${num(m.paid)} z ${num(m.gateway)}` }),
  docsTile: m => ({ label: 'Zvolil platbu, ale nezaplatil', value: num(m.byStage.gateway_unpaid), sub: 'platba nedokončená' }),
  ratio: u => (u.pc > 0 ? `Mobil proti počítači ${num(u.mobile)} : ${num(u.pc)} — na mobilu ${num(u.mobile / u.pc, 2)}× tolik.` : ''),
  about: 'Rezervace na webu vzniká hned po výběru motorky a termínu, proto jde vidět i ty, kdo to vzdali před platbou.',
}

export default function WebRezervacniFunnel({ range }) {
  const [phase, setPhase] = useState('all')
  // rezervace bez data se počítá k dřívějšímu postupu
  const inPhase = useCallback((t) => (phase === 'all' ? true : !t || isNaN(t) ? phase === 'before' : phase === 'before' ? t < CHANGE_AT : t >= CHANGE_AT), [phase])
  const bar = (
    <div className="flex items-center gap-2 flex-wrap mb-3" role="group" aria-label="Postup na webu">
      <span className="text-xs font-bold" style={{ color: '#6b7280' }}>Postup na webu:</span>
      {PHASES.map(p => (
        <button key={p.key} type="button" aria-pressed={phase === p.key} onClick={() => setPhase(p.key)} className="rounded-btn text-xs font-extrabold cursor-pointer px-3 py-1.5 max-lg:min-h-[40px]"
          style={{ border: '1px solid #d4e8e0', background: phase === p.key ? '#74FB71' : '#fff', color: '#1a2e22' }}>{p.label}</button>
      ))}
    </div>
  )
  const note = phase === 'all' ? '' : `Ukazují se jen rezervace založené ${phase === 'before' ? 'před 6. 7. 2026' : 'od 6. 7. 2026'}.${phase === 'before' && range && range.from >= '2026-07-06' ? ' Zvolené období začíná později — nahoře nastavte delší.' : ''}`
  return <MktFunnel source="web" range={range} T={T} inPhase={inPhase} phaseBar={bar} phaseNote={note} />
}
