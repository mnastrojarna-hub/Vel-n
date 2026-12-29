import { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import Button from '../ui/Button'
import { LoadError } from '../ui/States'
import GearRentals from './GearRentals'

// Záložka „Výpůjčky“: výpůjčka výbavy je běžná rezervace (bookings.booking_kind='gear')
// → spravuje se v Rezervacích (filtr „Jen výbava“, odkaz /rezervace?kind=gear).
// Starý seznam objednávek z e-shopové cesty (gear_rentals + shop_orders, create_gear_rental_order
// je vypnutá) se ukáže JEN, když v tabulce nějaké řádky jsou — kvůli dořešení starších objednávek.

async function loadCounts() {
  const gear = () => supabase.from('bookings').select('id', { count: 'exact', head: true }).eq('booking_kind', 'gear')
  const res = await Promise.all([
    gear().in('status', ['reserved', 'active']), gear().eq('status', 'pending'),
    supabase.from('gear_rentals').select('order_id', { count: 'exact', head: true }),
  ])
  const failed = res.find(r => r.error)
  if (failed) throw failed.error
  return { upcoming: res[0].count ?? 0, pending: res[1].count ?? 0, legacy: res[2].count ?? 0 }
}

export default function GearBookingsLink({ prices }) {
  const navigate = useNavigate()
  const [counts, setCounts] = useState(null)
  const [error, setError] = useState(null)

  const load = useCallback(async () => {
    setError(null)
    try { setCounts(await loadCounts()) } catch (e) { setError(e) }
  }, [])
  useEffect(() => { load() }, [load])

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-card shadow-card" style={{ padding: 16 }}>
        <div className="font-extrabold uppercase tracking-wide text-sm mb-2" style={{ color: '#1a2e22' }}>Výpůjčky výbavy jsou v Rezervacích</div>
        <p className="text-sm mb-3" style={{ color: '#1a2e22', lineHeight: 1.6 }}>
          Každá výpůjčka výbavy bez motorky je rezervace se stejnými stavy jako rezervace motorky
          (čeká na platbu → rezervováno → aktivní → dokončeno / zrušeno). Detail, platby, doklady, kódy, předávací
          protokol i úpravy termínu najdete v Rezervacích pod filtrem „Jen výbava“.
        </p>
        {counts && (
          <p className="text-sm mb-3" style={{ color: '#1a2e22' }}>
            Rezervované a probíhající: <strong>{counts.upcoming}</strong> · čeká na platbu: <strong>{counts.pending}</strong>
          </p>
        )}
        <LoadError error={error} what="počty výpůjček a starší objednávky" onRetry={load} />
        <Button green onClick={() => navigate('/rezervace?kind=gear')} className="max-lg:min-h-[40px]">Otevřít výpůjčky výbavy</Button>
      </div>

      {counts?.legacy > 0 && (
        <div className="space-y-2">
          <div className="font-extrabold uppercase tracking-wide text-sm" style={{ color: '#1a2e22' }}>Starší objednávky výbavy (e-shop, před převodem na rezervace)</div>
          <p className="text-xs" style={{ color: '#6b7a72' }}>
            Objednávky vytvořené původní cestou přes e-shop ({counts.legacy}). Nové výpůjčky už sem nepřibývají.
          </p>
          <GearRentals prices={prices} />
        </div>
      )}
    </div>
  )
}
