import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { purgeWebCache } from '../lib/webCache'
import Button from '../components/ui/Button'
import { LoadError } from '../components/ui/States'
import { ask } from '../lib/ask'
import { staffErr } from '../lib/staffError'

const files = () => supabase.storage.from('media')
// název souboru bez diakritiky a mezer — jinak ho úložiště odmítne
const safeName = (name) => (name.replace(/\.[^.]+$/, '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'navod')

/**
 * Detail motorky → Údaje: návod k motorce (PDF nebo externí odkaz; PDF má přednost).
 * Web i aplikace čtou motorcycles.manual_url / manual_external_url. Při otevření se nic nezapisuje.
 */
export default function FleetDetailManual({ moto, set }) {
  const dir = `motos/${moto.id}/manual`
  const [manualUrl, setManualUrl] = useState(null)
  const [loadError, setLoadError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [externalUrl, setExternalUrl] = useState(moto.manual_external_url || '')
  const [savingExternal, setSavingExternal] = useState(false)
  const [externalError, setExternalError] = useState('')

  useEffect(() => { load() }, [moto.id])   // eslint-disable-line react-hooks/exhaustive-deps

  async function listNames() {
    const { data, error } = await files().list(dir)
    if (error) throw error
    return (data || []).map(f => f.name).filter(n => n !== '.emptyFolderPlaceholder')
  }

  async function load() {
    setLoadError(null)
    try {
      const names = await listNames()
      const urls = names.map(n => files().getPublicUrl(`${dir}/${n}`).data.publicUrl)
      setManualUrl(urls.find(u => u === moto.manual_url) || urls[0] || null)
    } catch (e) { setLoadError(e) }
  }

  async function run(fn) {
    if (busy) return
    setBusy(true); setErr('')
    try { await fn() } catch (e) { setErr(staffErr(e)) } finally { setBusy(false) }
  }

  // odkaz na PDF v kartě motorky (čte ho web i aplikace)
  async function link(url) {
    const { error } = await supabase.from('motorcycles').update({ manual_url: url }).eq('id', moto.id)
    if (error) throw error
    set('manual_url', url)
    purgeWebCache()
  }

  // Nejdřív nahrát nový, teprve pak smazat starý — nepovedené nahrání nesmí připravit motorku o návod.
  async function upload(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    await run(async () => {
      const old = await listNames()
      const path = `${dir}/${safeName(file.name)}-${Date.now().toString(36)}.pdf`
      const { error } = await files().upload(path, file, { contentType: 'application/pdf' })
      if (error) throw new Error('PDF se nepodařilo nahrát: ' + staffErr(error))
      const url = files().getPublicUrl(path).data.publicUrl
      await link(url)
      setManualUrl(url)
      if (old.length) {
        const { error: rmErr } = await files().remove(old.map(n => `${dir}/${n}`))
        if (rmErr) throw new Error('Nový návod platí, ale předchozí soubor se nepodařilo smazat: ' + staffErr(rmErr))
      }
    })
  }

  async function removePdf() {
    if (!(await ask('Opravdu smazat nahraný PDF návod?', { danger: true, confirmLabel: 'Smazat' }))) return
    await run(async () => {
      const old = await listNames()
      await link(null)
      if (old.length) {
        const { error } = await files().remove(old.map(n => `${dir}/${n}`))
        if (error) throw new Error('Zákazníkům se návod už neukazuje, ale soubor se nepodařilo smazat: ' + staffErr(error))
      }
      setManualUrl(null)
    })
  }

  async function saveExternal() {
    setExternalError('')
    const trimmed = (externalUrl || '').trim()
    if (trimmed && !/^https?:\/\//i.test(trimmed)) {
      setExternalError('URL musí začínat http:// nebo https://')
      return
    }
    setSavingExternal(true)
    const { error: updErr } = await supabase.from('motorcycles')
      .update({ manual_external_url: trimmed || null }).eq('id', moto.id)
    setSavingExternal(false)
    if (updErr) { setExternalError(staffErr(updErr)); return }
    if (!trimmed) setExternalUrl('')
    set('manual_external_url', trimmed || null)
  }

  return (
    <div className="mt-5 p-3 rounded-lg space-y-3" style={{ background: '#f1faf7', border: '1px solid #d4e8e0' }}>
      <div>
        <div className="flex items-center gap-3 flex-wrap">
          <span className="text-sm font-extrabold uppercase tracking-wide" style={{ color: '#1a2e22' }}>Návod k motorce (PDF)</span>
          <label className="rounded-btn text-sm font-extrabold cursor-pointer max-lg:!py-2"
            style={{ padding: '4px 14px', background: '#dbeafe', color: '#2563eb' }}>
            {busy ? 'Pracuji…' : manualUrl ? 'Aktualizovat' : '+ Nahrát'}
            <input type="file" accept=".pdf" onChange={upload} disabled={busy} className="hidden" />
          </label>
          {manualUrl && (
            <>
              <a href={manualUrl} target="_blank" rel="noopener noreferrer"
                className="text-sm font-bold underline" style={{ color: '#1a8a18' }}>
                Zobrazit PDF ↗
              </a>
              <button type="button" onClick={removePdf} disabled={busy}
                className="rounded-btn text-sm font-extrabold cursor-pointer max-lg:!py-2"
                style={{ padding: '4px 10px', background: '#fee2e2', color: '#dc2626', border: 'none' }}>
                Smazat
              </button>
            </>
          )}
        </div>
        <LoadError error={loadError} onRetry={load} what="nahraný návod" />
        {manualUrl && moto.manual_url !== manualUrl && (
          <div className="flex items-center gap-2 flex-wrap mt-2 text-sm" style={{ color: '#b45309' }}>
            <span>PDF je nahrané, ale zákazník ho na webu ani v aplikaci neuvidí — v kartě motorky {moto.manual_url ? 'je odkaz na jiný soubor' : 'na něj chybí odkaz'}.</span>
            <Button small onClick={() => run(() => link(manualUrl))} disabled={busy}>Zobrazovat zákazníkům</Button>
          </div>
        )}
        {err && <p className="text-sm mt-2" style={{ color: '#dc2626' }}>{err}</p>}
      </div>

      <div className="border-t pt-3" style={{ borderColor: '#d4e8e0' }}>
        <label className="block text-sm font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>
          Externí odkaz na návod
        </label>
        <div className="flex items-center gap-2 flex-wrap">
          <input type="url" value={externalUrl} onChange={e => setExternalUrl(e.target.value)}
            placeholder="https://www.priklad-vyrobce.cz/manual.html"
            className="flex-1 min-w-[260px] rounded-btn text-sm outline-none max-sm:min-w-0 max-sm:basis-full"
            style={{ padding: '8px 12px', background: '#fff', border: '1px solid #d4e8e0', color: '#0f1a14' }} />
          <button type="button" onClick={saveExternal} disabled={savingExternal}
            className="rounded-btn text-sm font-extrabold cursor-pointer"
            style={{ padding: '8px 14px', background: '#74FB71', color: '#1a2e22', border: 'none' }}>
            {savingExternal ? 'Ukládám…' : 'Uložit URL'}
          </button>
          {moto.manual_external_url && (
            <a href={moto.manual_external_url} target="_blank" rel="noopener noreferrer"
              className="text-sm font-bold underline" style={{ color: '#1a8a18' }}>
              Otevřít ↗
            </a>
          )}
        </div>
        {externalError && <p className="text-sm mt-1" style={{ color: '#dc2626' }}>{externalError}</p>}
      </div>

      <p className="text-sm" style={{ color: '#1a2e22' }}>
        Pokud je nahráno <strong>PDF</strong>, zobrazí se zákazníkům jako návod ke stažení. Pokud PDF není, použije se <strong>externí odkaz</strong>. {moto.manual_url
          ? <span style={{ color: '#1a8a18' }}>Aktivní zdroj: PDF.</span>
          : moto.manual_external_url
            ? <span style={{ color: '#1a8a18' }}>Aktivní zdroj: externí odkaz.</span>
            : <span style={{ color: '#b45309' }}>Žádný návod není nastaven.</span>}
      </p>
    </div>
  )
}
