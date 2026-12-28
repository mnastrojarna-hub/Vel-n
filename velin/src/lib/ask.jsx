import { createRoot } from 'react-dom/client'
import ConfirmDialog from '../components/ui/ConfirmDialog'

// Potvrzení přímo ve stránce — náhrada window.confirm. Na iPhonu (Safari) přestanou okna prohlížeče fungovat
// po návratu tlačítkem Zpět: window.confirm pak mlčky vrací „ne“ a tlačítko vypadá, že nic nedělá.
// Použití: if (!(await ask('Opravdu?'))) return
export function ask(message, { title = 'Potvrzení', danger = false } = {}) {
  return new Promise((resolve) => {
    const el = document.createElement('div')
    document.body.appendChild(el)
    const root = createRoot(el)
    const done = (ok) => { root.unmount(); el.remove(); resolve(ok) }
    const lines = String(message).split('\n').filter(Boolean)
    root.render(
      <ConfirmDialog open title={title} danger={danger} onConfirm={() => done(true)} onCancel={() => done(false)}
        message={lines.map((t, i) => <span key={i} style={{ display: 'block', marginTop: i ? 8 : 0 }}>{t}</span>)} />
    )
  })
}
