import { Link } from 'react-router-dom'
import { dateTimeText } from '../../lib/format'
import { safeHttpUrl } from '../../lib/htmlEscape'

export const OUTCOMES = {
  booking_created: { label: 'Rezervace', color: '#166534' }, view: { label: 'Prohlížení', color: '#6b7280' }, quote: { label: 'Zjištění ceny', color: '#b45309' },
  error: { label: 'Chyba', color: '#dc2626' }, rate_limited: { label: 'Příliš mnoho dotazů', color: '#7c3aed' },
}

const Field = ({ label, children }) => (
  <div>
    <div className="text-xs font-bold uppercase tracking-wide" style={{ color: '#6b7280' }}>{label}</div>
    <div className="text-sm font-semibold" style={{ color: '#1a2e22', overflowWrap: 'anywhere' }}>{children ?? '—'}</div>
  </div>
)

/** Celá konverzace v panelu zprava. `src` = web | app. */
export default function ConversationDrawer({ row, src, messages, started, last, onClose }) {
  const ctx = row.page_context || {}
  return (
    <div onClick={onClose} className="fixed inset-0 flex justify-end" style={{ background: 'rgba(15,26,20,.45)', zIndex: 100 }}>
      <div role="dialog" aria-modal="true" onClick={e => e.stopPropagation()} className="h-screen max-lg:h-[100dvh] bg-white overflow-y-auto" style={{ width: 'min(640px, 100vw)', boxShadow: '-12px 0 32px rgba(0,0,0,.2)' }}>
        <div className="sticky top-0 flex items-center justify-between gap-3" style={{ background: '#1a2e22', color: '#74FB71', padding: '12px 18px', zIndex: 1 }}>
          <div className="font-extrabold min-w-0" style={{ overflowWrap: 'anywhere' }}>{src === 'app' ? row.person?.full_name || row.person?.email || 'Zákazník' : 'Návštěvník webu'}</div>
          <button type="button" onClick={onClose} aria-label="Zavřít" className="cursor-pointer min-w-[40px] min-h-[40px]" style={{ background: 'none', border: 'none', color: '#74FB71', fontSize: 22 }}>✕</button>
        </div>
        <div style={{ padding: 18 }}>
          <div className="grid grid-cols-2 gap-3 mb-4">
            <Field label="Začátek">{dateTimeText(started)}</Field>
            <Field label="Naposledy">{dateTimeText(last)}</Field>
            <Field label="Zpráv">{row.message_count ?? messages.length}</Field>
            <Field label="Rezervace">{row.booking_id ? <Link to={`/rezervace/${row.booking_id}`} className="underline" style={{ color: '#1a8a18' }}>Otevřít rezervaci</Link> : '—'}</Field>
            {src === 'web' && <Field label="Jazyk">{row.lang || '—'}</Field>}
            {src === 'web' && <Field label="Výsledek">{OUTCOMES[row.outcome]?.label || row.outcome || '—'}</Field>}
            {src === 'web' && <Field label="Číslo návštěvy">{row.session_id || '—'}</Field>}
            {src === 'app' && <Field label="E-mail">{row.person?.email || '—'}</Field>}
            {src === 'app' && <Field label="Nadpis">{row.title || '—'}</Field>}
          </div>
          {(ctx.url || ctx.path || ctx.type) && (
            <div className="rounded-card text-sm mb-4 space-y-1" style={{ background: '#f1faf7', padding: 12, overflowWrap: 'anywhere' }}>
              <div className="font-bold" style={{ color: '#1a2e22' }}>Na které stránce psal</div>
              {ctx.url && <div>Adresa: <a href={safeHttpUrl(ctx.url) || undefined} target="_blank" rel="noopener noreferrer" className="underline" style={{ color: '#1a8a18' }}>{ctx.url}</a></div>}
              {!ctx.url && ctx.path && <div>Adresa: {ctx.path}</div>}
              {ctx.type && <div>Druh stránky: {ctx.type}</div>}
              {ctx.h1 && <div>Nadpis stránky: {ctx.h1}</div>}
              {ctx.moto_id && <div>Motorka: <Link to={`/flotila/${ctx.moto_id}`} className="underline" style={{ color: '#1a8a18' }}>otevřít detail</Link></div>}
              {ctx.selection && <div>Označený text: „{ctx.selection}“</div>}
            </div>
          )}
          <div className="flex flex-col gap-2.5">
            {messages.map((m, i) => {
              const mine = m.role === 'user'
              return (
                <div key={i} className="text-sm" style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '88%', background: mine ? '#1a2e22' : '#f1faf7', color: mine ? '#fff' : '#1a2e22', padding: '10px 14px', borderRadius: 12, lineHeight: 1.5, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                  <div className="text-xs font-bold mb-1" style={{ opacity: .7 }}>{mine ? 'Zákazník' : 'AI'}</div>
                  {m.text}
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
