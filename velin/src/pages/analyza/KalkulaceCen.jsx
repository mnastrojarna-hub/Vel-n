import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import Button from '../../components/ui/Button'
import { Loading, LoadError, Empty } from '../../components/ui/States'
import { useAnalyza, failedWhat } from './analyzaData'
import { rentalReadings } from './najezdCalc'
import { Tiles, Section, DataTable } from './analyzaUi'
import OdhadPruh, { readLocal, saveLocal } from './OdhadPruh'
import { czk, num, pct, plural } from '../../lib/format'
import { DEFAULT_PARAMS, DAY_COEF, DAY_LABELS, calcMotoPrice, cleanParams, seasonDaysPerYear, seasonUse } from '../../lib/priceCalc'

// Plánování → Kalkulace cen: za kolik by se motorka musela půjčovat, aby se vrátila. Skutečný ceník se nemění.
// Parametry i ručně zadané hodnoty zůstávají uložené v tomto prohlížeči.
const STORE = 'velin_price_calc'
const kc = v => czk(v, { round: true })
const FIELDS = [
  ['kcPerKm', 'Servis (Kč za km)', 0.1], ['mhServiceYear', 'Servis za rok u motorek na motohodiny (Kč)', 500], ['insuranceYear', 'Pojištění a čistírna za rok (Kč)', 100],
  ['paybackYears', 'Návratnost (roky)', 0.5], ['marginPct', 'Marže (%)', 1], ['seasonFrom', 'Sezóna od měsíce', 1], ['seasonTo', 'Sezóna do měsíce', 1],
  ['fallbackRentedDays', 'Dní za rok, když není ani jedno půjčení', 1], ['kmPerDay', 'Km na den, když chybí stavy tachometru', 10], ['minObsDays', 'Málo dat pod (dní)', 1],
]
const WARN = { color: '#b45309', fontWeight: 700 }
const INPUT = { padding: '6px 8px', borderRadius: 8, border: '1px solid #cfe5d9', fontWeight: 700, color: '#1a2e22', background: '#fff' }
const days = n => plural(Math.round(n), 'den', 'dny', 'dní')

// Odkud číslo je: u malého vzorku „málo dat“, bez dat „odhad“, ručně zadané „ručně“.
function Source({ source, data, missing }) {
  if (source === 'rucne') return <span style={{ color: '#1d4ed8', fontWeight: 700 }}>ručně{data ? ` (z dat ${data})` : ''}</span>
  if (source === 'malo') return <span style={WARN}>málo dat ({missing})</span>
  if (source === 'odhad') return <span style={WARN}>odhad — žádná data</span>
  return <span>z našich dat</span>
}

// Ruční hodnota se uloží až po opuštění políčka (jinak by se řádky pod prsty přeskládaly).
function Manual({ value = '', onSave, label }) {
  const [draft, setDraft] = useState(value)
  useEffect(() => { setDraft(value) }, [value])
  return (
    <input type="number" min="0" value={draft} placeholder="ručně" aria-label={label} onChange={e => setDraft(e.target.value)} onBlur={() => { if (draft !== value) onSave(draft) }}
      onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} className="w-[84px] max-lg:min-h-[40px] text-sm" style={{ ...INPUT, borderColor: value ? '#1d4ed8' : '#cfe5d9' }} />
  )
}

export default function KalkulaceCen() {
  const { loading, d, err, reload } = useAnalyza(['fleet', 'returns', 'prices'])
  const [saved, setSaved] = useState(() => { const s = readLocal(STORE, {}); return { form: s?.form || {}, manual: s?.manual || {} } })
  const [edit, setEdit] = useState(false)
  const p = useMemo(() => cleanParams(saved.form), [saved.form])
  const base = useMemo(() => {
    if (!d.fleet || !d.prices) return null
    const rentals = {}
    for (const r of rentalReadings(d.fleet.bookings, d.returns || [], d.fleet.motorcycles)) (rentals[r.moto_id] ||= []).push(r)
    return { rentals, price: Object.fromEntries(d.prices.map(m => [m.id, m])) }
  }, [d])
  const use = useMemo(() => (d.fleet ? seasonUse(d.fleet, p) : null), [d.fleet, p])

  if (loading) return <Loading />
  const fail = Object.keys(err).length > 0 && <LoadError error={Object.values(err)[0]} what={failedWhat(err)} onRetry={reload} />
  if (!base) return fail

  const store = next => { setSaved(next); saveLocal(STORE, next) }
  const setParam = (k, v) => store({ ...saved, form: { ...saved.form, [k]: v } })
  const setManual = (id, k, v) => {
    const row = { ...saved.manual[id], [k]: v }
    if (!row[k]) delete row[k]
    const manual = { ...saved.manual, [id]: row }
    if (!Object.keys(row).length) delete manual[id]
    store({ ...saved, manual })
  }
  const changed = Object.keys(saved.form).some(k => p[k] !== DEFAULT_PARAMS[k]), manualCount = Object.keys(saved.manual).length

  // všechny motorky flotily kromě vyřazených a vozíků — nové se objeví samy
  const rows = d.fleet.motorcycles.filter(m => m.status !== 'retired' && !m.is_trailer).map(m => {
    const c = calcMotoPrice({ ...m, ...base.price[m.id] }, use[m.id], base.rentals[m.id], saved.manual[m.id], p)
    return { ...c, id: m.id, model: m.model, spz: m.spz, unit: m.tracking_unit === 'mh' ? 'MH' : 'km', ...Object.fromEntries(Object.keys(DAY_COEF).map(k => [`d_${k}`, c.days[k]])) }
  })
  if (rows.length === 0) return <Empty>Žádné motorky</Empty>
  const priced = rows.filter(r => r.ok), weak = rows.filter(r => r.daysSource === 'odhad' || r.daysSource === 'malo').length

  const columns = [
    { label: 'Motorka', key: 'model', str: true, cell: r => <Link to={`/flotila/${r.id}`} className="underline" style={{ color: '#1a2e22' }}>{r.model}{r.spz ? <span className="block text-xs font-normal" style={{ color: '#6b7280' }}>{r.spz}</span> : null}</Link> },
    { label: 'Základní cena', key: 'base', title: 'Za tolik by se motorka měla půjčovat v pondělí', cell: r => (r.purchase > 0 ? <b style={{ color: '#166534' }}>{kc(r.base)}</b> : <span style={WARN}>chybí pořizovací cena</span>) },
    { label: 'Dnešní ceník (Po)', key: 'currentMon', cell: r => (r.currentMon > 0 ? kc(r.currentMon) : '—') },
    { label: 'Rozdíl', key: 'diff', title: 'Základní cena proti dnešnímu pondělnímu ceníku; červeně = ceník je pod kalkulací', cell: r => (r.diff == null ? '—' : <b style={{ color: r.diff > 0 ? '#dc2626' : '#16a34a' }}>{r.diff > 0 ? '+' : ''}{pct(r.diff, 0)}</b>) },
    { label: 'Půjčené dny za rok', key: 'rentedDays', title: 'Půjčené dny v sezóně přepočtené na celou sezónu', cell: r => (
      <div className="flex items-center gap-2 max-md:justify-end"><div><b>{num(r.rentedDays, 0)}</b><div className="text-xs"><Source source={r.daysSource} data={r.daysReal != null ? num(r.daysReal, 0) : null} missing={days(r.use?.available || 0)} /></div></div><Manual value={saved.manual[r.id]?.days} onSave={v => setManual(r.id, 'days', v)} label={`Půjčené dny za rok — ${r.model}`} /></div>) },
    { label: 'Na půjčený den', key: 'kmPerDay', title: 'Najeto za půjčení ÷ dny půjčení', cell: r => (
      <div className="flex items-center gap-2 max-md:justify-end"><div><b>{r.kmPerDay == null ? '—' : `${num(r.kmPerDay)} ${r.unit}`}</b><div className="text-xs">{r.kmPerDay == null && r.kmSource === 'odhad' ? <span style={{ color: '#6b7280' }}>bez stavů motohodin</span> : <Source source={r.kmSource} data={r.kmReal != null ? num(r.kmReal) : null} missing={days(r.kmDays)} />}{r.kmReal != null && r.kmFrom === 'tachometr' && r.kmSource !== 'rucne' ? <span className="block" style={{ color: '#6b7280' }}>z celého nájezdu od koupě</span> : null}</div></div><Manual value={saved.manual[r.id]?.km} onSave={v => setManual(r.id, 'km', v)} label={`Na půjčený den — ${r.model}`} /></div>) },
    { label: 'Pořizovací cena', key: 'purchase', cell: r => (r.purchase > 0 ? kc(r.purchase) : '—') },
    { label: 'Nájezd za rok', key: 'annualKm', cell: r => (r.annualKm == null ? '—' : `${num(r.annualKm, 0)} ${r.unit}`) },
    { label: 'Servis za rok', key: 'serviceYear', cell: r => kc(r.serviceYear) },
    { label: 'Náklady za rok', key: 'costsYear', cell: r => <>{kc(r.costsYear)}<div className="text-xs" style={{ color: '#6b7280' }}>s koupí za {plural(p.paybackYears, 'rok', 'roky', 'let')} {kc(r.costsPayback)}</div></>, title: `Servis + pojištění a čistírna (${kc(p.insuranceYear)})` },
    { label: 'Základ bez marže', key: 'baseNoMargin', cell: r => kc(r.baseNoMargin) },
    ...Object.keys(DAY_COEF).map(k => ({ label: DAY_LABELS[k], key: `d_${k}`, cell: r => (r.ok ? num(r[`d_${k}`], 0) : '—') })),
  ]

  return (
    <div>
      {fail}
      <OdhadPruh real="půjčené dny, najeté km, pořizovací ceny a dnešní ceník."
        guess={`servis ${num(p.kcPerKm, 2)} Kč za km, pojištění a čistírna, návratnost, marže a rozdíly mezi dny v týdnu.`}>
        Ceník se odsud nemění. Parametry i ruční hodnoty se ukládají jen v tomto prohlížeči.
      </OdhadPruh>
      <Section title="Parametry kalkulace" right={<>
        {(changed || manualCount > 0) && <Button small onClick={() => store({ form: {}, manual: {} })}>Vrátit výchozí</Button>}
        <Button small onClick={() => setEdit(v => !v)}>{edit ? 'Skrýt' : 'Upravit'}</Button></>}
        hint={edit ? null : `Servis ${num(p.kcPerKm, 2)} Kč/km · pojištění a čistírna ${kc(p.insuranceYear)} · návratnost ${plural(p.paybackYears, 'rok', 'roky', 'let')} · marže ${num(p.marginPct)} % · sezóna ${p.seasonFrom}.–${p.seasonTo}. měsíc${changed ? ' (upraveno)' : ''}`}>
        {edit && (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3 items-end">
            {FIELDS.map(([k, label, step]) => (
              <label key={k} className="text-xs" style={{ color: '#4b5563' }}>{label}
                <input type="number" step={step} min="0" value={saved.form[k] ?? DEFAULT_PARAMS[k]} onChange={e => setParam(k, e.target.value)} className="w-full mt-1 text-sm max-lg:min-h-[40px]" style={INPUT} />
              </label>
            ))}
          </div>
        )}
      </Section>
      <Tiles items={[
        { label: 'Průměrná základní cena', value: priced.length ? kc(priced.reduce((s, r) => s + r.base, 0) / priced.length) : '—', sub: 'motorky s málo půjčenými dny ji zvedají' },
        { label: 'Motorek s pořizovací cenou', value: `${priced.length} z ${rows.length}`, sub: 'bez ní kalkulace nejde' },
        { label: 'Délka sezóny', value: days(seasonDaysPerYear(p)), sub: 'na ni se dny přepočítávají' },
        { label: 'Málo nebo žádná data', value: weak, sub: 'motorek — zvažte ruční zadání', color: weak ? '#b45309' : undefined },
      ]} />
      <DataTable title="Za kolik by se motorka měla půjčovat" columns={columns} rows={rows} sort={{ key: 'base', dir: 'desc' }}
        hint={<>Půjčené dny a km na den jsou skutečné; „málo dat“ znamená, že motorku sledujeme méně než {days(p.minObsDays)} — hodnotu můžete zadat ručně.</>}
        help={<>Základ bez marže = (pořizovací cena + náklady za rok × roky návratnosti) ÷ (půjčené dny × roky). Po a Pá = základní cena, Út a St ×0,8, Čt ×0,9, So ×1,2, Ne ×1,1.</>} />
    </div>
  )
}
