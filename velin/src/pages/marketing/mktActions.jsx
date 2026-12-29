import Button from '../../components/ui/Button'
import { ask } from '../../lib/ask'
import { enqueue, kickWorker, pastCost } from './mktApi'
import { errText, JOB_KIND, czk } from './mktUi'

// Tlačítka a spouštění práce v Marketingu na jednom místě.

/** Oranžové tlačítko = stojí peníze nebo něco pustí ven. Za ním je VŽDY dotaz (askCost). */
export function CostButton({ children, small, ...rest }) {
  return (
    <Button small={small} {...rest} style={{ background: '#ffb020', color: '#1a2e22', border: '2px solid #b45309', boxShadow: '0 4px 14px rgba(180,83,9,.22)', ...rest.style }}>
      {children}
    </Button>
  )
}
export const CostLegend = () => (
  <div className="text-xs" style={{ color: '#6b7280' }}>
    <span aria-hidden="true" style={{ display: 'inline-block', width: 12, height: 12, borderRadius: 4, background: '#ffb020', border: '1px solid #b45309', verticalAlign: '-2px', marginRight: 5 }} />
    Oranžové tlačítko stojí peníze nebo něco zveřejní — vždy se ještě zeptá.
  </div>
)
/** Dotaz před akcí, která stojí peníze nebo něco zveřejní. */
export const askCost = (text, confirmLabel, title) => ask(text, { danger: true, confirmLabel, title: title || confirmLabel })

/**
 * Věta o ceně z minulých úloh, např. costHint('produce', ['Poslední výroba stála', 'Poslední výroby stály']) →
 * „Poslední výroby stály 120–340 Kč.“ Jen když taková cena v datech je, jinak prázdný text.
 */
export async function costHint(kind, [one, many]) {
  const c = await pastCost(kind)
  if (!c) return ''
  const same = Math.round(c.min) === Math.round(c.max)
  return `\n${c.n === 1 ? one : many} ${same ? czk(c.max) : `${Math.round(c.min).toLocaleString('cs-CZ')}–${czk(c.max)}`}.`
}

// Úlohy, které zpracování na pozadí pustí i při vypnutém Marketingu (marketing-worker/src/main.js, mkt-admin/kick.ts).
const ALWAYS = ['seed', 'voice']
export const canRun = (ctx, kind) => ctx.masterOn || ALWAYS.includes(kind)
export const OFF_REASON = 'Marketing je vypnutý, tahle práce by neběžela. Zapíná ho majitel v Nastavení.'
/** Důvod vedle neaktivních tlačítek (při zapnutém Marketingu nic). */
export const OffNote = ({ ctx }) => (ctx.masterOn ? null : <div className="text-xs font-bold" style={{ color: '#92400e' }}>{OFF_REASON}</div>)

/**
 * Zařadí úlohu a spustí zpracování na pozadí. „Zařazeno“ se smí napsat, jen když se úloha OPRAVDU zařadila:
 * od každého druhu může čekat jen jedna, další stejná se tiše nezařadí (odpověď `already`).
 * → { bad?, t, queued }
 */
export async function queueJob(kind, payload, okText) {
  const r = await enqueue(kind, payload)
  if (!r.ok) return { bad: true, t: errText(r), queued: false }
  kickWorker()
  if (r.data?.already) return { warn: true, queued: false, t: `Nic se nezařadilo: „${JOB_KIND[kind] || kind}“ už čeká nebo právě běží a víc jich najednou být nemůže. Až doběhne, klepněte znovu.` }
  return { t: okText, queued: true }
}
