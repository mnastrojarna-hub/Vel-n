import { useState } from 'react'
import Button from '../../components/ui/Button'
import { saveShotText, fileUrl } from './mktApi'
import { H, Dictate, Notice, inputCls, inputStyle, errText } from './mktUi'

// Záběry dílu. U scénáře jde upravit děj i repliku ručně; u hotového videa jde ke každému záběru napsat
// komentář — přetočí se jen okomentované záběry.
const SPEAKER = (d) => (d?.speaker ? `${d.speaker}: ` : '')

export default function MktShots({ shots, stage, notes, setNotes, onSaved }) {
  const [edit, setEdit] = useState(null)   // { id, action, line, prompt }
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)

  async function save(s) {
    setBusy(true); setErr(null)
    const first = s.dialogue?.[0]
    const line = edit.line.trim()
    const dialogue = line ? [{ speaker: first?.speaker || s.characters?.[0] || 'baba', text: line }, ...(s.dialogue || []).slice(1)] : []
    const r = await saveShotText(s.id, { action: edit.action.trim(), prompt: edit.prompt.trim(), dialogue })
    setBusy(false)
    if (!r.ok) { setErr(errText(r)); return }
    setEdit(null); onSaved()
  }

  return (
    <div>
      <H>{stage === 'video' ? 'Záběry — komentář k záběru ho nechá přetočit' : 'Záběry'}</H>
      {err && <div className="mb-2"><Notice tone="bad">{err}</Notice></div>}
      {shots.map(s => (
        <div key={s.id} className="py-3" style={{ borderBottom: '1px solid #eef5f1' }}>
          <div className="flex gap-3">
            {s.clip_path && <video src={fileUrl(s.clip_path)} controls playsInline preload="none" style={{ width: 90, height: 160, borderRadius: 8, background: '#000', objectFit: 'cover' }} />}
            <div className="flex-1 min-w-0">
              <div className="text-xs font-extrabold" style={{ color: '#6b7280' }}>
                Záběr {s.idx} · {Number(s.duration_s)} s{s.location_key && ` · ${s.location_key}`}{s.camera && ` · ${s.camera}`}
                {s.status === 'failed' && <span style={{ color: '#b91c1c' }}> · chyba</span>}{s.status === 'redo' && <span style={{ color: '#92400e' }}> · čeká na přetočení</span>}
              </div>
              {edit?.id === s.id ? (
                <div className="grid grid-cols-1 gap-2 mt-2">
                  <textarea className={inputCls} style={inputStyle} rows={2} value={edit.action} onChange={e => setEdit({ ...edit, action: e.target.value })} placeholder="Co se děje" />
                  <textarea className={inputCls} style={inputStyle} rows={2} value={edit.line} onChange={e => setEdit({ ...edit, line: e.target.value })} placeholder="Replika (prázdné = beze slov)" />
                  <textarea className={inputCls} style={{ ...inputStyle, fontSize: 12 }} rows={3} value={edit.prompt} onChange={e => setEdit({ ...edit, prompt: e.target.value })} placeholder="Zadání pro video nástroj (anglicky)" />
                  <div className="flex gap-2"><Button small green disabled={busy} onClick={() => save(s)}>Uložit</Button><Button small onClick={() => setEdit(null)}>Zrušit</Button></div>
                </div>
              ) : (
                <>
                  <div className="text-sm" style={{ color: '#0f1a14' }}>{s.action}</div>
                  {(s.dialogue || []).map((l, i) => <div key={i} className="text-sm mt-1 font-bold" style={{ color: '#1a2e22' }}>{SPEAKER(l)}„{l.text}“</div>)}
                  {s.error && <div className="text-xs mt-1" style={{ color: '#b91c1c' }}>{s.error}</div>}
                  {stage === 'script' && (
                    <button onClick={() => setEdit({ id: s.id, action: s.action, line: s.dialogue?.[0]?.text || '', prompt: s.prompt })}
                      className="text-xs font-extrabold underline cursor-pointer mt-1" style={{ background: 'none', border: 'none', padding: 0, color: '#1a8a18' }}>Upravit ručně</button>
                  )}
                </>
              )}
            </div>
          </div>
          {stage === 'video' && <div className="mt-2"><Dictate rows={1} value={notes[s.id] || ''} onChange={t => setNotes(n => ({ ...n, [s.id]: t }))} placeholder={`Co změnit v záběru ${s.idx}`} /></div>}
        </div>
      ))}
    </div>
  )
}
