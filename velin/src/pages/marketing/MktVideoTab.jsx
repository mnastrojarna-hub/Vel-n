import Tabs from '../../components/ui/Tabs'
import { VIEWS } from './mktPlaces'
import { todoCount } from './mktTodo'
import MktVideos from './MktVideos'
import MktPosts from './MktPosts'
import MktDocs from './MktDocs'
import MktEpisode from './MktEpisode'

// Videa: seznam dílů, příspěvky na sítích a předlohy seriálu; otevřený díl má vlastní stránku (?tab=videa&dil=…).
export default function MktVideoTab({ ctx }) {
  const { pohled, dil } = ctx.place
  if (dil) return <MktEpisode key={dil} id={dil} ctx={ctx} />
  return (
    <div>
      <Tabs small active={pohled} onChange={k => ctx.go('videa', { pohled: k })} tabs={VIEWS.videa.map(v => ({ ...v, badge: v.key === 'dily' ? todoCount(ctx.todo, 'videa') : 0 }))} />
      {pohled === 'dily' && <MktVideos ctx={ctx} />}
      {pohled === 'prispevky' && <MktPosts ctx={ctx} />}
      {pohled === 'predlohy' && <MktDocs ctx={ctx} />}
    </div>
  )
}
