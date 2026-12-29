import { useState, useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { fetchServiceDueCount } from '../lib/serviceDue'
import { visibleSections } from '../lib/velinSections'
import { subscribeRatingAlerts } from '../lib/ratingAlerts'
import { subscribeBankBadge } from '../pages/accounting/bank/bankBadgeStore'
import { subscribeCryptoBadge } from '../pages/accounting/crypto/cryptoBadgeStore'
import { subscribeOpenRefunds, urgentBookingCount, anyOverdue, urgentSubscriptionRefundCount } from '../pages/booking/refundBadgeStore'
import { useSubscriptionState } from '../pages/subscriptions/subscriptionProbe'
import { useMarketingState } from '../pages/marketing/mktProbe'

// Položky menu = VELIN_SECTIONS (lib/velinSections.js) filtrované podle oprávnění
// účtu (admin_users.permissions.sections); superadmin vidí vše.

const Logo = ({ size = 44 }) => (
  <svg width={size} height={size} viewBox="0 0 100 100" fill="none">
    <circle cx="50" cy="50" r="46" stroke="#13C14E" strokeWidth="5" />
    <path
      d="M22 72 L22 42 L50 20 L78 42 L78 72"
      stroke="#13C14E"
      strokeWidth="7"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    />
    <path d="M50 20 L50 52" stroke="#13C14E" strokeWidth="7" strokeLinecap="round" />
    <path
      d="M35 72 Q50 56 65 72"
      stroke="#13C14E"
      strokeWidth="6"
      strokeLinecap="round"
      fill="none"
    />
  </svg>
)

export default function Sidebar({ admin, onSignOut }) {
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [badges, setBadges] = useState({ messages: 0, sos: 0, gear: 0, kiosk: 0, service: 0 })
  // Nízká hodnocení jízd (1–3 ★) k vyřízení — přičtou se k odznaku Zprávy a obarví ho červeně.
  const [lowRatings, setLowRatings] = useState(0)
  useEffect(() => subscribeRatingAlerts(setLowRatings), [])
  const location = useLocation()
  const navigate = useNavigate()
  // Sekce s needsSql (Předplatné) se ukáže až po nasazení databázové části (subscriptionProbe.js)
  const subSql = useSubscriptionState().available
  const mktSql = useMarketingState().available   // Marketing (marketing/mktProbe.js) — stejně
  const NAV = visibleSections(admin).filter(s => (s.needsSql !== 'subscriptions' || subSql) && (s.needsSql !== 'marketing' || mktSql))
  // Bankovní pohyby k vyřešení (Finance → Banka) — jen pro účty, které Finance vidí; dokud databázová
  // část neexistuje, odznak se nezobrazí a neptá se (pages/accounting/bank/bankBadgeStore.js).
  const [bank, setBank] = useState({ count: 0, alert: false })
  const seesBank = NAV.some(s => s.badgeKey === 'bank')
  useEffect(() => (seesBank ? subscribeBankBadge(setBank) : undefined), [seesBank])
  // Krypto platby k vyřešení (Finance → Krypto) se přičítají k odznaku Financí; bez SQL nic (cryptoBadgeStore.js).
  const [crypto, setCrypto] = useState({ count: 0, alert: false })
  useEffect(() => (seesBank ? subscribeCryptoBadge(setCrypto) : undefined), [seesBank])
  // Nevyřízené vratky (admin_open_refunds) u položky Rezervace — červeně; bez SQL se nezobrazí (refundBadgeStore.js).
  // Vratky předplatného (řádky bez rezervace) mají vlastní odznak u položky Předplatné.
  const [refunds, setRefunds] = useState({ count: 0, overdue: false, sub: 0 })
  const seesBookings = NAV.some(s => s.badgeKey === 'refunds')
  const seesSubs = NAV.some(s => s.badgeKey === 'subRefunds')
  useEffect(() => (seesBookings || seesSubs ? subscribeOpenRefunds(o => setRefunds({ count: o.available && seesBookings ? urgentBookingCount(o.rows) : 0, overdue: o.available && anyOverdue(o.rows),
    sub: o.available && seesSubs ? urgentSubscriptionRefundCount(o.rows) : 0 })) : undefined), [seesBookings, seesSubs])

  useEffect(() => {
    loadBadges()

    // Polling every 15s + realtime subscription pro badge aktualizace
    const interval = setInterval(loadBadges, 15000)
    const channel = supabase.channel('sidebar-badges')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, () => loadBadges())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sos_incidents' }, () => loadBadges())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'gear_shortages' }, () => loadBadges())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'kiosk_alerts' }, () => loadBadges())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'maintenance_log' }, () => loadBadges())
      .subscribe()
    return () => { clearInterval(interval); supabase.removeChannel(channel) }
  }, [])

  async function loadBadges() {
    try {
      const [msgRes, sosRes, gearRes, kioskRes, svcRes] = await Promise.all([
        supabase.from('messages').select('id', { count: 'exact', head: true }).eq('direction', 'customer').is('read_at', null),
        supabase.from('sos_incidents').select('id', { count: 'exact', head: true }).in('status', ['reported', 'acknowledged', 'in_progress']),
        supabase.from('gear_shortages').select('id', { count: 'exact', head: true }).eq('status', 'open'),
        supabase.from('kiosk_alerts').select('id', { count: 'exact', head: true }).is('acknowledged_at', null),
        fetchServiceDueCount().catch(() => null),   // servis po termínu podle km (bez naplánovaného záznamu)
      ])
      setBadges({ messages: msgRes.count || 0, sos: sosRes.count || 0, gear: gearRes.count || 0, kiosk: kioskRes.count || 0, service: svcRes?.motos_overdue || 0 })   // = počet motorek (stejně jako Topbar)
    } catch {
      setBadges({ messages: 0, sos: 0, gear: 0, kiosk: 0, service: 0 })
    }
  }

  const badgeValue = (key) => (key === 'messages' ? badges.messages + lowRatings : key === 'bank' ? bank.count + crypto.count
    : key === 'refunds' ? refunds.count : key === 'subRefunds' ? refunds.sub : badges[key])
  const badgeRed = (key) => key === 'sos' || key === 'gear' || key === 'kiosk' || key === 'refunds' || key === 'subRefunds' || (key === 'messages' && lowRatings > 0)
    || (key === 'bank' && (bank.alert || crypto.alert || crypto.count > 0))

  const isActive = (path) => {
    if (path === '/') return location.pathname === '/'
    return location.pathname.startsWith(path)
  }

  const handleNav = (path) => {
    navigate(path)
    setMobileOpen(false)
  }

  // Výsuvné menu (telefon + tablet < 1024 px) se nikdy nesbaluje na ikony — sbalení je jen pro desktop.
  const renderContent = (collapsed, collapsible) => (
    <>
      {/* Logo */}
      <div
        className="flex items-center gap-3 cursor-pointer shrink-0"
        style={{
          // ve výsuvném menu vlevo místo pro plovoucí tlačítko ✕ (jinak překrývá logo)
          padding: collapsed ? '16px 8px' : (collapsible ? '20px' : '20px 20px 20px 64px'),
          borderBottom: '1px solid rgba(255,255,255,.08)',
        }}
        onClick={collapsible ? () => setCollapsed(c => !c) : undefined}
      >
        <div className="shrink-0">
          <Logo size={collapsed ? 38 : 44} />
        </div>
        {!collapsed && (
          <div>
            <div className="text-base font-black text-white tracking-tight">MOTO GO 24</div>
            <div
              className="text-[9px] font-bold uppercase mt-0.5"
              style={{ color: 'rgba(255,255,255,.4)', letterSpacing: '3px' }}
            >
              Velín
            </div>
          </div>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto" style={{ padding: '10px 6px' }}>
        {NAV.map((item) => {
          const active = isActive(item.path)
          return (
            <button
              key={item.id}
              onClick={() => handleNav(item.path)}
              className="w-full flex items-center gap-2.5 mb-px transition-all"
              style={{
                padding: collapsed ? '9px 0' : '9px 14px',
                justifyContent: collapsed ? 'center' : 'flex-start',
                borderRadius: 14,
                border: 'none',
                cursor: 'pointer',
                fontSize: 13,
                fontWeight: active ? 800 : 600,
                background: active ? 'rgba(116,251,113,.12)' : 'transparent',
                color: active ? '#74FB71' : '#ffffff',
                borderLeft: active ? '3px solid #74FB71' : '3px solid transparent',
                fontFamily: 'inherit',
              }}
            >
              <span className="text-base shrink-0">{item.icon}</span>
              {!collapsed && <span className="flex-1 text-left">{item.label}</span>}
              {!collapsed && item.badgeKey && badgeValue(item.badgeKey) > 0 && (
                <span className="flex items-center justify-center shrink-0"
                  title={item.badgeKey === 'messages' && lowRatings > 0
                    ? `${badges.messages} nepřečtených zpráv · ${lowRatings} nízkých hodnocení jízd k vyřízení` : undefined}
                  style={{
                    minWidth: 18, height: 18, borderRadius: 9,
                    background: badgeRed(item.badgeKey) ? '#dc2626' : '#74FB71',
                    color: badgeRed(item.badgeKey) ? '#fff' : '#1a2e22',
                    fontSize: 9, fontWeight: 800, padding: '0 5px',
                  }}>
                  {badgeValue(item.badgeKey)}
                </span>
              )}
            </button>
          )
        })}
      </nav>

      {/* Admin profile */}
      {!collapsed && (
        <div
          className="flex items-center gap-2.5 shrink-0"
          style={{
            padding: '14px 16px',
            borderTop: '1px solid rgba(255,255,255,.08)',
          }}
        >
          <div
            className="flex items-center justify-center text-sm font-black shrink-0"
            style={{
              width: 32,
              height: 32,
              borderRadius: '50%',
              background: '#74FB71',
              color: '#1a2e22',
            }}
          >
            {admin?.name?.[0]?.toUpperCase() || 'A'}
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-sm font-bold text-white truncate">
              {admin?.name || 'Admin'}
            </div>
            <div className="text-sm font-medium" style={{ color: 'rgba(255,255,255,.35)' }}>
              {admin?.role || 'Správce'}
            </div>
          </div>
          {collapsible ? (
            <button
              onClick={onSignOut}
              className="text-sm font-bold uppercase opacity-40 hover:opacity-100 transition-opacity cursor-pointer bg-transparent border-none text-white"
              title="Odhlásit se"
            >
              ↗
            </button>
          ) : (
            // výsuvné menu (telefon/tablet): popsané tlačítko, ne jen šipka viditelná při najetí myší
            <button onClick={onSignOut} className="shrink-0 cursor-pointer text-sm font-bold text-white"
              style={{ minHeight: 40, padding: '0 12px', borderRadius: 12, background: 'rgba(255,255,255,.08)', border: '1px solid rgba(255,255,255,.18)' }}>
              ↗ Odhlásit
            </button>
          )}
        </div>
      )}
    </>
  )

  return (
    <>
      {/* Mobile hamburger */}
      <button
        className="fixed top-3 left-3 z-50 lg:hidden flex items-center justify-center"
        style={{
          width: 40,
          height: 40,
          borderRadius: 12,
          background: '#1a2e22',
          border: 'none',
          cursor: 'pointer',
          color: '#74FB71',
          fontSize: 20,
        }}
        onClick={() => setMobileOpen(!mobileOpen)}
      >
        {mobileOpen ? '✕' : '☰'}
      </button>

      {/* Mobile overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 lg:hidden"
          style={{ background: 'rgba(0,0,0,.5)' }}
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar - desktop */}
      <div
        className="hidden lg:flex flex-col shrink-0 transition-all"
        style={{
          width: collapsed ? 62 : 260,
          background: '#1a2e22',
          overflow: 'hidden',
        }}
      >
        {renderContent(collapsed, true)}
      </div>

      {/* Sidebar - telefon + tablet (výsuvné) */}
      <div
        className={`fixed top-0 left-0 z-40 h-full flex flex-col lg:hidden transition-transform ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
        style={{
          width: 260,
          background: '#1a2e22',
          overflow: 'hidden',
        }}
      >
        {renderContent(false, false)}
      </div>
    </>
  )
}
