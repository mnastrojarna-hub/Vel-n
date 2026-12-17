import { useState, useEffect, useCallback } from 'react'
import Button from '../../../components/ui/Button'
import { supabase } from '../../../lib/supabase'

// Finance → Banka: jednotná lhůta na zaplacení (QR / převod / krypto — rezervace, výbava, e-shop, poukaz, doplatek,
// předplatné) a automatické rušení nezaplacených objednávek e-shopu. Sjednocení plateb web × appka (2026-12-18).
// Bez SQL 20261219a (RPC get_payment_capabilities chybí) se panel neukáže vůbec; bez 20261219k chybí jen druhá část.

const HOLDS = [30, 60, 90, 120, 180, 240, 360, 720, 1440, 2880]
const label = (m) => (m % 1440 === 0 && m >= 2880 ? `${m / 1440} dny` : m % 60 === 0 ? `${m / 60} h` : `${m} min`)
const box = { background: '#fff', border: '1px solid #d4e8e0' }
const help = { fontSize: 12, lineHeight: 1.5, color: '#4a6357' }

export default function BankPayHold({ notify }) {
  const [caps, setCaps] = useState(undefined) // undefined = načítá, null = SQL chybí
  const [hold, setHold] = useState('')
  const [shop, setShop] = useState(null) // null = SQL 20261219k chybí
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const c = await supabase.rpc('get_payment_capabilities', { p_source: 'web' })
    if (c.error || !c.data?.hold) { setCaps(null); return }
    setCaps(c.data)
    const { data: s } = await supabase.from('app_settings').select('key, value').in('key', ['payment_hold', 'shop_auto_cancel'])
    const ph = (s || []).find(r => r.key === 'payment_hold')?.value
    setHold(c.data.hold.unified && ph?.hold_minutes ? String(ph.hold_minutes) : '')
    const sa = (s || []).find(r => r.key === 'shop_auto_cancel')?.value
    const probe = await supabase.rpc('auto_cancel_unpaid_shop_orders') // jen zjistí, zda funkce existuje (obsluha ji nesmí spustit → forbidden)
    const exists = !(probe.error && /PGRST202|Could not find the function/i.test(`${probe.error.code} ${probe.error.message}`))
    setShop(exists ? { enabled: sa?.enabled === true, grace: Number(sa?.grace_hours) || 24 } : null)
  }, [])
  useEffect(() => { load() }, [load])

  if (!caps) return null

  const saveHold = async () => {
    setBusy(true)
    const { data, error } = await supabase.rpc('admin_set_payment_hold', { p_minutes: hold === '' ? null : Number(hold) })
    setBusy(false)
    if (error || data?.success === false) { notify('bad', `Lhůtu se nepodařilo uložit (${data?.error || error?.message || 'chyba'}).`); return }
    notify('ok', hold === '' ? 'Jednotná lhůta vypnutá — platí původní lhůty.' : `Lhůta na zaplacení je ${label(Number(hold))} všude.`)
    load()
  }
  const saveShop = async (enabled, grace) => {
    setBusy(true)
    const { data, error } = await supabase.rpc('admin_set_shop_auto_cancel', { p_enabled: enabled, p_grace_hours: grace })
    setBusy(false)
    if (error || data?.success === false) { notify('bad', `Nastavení se nepodařilo uložit (${data?.error || error?.message || 'chyba'}).`); return }
    notify('ok', enabled ? `Nezaplacené objednávky e-shopu se zruší ${grace} h po lhůtě a zboží se vrátí na sklad.` : 'Automatické rušení objednávek e-shopu je vypnuté.')
    load()
  }

  const h = caps.hold
  return (
    <div className="p-4 rounded-card mb-4" style={box} data-bank="payhold">
      <div className="text-xs font-extrabold uppercase tracking-wide mb-2" style={{ color: '#1a2e22' }}>Lhůta na zaplacení</div>
      <div className="flex gap-2 items-center flex-wrap mb-1">
        <select value={hold} onChange={e => setHold(e.target.value)} disabled={busy} className="rounded-btn text-sm"
          style={{ padding: '6px 10px', border: '1px solid #d4e8e0', background: '#f1faf7', color: '#1a2e22' }}>
          <option value="">Vypnuto — původní lhůty</option>
          {HOLDS.map(m => <option key={m} value={m}>{label(m)}</option>)}
        </select>
        <Button onClick={saveHold} disabled={busy}>Uložit</Button>
      </div>
      <div style={help}>
        {h.unified
          ? `Platí všude stejně: rezervace motorky i výbavy, doplatek úpravy, e-shop, dárkový poukaz, předplatné — QR / převod i kryptoměna, web i aplikace (aplikace až po zapnutí přepínačů bank_payments_app).`
          : `Teď platí původní lhůty: rezervace z webu ${label(h.booking_minutes)}, doplatek ${label(h.change_minutes)}, e-shop a poukaz ${label(h.order_minutes)}.`}
        {' '}Nastavte až po nahrání nového webu — starší web by zákazníkům psal původní lhůtu.
      </div>

      {shop && (
        <div className="mt-3 pt-3" style={{ borderTop: '1px solid #d4e8e0' }}>
          <label className="flex gap-2 items-center text-sm font-bold" style={{ color: '#1a2e22' }}>
            <input type="checkbox" checked={shop.enabled} disabled={busy} onChange={e => saveShop(e.target.checked, shop.grace)} />
            Rušit nezaplacené objednávky e-shopu automaticky
          </label>
          <div className="flex gap-2 items-center flex-wrap mt-1" style={help}>
            <span>Rezerva po lhůtě:</span>
            <select value={shop.grace} disabled={busy} onChange={e => saveShop(shop.enabled, Number(e.target.value))} className="rounded-btn text-sm"
              style={{ padding: '4px 8px', border: '1px solid #d4e8e0', background: '#f1faf7', color: '#1a2e22' }}>
              {[24, 48, 72, 168].map(g => <option key={g} value={g}>{g} h</option>)}
            </select>
          </div>
          <div style={help}>Objednávka bez platby se zruší po lhůtě na zaplacení + rezervě a zboží se vrátí na sklad. Platba, která dorazí později, půjde k vám ke spárování. Objednávky předplatného se takto neruší.</div>
        </div>
      )}
    </div>
  )
}
