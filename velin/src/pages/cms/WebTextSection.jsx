import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import { autoTranslate } from '../../lib/autoTranslate'
import { buildWebUrl } from './WebTextsTab'
import RichTextEditor from '../../components/ui/RichTextEditor'
import VideoField from './VideoField'
import PlainTextField, { missingPlaceholders } from './PlainTextField'
import { staffErr } from '../../lib/staffError'

// kódy z překladové služby → věta za „Překlad selhal:“
const TR_ERR = {
  insufficient_credits: 'překladové službě došel kredit — dobijte ho u poskytovatele', invalid_api_key: 'překladová služba odmítla přístupový klíč',
  rate_limit: 'překladová služba je přetížená, zkuste to za chvíli', anthropic_error: 'překladová služba neodpověděla, zkuste to za chvíli',
}

export default function WebTextSection({ section, values, onSaved, pageUrl, webBaseUrl, adminToken, forceOpen }) {
  const [open, setOpen] = useState(!!forceOpen)
  // Reaguj na zmenu forceOpen (uzivatel klikl Opravit v SEO Health na pole
  // v jine sekci -> nutne ji otevrit aby scroll-into-view fungoval).
  useEffect(() => {
    if (forceOpen) setOpen(true)
  }, [forceOpen])
  const filled = section.fields.filter(f => values[f.key]).length
  // texty bez předvyplnění do databáze (fallback = text z jazykových souborů webu): počet upravených, ne „chybějících“
  const optional = section.fields.every(f => f.fallback != null && !f.default)

  // Zvýrazni první klíč v sekci, ať admin po kliknutí vidí kam se kouká.
  const sectionFocusKey = section.fields[0]?.key
  const previewExtra = section.preview ? { preview: section.preview } : undefined
  const sectionUrl = pageUrl
    ? buildWebUrl(webBaseUrl, pageUrl, adminToken, sectionFocusKey, previewExtra)
    : null

  return (
    <div className="mb-3 rounded-card" style={{ background: '#fff', border: '1px solid #e2ece7' }}>
      <div className="w-full flex items-center gap-3" style={{ padding: '14px 16px' }}>
        <button
          onClick={() => setOpen(!open)}
          className="flex-1 flex items-center gap-3 cursor-pointer text-left max-lg:min-h-[40px]"
          style={{ background: 'none', border: 'none', padding: 0 }}
        >
          <span style={{ fontSize: 18, transform: open ? 'rotate(90deg)' : 'none', transition: 'transform .15s' }}>&#9654;</span>
          <div className="flex-1">
            <div className="font-extrabold text-sm" style={{ color: '#0f1a14' }}>{section.label}</div>
            <div className="text-xs mt-0.5" style={{ color: '#6b8f7b' }}>{section.location}</div>
          </div>
        </button>
        <span
          className="text-xs font-bold rounded-btn shrink-0"
          style={{
            padding: '2px 8px',
            background: optional ? '#f1f5f9' : filled === section.fields.length ? '#dcfce7' : '#fef3c7',
            color: optional ? '#475569' : filled === section.fields.length ? '#16a34a' : '#b45309',
          }}
          title={optional ? 'Počet textů upravených ve Velínu / všech textů sekce' : undefined}
        >
          {optional ? `upraveno ${filled}/${section.fields.length}` : `${filled}/${section.fields.length}`}
        </span>
        {sectionUrl && (
          <a
            href={sectionUrl}
            target="_blank" rel="noopener noreferrer"
            title={adminToken ? 'Otevřít sekci na webu (zvýrazní první text)' : 'Chybí cms_admin_token v app_settings'}
            className="rounded-btn text-xs font-extrabold cursor-pointer shrink-0 max-lg:min-w-[40px] max-lg:min-h-[36px] max-lg:inline-flex max-lg:items-center max-lg:justify-center"
            style={{
              padding: '4px 8px', background: '#f1faf7', color: '#1a2e22',
              border: '1px solid #d4e8e0', textDecoration: 'none',
            }}
          >
            🔗
          </a>
        )}
      </div>

      {open && (
        <div style={{ padding: '0 16px 16px', borderTop: '1px solid #e2ece7' }}>
          {section.fields.map(field => (
            <FieldRow
              key={field.key}
              field={field}
              value={values[field.key]}
              onSaved={onSaved}
              fieldUrl={pageUrl ? buildWebUrl(webBaseUrl, pageUrl, adminToken, field.key, previewExtra) : null}
              hasToken={!!adminToken}
              adminToken={adminToken}
              webBaseUrl={webBaseUrl}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function FieldRow({ field, value, onSaved, fieldUrl, hasToken, adminToken, webBaseUrl }) {
  // fallback = text z jazykových souborů webu (pole bez předvyplnění do databáze — webTextsSubscription.js)
  const currentVal = value ?? (field.default || field.fallback || '')
  const plain = field.type === 'plain'
  const [val, setVal] = useState(currentVal)
  const [saving, setSaving] = useState(false)
  const [translating, setTranslating] = useState(false)
  const [saved, setSaved] = useState(false)
  // null = nic, true = přeloženo OK, string = chybová hláška
  const [translateResult, setTranslateResult] = useState(null)
  const [rowId, setRowId] = useState(null)
  const [savedVal, setSavedVal] = useState(null) // poslední úspěšně uložená hodnota (pro retry překladu)
  const [saveError, setSaveError] = useState(null) // string s chybou, pokud uložení selhalo (jinak null)
  const changed = val !== currentVal
  const [restoring, setRestoring] = useState(false)
  const lostVars = plain ? missingPlaceholders(field.fallback, val) : []

  // Smazání úpravy: řádek z databáze pryč → web se vrátí k textu (a ručním překladům) z jazykových souborů.
  async function restoreDefault() {
    if (restoring || saving) return
    setRestoring(true); setSaveError(null); setTranslateResult(null)
    const { error } = await supabase.from('cms_variables').delete().eq('key', field.key)
    setRestoring(false)
    if (error) { setSaveError(staffErr(error, 'úpravu se nepodařilo smazat')); return }
    setVal(field.default || field.fallback || '')
    onSaved?.(field.key, undefined)
    purgeWebCache()
  }
  // Fire-and-forget invalidace cache na webu (supabase.php webtexts + page_cache).
  function purgeWebCache() {
    if (!adminToken || !webBaseUrl) return
    try {
      fetch(webBaseUrl.replace(/\/$/, '') + '/api/cms-cache-purge', { method: 'POST', headers: { 'X-CMS-Admin-Token': adminToken }, keepalive: true }).catch(() => {})
    } catch (_) { /* ignore */ }
  }

  // Spustí auto-překlad přes edge fn translate-content a zobrazí výsledek.
  async function runTranslate(id, text) {
    if (!id || typeof text !== 'string' || text.trim().length === 0) return
    setTranslating(true)
    setTranslateResult(null)
    const res = await autoTranslate({ table: 'cms_variables', id, fields: { value: text } })
    setTranslating(false)
    if (res?.success) {
      setTranslateResult(true)
    } else {
      // typické kódy: insufficient_credits, invalid_api_key, rate_limit, anthropic_error
      setTranslateResult(staffErr(res?.error, 'zkuste to znovu', TR_ERR))
    }
  }

  async function save() {
    if (saving || restoring) return
    if (plain && !val.trim()) { setSaveError('text nesmí být prázdný — pro návrat k původnímu použijte „Vrátit výchozí“'); return }
    setSaving(true)
    setTranslateResult(null)
    setSaveError(null)
    // Najdi existující řádek podle key. limit(1) (ne maybeSingle) — robustní
    // i kdyby v DB vznikly duplikáty / `key` ztratil UNIQUE constraint
    // (maybeSingle by hodil 406 a uložení by tiše selhalo). Sjednoceno s
    // edge funkcí `cms-save`.
    const { data: existingRows, error: selErr } = await supabase
      .from('cms_variables')
      .select('id')
      .eq('key', field.key)
      .limit(1)
    if (selErr) {
      setSaving(false)
      setSaveError(staffErr(selErr, 'nepodařilo se ověřit uložený text'))
      return
    }
    const existing = Array.isArray(existingRows) && existingRows.length > 0 ? existingRows[0] : null

    let error = null
    let id = existing?.id || null
    if (existing) {
      const res = await supabase.from('cms_variables').update({ value: val }).eq('id', existing.id)
      error = res.error
    } else {
      const res = await supabase.from('cms_variables').insert({ key: field.key, value: val, category: 'web' }).select('id').limit(1)
      error = res.error
      id = (Array.isArray(res.data) && res.data.length > 0) ? res.data[0].id : null
    }
    setSaving(false)
    if (error) {
      // Dřív se chyba tiše spolkla → tlačítko „Uložit" vypadalo, že nedělá nic.
      setSaveError(staffErr(error, 'zkuste to znovu'))
      return
    }
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
    onSaved?.(field.key, val)
    setRowId(id)
    setSavedVal(val)
    // Bez invalidace by anonymní návštěvník čekal až 30 min (webtexts TTL), než by viděl uloženou změnu.
    purgeWebCache()
    // Auto-překlad pro web (na pozadí, jen pro non-empty); URL videa se nepřekládá
    if (id && field.type !== 'video') await runTranslate(id, val)
  }

  const hasValue = !!value

  return (
    <div className="mt-3" data-cms-field={field.key} style={{ scrollMarginTop: 80 }}>
      <div className="flex items-center gap-2 mb-1 max-lg:flex-wrap max-lg:[overflow-wrap:anywhere]">
        <span
          className="inline-block w-2 h-2 rounded-full shrink-0"
          style={{ background: hasValue ? '#22c55e' : '#d4d4d8' }}
          title={hasValue ? 'Uloženo v DB' : 'Výchozí hodnota (neuloženo)'}
        />
        <span className="text-xs font-extrabold uppercase" style={{ color: '#1a2e22' }}>{field.label}</span>
        {field.hint && (
          <span className="text-xs" style={{ color: '#9ab3a5', fontStyle: 'italic' }}>{field.hint}</span>
        )}
        {!hasValue && (
          <span className="text-xs" style={{ color: '#d97706' }}>výchozí</span>
        )}
        <span className="text-xs font-mono ml-auto" style={{ color: '#9ab3a5' }}>{field.key}</span>
        {fieldUrl && (
          <a
            href={fieldUrl}
            target="_blank" rel="noopener noreferrer"
            title={hasToken ? 'Otevřít na webu a zvýraznit tento text' : 'Chybí cms_admin_token v app_settings (zvýraznění nebude fungovat)'}
            className="rounded-btn text-xs font-extrabold cursor-pointer shrink-0 max-lg:min-w-[40px] max-lg:min-h-[36px] max-lg:inline-flex max-lg:items-center max-lg:justify-center"
            style={{
              padding: '2px 8px', background: '#f1faf7', color: '#1a2e22',
              border: '1px solid #d4e8e0', textDecoration: 'none',
            }}
          >
            🔗
          </a>
        )}
      </div>
      <div>
        <div style={{
          borderRadius: 12,
          outline: changed ? '2px solid #f59e0b' : 'none',
          outlineOffset: 2,
        }}>
          {plain ? (
            <PlainTextField value={val} onChange={v => { setVal(v); if (saveError) setSaveError(null) }} />
          ) : field.type === 'video' ? (
            <VideoField
              value={val}
              onChange={v => { setVal(v); if (saveError) setSaveError(null) }}
              storagePrefix={field.storagePrefix}
            />
          ) : (
            <RichTextEditor
              value={val}
              onChange={v => { setVal(v); if (saveError) setSaveError(null) }}
              placeholder="Začněte psát… (lišta nahoře — tučné, kurzíva, barva, velikost)"
              minHeight={field.type === 'textarea' ? 120 : 56}
            />
          )}
        </div>
        <div className="flex gap-2 items-center mt-2 flex-wrap">
          {changed && (
            <button
              onClick={save}
              disabled={saving}
              className="rounded-btn text-xs font-extrabold uppercase cursor-pointer max-lg:min-h-[40px] max-lg:min-w-[96px]"
              style={{ padding: '8px 14px', background: '#74FB71', color: '#1a2e22', border: 'none' }}
            >
              {saving ? 'Ukládám…' : 'Uložit'}
            </button>
          )}
          {lostVars.length > 0 && (
            <span className="text-xs font-bold" style={{ color: '#b45309' }}>⚠ V textu chybí {lostVars.join(', ')} — web tam dosazuje hodnotu (cenu, datum…).</span>
          )}
          {plain && hasValue && !changed && (
            <button onClick={restoreDefault} disabled={restoring}
              title="Smaže úpravu z databáze — web znovu použije text a ruční překlady z jazykových souborů"
              className="rounded-btn text-xs font-extrabold cursor-pointer max-lg:min-h-[36px]"
              style={{ padding: '4px 10px', background: '#f1f5f9', color: '#334155', border: '1px solid #cbd5e1' }}>
              {restoring ? '…' : 'Vrátit výchozí'}
            </button>
          )}
          {!changed && saved && !translating && translateResult === null && (
            <span className="text-xs font-bold" style={{ color: '#22c55e' }}>Uloženo</span>
          )}
          {saveError && (
            <span className="text-xs font-bold" style={{ color: '#dc2626' }}>✗ Uložení selhalo: {saveError}</span>
          )}
          {translating && (
            <span className="text-xs font-bold" style={{ color: '#1d4ed8' }}>🌍 Překládám do EN/DE/ES/FR/NL/PL…</span>
          )}
          {!translating && translateResult === true && (
            <span className="text-xs font-bold" style={{ color: '#22c55e' }}>🌍 Přeloženo ✓</span>
          )}
          {!translating && typeof translateResult === 'string' && (
            <>
              <span className="text-xs font-bold" style={{ color: '#dc2626' }}>🌍 Překlad selhal: {translateResult}</span>
              {rowId && savedVal && (
                <button
                  onClick={() => runTranslate(rowId, savedVal)}
                  className="rounded-btn text-xs font-extrabold cursor-pointer max-lg:min-h-[36px]"
                  style={{ padding: '4px 10px', background: '#fee2e2', color: '#991b1b', border: '1px solid #fecaca' }}
                >
                  Zkusit přeložit znovu
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
