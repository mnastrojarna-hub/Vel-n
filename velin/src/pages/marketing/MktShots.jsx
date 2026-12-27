import { useState } from 'react'
import Button from '../../components/ui/Button'
import { saveShotText, fileUrl } from './mktApi'
import { H, Dictate, Notice, inputCls, inputStyle, errText } from './mktUi'

// Záběry dílu. U scénáře a obrázků jde upravit děj i repliku ručně; u obrázků a hotového videa jde ke každému
// záběru napsat komentář — předělají se jen okomentované.
const HEAD = { images: 'Obrázky scén (začátek, případně prostředek, konec záběru) — komentář je nechá překreslit', video: 'Záběry — komentář k záběru ho nechá předělat' }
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
          <div className="flex gap-3 flex-wrap">
            {s.image_path && !(s.clip_path && s.status === 'done') && (
              <div className="flex gap-1 flex-shrink-0">
                {framesOf(s).map(f => (
                  <a key={f.at} href={fileUrl(f.path)} target="_blank" rel="noreferrer" title="Otevřít ve velikosti" style={{ position: 'relative', display: 'block' }}>
                    <img src={fileUrl(f.path)} alt={`Záběr ${s.idx} — ${f.label}`} loading="lazy" style={{ width: stage === 'images' ? 108 : 72, height: stage === 'images' ? 192 : 128, borderRadius: 8, objectFit: 'cover', opacity: s.image_status === 'done' ? 1 : 0.45 }} />
                    {framesOf(s).length > 1 && <span style={{ position: 'absolute', left: 4, bottom: 4, padding: '1px 5px', borderRadius: 5, fontSize: 10, fontWeight: 800, color: '#fff', background: 'rgba(15,26,20,0.72)' }}>{f.label}</span>}
                  </a>
                ))}
              </div>
            )}
            {s.clip_path && s.status === 'done' && <video poster={fileUrl(s.image_path) || undefined} src={fileUrl(s.clip_path)} controls playsInline preload="none" style={{ width: 90, height: 160, borderRadius: 8, background: '#000', objectFit: 'cover' }} />}
            <div className="flex-1" style={{ minWidth: 200 }}>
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
                  {s.meta?.image_check && s.image_status === 'done' && <ImageCheck c={s.meta.image_check} label={framesOf(s).length > 1 ? 'Začátek' : ''} />}
                  {s.image_status === 'done' && framesOf(s).filter(f => f.check).map(f => <ImageCheck key={f.at} c={f.check} label={f.label} unused={f.at === 'mid' && f.check.ok === false && (f.check.score ?? 0) < 7} />)}
                  {s.clip_path && s.status === 'done' && s.meta?.clip_check?.ok === false && <div className="text-xs mt-1" style={{ color: '#b91c1c' }}>⚠ Video se nedrží schválených obrázků ({s.meta.clip_check.first < 0.7 ? 'začíná jinak' : 'končí jinak'}) — zvažte přetočení záběru.</div>}
                {(s.image_error || s.error) && <div className="text-xs mt-1" style={{ color: '#b91c1c' }}>{s.image_error || s.error}</div>}
                  {(stage === 'script' || stage === 'images') && (
                    <button onClick={() => setEdit({ id: s.id, action: s.action, line: s.dialogue?.[0]?.text || '', say: s.dialogue?.[0]?.say || '', image_prompt: s.image_prompt || '', prompt: s.prompt })}
                      className="text-xs font-extrabold underline cursor-pointer mt-1" style={{ background: 'none', border: 'none', padding: 0, color: '#1a8a18' }}>Upravit ručně</button>
                  )}
                </>
              )}
            </div>
          </div>
          {(stage === 'video' || stage === 'images') && <div className="mt-2"><Dictate rows={1} value={notes[s.id] || ''} onChange={t => setNotes(n => ({ ...n, [s.id]: t }))} placeholder={stage === 'images' ? `Co změnit na obrázcích záběru ${s.idx}` : `Co změnit v záběru ${s.idx}`} /></div>}
        </div>
      ))}
    </div>
  )
}

// Klíčové snímky záběru: začátek, případně prostředek, konec — video mezi nimi jen dotáčí pohyb.
const FRAME = { mid: 'Prostředek', end: 'Konec' }
const framesOf = (s) => [{ at: 'start', label: 'Začátek', path: s.image_path },
  ...['mid', 'end'].filter(at => s.meta?.frames?.[at]?.path).map(at => ({ at, label: FRAME[at], path: s.meta.frames[at].path, check: s.meta.frames[at].check }))]

/** Výsledek nezávislé kontroly obrázku proti scénáři (dělá ji pracovník před tím, než obrázek uvidí majitel). */
function ImageCheck({ c, label = '', unused = false }) {
  const head = label ? `${label}: ` : ''
  if (c.skipped) return <div className="text-xs mt-1" style={{ color: '#92400e' }}>{head}kontrola neproběhla: {c.skipped}</div>
  const by = c.by === 'openai' ? ' · kreslil GPT' : ''
  const tries = c.tries > 1 ? c.ok ? ` · ${c.tries}. pokus` : ` · nejlepší z ${c.tries} pokusů` : ''
  return c.ok
    ? <div className="text-xs mt-1" style={{ color: '#15803d' }}>✓ {head}{label ? 'odpovídá scénáři' : 'Kontrola: odpovídá scénáři'} ({c.score}/10){tries}{by}{c.problems?.length > 0 && <span style={{ color: '#6b7280' }}> — drobnosti: {c.problems.join(' · ')}</span>}</div>
    : <div className="text-xs mt-1" style={{ color: '#b91c1c' }}>⚠ {head}{label ? 'nesedí' : 'Kontrola: nesedí'} ({c.score}/10){tries}{by}{unused && ' · do videa se nepoužije'} — {(c.problems || []).join(' · ')}</div>
}
