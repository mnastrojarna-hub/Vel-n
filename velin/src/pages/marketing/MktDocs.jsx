import { useState, useEffect, useCallback } from 'react'
import Button from '../../components/ui/Button'
import { listSeries, listDocs, saveDoc, addDoc, saveSeries, listAssets, listCanon, addCanon, setCanonActive, enqueue, kickWorker } from './mktApi'
import { Spinner, Notice, L, Muted, Toggle, Dictate, inputCls, inputStyle, errText, dt } from './mktUi'
import { Fold, Group, plural } from './mktFold'
import MktAssetCard from './MktAssetCard'

// Předlohy = dlouhodobá paměť seriálu. Scenárista je dostane celé při každém díle: bible postavy, svět a děj,
// styl obrazu, karty postav s obrázky a hlasem a kánon (co se v seriálu už stalo a platí).
const KIND = { fact: 'fakt', event: 'událost', gag: 'opakovaný vtip', rule: 'pravidlo' }

export default function MktDocs({ ctx }) {
  const [d, setD] = useState(null)
  const [edit, setEdit] = useState(null)       // rozepsaný dokument { id, title, body }
  const [style, setStyle] = useState(null)     // { style_prompt, negative_prompt }
  const [canon, setCanon] = useState('')
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const load = useCallback(async () => {
    const [s, docs, assets, c] = await Promise.all([listSeries(), listDocs(), listAssets(), listCanon()])
    const serie = (s.data || []).find(x => x.active) || (s.data || [])[0]
    setD({ serie, docs: docs.data || [], assets: assets.data || [], canon: c.data || [] })
    setStyle(x => x || (serie ? { style_prompt: serie.style_prompt, negative_prompt: serie.negative_prompt } : null))
  }, [])
  useEffect(() => { load() }, [load])
  // načtené předlohy se objeví samy; rozepsaný text se přitom nepřepíše (drží se zvlášť)
  useEffect(() => { if (ctx.tick) load() }, [ctx.tick, load])
  if (!d) return <Spinner />

  async function run(fn, ok) {
    if (busy) return false
    setBusy(true); setMsg(null)
    const r = await fn(); setBusy(false)
    if (!r.ok) { setMsg({ bad: true, t: errText(r) }); return false }
    if (ok) setMsg({ t: ok })
    load(); return true
  }
  const seed = () => run(async () => { const r = await enqueue('seed'); if (r.ok) kickWorker(); return r }, 'Zařazeno — výchozí předlohy a obrázky postav se načtou, jakmile se spustí pracovník (GitHub ho spouští sám, někdy se zpožděním).')
  const hasImages = d.assets.some(a => (a.images || []).length)

  return (
    <div className="grid grid-cols-1 gap-3">
      {msg && <Notice tone={msg.bad ? 'bad' : undefined}>{msg.t}</Notice>}
      <Group all>Paměť seriálu</Group>
      <Fold id="docs.bible" title="Bible a děj" defaultOpen summary={d.docs.length ? `${plural(d.docs.length, ['text', 'texty', 'textů'])}, používaných ${d.docs.filter(x => x.active).length}` : 'Zatím prázdné'}
        right={<>
          <Button small onClick={seed} disabled={busy}>Načíst výchozí předlohy</Button>
          {d.serie && <Button small onClick={() => run(async () => { const r = await addDoc({ series_id: d.serie.id, kind: 'notes', slug: `poznamka-${Date.now()}`, title: 'Nová poznámka', body: '', sort: 100 }); if (r.ok) setEdit(r.data); return r })}>Přidat dokument</Button>}
        </>}>
        {!d.docs.length && <Muted>Zatím prázdné. Tlačítkem „Načíst výchozí předlohy“ se nahraje připravená bible postavy, svět, děj a obrázky postav (funguje i s vypnutým Marketingem, nic to nestojí). Už upravené texty se nikdy nepřepíšou.</Muted>}
        {d.docs.map(x => (
          <div key={x.id} className="py-2" style={{ borderBottom: '1px solid #eef5f1' }}>
            {edit?.id === x.id ? (
              <div className="grid grid-cols-1 gap-2">
                <input className={inputCls} style={inputStyle} value={edit.title} onChange={e => setEdit({ ...edit, title: e.target.value })} />
                <textarea className={inputCls} style={{ ...inputStyle, fontFamily: 'monospace', fontSize: 12 }} rows={22} value={edit.body} onChange={e => setEdit({ ...edit, body: e.target.value })} />
                <div className="flex gap-2"><Button small green disabled={busy} onClick={async () => { if (await run(() => saveDoc(x.id, { title: edit.title.trim() || x.title, body: edit.body }), 'Uloženo — platí od příštího scénáře.')) setEdit(null) }}>Uložit</Button><Button small onClick={() => setEdit(null)}>Zrušit</Button></div>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div><div className="text-sm font-extrabold">{x.title}</div><div className="text-xs" style={{ color: '#6b7280' }}>{x.body.length.toLocaleString('cs-CZ')} znaků · upraveno {dt(x.updated_at)}</div></div>
                <div className="flex items-center gap-3"><Toggle label="Používat" checked={x.active} onChange={v => run(() => saveDoc(x.id, { active: v }))} /><Button small onClick={() => setEdit({ id: x.id, title: x.title, body: x.body })}>Upravit</Button></div>
              </div>
            )}
          </div>
        ))}
      </Fold>

      {d.serie && style && (
        <Fold id="docs.style" title="Styl obrazu" summary="Pevný odstavec, který dostane každý záběr">
          <Muted>Pevný odstavec (anglicky), který dostane každý záběr. Změna stylu uprostřed seriálu je na obraze vidět — měňte opatrně.</Muted>
          <div className="grid grid-cols-1 gap-3 mt-3">
            <div><L>Styl</L><textarea className={inputCls} style={inputStyle} rows={4} value={style.style_prompt} onChange={e => setStyle({ ...style, style_prompt: e.target.value })} /></div>
            <div><L>Čemu se vyhnout</L><textarea className={inputCls} style={inputStyle} rows={2} value={style.negative_prompt} onChange={e => setStyle({ ...style, negative_prompt: e.target.value })} /></div>
          </div>
          <div className="mt-3"><Button small green disabled={busy} onClick={() => run(() => saveSeries(d.serie.id, style), 'Styl je uložený.')}>Uložit styl</Button></div>
        </Fold>
      )}

      <Fold id="docs.assets" title="Postavy, rekvizity a místa" defaultOpen summary={d.assets.length ? plural(d.assets.length, ['karta', 'karty', 'karet']) : 'Zatím prázdné'}>
        <Muted>Obrázky jdou do každého záběru jako vzor podoby. Hlas = Voice ID z ElevenLabs (jen u mluvících postav).{!hasImages && ' Obrázky se nahrají načtením výchozích předloh.'}</Muted>
        <div className="grid grid-cols-1 gap-3 mt-3 lg:grid-cols-2">{d.assets.map(a => <MktAssetCard key={a.id} asset={a} onSaved={load} />)}</div>
      </Fold>

      <Fold id="docs.canon" title="Kánon — co v seriálu platí" summary={d.canon.length ? `${plural(d.canon.length, ['položka', 'položky', 'položek'])}, platných ${d.canon.filter(c => c.active).length}` : 'Zatím prázdné'}>
        <Muted>Důležité události ze schválených dílů si scenárista pamatuje sám. Sem přidejte, co má platit navíc.</Muted>
        <div className="mt-3"><Dictate rows={2} value={canon} onChange={setCanon} placeholder="Např. Moped se jmenuje Fatima." /></div>
        <div className="mt-2"><Button small green disabled={busy || !canon.trim() || !d.serie} onClick={async () => { if (await run(() => addCanon({ series_id: d.serie.id, kind: 'fact', body: canon.trim() }), 'Přidáno do kánonu.')) setCanon('') }}>Přidat</Button></div>
        {d.canon.map(c => (
          <div key={c.id} className="flex items-center justify-between gap-3 py-2 text-sm" style={{ borderBottom: '1px solid #eef5f1', opacity: c.active ? 1 : 0.5 }}>
            <Toggle label={c.body} checked={c.active} onChange={v => run(() => setCanonActive(c.id, v))} /><span className="text-xs" style={{ color: '#6b7280' }}>{KIND[c.kind] || c.kind}</span>
          </div>
        ))}
      </Fold>
    </div>
  )
}
