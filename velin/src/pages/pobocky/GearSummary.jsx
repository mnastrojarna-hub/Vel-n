import { useState, useEffect } from 'react'
import Button from '../../components/ui/Button'
import { Empty, LoadError, Loading } from '../../components/ui/States'
import { FALLBACK_ACCESSORY_TYPES, loadAccessoryTypes } from '../BranchHelpers'
import Group from './Group'

/** Provoz: jaká výbava na pobočce je (jen přehled; počty se mění v Nastavení). */
export default function GearSummary({ accessories, loaded, error, onRetry, onEdit }) {
  const [types, setTypes] = useState(FALLBACK_ACCESSORY_TYPES)
  useEffect(() => { let alive = true; loadAccessoryTypes().then(t => { if (alive) setTypes(t) }, () => {}); return () => { alive = false } }, [])
  const total = accessories.reduce((s, a) => s + (a.quantity || 0), 0)
  const groups = types.map(t => {
    const rows = accessories.filter(a => a.type === t.key)
    const order = s => { const i = (t.sizes || []).indexOf(s); return i < 0 ? 999 : i }
    return { ...t, rows: rows.sort((a, b) => order(a.size) - order(b.size)), sum: rows.reduce((s, a) => s + (a.quantity || 0), 0) }
  }).filter(g => g.rows.length)
  return (
    <Group title="Výbava na pobočce" summary={loaded && !error && <span className="text-[13px]" style={{ color: '#4a6357' }}>{total} ks</span>}
      action={<Button small onClick={onEdit}>Upravit počty</Button>}>
      <LoadError error={error} what="výbavu pobočky" onRetry={onRetry} />
      {!loaded ? <Loading compact /> : groups.length === 0 && !error ? <Empty compact>Na pobočce není zapsaná žádná výbava.</Empty> : (
        <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(240px, 100%), 1fr))' }}>
          {groups.map(g => (
            <div key={g.key} className="rounded-lg text-sm" style={{ padding: '8px 10px', background: '#f8fcfa', border: '1px solid #d4e8e0' }}>
              <div className="flex justify-between"><b style={{ color: '#0f1a14' }}>{g.label}</b><span style={{ color: '#4a6357' }}>{g.sum} ks</span></div>
              <div className="flex flex-wrap gap-x-2.5 text-[13px]" style={{ color: '#4a6357' }}>
                {g.rows.map(a => <span key={a.id || a.size}>{a.size} <b style={{ color: a.quantity > 0 ? '#1a2e22' : '#dc2626' }}>{a.quantity || 0}</b></span>)}
              </div>
            </div>
          ))}
        </div>
      )}
    </Group>
  )
}
