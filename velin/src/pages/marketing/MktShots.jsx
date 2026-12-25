import { useState } from 'react'
import Button from '../../components/ui/Button'
import { saveShotText, fileUrl } from './mktApi'
import { H, Dictate, Notice, inputCls, inputStyle, errText } from './mktUi'

// Záběry dílu. U scénáře a obrázků jde upravit děj i repliku ručně; u obrázků a hotového videa jde ke každému
// záběru napsat komentář — předělají se jen okomentované.
const HEAD = { images: 'Obrázky scén — komentář k obrázku ho nechá překreslit', video: 'Záběry — komentář k záběru ho nechá předělat' }
const SPEAKER = (d) => (d?.speaker ? `${d.speaker}: ` : '')

export default function MktShots({ shots, stage, notes, setNotes, onSaved }) {
  const [edit, setEdit] = useState(null)   // { id, action, line, say, image_prompt, prompt }
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)

  async function save(s) {
    setBusy(true); setErr(null)
    const first = s.dialogue?.[0]
    const line = edit.line.trim()
    // výslovnost patří k původní replice — když se replika změnila a výslovnost ne, přečte se nová replika
    const say = edit.say.trim() !== (first?.say || '') || line === first?.text ? edit.say.trim() : ''
    const dialogue = line ? [{ speaker: first?.speaker || s.characters?.[0] || 'baba', text: line, say }, ...(s.dialogue || []).slice(1)] : []
    const r = await saveShotText(s.id, { action: edit.action.trim(), prompt: edit.prompt.trim(), dialogue, ...(s.image_prompt !== undefined ? { image_prompt: edit.image_prompt.trim() } : {}) })
    setBusy(false)
    if (!r.ok) { setErr(errText(r)); return }
    setEdit(null); onSaved()
  }

  return (
    <div>
      <H>{HEAD[stage] || 'Záběry'}</H>
      {err && <div className="mb-2"><Notice tone="bad">{err}</Notice></div>}
      {shots.map(s => (
        <div key={s.id} className="py-3" style={{ borderBottom: '1px solid #eef5f1' }}>
          <div className="flex gap-3">
            {s.image_path && !(s.clip_path && s.status === 'done') && (
              <a href={fileUrl(s.image_path)} target="_blank" rel="noreferrer" className="flex-shrink-0" title="Otevřít ve velikosti">
                <img src={fileUrl(s.image_path)} alt={`Záběr ${s.idx}`} loading="lazy" style={{ width: stage === 'images' ? 135 : 90, height: stage === 'images' ? 240 : 160, borderRadius: 8, objectFit: 'cover', opacity: s.image_status === 'done' ? 1 : 0.45 }} />
              </a>
            )}
            {s.clip_path && s.status === 'done' && <video poster={fileUrl(s.image_path) || undefined} src={fileUrl(s.clip_path)} controls playsInline preload="none" style={{ width: 90, height: 160, borderRadius: 8, background: '#000', objectFit: 'cover' }} />}
            <div className="flex-1 min-w-0">
              <div className="text-xs font-extrabold" style={{ color: '#6b7280' }}>
                Záběr {s.idx} · {Number(s.duration_s)} s{s.location_key && ` · ${s.location_key}`}{s.camera && ` · ${s.camera}`}
                {s.status === 'failed' && <span style={{ color: '#b91c1c' }}> · chyba</span>}{s.status === 'redo' && <span style={{ color: '#92400e' }}> · čeká na přetočení</span>}
                {s.image_status === 'generating' && <span style={{ color: '#1d4ed8' }}> · kreslí se</span>}{s.image_status === 'redo' && <span style={{ color: '#92400e' }}> · překresluje se</span>}{s.image_status === 'failed' && <span style={{ color: '#b91c1c' }}> · obrázek se nepovedl</span>}
              </div>
              {edit?.id === s.id ? (
                <div className="grid grid-cols-1 gap-2 mt-2">
                  <textarea className={inputCls} style={inputStyle} rows={2} value={edit.action} onChange={e => setEdit({ ...edit, action: e.target.value })} placeholder="Co se děje" />
                  <textarea className={inputCls} style={inputStyle} rows={2} value={edit.line} onChange={e => setEdit({ ...edit, line: e.target.value })} placeholder="Replika do titulku (prázdné = beze slov)" />
                  <textarea className={inputCls} style={inputStyle} rows={2} value={edit.say} onChange={e => setEdit({ ...edit, say: e.target.value })} placeholder="Jak ji má hlas přečíst (česky, jak se to vysloví — např. motogou)" />
                  {s.image_prompt !== undefined && <textarea className={inputCls} style={{ ...inputStyle, fontSize: 12 }} rows={3} value={edit.image_prompt} onChange={e => setEdit({ ...edit, image_prompt: e.target.value })} placeholder="Zadání obrázku (anglicky)" />}
                  <textarea className={inputCls} style={{ ...inputStyle, fontSize: 12 }} rows={3} value={edit.prompt} onChange={e => setEdit({ ...edit, prompt: e.target.value })} placeholder="Zadání pro video nástroj (anglicky)" />
                  <div className="flex gap-2"><Button small green disabled={busy} onClick={() => save(s)}>Uložit</Button><Button small onClick={() => setEdit(null)}>Zrušit</Button></div>
                </div>
              ) : (
                <>
                  <div className="text-sm" style={{ color: '#0f1a14' }}>{s.action}</div>
                  {(s.dialogue || []).map((l, i) => <div key={i} className="text-sm mt-1 font-bold" style={{ color: '#1a2e22' }}>{SPEAKER(l)}„{l.text}“{l.say && l.say !== l.text && <span className="text-xs font-normal" style={{ color: '#6b7280' }}> · hlas řekne: {l.say}</span>}</div>)}
                  {s.meta?.image_check && s.image_status === 'done' && <ImageCheck c={s.meta.image_check} />}
                {(s.image_error || s.error) && <div className="text-xs mt-1" style={{ color: '#b91c1c' }}>{s.image_error || s.error}</div>}
                  {(stage === 'script' || stage === 'images') && (
                    <button onClick={() => setEdit({ id: s.id, action: s.action, line: s.dialogue?.[0]?.text || '', say: s.dialogue?.[0]?.say || '', image_prompt: s.image_prompt || '', prompt: s.prompt })}
                      className="text-xs font-extrabold underline cursor-pointer mt-1" style={{ background: 'none', border: 'none', padding: 0, color: '#1a8a18' }}>Upravit ručně</button>
                  )}
                </>
              )}
            </div>
          </div>
          {(stage === 'video' || stage === 'images') && <div className="mt-2"><Dictate rows={1} value={notes[s.id] || ''} onChange={t => setNotes(n => ({ ...n, [s.id]: t }))} placeholder={stage === 'images' ? `Co změnit na obrázku ${s.idx}` : `Co změnit v záběru ${s.idx}`} /></div>}
        </div>
      ))}
    </div>
  )
}

/** Výsledek nezávislé kontroly obrázku proti scénáři (dělá ji pracovník před tím, než obrázek uvidí majitel). */
function ImageCheck({ c }) {
  if (c.skipped) return <div className="text-xs mt-1" style={{ color: '#92400e' }}>Kontrola neproběhla: {c.skipped}</div>
  const by = c.by === 'openai' ? ' · kreslil GPT' : ''
  const tries = c.tries > 1 ? c.ok ? ` · ${c.tries}. pokus` : ` · nejlepší z ${c.tries} pokusů` : ''
  return c.ok
    ? <div className="text-xs mt-1" style={{ color: '#15803d' }}>✓ Kontrola: odpovídá scénáři ({c.score}/10){tries}{by}{c.problems?.length > 0 && <span style={{ color: '#6b7280' }}> — drobnosti: {c.problems.join(' · ')}</span>}</div>
    : <div className="text-xs mt-1" style={{ color: '#b91c1c' }}>⚠ Kontrola: nesedí ({c.score}/10){tries}{by} — {(c.problems || []).join(' · ')}</div>
}
