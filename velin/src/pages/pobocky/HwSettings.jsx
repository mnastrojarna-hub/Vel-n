import { useState, useEffect, useMemo } from 'react'
import { Btn, Input, Checkbox } from '../BranchRpiUi'
import { HW_SECTIONS, fieldToText, textToField, fieldRangeText, sectionWithDefaults } from '../BranchRpiHardwareDefaults'
import EditorFrame, { useDirtyReport } from './EditorFrame'

// ─── Technik: časování, kontakty, zabezpečení, hlasitost a signalizace (sekce `branch_kiosk_config.hardware`) ───
function settingsToText(hardware) {
  const out = {}
  HW_SECTIONS.forEach(sec => {
    const vals = sectionWithDefaults(hardware, sec.key)
    out[sec.key] = {}
    sec.fields.forEach(f => { out[sec.key][f.key] = f.type === 'bool' ? !!vals[f.key] : fieldToText(f, vals[f.key]) })
  })
  return out
}

export default function SettingsEditor({ hardware, disabled, onSave, onDirty }) {
  const [text, setText] = useState(() => settingsToText(hardware))
  const [dirty, setDirty] = useState(false)
  const [err, setErr] = useState(null)
  useEffect(() => { if (!dirty) setText(settingsToText(hardware)) }, [hardware, dirty])
  useDirtyReport(dirty, onDirty)
  // Pole, která v uložené mapě chybí: editor u nich ukazuje výchozí hodnotu VELÍNA, jednotka ale do uložení bloku
  // použije SVOU výchozí (např. lock_hold_until_open: Velín zapnuto × jednotka vypnuto) — proto upozornění a „Uložit“ povolené.
  const unsaved = useMemo(() => HW_SECTIONS.flatMap(sec => sec.fields
    .filter(f => !Object.prototype.hasOwnProperty.call((hardware && hardware[sec.key]) || {}, f.key))
    .map(f => `${sec.title} → ${f.label}`)), [hardware])

  function edit(sec, key, v) {
    setText(t => ({ ...t, [sec]: { ...t[sec], [key]: v } }))
    setDirty(true)
  }

  async function save() {
    const patch = {}
    for (const sec of HW_SECTIONS) {
      patch[sec.key] = { ...sectionWithDefaults(hardware, sec.key) }
      for (const f of sec.fields) {
        const raw = text[sec.key]?.[f.key]
        if (f.type === 'bool') { patch[sec.key][f.key] = !!raw; continue }
        const v = textToField(f, raw)
        if (v == null && f.type !== 'text') { setErr(`${sec.title} → ${f.label}: neplatná hodnota${fieldRangeText(f)}.`); return }
        if (f.key === 'closed_level' && v !== 0 && v !== 1) { setErr('Dveřní kontakty → úroveň zavřeno musí být 0 nebo 1.'); return }
        patch[sec.key][f.key] = v
      }
    }
    setErr(null)
    await onSave(patch)
    setDirty(false)
  }

  return (
    <EditorFrame hint="Chování jednotky: jak dlouho drží zámek, kdy zhasne světlo, jak nahlas hraje hudba a kdy se displej zamkne po špatných kódech. Platí stejně pro všechny kóje i šatnu; venek má vlastní režim. Ukládá se celý blok najednou."
      action={<Btn tone="dark" onClick={save} disabled={disabled || (!dirty && !unsaved.length)}>{dirty ? 'Uložit nastavení' : unsaved.length ? 'Uložit (doplnit výchozí)' : 'Uloženo'}</Btn>}>
      {unsaved.length > 0 && (
        <div className="p-2 mb-2 rounded-lg text-[13px] font-bold" style={{ background: '#fef3c7', color: '#92400e' }}>
          Jednotka tyto hodnoty ještě nemá uložené: {unsaved.length > 8 ? `${unsaved.length} polí` : unsaved.join(', ')}. U {unsaved.length === 1 ? 'něj' : 'nich'} vidíte výchozí hodnotu Velína, jednotka zatím používá svou vlastní. Uložením se zobrazené hodnoty zapíšou.
        </div>
      )}
      <div className="space-y-2">
        {HW_SECTIONS.map(sec => (
          <div key={sec.key} className="pt-2" style={{ borderTop: '1px dashed #d4e8e0' }}>
            <div className="text-[12px] font-extrabold uppercase" style={{ color: '#1a2e22' }}>{sec.title}</div>
            {/* Vysvětlivka celé sekce je vidět rovnou; u jednotlivých polí je v bublině (title) po najetí myší */}
            {sec.hint && <div className="text-[13px] mb-1" style={{ color: '#4a6357' }}>{sec.hint}</div>}
            <div className="flex gap-2 flex-wrap items-end">
              {sec.fields.map(f => {
                const v = text[sec.key]?.[f.key]
                if (f.type === 'bool') return <Checkbox key={f.key} label={f.label} checked={v} title={f.hint} onChange={c => edit(sec.key, f.key, c)} />
                const invalid = f.type !== 'text' && textToField(f, v) == null
                const label = f.unit ? `${f.label} (${f.unit})` : f.label
                return (
                  <Input key={f.key} label={label} value={v} invalid={invalid} title={f.hint}
                    width={f.type === 'list' || f.type === 'text' ? 190 : 150}
                    className={f.type === 'list' || f.type === 'text' ? 'max-sm:!w-full' : 'max-sm:!w-[calc(50%_-_4px)]'}
                    type={f.type === 'int' ? 'number' : 'text'} step={f.type === 'float' ? '0.1' : undefined} min={f.min}
                    onChange={val => edit(sec.key, f.key, val)} />
                )
              })}
            </div>
          </div>
        ))}
      </div>
      {err && <div className="text-[12px] font-bold mt-2" style={{ color: '#dc2626' }}>{err}</div>}
    </EditorFrame>
  )
}
