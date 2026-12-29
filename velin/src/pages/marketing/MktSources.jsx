import { useState, useEffect, useCallback } from 'react'
import { LoadError, Loading, Empty } from '../../components/ui/States'
import { TD } from '../../components/ui/Table'
import { sourcesSummary } from './mktApi'
import { spendByCampaign, withSpend, adTotals } from './mktSourcesCalc'
import { Muted, czk, num } from './mktUi'
import { Fold, plural } from './mktFold'
import { SortTable } from './mktStats'

// Odkud přišly rezervace — bez cookies (RPC mkt_sources_summary nad mkt_booking_sources). Web k rezervaci
// zapíše návštěvu téhož dne, která ji přivedla (označení kampaně z adresy odkazu). U placených kampaní se
// k ceně rezervací přidá skutečná útrata (mkt_ad_snapshots); výsledek = cena zaplacených rezervací − útrata.
// Jen přehled, reklamním systémům se z toho nic neposílá. Bez databázové části se blok neukáže.
const SOURCE = { google: 'Google', seznam: 'Seznam', facebook: 'Facebook', instagram: 'Instagram', meta: 'Facebook a Instagram', search: 'vyhledávač (neplacené)', social: 'sociální sítě',
  direct: 'přímo (napsaná adresa)', internal: 'přímo (napsaná adresa)', referral: 'odkaz z jiného webu', ai: 'umělá inteligence', app: 'appka (nebo založeno obsluhou)', unknown: 'nezjištěno' }
const MEDIUM = { cpc: 'placená reklama', paid: 'placená reklama', email: 'e-mail' }
export const signed = (v) => `${v >= 0 ? '+' : '−'}${czk(Math.abs(v))}`
export const tone = (v) => (v >= 0 ? '#15803d' : '#b91c1c')
const label = (r) => `${SOURCE[r.source] || r.source}${r.medium ? ` — ${MEDIUM[r.medium] || r.medium}` : ''}`
const RIGHT = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' }

/** Spočítané výsledky jedné RPC za období: { rows } | { error } | { missing } | null (načítá se). */
export function useRange(fn, { from, to }, tick) {
  const [d, setD] = useState(null)
  const load = useCallback(() => fn(from, to).then(r => (r.ok ? { data: r.data } : r.missing ? { missing: true } : { error: r.lost ? 'network' : r.code })), [fn, from, to])
  useEffect(() => { let live = true; load().then(x => { if (live) setD(x) }); return () => { live = false } }, [load, tick])
  return [d, () => load().then(setD)]
}

export default function MktSources({ ctx, range, spend, accounts, paid, cancelled }) {
  const [d, reload] = useRange(sourcesSummary, range, ctx.tick)
  if (d?.missing) return null
  const by = spendByCampaign(spend.ok ? spend.data : [], accounts.ok ? accounts.data : [])
  const rows = d?.data ? withSpend(d.data.rows || [], by) : [], ads = adTotals(rows), spent = by.size > 0
  const total = rows.reduce((a, r) => a + Number(r.revenue || 0), 0), paidHere = rows.reduce((a, r) => a + Number(r.paid || 0), 0)
  const columns = [
    { key: 'source', label: 'Zdroj', str: true, full: true, bold: true, value: label, cell: label },
    { key: 'campaign', label: 'Kampaň', str: true, value: r => r.campaign_name || r.campaign || '', cell: r => r.campaign_name || r.campaign || '—' },
    { key: 'bookings', label: 'Rezervací', right: true, cell: r => num(r.bookings) },
    { key: 'paid', label: 'Zaplacených', right: true, cell: r => num(r.paid) },
    { key: 'revenue', label: 'Cena zaplacených', right: true, bold: true, cell: r => czk(r.revenue) },
    ...(spent ? [{ key: 'spend', label: 'Útrata', right: true, cell: r => (r.spend == null ? '—' : czk(r.spend)) },
      { key: 'result', label: 'Výsledek', right: true, bold: true, value: r => (r.spend == null ? null : r.revenue - r.spend), color: r => (r.spend == null ? undefined : tone(r.revenue - r.spend)), cell: r => (r.spend == null ? '—' : signed(r.revenue - r.spend)) }] : []),
  ]
  const sumRow = (name, bookings, paidN, revenue, sp, result) => (
    <tr key={name} style={{ borderTop: '2px solid #1a2e22' }}>
      <TD bold className="mg-stack-full">{name}</TD><TD className="mg-hide-phone">{''}</TD>
      <TD label="Rezervací" bold style={RIGHT}>{num(bookings)}</TD><TD label="Zaplacených" bold style={RIGHT}>{num(paidN)}</TD><TD label="Cena zaplacených" bold style={RIGHT}>{czk(revenue)}</TD>
      {spent && <><TD label="Útrata" bold style={RIGHT}>{sp == null ? '—' : czk(sp)}</TD><TD label="Výsledek" bold color={result == null ? undefined : tone(result)} style={RIGHT}>{result == null ? '—' : signed(result)}</TD></>}
    </tr>
  )
  const inAds = rows.filter(r => r.spend != null), n = (list, k) => list.reduce((a, r) => a + Number(r[k] || 0), 0)
  return (
    <Fold id="measure.sources" title="Odkud přišly rezervace" defaultOpen
      summary={d?.error ? 'Nepodařilo se načíst' : !d ? 'Načítám…' : rows.length ? `cena zaplacených ${czk(total)}${spent ? ` · reklama: útrata ${czk(ads.spend)}, výsledek ${signed(ads.result)}` : ` · ${plural(rows.length, ['zdroj', 'zdroje', 'zdrojů'])}`}` : 'žádná rezervace v období'}>
      <LoadError error={d?.error} onRetry={reload} what="zdroje rezervací" />
      {!d && <Loading compact />}
      {d?.data && !rows.length && <Empty compact>V tomto období žádná rezervace.</Empty>}
      {rows.length > 0 && (
        <SortTable columns={columns} rows={rows} foot={<>
          {sumRow('Celkem', n(rows, 'bookings'), paidHere, total, spent ? ads.spend : null, null)}
          {spent && sumRow('Placená reklama celkem', n(inAds, 'bookings'), n(inAds, 'paid'), ads.revenue, ads.spend, ads.result)}
        </>} />
      )}
      <div className="mt-3 grid gap-1">
        {spent && <Muted>Útrata = co reklamní systém za období naúčtoval. Výsledek = cena zaplacených rezervací minus útrata. Kdo reklamu viděl a rezervoval až jiný den nebo jinou cestou, se kampani nepřičte — skutečný výsledek kampaně je proto stejný nebo lepší.</Muted>}
        <Muted>Počítá se bez cookies, u všech návštěvníků: podle odkazu, kterým člověk ten den na web přišel. Klik z dřívějšího dne se nepřiřadí — takové rezervace jsou v řádku „přímo“ nebo „nezjištěno“. Rezervace založené obsluhou se ukládají stejně jako z appky, proto jsou v jednom řádku.</Muted>
        {d?.data && paid != null && paidHere !== paid && <Muted>Zaplacených je tu {num(paidHere)}, v dlaždici nahoře {num(paid)}: databáze sem počítá i rezervace po zaplacení zrušené{cancelled ? ` (v období jich je ${num(cancelled)})` : ''} a výpůjčky z předplatného.</Muted>}
      </div>
    </Fold>
  )
}
