import { useState, useEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { canSeeSection, VELIN_SECTIONS, sectionForPath } from '../lib/velinSections'
import { plural } from '../lib/format'
import { kioskAlertPath, subscribeNavCounters } from '../lib/navCounters'
import { subscribeRatingAlerts } from '../lib/ratingAlerts'
import { subscribeOpenRefunds, urgentBookingCount, anyOverdue, urgentSubscriptionRefundCount, anySubscriptionRefundOverdue } from '../pages/booking/refundBadgeStore'


// Nadpis stránky = název sekce z menu (lib/velinSections) — dřív tu byl vlastní seznam, ve kterém chybělo
// Předplatné a všechny detaily (rezervace, zákazník, motorka…), takže v nadpisu stálo „Velín“.
const EXTRA_LABELS = { '/flotila/obleceni': 'Půjčení výbavy' }
function routeLabel(pathname) {
  if (EXTRA_LABELS[pathname]) return EXTRA_LABELS[pathname]
  if (pathname.startsWith('/servis/motorka/')) return 'Servisní knížka'
  const id = sectionForPath(pathname)
  return VELIN_SECTIONS.find(sec => sec.id === id)?.label || 'Velín'
}

export default function Topbar({ admin }) {
  const [time, setTime] = useState(new Date())
  const [notifs, setNotifs] = useState({ messages: 0, sos: 0, lowStock: 0, stkSoon: 0, kiosk: 0, service: 0 })   // stejná čísla jako odznaky v menu (lib/navCounters.js)
  useEffect(() => subscribeNavCounters(setNotifs), [])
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

  useEffect(() => {
    function handleClick(e) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) setDropdownOpen(false)
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  const label = routeLabel(location.pathname)

  const notifItems = [
    notifs.kiosk > 0 && { icon: '🚨', text: `${notifs.kiosk}× dveře otevřeny bez kódu (samoobsluha)`, path: kioskAlertPath(notifs.kioskBranch), color: '#dc2626', n: notifs.kiosk },
    notifs.sos > 0 && { icon: '🚨', text: `SOS k vyřešení: ${notifs.sos}`, path: '/sos', color: '#dc2626', n: notifs.sos },
    refunds.count > 0 && { icon: '↩️', text: `Vratky k odeslání: ${refunds.count}${refunds.overdue ? ' (některé po lhůtě)' : ''}`, path: '/rezervace?refund=1', color: '#dc2626', n: refunds.count },
    refunds.sub > 0 && { icon: '↩️', text: `Vratky předplatného k odeslání: ${refunds.sub}${refunds.subOverdue ? ' (některé po lhůtě)' : ''}`, path: '/predplatne?tab=Vratky', color: '#dc2626', n: refunds.sub },
    notifs.messages > 0 && { icon: '💬', text: plural(notifs.messages, 'nepřečtená zpráva', 'nepřečtené zprávy', 'nepřečtených zpráv'), path: '/zpravy', color: '#8b5cf6', n: notifs.messages },
    lowRatings > 0 && { icon: '⭐', text: `${lowRatings}× nízké hodnocení jízdy (1–3 ★) k vyřízení`, path: '/zpravy?channel=ratings', color: '#dc2626', n: lowRatings },
    notifs.lowStock > 0 && { icon: '📦', text: `Sklad pod minimem: ${plural(notifs.lowStock, 'položka', 'položky', 'položek')}`, path: '/logistika?tab=stock', color: '#b45309', n: notifs.lowStock },
    notifs.stkSoon > 0 && { icon: '🔧', text: `STK do 30 dnů: ${plural(notifs.stkSoon, 'motorka', 'motorky', 'motorek')}`, path: '/servis?tab=stk', color: '#b45309', n: notifs.stkSoon },
    notifs.service > 0 && { icon: '🛠', text: `Servis po termínu: ${plural(notifs.service, 'motorka', 'motorky', 'motorek')}`, path: '/servis', color: '#dc2626', n: notifs.service },
  ].filter(Boolean)
    // jen to, kam účet smí — odkaz do nepovolené sekce by ho přesměroval jinam
    .filter(i => !admin || canSeeSection(admin, sectionForPath(i.path.split('?')[0])))
  const totalNotifs = notifItems.reduce((s, i) => s + i.n, 0)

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

        {/* System notification bell */}
        <div className="relative" ref={dropdownRef}>
          <button
            onClick={() => setDropdownOpen(!dropdownOpen)}
            className="relative cursor-pointer bg-transparent border-none text-xl max-lg:min-w-[40px] max-lg:min-h-[40px]"
            style={{ lineHeight: 1 }}
            title="Upozornění" aria-label="Upozornění"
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
                Upozornění
              </div>
              {notifItems.length === 0 ? (
                <div className="p-4 text-center text-sm" style={{ color: '#1a2e22' }}>Nic nečeká</div>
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
