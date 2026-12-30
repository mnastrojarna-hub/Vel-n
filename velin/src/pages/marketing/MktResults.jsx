import { useMemo } from 'react'
import Tabs from '../../components/ui/Tabs'
import Card from '../../components/ui/Card'
import { VIEWS } from './mktPlaces'
import { PeriodPicker, rangeOf } from './MktPeriod'
import MktAdResults from './MktAdResults'
import Navstevnost from '../analyza/Navstevnost'
import WebRezervacniFunnel from '../analyza/WebRezervacniFunnel'
import AppRezervacniFunnel from '../analyza/AppRezervacniFunnel'
import AiTraffic from '../analyza/AiTraffic'

// Výsledky: jedno období nahoře platí pro všechny pohledy (a pro tabulku kampaní v Kampaních),
// takže se čísla dají porovnat mezi sebou. Návštěvnost webu má vlastní (konkrétní den / týden / měsíc / rok).
export default function MktResults({ ctx }) {
  const { pohled } = ctx.place
  const range = useMemo(() => rangeOf(ctx.period), [ctx.period])
  return (
    <div>
      {pohled !== 'navstevnost' && <Card className="mb-4" style={{ padding: '12px 16px' }}>
        <PeriodPicker value={ctx.period} onChange={ctx.setPeriod} />
        <div className="text-xs mt-1.5" style={{ color: '#6b7280' }}>Období platí pro všechny pohledy níže kromě Návštěvnosti webu, ta má vlastní.</div>
      </Card>}
      <Tabs small active={pohled} onChange={k => ctx.go('vysledky', { pohled: k })} tabs={VIEWS.vysledky} />
      {pohled === 'reklama' && <MktAdResults ctx={ctx} range={range} />}
      {pohled === 'navstevnost' && <Navstevnost />}
      {pohled === 'web' && <WebRezervacniFunnel range={range} />}
      {pohled === 'appka' && <AppRezervacniFunnel range={range} />}
      {pohled === 'ai' && <AiTraffic range={range} />}
    </div>
  )
}
