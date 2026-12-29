import { useState, useEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import AiNotificationBell from './ai/AiNotificationBell'
import { subscribeRatingAlerts } from '../lib/ratingAlerts'
import { subscribeOpenRefunds, urgentBookingCount, anyOverdue, urgentSubscriptionRefundCount, anySubscriptionRefundOverdue } from '../pages/booking/refundBadgeStore'


const ROUTE_LABELS = {
  '/': 'Velín',
  '/flotila': 'Flotila',
  '/flotila/obleceni': 'Půjčení oblečení',
  '/rezervace': 'Rezervace',
  '/zakaznici': 'Zákazníci',
  '/finance': 'Finance',
  '/dokumenty': 'Dokumenty',
  '/sklady': 'Sklady',
  '/logistika': 'Logistika zboží',
  '/servis': 'Servis',
  '/zpravy': 'Zprávy',
  '/cms': 'Texty webu',
  '/analyza': 'Analýza',
  '/e-shop': 'E-shop',
  '/marketing': 'Marketing',
  '/statni-sprava': 'Státní správa',
  '/ai-copilot': 'AI Copilot',
  '/orchestrator': 'AI Ředitel',
  '/sos': 'SOS Panel',
  '/pobocky': 'Pobočky',
  '/trasy': 'Trasy',
  '/slevove-kody': 'Slevové kódy',
  '/zamestnanci': 'Zaměstnanci',
  '/uzivatele': 'Uživatelé Velína',
}

export default function Topbar() {
  const [time, setTime] = useState(new Date())
  const [notifs, setNotifs] = useState({ messages: 0, sos: 0, lowStock: 0, stkSoon: 0, kiosk: 0, service: 0 })
  const [dropdownOpen, setDropdownOpen] = useState(false)
  // Nízká hodnocení jízd (1–3 ★) k vyřízení (sdílený výpočet se Sidebarem, realtime).
  const [lowRatings, setLowRatings] = useState(0)
  useEffect(() => subscribeRatingAlerts(setLowRatings), [])
  // Nevyřízené vratky (admin_open_refunds; bez SQL 0 = zvonek beze změny)
  const [refunds, setRefunds] = useState({ count: 0, overdue: false, sub: 0, subOverdue: false })
  useEffect(() => subscribeOpenRefunds(o => setRefunds({ count: o.available ? urgentBookingCount(o.rows) : 0, overdue: o.available && anyOverdue(o.rows),
    sub: o.available ? urgentSubscriptionRefundCount(o.rows) : 0, subOverdue: o.available && anySubscriptionRefundOverdue(o.rows) })), [])
  const location = useLocation()
  const navigate = useNavigate()
  const dropdownRef = useRef(null)

  useEffect(() => {
    const interval = setInterval(() => setTime(new Date()), 1000)
    return () => clearInterval(interval)
  }, [])

  useEffect(() => { loadNotifications() }, [])
  useEffect(() => {
    const interval = setInterval(loadNotifications, 30000)
    // poplach samoobsluhy (dveře bez kódu) musí do zvonku hned, ne až za 30 s
    const channel = supabase.channel('topbar-kiosk-alerts')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'kiosk_alerts' }, () => loadNotifications())
      .subscribe()
    return () => { clearInterval(interval); supabase.removeChannel(channel) }
  }, [])

  useEffect(() => {
    function handleClick(e) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) setDropdownOpen(false)
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  async function loadNotifications() {
    try {
      const [msgRes, sosRes, invRes, stkRes, kioskRes, svcRes] = await Promise.all([
        // Stejná pravidla jako odznaky v menu (Sidebar) a Dashboard: zprávy jen od zákazníků, SOS včetně řešených.
        supabase.from('messages').select('id', { count: 'exact', head: true }).eq('direction', 'customer').is('read_at', null),
        supabase.from('sos_incidents').select('id', { count: 'exact', head: true }).in('status', ['reported', 'acknowledged', 'in_progress']),
        supabase.from('inventory').select('id, stock, min_stock'),
        supabase.from('motorcycles').select('id, stk_valid_until, license_required'),
        supabase.from('kiosk_alerts').select('id', { count: 'exact', head: true }).is('acknowledged_at', null),
        supabase.rpc('get_service_due_count'),
      ])
      // „Nízké zásoby" jen když je nastavené smysluplné minimum (> 0). Položka
      // s minimem 0 (např. nevedená velikost) se nikdy nehlásí jako nízká.
      const lowStock = (invRes.data || []).filter(i => (i.min_stock || 0) > 0 && i.stock <= i.min_stock).length
      const in30days = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
      // bez motorek, které STK nemají (dětské / bez ŘP) — stejně jako záložka Servis → STK
      const stkSoon = (stkRes.data || []).filter(m => m.license_required !== 'N' && m.stk_valid_until && m.stk_valid_until <= in30days).length
      setNotifs({ messages: msgRes.count || 0, sos: sosRes.count || 0, lowStock, stkSoon, kiosk: kioskRes.count || 0, service: svcRes.data?.motos_overdue || 0 })
    } catch {
      setNotifs({ messages: 0, sos: 0, lowStock: 0, stkSoon: 0, kiosk: 0, service: 0 })
    }
  }

  const totalNotifs = notifs.messages + notifs.sos + notifs.lowStock + notifs.stkSoon + notifs.kiosk + notifs.service + lowRatings + refunds.count + refunds.sub
  const label = ROUTE_LABELS[location.pathname] || (location.pathname.startsWith('/servis/motorka/') ? 'Servisní knížka' : 'Velín')

  const notifItems = [
    notifs.kiosk > 0 && { icon: '🚨', text: `${notifs.kiosk}× dveře otevřeny bez kódu (samoobsluha)`, path: '/', color: '#dc2626' },
    notifs.sos > 0 && { icon: '🚨', text: `${notifs.sos} aktivních SOS`, path: '/sos', color: '#dc2626' },
    refunds.count > 0 && { icon: '↩️', text: `Vratky k odeslání: ${refunds.count}${refunds.overdue ? ' (některé po lhůtě)' : ''}`, path: '/rezervace?refund=1', color: '#dc2626' },
    refunds.sub > 0 && { icon: '↩️', text: `Vratky předplatného k odeslání: ${refunds.sub}${refunds.subOverdue ? ' (některé po lhůtě)' : ''}`, path: '/predplatne?tab=Vratky', color: '#dc2626' },
    notifs.messages > 0 && { icon: '💬', text: `${notifs.messages} nepřečtených zpráv`, path: '/zpravy', color: '#8b5cf6' },
    lowRatings > 0 && { icon: '⭐', text: `${lowRatings}× nízké hodnocení jízdy (1–3 ★) k vyřízení`, path: '/zpravy?channel=ratings', color: '#dc2626' },
    notifs.lowStock > 0 && { icon: '📦', text: `${notifs.lowStock} pod minimem`, path: '/logistika?tab=stock', color: '#b45309' },
    notifs.stkSoon > 0 && { icon: '🔧', text: `${notifs.stkSoon} STK brzy vyprší`, path: '/servis?tab=stk', color: '#b45309' },
    notifs.service > 0 && { icon: '🛠', text: `${notifs.service} motorek má servis po termínu`, path: '/servis?tab=planovane', color: '#dc2626' },
  ].filter(Boolean)

  return (
    <div
      className="flex items-center justify-between shrink-0 px-4 md:px-7 py-3"
      style={{
        height: 60,
        background: '#ffffff',
        borderBottom: '2px solid #1a2e22',
      }}
    >
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-8 lg:hidden shrink-0" />
        <h1 className="m-0 text-lg md:text-xl font-black truncate" style={{ color: '#0f1a14' }}>
          {label}
        </h1>
      </div>
      <div className="flex items-center gap-3 md:gap-5 shrink-0">
        <div className="text-sm font-semibold hidden sm:block" style={{ color: '#1a2e22' }}>
          {time.toLocaleDateString('cs-CZ', {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          })}
        </div>
        <div
          className="text-sm font-extrabold hidden sm:block"
          style={{ color: '#13C14E', letterSpacing: 1 }}
        >
          {time.toLocaleTimeString('cs-CZ')}
        </div>

        {/* AI Agent notifications */}
        <AiNotificationBell />

        {/* System notification bell */}
        <div className="relative" ref={dropdownRef}>
          <button
            onClick={() => setDropdownOpen(!dropdownOpen)}
            className="relative cursor-pointer bg-transparent border-none text-xl max-lg:min-w-[40px] max-lg:min-h-[40px]"
            style={{ lineHeight: 1 }}
            title="Notifikace"
          >
            🔔
            {totalNotifs > 0 && (
              <span className="absolute -top-1 -right-1 flex items-center justify-center"
                style={{
                  minWidth: 16, height: 16, borderRadius: 8,
                  background: '#dc2626', color: '#fff',
                  fontSize: 9, fontWeight: 800, padding: '0 4px',
                }}>
                {totalNotifs}
              </span>
            )}
          </button>

          {dropdownOpen && (
            <div className="absolute right-0 top-full mt-2 z-50 rounded-card shadow-card"
              style={{ width: 280, background: '#ffffff', border: '1px solid #1a2e22' }}>
              <div className="p-3 text-sm font-extrabold uppercase tracking-wide" style={{ color: '#1a2e22', borderBottom: '1px solid #1a2e22' }}>
                Notifikace
              </div>
              {notifItems.length === 0 ? (
                <div className="p-4 text-center text-sm" style={{ color: '#1a2e22' }}>Žádné notifikace</div>
              ) : (
                notifItems.map((n, i) => (
                  <div key={i}
                    onClick={() => { navigate(n.path); setDropdownOpen(false) }}
                    className="flex items-center gap-2 cursor-pointer transition-colors hover:bg-[#f5f5f5]"
                    style={{ padding: '10px 14px', borderBottom: '1px solid #1a2e22' }}>
                    <span className="text-base">{n.icon}</span>
                    <span className="text-sm font-bold" style={{ color: n.color }}>{n.text}</span>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        <div
          style={{
            width: 8,
            height: 8,
            borderRadius: '50%',
            background: '#74FB71',
            boxShadow: '0 0 8px #74FB71',
          }}
          title="Online"
        />
      </div>
    </div>
  )
}
