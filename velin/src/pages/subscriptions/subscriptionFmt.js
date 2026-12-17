// Formáty data a částek sekce Předplatné (sdílí je popisky, chyby i časová osa).
export function fmtDate(d) {
  if (!d) return '—'
  const x = new Date(String(d).length === 10 ? `${d}T12:00:00` : d)
  return isNaN(x) ? String(d) : x.toLocaleDateString('cs-CZ')
}
export function fmtDT(d) {
  if (!d) return '—'
  const x = new Date(d)
  return isNaN(x) ? String(d) : x.toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}
export const fmtKc = (n) => (n == null || n === '' ? '—' : `${Math.round(Number(n)).toLocaleString('cs-CZ')} Kč`)
export const daysTo = (d) => (d ? Math.ceil((Date.parse(`${String(d).slice(0, 10)}T12:00:00`) - Date.now()) / 86400000) : null)
