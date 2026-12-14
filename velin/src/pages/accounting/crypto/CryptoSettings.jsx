import { useState, useEffect } from 'react'
import Button from '../../../components/ui/Button'
import { loadSettings, saveSettings } from './cryptoApi'
import { errorText } from './cryptoFormat'
import { Notice, inputStyle } from './cryptoUi'

// Netajné nastavení app_settings.crypto_payments (rozsahy hlídá i RPC admin_crypto_settings_save).
const FIELDS = [
  ['quote_minutes_booking', 'Platnost kurzu — rezervace a doplatky', 'min', 30, 1440, 180, 'Po tuto dobu drží nezaplacená rezervace termín.'],
  ['quote_minutes_other', 'Platnost kurzu — e-shop, poukazy', 'min', 30, 10080, 1440, ''],
  ['underpay_tolerance_pct', 'Tolerance nedoplatku', '%', 0, 5, 1, 'Pošle-li zákazník nejvýš o tolik méně, platba se uzná celá.'],
  ['overpay_note_pct', 'Přeplatek k rozhodnutí od', '%', 0, 50, 2, 'Přeplatek nad toto procento A zároveň nad částku níže jde obsluze.'],
  ['overpay_note_czk', 'Přeplatek k rozhodnutí od', 'Kč', 0, 10000, 50, ''],
  ['refund_days', 'Lhůta vratky', 'dní', 1, 90, 30, 'Lhůta uvedená zákazníkovi; po ní svítí vratka ve Velínu červeně.'],
  ['min_czk', 'Nejnižší částka platby kryptoměnou', 'Kč', 1, 100000, 50, ''],
  ['rate_max_age_minutes', 'Nejstarší použitelný kurz', 'min', 5, 60, 15, 'Starší kurz = platba kryptoměnou je dočasně nedostupná.'],
]

export default function CryptoSettings({ notify }) {
  const [vals, setVals] = useState(null)
  const [orig, setOrig] = useState({})
  const [state, setState] = useState('loading')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)

  useEffect(() => {
    loadSettings().then(r => {
      if (!r.ok || !r.value) { setState('missing'); return }
      const v = Object.fromEntries(FIELDS.map(([k, , , , , d]) => [k, String(r.value[k] ?? d)]))
      setVals(v); setOrig(v); setState('ready')
    })
  }, [])

  async function save() {
    const patch = {}
    for (const [k, label, unit, min, max] of FIELDS) {
      if (vals[k] === orig[k]) continue
      const n = Number(String(vals[k]).replace(',', '.'))
      if (!Number.isFinite(n) || n < min || n > max) { setErr(`${label}: povoleno ${min}–${max} ${unit}.`); return }
      patch[k] = n
    }
    if (!Object.keys(patch).length) { setErr('Nic se nezměnilo.'); return }
    setBusy(true); setErr(null)
    const r = await saveSettings(patch)
    setBusy(false)
    if (!r.ok) { setErr(errorText(r.code)); return }
    setOrig(vals); notify('ok', 'Nastavení krypto plateb uloženo.')
  }

  if (state === 'loading') return null
  if (state === 'missing') return <Notice>Nastavení bude dostupné po nasazení databázové části.</Notice>
  return (
    <div className="p-4 rounded-card" style={{ background: '#fff', border: '1px solid #d4e8e0' }}>
      <div className="text-xs font-extrabold uppercase tracking-wide mb-3" style={{ color: '#1a2e22' }}>Nastavení</div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-3">
        {FIELDS.map(([k, label, unit, min, max, , hint]) => (
          <div key={k}>
            <label className="block text-sm font-bold" style={{ color: '#1a2e22' }}>{label}</label>
            <div className="flex items-center gap-2">
              <input type="number" min={min} max={max} value={vals[k]} onChange={e => setVals(v => ({ ...v, [k]: e.target.value }))}
                className="rounded-btn text-sm outline-none" style={{ ...inputStyle, width: 120 }} />
              <span style={{ fontSize: 13 }}>{unit}</span>
            </div>
            {hint && <div style={{ fontSize: 12, color: '#4a6357' }}>{hint}</div>}
          </div>
        ))}
      </div>
      {err && <div className="mt-3" style={{ color: '#dc2626', fontSize: 13, fontWeight: 700 }}>{err}</div>}
      <div className="mt-4"><Button green onClick={save} disabled={busy}>{busy ? 'Ukládám…' : 'Uložit nastavení'}</Button></div>
    </div>
  )
}
