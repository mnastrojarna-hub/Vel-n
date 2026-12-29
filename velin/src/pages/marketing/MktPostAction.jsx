import { useState } from 'react'
import { publishNow } from './mktApi'
import { NETWORKS, errText } from './mktUi'
import { CostButton, askCost } from './mktActions'

// Zveřejnění jednoho příspěvku hned (naplánovaný) nebo znovu (po chybě) — stejně ze seznamu příspěvků i ze stránky dílu.
export default function PostAction({ p, ctx, onDone }) {
  const [busy, setBusy] = useState(false)
  if (p.status !== 'scheduled' && p.status !== 'failed') return null
  const net = NETWORKS[p.network]
  async function run() {
    const ok = p.status === 'failed'
      ? await askCost(`Zkusit znovu na ${net}?\nNejdřív se podívejte přímo na síť, jestli tam video přece jen není — jinak by tam bylo dvakrát.`, 'Zveřejnit znovu', 'Zkusit znovu')
      : await askCost(`Zveřejnit hned na ${net}?\nVideo uvidí všichni a z Velínu ho smazat nejde.`, 'Zveřejnit hned')
    if (!ok) return
    setBusy(true)
    const r = await publishNow(p.id)
    setBusy(false)
    const mine = r.data?.posts?.find(x => x.id === p.id)
    onDone(!r.ok ? { bad: true, t: errText(r) }
      : mine?.state === 'done' ? { t: 'Zveřejněno.' }
        : mine?.state === 'failed' ? { bad: true, t: mine.error || 'Zveřejnění se nepodařilo.' }
          : { t: 'Zveřejňuje se — síť video zpracovává, dokončí se to do pár minut samo.' })
  }
  return <CostButton small disabled={busy || !ctx.masterOn} onClick={run}>{busy ? 'Pracuji…' : p.status === 'failed' ? 'Zkusit znovu' : 'Zveřejnit hned'}</CostButton>
}
