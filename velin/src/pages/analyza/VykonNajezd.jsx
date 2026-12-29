import { useMemo } from 'react'
import { Loading, LoadError } from '../../components/ui/States'
import { kmText, num } from '../../lib/format'
import { dayNum, periodWindow, isRetired } from '../../lib/branchFleet'
import { useAnalyza, failedWhat } from './analyzaData'
import { rentalReadings, betweenRentals, rentalSum, gapSum } from './najezdCalc'
import { Tiles, DataTable, MUTED } from './analyzaUi'

const km = key => m => kmText(m[key], m.tracking_unit)
const avg = (v, unit) => (v == null ? '—' : `${num(v)} ${unit === 'mh' ? 'MH' : 'km'}`)
const known = r => <span title="Půjčení, u kterých známe stav při převzetí i při vrácení, ze všech vrácených">{r.known} z {r.rentals}</span>
// motohodiny se s km neřadí ani nesčítají — v řazení jsou vždy na konci
const kmOnly = f => m => (m.tracking_unit === 'mh' ? null : f(m))

const MOTO_COLUMNS = [
  { label: 'Motorka', key: 'model', str: true, cell: m => <>{m.model}<div className="text-xs font-medium" style={{ color: MUTED }}>{m.spz || '—'}</div></> },
  { label: 'Najeto za půjčení', key: 'km', value: kmOnly(m => m.km), cell: m => <b>{km('km')(m)}</b>, title: 'Stav při vrácení − stav při převzetí téže rezervace' },
  { label: 'Oba stavy', key: 'known', cell: known, title: 'Kolik vrácených půjčení má stav tachometru při převzetí i při vrácení' },
  { label: 'Na půjčení', key: 'perRental', value: kmOnly(m => m.perRental), cell: km('perRental') },
  { label: 'Na den', key: 'perDay', title: 'Najeto za půjčení ÷ půjčené dny', value: kmOnly(m => m.perDay), cell: m => avg(m.perDay, m.tracking_unit) },
  { label: 'Mimo půjčení', key: 'gap', value: kmOnly(m => m.gap), cell: km('gap'), title: 'Přesuny a servis: km od vrácení k dalšímu převzetí' },
  { label: 'Mezi převzetími', key: 'between', value: kmOnly(m => m.between), cell: km('between'), title: 'Od převzetí k dalšímu převzetí — půjčení i přesuny dohromady; známe i tam, kde chybí stav při vrácení' },
  { label: 'Při nákupu', key: 'bought', value: kmOnly(m => m.bought), cell: km('bought') },
  { label: 'Teď', key: 'now', value: kmOnly(m => m.now), cell: km('now') },
  { label: 'Celkem', key: 'driven', value: kmOnly(m => m.driven), cell: m => <b style={{ color: '#166534' }}>{km('driven')(m)}</b>, title: 'Stav teď − stav při nákupu' },
  { label: 'Ø za den', key: 'perCalDay', value: kmOnly(m => m.perCalDay), cell: m => avg(m.perCalDay, m.tracking_unit), title: 'Najeto celkem ÷ dny od pořízení' },
]
const CUST_COLUMNS = [
  { label: 'Zákazník', key: 'name', str: true },
  { label: 'Najeto', key: 'km', cell: c => kmText(c.km) },
  { label: 'Se známými km', key: 'known', cell: known },
  { label: 'Km na půjčení', key: 'perRental', cell: c => kmText(c.perRental) },
]

export default function VykonNajezd({ period }) {
  const { loading, d, err, reload } = useAnalyza(['fleet', 'returns', 'customers'])
  const list = useMemo(() => (d.fleet && d.returns ? rentalReadings(d.fleet.bookings, d.returns, d.fleet.motorcycles) : null), [d])
  if (loading) return <Loading />
  if (!list) return <LoadError error={Object.values(err)[0]} what={failedWhat(err)} onRetry={reload} />

  const win = periodWindow(period, d.fleet.bookings), inWin = x => x.day >= win.fromDay && x.day <= win.toDay
  // trvale vyřazené motorky v nájezdu motorek nejsou; zákazníkovi jeho km zůstávají
  const gone = new Set(d.fleet.motorcycles.filter(isRetired).map(m => m.id)), all = list.filter(inWin)
  const rentals = all.filter(r => !gone.has(r.moto_id)), gaps = betweenRentals(list).filter(g => inWin(g) && !gone.has(g.moto_id)), today = dayNum(new Date())
  const of = (rows, id) => rows.filter(r => r.moto_id === id)
  const motos = d.fleet.motorcycles.filter(m => !isRetired(m)).map(m => {
    const r = rentalSum(of(rentals, m.id)), g = gapSum(of(gaps, m.id)), acq = m.acquired_at ? today - dayNum(m.acquired_at) : 0
    const now = Number(m.mileage) || null, bought = m.purchase_mileage == null ? null : Number(m.purchase_mileage), driven = now == null ? null : Math.max(0, now - (bought || 0))
    return { ...m, ...r, perRental: r.known ? r.km / r.known : null, perDay: r.days ? r.km / r.days : null, gap: g.km, between: g.total, now, bought, driven, perCalDay: driven != null && acq > 0 ? driven / acq : null }
  }).filter(m => m.rentals || m.between != null || (m.driven > 0 && !m.is_trailer))
  const isMh = Object.fromEntries(d.fleet.motorcycles.map(m => [m.id, m.tracking_unit === 'mh']))
  const kmRentals = rentals.filter(r => !isMh[r.moto_id]), total = rentalSum(kmRentals), mh = rentalSum(rentals.filter(r => isMh[r.moto_id])), gapTotal = gapSum(gaps.filter(g => !isMh[g.moto_id]))
  const names = Object.fromEntries((d.customers || []).map(p => [p.id, p.full_name || p.email]))
  const byUser = {}
  for (const r of all) if (!isMh[r.moto_id] && r.user_id && r.back) (byUser[r.user_id] ||= []).push(r)
  const customers = Object.entries(byUser).map(([id, rows]) => { const r = rentalSum(rows); return { id, name: names[id] || 'Neznámý zákazník', ...r, perRental: r.known ? r.km / r.known : null } })

  return (
    <div>
      {Object.keys(err).length > 0 && <LoadError error={Object.values(err)[0]} what={failedWhat(err)} onRetry={reload} />}
      <Tiles items={[
        { label: 'Najeto za půjčení', value: kmText(total.km), sub: mh.km != null ? `a zvlášť ${kmText(mh.km, 'mh')} u strojů na motohodiny` : 'vrácení − převzetí téže rezervace' },
        { label: 'Průměr na půjčení', value: kmText(total.known ? total.km / total.known : null), sub: total.days ? `${num(total.km / total.days, 0)} km na půjčený den` : null },
        { label: 'Přesuny a servis', value: kmText(gapTotal.km), sub: 'km mimo výpůjčky' },
        { label: 'Známe oba stavy', value: `${total.known + mh.known} z ${total.rentals + mh.rentals}`, sub: 'vrácených půjčení' },
      ]} />
      <DataTable title="Nájezd podle motorky" columns={MOTO_COLUMNS} rows={motos} sort={{ key: 'driven', dir: 'desc' }} empty="Zatím žádné stavy tachometru."
        hint="Najeto za půjčení = stav tachometru při vrácení minus stav při převzetí téže rezervace. Chybí-li jeden ze stavů, je tu „—“."
        help={<>Nic se nedopočítává. Stav při vrácení zadává zákazník na samoobslužné pobočce; na obslužné se zapisuje jen někdy. Mimo půjčení = přesuny a servis, tedy km od vrácení k dalšímu převzetí. Období se bere podle začátku půjčení. Stav teď, při nákupu a najeto celkem na období nezávisí. Motohodiny (MH) se s kilometry nesčítají ani neřadí.</>} />
      <DataTable title="Nájezd podle zákazníka" columns={CUST_COLUMNS} rows={customers} sort={{ key: 'km', dir: 'desc' }} pageSize={20} hint="Jen vrácená půjčení motorek na kilometry." empty="Za zvolené období není žádné vrácené půjčení." />
    </div>
  )
}
