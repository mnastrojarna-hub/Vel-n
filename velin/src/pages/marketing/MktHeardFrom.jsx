import { LoadError, Empty } from '../../components/ui/States'
import { TD } from '../../components/ui/Table'
import { heardFromSummary } from './mktApi'
import { Muted, czk, num } from './mktUi'
import { Fold } from './mktFold'
import { SortTable } from './mktStats'
import { useRange } from './MktSources'

// „Odkud o nás víte?“ — odpovědi nových zákazníků po první zaplacené rezervaci (web: stránka potvrzení,
// appka: obrazovka po platbě; RPC heard_from_summary nad customer_heard_from). Zachytí i lidi, kteří reklamu
// viděli jinde a přišli jinudy — to přehled „Odkud přišly rezervace“ (kliky) nevidí. Bez databázové části se neukáže.
const LABEL = { google: 'Google (hledání nebo mapy)', seznam: 'Seznam nebo Mapy.cz', facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok',
  youtube: 'YouTube', ai: 'ChatGPT nebo jiná AI', doporuceni: 'Doporučení známého', doslech: 'Z doslechu', nazivo: 'Naživo (pobočka, motorka, akce)',
  poukaz: 'Dárkový poukaz nebo Slevomat', kudyznudy: 'Kudy z nudy', motoweb: 'Motorkářský web nebo fórum', jiny_web: 'Jiný web nebo článek',
  radio: 'Rádio', tisk: 'Noviny, časopis, leták, billboard', jinde: 'Jinde' }
const RIGHT = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' }

export default function MktHeardFrom({ ctx, range }) {
  const [d, reload] = useRange(heardFromSummary, range, ctx.tick)
  if (!d || d.missing) return null
  const rows = d.data?.rows || [], notes = d.data?.notes || []
  const answers = rows.reduce((a, r) => a + Number(r.answers || 0), 0), revenue = rows.reduce((a, r) => a + Number(r.revenue || 0), 0), bookings = rows.reduce((a, r) => a + Number(r.bookings || 0), 0)
  const columns = [
    { key: 'source', label: 'Odpověď', str: true, full: true, bold: true, value: r => LABEL[r.source] || r.source, cell: r => LABEL[r.source] || r.source },
    { key: 'answers', label: 'Zákazníků', right: true, cell: r => num(r.answers) },
    { key: 'share', label: 'Podíl', right: true, value: r => Number(r.answers), cell: r => (answers ? `${Math.round(Number(r.answers) / answers * 100)} %` : '—') },
    { key: 'bookings', label: 'Zaplacených rezervací', right: true, cell: r => num(r.bookings) },
    { key: 'revenue', label: 'Cena zaplacených', right: true, bold: true, cell: r => czk(r.revenue) },
  ]
  return (
    <Fold id="measure.heard" title="Odkud o nás zákazníci vědí" defaultOpen
      summary={d.error ? 'Nepodařilo se načíst' : answers ? `odpovědí ${num(answers)} z ${num(d.data.new_customers)} nových zákazníků` : 'v období zatím žádná odpověď'}>
      <LoadError error={d.error} onRetry={reload} what="odpovědi zákazníků" />
      {!rows.length && !d.error && <Empty compact>V tomto období zatím nikdo neodpověděl.</Empty>}
      {rows.length > 0 && (
        <SortTable columns={columns} rows={rows} rowKey={r => r.source} foot={
          <tr style={{ borderTop: '2px solid #1a2e22' }}><TD bold className="mg-stack-full">Celkem</TD><TD label="Zákazníků" bold style={RIGHT}>{num(answers)}</TD><TD className="mg-hide-phone">{''}</TD><TD label="Zaplacených rezervací" bold style={RIGHT}>{num(bookings)}</TD><TD label="Cena zaplacených" bold style={RIGHT}>{czk(revenue)}</TD></tr>} />
      )}
      {notes.length > 0 && <div className="mt-2 text-sm" style={{ color: '#1a2e22', overflowWrap: 'anywhere' }}><b>Co lidé napsali u „Jinde“:</b> {notes.join(' · ')}</div>}
      <div className="mt-3"><Muted>Ptáme se jen nových zákazníků po zaplacení první rezervace, jedním klepnutím. Odpověď zachytí i ty, kdo reklamu viděli jinde a přišli jinudy. Rezervace a jejich cena = všechny zaplacené rezervace těchto zákazníků za celou dobu (databáze do nich počítá i později zrušené).</Muted></div>
    </Fold>
  )
}
