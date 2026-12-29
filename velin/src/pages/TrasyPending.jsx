import Button from '../components/ui/Button'
import { LoadError } from '../components/ui/States'

/** Trasy a místa, která navrhli zákazníci z appky a čekají na schválení. */
export default function TrasyPending({ pendingRoutes, pendingPois, error, onRetry, onOpenRoute, onRejectRoute, onPoiStatus }) {
  if (error) return <LoadError error={error} onRetry={onRetry} what="návrhy zákazníků ke schválení" />
  if (!pendingRoutes.length && !pendingPois.length) return null
  return (
    <div className="mb-5 rounded-card" style={{ background: '#fff7ed', border: '1px solid #fdba74', padding: 14 }}>
      <div className="text-sm font-extrabold mb-3" style={{ color: '#b45309' }}>
        Návrhy zákazníků ke schválení ({pendingRoutes.length + pendingPois.length})
      </div>

      {pendingRoutes.map(r => (
        <div key={r.id} className="flex items-center gap-3 mb-2 rounded-btn max-sm:flex-wrap max-sm:!rounded-[14px]" style={{ background: '#fff', padding: '8px 10px', border: '1px solid #fed7aa' }}>
          <span className="text-xs font-bold" style={{ background: '#8b5cf6', color: '#fff', padding: '2px 7px', borderRadius: 6 }}>TRASA</span>
          <div className="flex-1 min-w-0">
            <div className="text-sm font-bold truncate" style={{ color: '#1a2e22' }}>{r.name}</div>
            {r.mapy_url && <a href={r.mapy_url} target="_blank" rel="noreferrer" className="text-xs underline truncate block max-lg:py-1.5" style={{ color: '#2563eb' }}>{r.mapy_url}</a>}
          </div>
          <div className="flex items-center gap-3 basis-full justify-end sm:contents">
            <Button small className="max-lg:min-h-[36px]" onClick={() => onOpenRoute(r)}>Otevřít & doplnit</Button>
            <button onClick={() => onRejectRoute(r)} className="text-xs font-bold cursor-pointer max-lg:min-h-[36px] max-lg:px-2" style={{ background: 'none', border: 'none', color: '#dc2626' }}>Zamítnout</button>
          </div>
        </div>
      ))}

      {pendingPois.map(p => (
        <div key={p.id} className="flex items-center gap-3 mb-2 rounded-btn max-sm:flex-wrap max-sm:!rounded-[14px]" style={{ background: '#fff', padding: '8px 10px', border: '1px solid #fed7aa' }}>
          {p.image_url
            ? <img src={p.image_url} alt={p.name} style={{ width: 44, height: 44, objectFit: 'cover', borderRadius: 8 }} onError={e => { e.target.style.opacity = 0.3 }} />
            : <div style={{ width: 44, height: 44, borderRadius: 8, background: '#e2f5ec', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>📍</div>}
          <span className="text-xs font-bold" style={{ background: '#1a8a18', color: '#fff', padding: '2px 7px', borderRadius: 6 }}>BOD</span>
          <div className="flex-1 min-w-0">
            <div className="text-sm font-bold truncate" style={{ color: '#1a2e22' }}>{p.name}</div>
            <div className="text-xs" style={{ color: '#6b8f7b' }}>
              {p.description ? `${p.description.slice(0, 60)} · ` : ''}{Number(p.lat).toFixed(4)}, {Number(p.lng).toFixed(4)}
            </div>
          </div>
          <div className="flex items-center gap-3 basis-full justify-end sm:contents">
            <Button small green className="max-lg:min-h-[36px]" onClick={() => onPoiStatus(p, 'approved')}>Schválit</Button>
            <button onClick={() => onPoiStatus(p, 'rejected')} className="text-xs font-bold cursor-pointer max-lg:min-h-[36px] max-lg:px-2" style={{ background: 'none', border: 'none', color: '#dc2626' }}>Zamítnout</button>
          </div>
        </div>
      ))}
    </div>
  )
}
