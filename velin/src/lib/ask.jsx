import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import ConfirmDialog from '../components/ui/ConfirmDialog'
import Button from '../components/ui/Button'

// Okna přímo ve stránce — náhrada window.confirm / alert / prompt. Na iPhonu (Safari) přestanou okna prohlížeče
// fungovat po návratu tlačítkem Zpět: window.confirm pak mlčky vrací „ne“ a tlačítko vypadá, že nic nedělá.
//   if (!(await ask('Opravdu?', { danger: true }))) return
//   await tell('Uloženo.')
//   const duvod = await askText('Proč se rezervace ruší?')     // null = zrušeno
const mount = (render) => new Promise((resolve) => {
  const el = document.createElement('div')
  document.body.appendChild(el)
  const root = createRoot(el)
  root.render(render((value) => { root.unmount(); el.remove(); resolve(value) }))
})
const lines = (message) => String(message ?? '').split('\n').filter(Boolean)
  .map((t, i) => <span key={i} style={{ display: 'block', marginTop: i ? 8 : 0 }}>{t}</span>)

/** Potvrzení → true / false. `confirmLabel` = text tlačítka („Spustit kampaň“ místo „Potvrdit“). */
export function ask(message, { title = 'Potvrzení', danger = false, confirmLabel, cancelLabel } = {}) {
  return mount(done => (
    <ConfirmDialog open title={title} danger={danger} confirmLabel={confirmLabel} cancelLabel={cancelLabel} message={lines(message)}
      onConfirm={() => done(true)} onCancel={() => done(false)} />
  ))
}

/** Hláška s jedním tlačítkem. `danger` = chyba. */
export function tell(message, { title, danger = false } = {}) {
  return mount(done => (
    <ConfirmDialog open title={title || (danger ? 'Nepovedlo se' : 'Hotovo')} danger={danger} message={lines(message)}
      confirmLabel="Rozumím" hideCancel onConfirm={() => done(true)} onCancel={() => done(true)} />
  ))
}

function TextAsk({ message, title, initial, placeholder, required, multiline, confirmLabel, done }) {
  const [v, setV] = useState(initial)
  const ok = !required || v.trim()
  const submit = () => { if (ok) done(v) }
  const F = multiline ? 'textarea' : 'input'
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(15,26,20,.45)' }}>
      <div role="dialog" aria-modal="true" className="bg-white rounded-card shadow-card" style={{ padding: 28, width: 460, maxWidth: '95vw' }}>
        <h3 className="font-extrabold uppercase tracking-wide mb-2" style={{ fontSize: 14, color: '#0f1a14' }}>{title}</h3>
        <div className="mb-3" style={{ fontSize: 13, color: '#1a2e22', lineHeight: 1.6 }}>{lines(message)}</div>
        <F autoFocus value={v} onChange={e => setV(e.target.value)} placeholder={placeholder} rows={multiline ? 4 : undefined}
          onKeyDown={e => { if (e.key === 'Enter' && !multiline) submit(); if (e.key === 'Escape') done(null) }}
          className="w-full rounded-btn text-sm outline-none mb-5" style={{ padding: '10px 14px', background: '#f1faf7', border: '1px solid #d4e8e0', borderRadius: multiline ? 14 : undefined }} />
        <div className="flex gap-3 justify-end">
          <Button onClick={() => done(null)}>Zrušit</Button>
          <Button green disabled={!ok} onClick={submit}>{confirmLabel}</Button>
        </div>
      </div>
    </div>
  )
}

/** Krátký text od obsluhy → text, nebo null při zrušení (stejně jako window.prompt). */
export function askText(message, { title = 'Doplňte', value = '', placeholder = '', required = false, multiline = false, confirmLabel = 'Potvrdit' } = {}) {
  return mount(done => <TextAsk {...{ message, title, placeholder, required, multiline, confirmLabel, done }} initial={String(value ?? '')} />)
}
