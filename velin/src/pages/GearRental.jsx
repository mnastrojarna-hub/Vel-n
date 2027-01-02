import { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { debugLog } from '../lib/debugLog'
import Tabs, { useTabParam } from '../components/ui/Tabs'
import { LoadError } from '../components/ui/States'
import GearPriceList from '../components/gear/GearPriceList'
import GearExtras from '../components/gear/GearExtras'
import { loadExtras } from '../components/gear/gearExtrasApi'
import GearBookingsLink from '../components/gear/GearBookingsLink'

// Flotila → Půjčení výbavy: půjčení JEN výbavy (bez motorky) z webu /pujceni-obleceni.
// Ceník gear_rental_prices + nastavení app_settings.gear_rental / gear_stock_check.
// Výpůjčky = rezervace bookings.booking_kind='gear' → záložka „Výpůjčky“ odkazuje do Rezervací
// (/rezervace?kind=gear); starý seznam gear_rentals jen pro dřívější objednávky.

// Záložka „Doplňky“ (gear_extras) se ukáže, až tabulka v databázi existuje.
const TABS = [{ key: 'cenik', label: 'Ceník a nastavení' }, { key: 'doplnky', label: 'Doplňky' }, { key: 'vypujcky', label: 'Výpůjčky' }]

export default function GearRental() {
  const navigate = useNavigate()
  const [tab, setTab] = useTabParam(TABS.map(t => t.key), { page: 'GearRental' })
  const [prices, setPrices] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [extras, setExtras] = useState(null)   // null = tabulka (zatím) není
  const [extrasErr, setExtrasErr] = useState(null)

  const loadPrices = useCallback(async () => {
    const { data, error: e } = await supabase.from('gear_rental_prices').select('*').order('sort_order').order('key')
    setError(e || null)
    if (!e) setPrices(data || [])
    setLoading(false)
  }, [])
  const reloadExtras = useCallback(async () => {
    try { setExtras(await loadExtras()); setExtrasErr(null) } catch (e) { setExtrasErr(e) }
  }, [])
  useEffect(() => { debugLog('page.mount', 'GearRental'); loadPrices(); reloadExtras() }, [loadPrices, reloadExtras])

  return (
    <div>
      <button type="button" onClick={() => navigate('/flotila')}
        className="text-sm font-bold cursor-pointer bg-transparent border-none p-0 mb-2 max-lg:min-h-[36px]" style={{ color: '#1a2e22' }}>
        ← Flotila
      </button>
      <p className="text-sm mb-4" style={{ color: '#4a6357' }}>
        Půjčení jen výbavy bez motorky. Na webu je to stránka „Půjčení oblečení“ — tady se nastavuje, co nabízí a za kolik.
      </p>
      <Tabs tabs={TABS.filter(t => t.key !== 'doplnky' || extras || extrasErr)} active={tab} onChange={setTab} />
      <LoadError error={error} what="ceník výbavy" onRetry={loadPrices} />
      {tab === 'doplnky' && <LoadError error={extrasErr} what="doplňky" onRetry={reloadExtras} />}
      {tab === 'doplnky' && extras && <GearExtras extras={extras} reload={reloadExtras} />}
      {tab === 'vypujcky' && <GearBookingsLink prices={prices} />}
      {tab === 'cenik' && <GearPriceList prices={prices} loading={loading} failed={!!error} reload={loadPrices} />}
    </div>
  )
}
