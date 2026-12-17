import { useState, useEffect } from 'react'
import { subscribeCryptoBadge } from './cryptoBadgeStore'

// Odznak na záložce „Krypto“: počet věcí k vyřešení; „!“ při vratce po lhůtě / nefunkční synchronizaci.
// Dokud databázová část neexistuje, nevykreslí nic.
export default function CryptoBadge() {
  const [b, setB] = useState({ count: 0, alert: false })
  useEffect(() => subscribeCryptoBadge(setB), [])
  if (!b.count && !b.alert) return null
  return (
    <span className="ml-1.5 inline-flex items-center justify-center rounded-full font-extrabold align-middle"
      title={b.count ? `${b.count} krypto plateb / vratek k vyřešení` : 'Krypto platby vyžadují pozornost'}
      style={{ minWidth: 18, height: 18, padding: '0 5px', fontSize: 10, background: '#dc2626', color: '#fff' }}>
      {b.count || '!'}
    </span>
  )
}
