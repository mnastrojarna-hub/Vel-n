// Analýza → Appka: kolik lidí má mobilní appku a jak ji používají. Každá instalace appky má vlastní náhodné číslo a hlásí se
// do app_installations (nezávisle na souhlasu s upozorněními); součty vrací RPC get_app_install_stats (jen admin).
// „Podle starší evidence“ = odhad z push_tokens z doby, než tahle evidence vznikla — zůstává jen pro srovnání.
import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import AppCrashReports from './AppCrashReports'
import InstallsChart from './InstallsChart'
import { Loading, LoadError } from '../../components/ui/States'
import { num } from '../../lib/format'

const CARDS = [
  { key: 'active_devices', label: 'Aktivní zařízení', hint: 'appka se ozvala za posledních 30 dní', big: true },
  { key: 'dau', label: 'Denně aktivní', hint: 'za posledních 24 hodin' },
  { key: 'wau', label: 'Týdně aktivní', hint: 'za posledních 7 dní' },
  { key: 'app_users', label: 'Uživatelé appky', hint: 'různé účty, které mají appku' },
  { key: 'android', label: 'Android', hint: 'aktivní za 30 dní' },
  { key: 'ios', label: 'iPhone', hint: 'aktivní za 30 dní' },
  { key: 'push_enabled_devices', label: 'Povolená upozornění', hint: 'aktivní zařízení, kterým jdou zprávy do mobilu' },
  { key: 'app_bookings', label: 'Rezervace z appky', hint: 'vytvořené v mobilní appce' },
  { key: 'installs_total', label: 'Instalace celkem', hint: 'všechny evidované instalace' },
  { key: 'push_active_devices', label: 'Podle starší evidence', hint: 'odhad z doby před vlastní evidencí, jen pro srovnání' },
]

export default function AplikaceStats() {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  useEffect(() => { load() }, [])

  async function load() {
    setLoading(true)
    setError(null)
    try {
      const { data, error } = await supabase.rpc('get_app_install_stats')
      if (error) throw error
      setData(typeof data === 'string' ? JSON.parse(data) : data)
    } catch (e) {
      setError(e)
    } finally {
      setLoading(false)
    }
  }

  if (loading) return <Loading />
  if (error) return <LoadError error={error} what="statistiku appky" onRetry={load} />

  const val = (k) => num(data?.[k])

  return (
    <div>
      {/* Telefon: dlaždice ve 2 sloupcích (min. 140 px), jinak původní mřížka 180 px */}
      <div className="grid-cols-[repeat(auto-fit,minmax(180px,1fr))] max-md:grid-cols-[repeat(auto-fit,minmax(140px,1fr))]" style={{ display: 'grid', gap: 14, marginBottom: 16 }}>
        {CARDS.map((c) => (
          <div
            key={c.key}
            style={{
              background: c.big ? '#1a2e22' : '#fff',
              color: c.big ? '#fff' : '#1a2e22',
              border: c.big ? 'none' : '1px solid #e3ece8',
              borderRadius: 14,
              padding: '16px 18px',
              boxShadow: c.big ? '0 8px 24px rgba(26,46,34,.18)' : '0 2px 10px rgba(26,46,34,.05)',
            }}
          >
            <div style={{ fontSize: c.big ? 38 : 30, fontWeight: 800, lineHeight: 1.1, color: c.big ? '#74FB71' : '#1a2e22' }}>
              {val(c.key)}
            </div>
            <div style={{ fontSize: 14, fontWeight: 700, marginTop: 4 }}>{c.label}</div>
            <div style={{ fontSize: 12, color: c.big ? 'rgba(255,255,255,.7)' : '#7a8b82', marginTop: 3 }}>{c.hint}</div>
          </div>
        ))}
      </div>

      <InstallsChart />

      <p className="text-sm" style={{ color: '#6b7280', lineHeight: 1.6, maxWidth: 760 }}>
        Čísla jsou z vlastní evidence: každá nainstalovaná appka se občas ohlásí, i když nemá povolená upozornění.
        Není to oficiální počet stažení z Google Play ani App Store.
      </p>

      <AppCrashReports />
    </div>
  )
}
