import { Link } from 'react-router-dom'
import Card from '../../components/ui/Card'
import { Empty } from '../../components/ui/States'
import { H, Muted, num } from '../marketing/mktUi'
import { Tiles, HBars, pct1 } from '../marketing/mktStats'
import { List } from './visitParts'

// Roboti na webu (RPC get_robot_stats): zvlášť od lidí. `part="cisla"` = dlaždice, jinak kdo a kam chodí.
export default function RobotStats({ part, s, people, days, prev, prevLabel }) {
  const count = Number(s.unique_visitors || 0), views = Number(s.total_views || 0), all = views + Number(people?.total_views || 0)
  const bots = (s.by_bot || []).map(b => ({ label: b.name || 'Tváří se jako prohlížeč', value: Number(b.views), ai: !!b.name })), ai = bots.filter(b => b.ai).reduce((a, b) => a + b.value, 0)
  if (part === 'cisla') return (
    <Tiles cols={days ? 'lg:grid-cols-5' : 'lg:grid-cols-4'} items={[
      { label: 'Roboti', value: num(count), sub: prev ? `${prevLabel} ${num(prev.visitors)}` : 'různých zařízení' },
      { label: 'Načtené stránky', value: num(views), sub: count ? `${num(views / count, 1)} na robota` : undefined },
      days > 0 && { label: 'Průměrně za den', value: num(count / days, 0), sub: 'robotů' },
      { label: 'Podíl robotů na provozu', value: all ? pct1(views, all) : '—', sub: 'ze všech načtených stránek' },
      { label: 'Umělá inteligence', value: num(ai), sub: 'stránek načetli ChatGPT, Claude…' },
    ]} />
  )
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Card><H>Kteří roboti</H>
        {bots.length ? <HBars rows={bots.slice(0, 12)} text={r => num(r.value)} /> : <Empty compact>V tomto období žádní roboti.</Empty>}
        <div className="mt-3"><Muted>Počet načtených stránek. Robot, který se tváří jako prohlížeč, své jméno neříká. Podrobnosti o umělé inteligenci jsou v <Link to="/marketing?tab=vysledky&pohled=ai" className="underline font-bold">Marketing → Výsledky → Návštěvy z AI</Link>.</Muted></div></Card>
      <List title="Co roboti načítají nejčastěji" col="Stránka" rows={(s.top_paths || []).map(r => ({ label: r.path, count: Number(r.count) }))} mono />
    </div>
  )
}
