// Hlavička detailu rezervace: číslo, stav, platba a upozornění (doplatek, vratky, převod).
import StatusBadge, { displayBookingStatus } from '../../components/ui/StatusBadge'
import AppInstallBadge from '../../components/AppInstallBadge'
import { SubscriptionTag } from '../subscriptions/subscriptionBookings'
import { fmtCrypto } from '../accounting/crypto/cryptoFormat'
import { isGearBooking, GEAR_TITLE } from '../../lib/bookingKind'
import { czk, dateTimeText } from '../../lib/format'
import { GearOnlyPill } from './GearBookingParts'
import { paymentStatusInfo } from './bookingConstants'

const short = (id) => id.slice(-8).toUpperCase()
const TONES = {
  indigo: { background: '#e0e7ff', color: '#4338ca', border: '1px solid #c7d2fe' },
  amber: { background: '#fef3c7', color: '#b45309', border: '1px solid #fcd34d' },
  red: { background: '#fee2e2', color: '#dc2626', border: '1px solid #fca5a5' },
  alarm: { background: '#dc2626', color: '#fff' },
}
// Klikací štítky prodloužení: pod lg výška ≥ 36 px pro prst (desktop beze změny)
const Tag = ({ tone, title, onClick, children }) => (
  <span onClick={onClick} title={title} style={{ padding: '3px 8px', ...TONES[tone] }}
    className={`inline-block rounded-btn text-sm font-extrabold tracking-wide uppercase${onClick ? ' cursor-pointer max-lg:inline-flex max-lg:items-center max-lg:min-h-[36px]' : ''}`}>{children}</span>
)

export default function BookingHeader({ booking, id, navigate, appInstall, extendedBy, surchargeDue, openCryptoRefunds, bankRefundDue, manualRefundCn, hasCreditNote }) {
  const pay = paymentStatusInfo(booking), web = booking.booking_source === 'web'
  return (
    // Štítky stavu se zalamují do dalších řádků (dřív přetékaly mimo obrazovku — mobil i desktop při mnoha štítcích)
    <div className="flex flex-wrap items-center gap-3 gap-y-2 mb-5">
      <button onClick={() => navigate('/rezervace')} aria-label="Zpět na rezervace" className="cursor-pointer max-lg:min-w-[40px] max-lg:min-h-[40px] max-lg:-ml-2" style={{ background: 'none', border: 'none', fontSize: 18, color: '#1a2e22' }}>←</button>
      <h2 className="font-extrabold text-lg" style={{ color: '#0f1a14' }}>{isGearBooking(booking) ? GEAR_TITLE : 'Rezervace'}</h2>
      <span className="text-sm font-mono" style={{ color: '#1a2e22' }}>#{id?.slice(-8).toUpperCase()}</span>
      {isGearBooking(booking) && <GearOnlyPill fs="text-sm" />}
      <StatusBadge status={displayBookingStatus(booking)} />
      {booking.booking_source && (
        <span className="inline-flex items-center gap-1 rounded-btn text-sm font-extrabold tracking-wide uppercase"
          style={{ padding: '3px 8px', background: web ? '#dbeafe' : '#dcfce7', color: web ? '#2563eb' : '#16a34a' }}>
          {web ? 'WEB' : 'APP'}
          {booking.created_via_ai && (
            <span title="Vytvořeno přes AI asistenta" style={{ background: '#fef3c7', color: '#92400e', padding: '1px 5px', borderRadius: 6, fontSize: 11, fontWeight: 800 }}>🤖 AI</span>
          )}
        </span>
      )}
      <AppInstallBadge install={appInstall} />
      {booking.payment_status && (
        <span className="inline-block rounded-btn text-sm font-extrabold tracking-wide uppercase" style={{ padding: '3px 8px', background: pay.bg, color: pay.color }}>{pay.label}</span>
      )}
      {booking.extends_booking_id && (
        <Tag tone="indigo" onClick={() => navigate(`/rezervace/${booking.extends_booking_id}`)}
          title="Navazující rezervace stejného zákazníka na stejnou motorku — jde o úpravu/prodloužení původní rezervace, ne o novou. Kliknutím otevřete původní.">
          PRODLOUŽENÍ · #{short(booking.extends_booking_id)}
        </Tag>
      )}
      {extendedBy.length > 0 && (
        <Tag tone="indigo" onClick={() => navigate(`/rezervace/${extendedBy[0].id}`)}
          title={`Na tuto rezervaci navazuje prodloužení #${short(extendedBy[0].id)} (${extendedBy.length}×). Kliknutím otevřete navazující.`}>
          PRODLOUŽENO · #{short(extendedBy[0].id)}
        </Tag>
      )}
      {surchargeDue > 0 && (
        <Tag tone="amber" title="Úprava rezervace čeká na doplatek — po připsání potvrďte tlačítkem Potvrdit doplatek; teprve pak zákazníkovi odejde potvrzení úpravy">
          DOPLATEK — ČEKÁ · {czk(surchargeDue)}{booking.mod_surcharge_vs ? ` · VS ${booking.mod_surcharge_vs}` : ''}
        </Tag>
      )}
      {openCryptoRefunds.map(f => (
        <Tag key={f.id} tone="alarm" title="Platba kryptoměnou — vratku pošlete ručně ze své peněženky ve stejné minci na adresu od zákazníka a potvrďte ji v kartě Vratka kryptoměnou níže (s ID transakce)">
          {f.due_at && Date.parse(f.due_at) < Date.now() ? '! ' : ''}VRÁTIT KRYPTEM · {fmtCrypto(f.amount_crypto, f.asset)}
        </Tag>
      ))}
      {bankRefundDue > 0 && (
        <Tag tone="red" title={`Rezervace bez platby kartou — vratku z úpravy/storna pošlete ručně PŘEVODEM na účet zákazníka (do 14 dnů) a potvrďte tlačítkem Vratka odeslána. Dobropis ${manualRefundCn?.number || ''}`}>
          VRÁTIT NA ÚČET · {czk(bankRefundDue)}
        </Tag>
      )}
      {booking.pay_channel === 'qr' && booking.payment_status !== 'paid' && (
        <Tag tone="amber" title="Zákazník zvolil platbu QR / bankovním převodem — zkontrolujte připsání na účtu a potvrďte platbu">
          QR/PŘEVOD — ČEKÁ{booking.payment_vs ? ` · VS ${booking.payment_vs}` : ''}
        </Tag>
      )}
      <SubscriptionTag b={booking} className="inline-block rounded-btn text-sm font-extrabold tracking-wide uppercase px-2 py-0.5" />
      {hasCreditNote && <Tag tone="red">DOBROPIS</Tag>}
      <span className="text-sm" style={{ color: '#1a2e22' }}>Vytvořena: {dateTimeText(booking.created_at)}</span>
    </div>
  )
}
