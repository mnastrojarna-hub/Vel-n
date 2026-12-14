import { useState, useEffect } from 'react'
import Button from '../../../components/ui/Button'
import { loadSettings, saveSettings } from './cryptoApi'
import { errorText } from './cryptoFormat'
import { LIMIT_KEYS, hardeningAvailable, limitsKnown, noteLimitsMissing } from './cryptoHardening'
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
// Stropy zakládání plateb (ochrana proti zahlcení adres). Ukazují se jen když je má server uložené, nebo když
// je uložit umí — starší SQL klíč odmítne (bad_key), pole se pak schovají a zbytek se uloží.
const LIMITS = [
  ['max_requests_per_hour', 'Nejvíc nových plateb jedné mince', 'za hodinu', 5, 1000, 'Po překročení server další platbu touto mincí dočasně odmítne.'],
  ['max_requests_per_target_day', 'Nejvíc pokusů o platbu jedné rezervace / objednávky', 'za den', 3, 100, ''],
  ['max_requests_per_client_hour', 'Nejvíc pokusů jednoho zákazníka', 'za hodinu', 2, 100, 'Počítá se podle e-mailu a IP adresy.'],
]

export default function CryptoSettings({ notify }) {
  const [vals, setVals] = useState(null)
  const [orig, setOrig] = useState({})
  const [state, setState] = useState('loading')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)

  const [tries, setTries] = useState(0)
  useEffect(() => {
    let on = true
    loadSettings().then(r => {
      if (!on) return
      // výpadek spojení / chyba čtení ≠ „databázová část chybí“ — nabídnout nové načtení, ne prázdný formulář
      if (!r.ok && !r.missing) { setState('error'); return }
      if (!r.ok || !r.value) { setState('missing'); return }
      const v = Object.fromEntries(FIELDS.map(([k, , , , , d]) => [k, String(r.value[k] ?? d)]))
      // strop bez uložené hodnoty = prázdné pole (platí výchozí hodnota serveru)
      for (const k of LIMIT_KEYS) v[k] = r.value[k] != null ? String(r.value[k]) : ''
      setVals(v); setOrig(v); setState('ready')
    })
    return () => { on = false }
  }, [tries])

  // stropy jen když je server umí (přicházejí stejnou migrací jako ostatní úpravy krypto plateb)
  const [hard, setHard] = useState(false)
  useEffect(() => { let on = true; hardeningAvailable().then(v => { if (on) setHard(v) }); return () => { on = false } }, [])
  const showLimits = hard && limitsKnown()

  async function save() {
    if (busy) return
    const patch = {}
    for (const [k, label, unit, min, max] of FIELDS) {
      if (vals[k] === orig[k]) continue
      const n = Number(String(vals[k]).replace(',', '.'))
      if (!Number.isFinite(n) || n < min || n > max) { setErr(`${label}: povoleno ${min}–${max} ${unit}.`); return }
      patch[k] = n
    }
    if (showLimits) {
      for (const [k, label, unit, min, max] of LIMITS) {
        if (vals[k] === orig[k] || String(vals[k]).trim() === '') continue
        const n = Number(String(vals[k]).replace(',', '.'))
        if (!Number.isInteger(n) || n < min || n > max) { setErr(`${label}: povoleno ${min}–${max} ${unit} (celé číslo).`); return }
        patch[k] = n
      }
    }
    if (!Object.keys(patch).length) { setErr('Nic se nezměnilo.'); return }
    setBusy(true); setErr(null)
    let r = await saveSettings(patch)
    let dropped = false
    if (!r.ok && r.code === 'bad_key' && LIMIT_KEYS.includes(r.data?.key)) {
      // server stropy ještě neumí: schovat je a uložit ostatní změny (odmítnuté uložení nic nezapsalo)
      noteLimitsMissing(); dropped = true
      for (const k of LIMIT_KEYS) delete patch[k]
      r = Object.keys(patch).length ? await saveSettings(patch) : { ok: true }
    }
    setBusy(false)
    if (dropped) setVals(v => ({ ...v, ...Object.fromEntries(LIMIT_KEYS.map(k => [k, orig[k]])) }))
    if (!r.ok) { setErr(r.code === 'out_of_range' || r.code === 'bad_key' ? `${errorText(r.code)}${r.data?.key ? ` (${r.data.key})` : ''}` : errorText(r.code)); return }
    setOrig(dropped ? { ...vals, ...Object.fromEntries(LIMIT_KEYS.map(k => [k, orig[k]])) } : vals)
    notify(dropped ? 'warn' : 'ok', dropped ? 'Uloženo bez stropů zakládání plateb — ty server zatím neumí (budou dostupné po nasazení úprav krypto plateb).' : 'Nastavení krypto plateb uloženo.')
  }

  if (state === 'loading') return null
  if (state === 'error') return <Notice tone="bad">Nastavení se nepodařilo načíst. <button onClick={() => { setState('loading'); setTries(t => t + 1) }} className="underline font-bold cursor-pointer" style={{ background: 'none', border: 'none', color: 'inherit' }}>Zkusit znovu</button></Notice>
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
      {showLimits && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-3 mt-4 pt-3" style={{ borderTop: '1px solid #e3efe9' }} data-crypto-limits>
          {LIMITS.map(([k, label, unit, min, max, hint]) => (
            <div key={k}>
              <label className="block text-sm font-bold" style={{ color: '#1a2e22' }}>{label}</label>
              <div className="flex items-center gap-2">
                <input type="number" min={min} max={max} value={vals[k]} placeholder="výchozí" onChange={e => setVals(v => ({ ...v, [k]: e.target.value }))}
                  className="rounded-btn text-sm outline-none" style={{ ...inputStyle, width: 120 }} />
                <span style={{ fontSize: 13 }}>{unit}</span>
              </div>
              {hint && <div style={{ fontSize: 12, color: '#4a6357' }}>{hint}</div>}
            </div>
          ))}
        </div>
      )}
      {err && <div className="mt-3" style={{ color: '#dc2626', fontSize: 13, fontWeight: 700 }}>{err}</div>}
      <div className="mt-4"><Button green onClick={save} disabled={busy}>{busy ? 'Ukládám…' : 'Uložit nastavení'}</Button></div>
    </div>
  )
}
