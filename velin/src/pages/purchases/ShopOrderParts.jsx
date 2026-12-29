// Objednávky e-shopu — slovník stavů a drobné prvky formulářů.
import { inputStyle } from '../logistika/ui'

export { inputStyle }

export const STATUS_LABELS = {
  new: 'Nová', confirmed: 'Potvrzeno', processing: 'Zpracovává se', shipped: 'Odesláno', delivered: 'Doručeno',
  cancelled: 'Zrušeno', returned: 'Zboží vráceno', refunded: 'Peníze vráceny',
}
const STATUS_COLORS = {
  new: ['#dbeafe', '#2563eb'], confirmed: ['#dcfce7', '#1a8a18'], processing: ['#fef3c7', '#b45309'], shipped: ['#e0e7ff', '#4338ca'],
  delivered: ['#dcfce7', '#15803d'], cancelled: ['#fee2e2', '#dc2626'], returned: ['#fef3c7', '#92400e'], refunded: ['#f3f4f6', '#1a2e22'],
}
export const PAYMENT_LABELS = { pending: 'Nezaplaceno', paid: 'Zaplaceno', refunded: 'Peníze vráceny', failed: 'Platba selhala' }
const PAYMENT_COLORS = { pending: ['#fee2e2', '#dc2626'], paid: ['#dcfce7', '#1a8a18'], refunded: ['#f3f4f6', '#1a2e22'], failed: ['#fee2e2', '#dc2626'] }

// Zákazník a fakturační údaje, které jdou u objednávky upravit
export const BILLING_FIELDS = ['customer_name', 'customer_email', 'customer_phone', 'customer_company', 'customer_ico', 'customer_dic', 'billing_address', 'shipping_address']
export const pickBilling = (o) => Object.fromEntries(BILLING_FIELDS.map(k => [k, o?.[k] || '']))

function Pill({ label, colors }) {
  const [bg, color] = colors || ['#f3f4f6', '#1a2e22']
  return <span className="inline-block rounded-btn text-sm font-extrabold tracking-wide uppercase whitespace-nowrap" style={{ padding: '3px 8px', background: bg, color }}>{label}</span>
}
export const StatusPill = ({ status }) => <Pill label={STATUS_LABELS[status] || status} colors={STATUS_COLORS[status]} />
export const PaymentPill = ({ status }) => <Pill label={PAYMENT_LABELS[status] || status} colors={PAYMENT_COLORS[status]} />

export function Heading({ children, color = '#1a2e22' }) {
  return <div className="text-sm font-extrabold uppercase tracking-wide mb-1" style={{ color }}>{children}</div>
}

/** Popisek + jednořádkové pole; `area` = víceřádkové. */
export function TextField({ label, value, onChange, placeholder, type = 'text', area = false, minHeight = 50 }) {
  const props = { value: value ?? '', placeholder, onChange: e => onChange(e.target.value), className: 'w-full rounded-btn text-sm outline-none max-lg:min-h-[40px]' }
  return (
    <label className="block">
      <span className="block text-sm font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>{label}</span>
      {area ? <textarea {...props} style={{ ...inputStyle, minHeight, resize: 'vertical', borderRadius: 14 }} /> : <input type={type} {...props} style={inputStyle} />}
    </label>
  )
}
