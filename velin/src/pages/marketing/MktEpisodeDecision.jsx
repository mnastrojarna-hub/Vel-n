import { useState } from 'react'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import { ask } from '../../lib/ask'
import { reviewEpisode, retryEpisode, writeEpisode } from './mktApi'
import { H, Muted, Dictate, LengthSelect } from './mktUi'
import { More, plural } from './mktFold'
import { CostButton, CostLegend, askCost, costHint, OffNote } from './mktActions'

// Rozhodnutí o dílu: v každém kroku JEDNO hlavní tlačítko, ostatní (vrátit s komentářem, překreslit, přetočit,
// zahodit) pod „Další možnosti“. Co stojí peníze, je oranžové a vždy se ptá.
const TEXT = {
  script: { h: 'Rozhodnutí o scénáři', ph: 'Co změnit ve scénáři — napište nebo nadiktujte', ok: 'Schválit a nakreslit obrázky', done: 'Schváleno — kreslí se obrázky scén.' },
  images: { h: 'Rozhodnutí o obrázcích', ph: 'Komentář ke všem obrázkům (k jednotlivým pište přímo u nich)', ok: 'Schválit a vyrobit video', done: 'Schváleno — vyrábí se video.' },
  video: { h: 'Rozhodnutí o videu', ph: 'Komentář k celému videu (k jednotlivým záběrům pište přímo u nich)', ok: 'Schválit video', done: 'Video je schválené — teď ho jde naplánovat.' },
}
const DROP = { background: '#fee2e2', border: '1px solid #fca5a5', color: '#b91c1c' }
const shotsText = (n) => plural(n, ['záběru', 'záběrů', 'záběrů'])

export default function MktEpisodeDecision({ e, stage, ctx, act, busy, comment, setComment, notes, setMsg }) {
  const [seconds, setSeconds] = useState(Number(ctx.settings.studio?.target_seconds) || 30)
  const id = e.id, off = !ctx.masterOn, boss = ctx.superadmin === true   // díly schvaluje jen majitel
  const picked = Object.entries(notes).filter(([, t]) => t.trim()).map(([sid, t]) => ({ id: sid, comment: t.trim() }))

  async function approve() {
    const lost = picked.length ? `\nU ${shotsText(picked.length)} máte napsaný komentář — schválením se neuplatní.` : ''
    if (stage === 'script' && !(await askCost(`Schválit scénář a nechat nakreslit obrázky scén?\nKreslení obrázků se platí. Video se začne vyrábět, až schválíte i obrázky.${await costHint('images', ['Poslední kreslení stálo', 'Poslední kreslení stála'])}${lost}`, 'Schválit a nakreslit'))) return
    if (stage === 'images' && !(await askCost(`Schválit obrázky a vyrobit z nich video?\nVýroba videa se platí hned a nejde vzít zpátky.${await costHint('produce', ['Poslední výroba videa stála', 'Poslední výroby videa stály'])}${lost}`, 'Schválit a vyrobit'))) return
    if (stage === 'video' && lost && !(await ask('U některých záběrů máte napsaný komentář. Schválit i tak? Komentáře se neuplatní.', { confirmLabel: 'Schválit video' }))) return
    act(() => reviewEpisode(id, stage, 'approve', comment.trim()), TEXT[stage].done, stage !== 'video')
  }
  // what = co se má předělat: 'script' | 'images' | 'video' (od obrázků jde vrátit scénář, od videa obrázky)
  async function redo(what) {
    const some = what === 'script' ? [] : picked
    if (!comment.trim() && !some.length) { setMsg({ bad: true, t: what === 'script' ? 'Napište (nebo nadiktujte) do komentáře, co se má změnit.' : 'Napište komentář k záběru, který se má změnit, nebo společný komentář ke všem.' }); return }
    if (what === 'video') {
      const q = some.length ? `Přetočit vybrané záběry (${some.length})? Každý se zaplatí znovu.${await costHint('reshoot', ['Poslední přetočení stálo', 'Poslední přetočení stála'])}`
        : 'Přetočit CELÉ video? Každý záběr se zaplatí znovu. Když vadí jen některé záběry, napište komentář přímo k nim.'
      if (!(await askCost(q, 'Přetočit', some.length ? 'Přetočit záběry' : 'Přetočit celé video'))) return
    }
    if (what === 'images' && !(await askCost(some.length ? `Překreslit obrázky u ${shotsText(some.length)}? Kreslení se platí.`
      : 'Překreslit VŠECHNY obrázky? Kreslení se platí. Když vadí jen některé, napište komentář přímo k nim.', 'Překreslit', 'Překreslit obrázky'))) return
    if (what === 'script' && stage === 'images' && !(await ask('Přepsat celý scénář? Obrázky se pak nakreslí znovu.', { confirmLabel: 'Vrátit scénář' }))) return
    act(() => reviewEpisode(id, what, 'redo', comment.trim(), some),
      what === 'script' ? 'Vráceno — scenárista scénář přepisuje.'
        : what === 'images' ? 'Překreslují se obrázky — až budou, čekají na schválení.'
          : some.length ? `Přetáčí se vybrané záběry (${some.length}).` : 'Přetáčí se celé video.')
  }
  const reject = async () => { if (await ask('Opravdu díl zahodit?', { danger: true, confirmLabel: 'Zahodit díl' })) act(() => reviewEpisode(id, stage || 'script', 'reject', comment.trim()), 'Díl je zahozený.', false) }
  const retry = async () => {
    if (await askCost(`Zkusit výrobu znovu?\nHotové obrázky a záběry se neplatí podruhé, co chybí, se zaplatí.`, 'Zkusit znovu', 'Pokračovat ve výrobě')) act(() => retryEpisode(id), 'Zkouší se to znovu — hotové obrázky a záběry se neplatí podruhé.')
  }
  const drop = <Button onClick={reject} disabled={busy} style={DROP}>Zahodit</Button>

  if (e.status === 'idea') {
    return (
      <Card>
        <H>Co s námětem</H>
        <Dictate value={comment} onChange={setComment} rows={2} placeholder="Upřesnění námětu (nepovinné)" />
        <div className="grid gap-2 mt-3 justify-items-start">
          <LengthSelect value={seconds} onChange={setSeconds} />
          <Button green disabled={busy || off} onClick={() => act(() => writeEpisode(id, comment.trim() ? [e.seed, `Upřesnění: ${comment.trim()}`].filter(Boolean).join('\n\n') : null, seconds), 'Scenárista píše scénář.')}>Napsat scénář</Button>
          <OffNote ctx={ctx} />
        </div>
        <More><div>{drop}</div></More>
      </Card>
    )
  }
  if (e.status === 'failed') {
    return (
      <Card>
        <H>Co dál</H>
        <CostButton disabled={busy || off} onClick={retry}>Zkusit znovu</CostButton>
        <div className="mt-2"><OffNote ctx={ctx} /><CostLegend /></div>
        <More><div>{drop}</div></More>
      </Card>
    )
  }
  const Main = stage === 'video' ? Button : CostButton
  return (
    <Card>
      <H>{TEXT[stage].h}</H>
      <Main green={stage === 'video' || undefined} onClick={approve} disabled={busy || !boss || (off && stage !== 'video')}>{TEXT[stage].ok}</Main>
      <div className="mt-2 grid gap-1">{!boss && <div className="text-xs font-bold" style={{ color: '#92400e' }}>Schválit díl může jen majitel. Vrátit ho s komentářem můžete i vy.</div>}<OffNote ctx={ctx} />{stage !== 'video' && <CostLegend />}</div>
      <More force={picked.length > 0} label={stage === 'script' ? 'Další možnosti: vrátit, zahodit' : 'Další možnosti: předělat, vrátit, zahodit'}>
        {picked.length > 0 && <Muted>Komentář máte u {shotsText(picked.length)} — předělají se jen ty.</Muted>}
        <Dictate value={comment} onChange={setComment} placeholder={TEXT[stage].ph} />
        <div className="flex gap-2 flex-wrap">
          {stage === 'script' && <Button onClick={() => redo('script')} disabled={busy || off}>Předělat s komentářem</Button>}
          {stage === 'video' && <CostButton onClick={() => redo('video')} disabled={busy || off}>{picked.length ? `Přetočit záběry (${picked.length})` : 'Přetočit celé'}</CostButton>}
          {stage !== 'script' && <CostButton onClick={() => redo('images')} disabled={busy || off}>{picked.length ? `Překreslit obrázky (${picked.length})` : 'Překreslit všechny obrázky'}</CostButton>}
          {stage === 'images' && <Button onClick={() => redo('script')} disabled={busy || off}>Vrátit scénář k přepsání</Button>}
          {drop}
        </div>
      </More>
    </Card>
  )
}
