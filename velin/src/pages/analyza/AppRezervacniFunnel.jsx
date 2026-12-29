import MktFunnel from '../marketing/MktFunnel'
import { num } from '../marketing/mktUi'
import { pct1 } from '../marketing/mktStats'

// Cesta k rezervaci v appce — kolik rezervací, které došly k platbě, se opravdu zaplatilo
// (společný základ marketing/MktFunnel.jsx). Appka zakládá rezervaci až v kroku platby.
const T = {
  started: 'Došlo k platbě', empty: 'Žádná rezervace v appce', whereTitle: 'V jakém telefonu nedokončili', byTitle: 'Stav podle telefonu', docsSub: 'zaplatil, doklady ještě nenahrál',
  steps: m => [
    { label: 'Rezervace vytvořená v appce (krok platby)', value: m.total, color: '#1a2e22' },
    { label: 'Zaplaceno', value: m.paid, color: '#16a34a' },
  ],
  tile: m => ({ label: 'Nezaplaceno a zrušeno', value: num(m.byStage.cancelled_unpaid), sub: `${pct1(m.byStage.cancelled_unpaid, m.total)} ze zahájených` }),
  docsTile: m => ({ label: 'Rozpracováno, nezaplaceno', value: num(m.byStage.pending_unpaid), sub: 'čeká na zaplacení' }),
  ratio: u => (u.ios > 0 ? `Android proti iPhonu ${num(u.android)} : ${num(u.ios)} — na Androidu ${num(u.android / u.ios, 2)}× tolik.` : ''),
  about: 'Appka zakládá rezervaci až v kroku platby. Kdo formulář opustil dřív, tu není vidět — přibližně to ukazuje „Spočítali cenu“ výše. Patří sem i rezervace založené obsluhou ve Velínu, protože se ukládají stejně jako z appky. Druh telefonu je podle poslední známé instalace zákazníka, nemusí odpovídat každé rezervaci.',
}

export default function AppRezervacniFunnel({ range }) {
  return <MktFunnel source="app" range={range} T={T} />
}
