import Button from './Button'
import { staffErr } from '../../lib/staffError'

/** Načítání — jediné kolečko pro celý Velín. */
export function Loading({ label = 'Načítám…', compact = false }) {
  return (
    <div role="status" className={`flex flex-col items-center justify-center gap-3 ${compact ? 'py-6' : 'py-16'}`}>
      <div className="animate-spin rounded-full h-8 w-8 border-t-2" style={{ borderColor: '#74FB71' }} />
      <span className="text-sm" style={{ color: '#6b7280' }}>{label}</span>
    </div>
  )
}

/** Prázdný stav: opravdu nic není (NIKDY ne po chybě načtení — na tu je LoadError). */
export function Empty({ children = 'Nic tu není.', hint = null, action = null, compact = false }) {
  return (
    <div className={`text-center ${compact ? 'py-4' : 'py-10'}`} style={{ color: '#1a2e22' }}>
      <div className="text-sm font-bold">{children}</div>
      {hint && <div className="text-sm mt-1" style={{ color: '#6b7280' }}>{hint}</div>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  )
}

/** Chyba načtení: česká věta + „Zkusit znovu“. Data na obrazovce chybí, neznamená to, že nic není. */
export function LoadError({ error, onRetry, what = 'data' }) {
  if (!error) return null
  return (
    <div role="alert" className="rounded-card p-4 mb-4 flex flex-wrap items-center gap-3" style={{ background: '#fee2e2', color: '#991b1b', border: '1px solid #fca5a5' }}>
      <div className="flex-1 min-w-[220px] text-sm"><b>Nepodařilo se načíst {what}.</b> {staffErr(error, 'Zkontrolujte připojení a zkuste to znovu.')}</div>
      {onRetry && <Button small onClick={onRetry}>Zkusit znovu</Button>}
    </div>
  )
}
