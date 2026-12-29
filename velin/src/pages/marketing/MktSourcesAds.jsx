import { LoadError } from '../../components/ui/States'
import { sourcesAds } from './mktApi'
import { Muted, czk, num } from './mktUi'
import { Fold, plural } from './mktFold'
import { SortTable } from './mktStats'
import { useRange, signed, tone } from './MktSources'

// Který banner přivedl rezervace — RPC mkt_sources_ads: rezervace podle označení reklamy v odkazu
// (utm_content = název reklamy, bez cookies) a útrata po reklamách z reklamního systému (mkt_ad_snapshots,
// level „ad“). Bez databázové části se blok neukáže.
const result = (r) => (r.spend == null ? null : Number(r.revenue || 0) - Number(r.spend))
const COLS = [
  { key: 'ad', label: 'Banner', str: true, full: true, bold: true, cell: r => r.ad },
  { key: 'campaign', label: 'Kampaň', str: true, value: r => r.campaign_name || r.campaign || '', cell: r => r.campaign_name || r.campaign || '—' },
  { key: 'clicks', label: 'Kliků', right: true, cell: r => (r.clicks == null ? '—' : num(r.clicks)) },
  { key: 'bookings', label: 'Rezervací', right: true, cell: r => num(r.bookings) },
  { key: 'paid', label: 'Zaplacených', right: true, cell: r => num(r.paid) },
  { key: 'revenue', label: 'Cena zaplacených', right: true, bold: true, cell: r => czk(r.revenue) },
  { key: 'spend', label: 'Útrata', right: true, cell: r => (r.spend == null ? '—' : czk(r.spend)) },
  { key: 'result', label: 'Výsledek', right: true, bold: true, value: result, color: r => (result(r) == null ? undefined : tone(result(r))), cell: r => (result(r) == null ? '—' : signed(result(r))) },
]

export default function MktSourcesAds({ ctx, range }) {
  const [d, reload] = useRange(sourcesAds, range, ctx.tick)
  if (!d || d.missing) return null
  const rows = d.data?.rows || [], sum = (k) => rows.reduce((a, r) => a + Number(r[k] || 0), 0)
  return (
    <Fold id="measure.sources_ads" title="Který banner přivedl rezervace"
      summary={d.error ? 'Nepodařilo se načíst' : rows.length ? `${plural(rows.length, ['banner', 'bannery', 'bannerů'])} · cena zaplacených ${czk(sum('revenue'))} · útrata ${czk(sum('spend'))}` : 'v tomto období žádná data'}>
      <LoadError error={d.error} onRetry={reload} what="přehled bannerů" />
      {rows.length > 0 && <SortTable columns={COLS} rows={rows} />}
      {!rows.length && !d.error && <Muted>V tomto období nepřišla přes označený banner žádná rezervace a není u něj ani útrata.</Muted>}
      <div className="mt-3"><Muted>Počítá se stejně jako „Odkud přišly rezervace“: podle odkazu, kterým člověk ten den na web přišel; odkaz z reklamy nese název banneru. Kdo banner viděl a rezervoval až jiný den nebo jinou cestou, se mu nepřičte — skutečný výsledek je proto stejný nebo lepší.</Muted></div>
    </Fold>
  )
}
