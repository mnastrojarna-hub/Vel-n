import { useState, useEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useDebugMode } from '../hooks/useDebugMode'
import { useIsMobile, useMediaQuery } from '../hooks/useIsMobile'
import Tabs, { useTabParam } from '../components/ui/Tabs'
import { ChatMobileChannelTabs } from './messages/ChatMobileTabs'
import NewThreadModal from './messages/NewThreadModal'
import ThreadList from './messages/ThreadList'
import ChatPanel from './messages/ChatPanel'
import MessageLogTab from './messages/MessageLogTab'
import ManualSendTab from './messages/ManualSendTab'
import CampaignsTab from './messages/CampaignsTab'
import MessageTemplatesTab from './messages/MessageTemplatesTab'
import AutoMessagesTab from './messages/AutoMessagesTab'
import RatingsTab from './messages/RatingsTab'
import { useRatings } from './messages/useRatings'
import { debugLog } from '../lib/debugLog'

// Chat je první (= výchozí): tam chodí nepřečtené zprávy, na které vede odznak v menu i zvonek
const CHANNELS = [
  { key: 'chat', label: 'Chat', icon: '🗨️' },
  { key: 'sms', label: 'SMS', icon: '📱' },
  { key: 'email', label: 'E-mail', icon: '📧' },
  { key: 'whatsapp', label: 'WhatsApp', icon: '💬' },
  { key: 'ratings', label: 'Hodnocení', icon: '⭐' },
]
const CHANNEL_KEYS = CHANNELS.map(c => c.key)
// Kanály bez druhé řady záložek
const NO_SUB_TABS = ['chat', 'ratings']

const SUB_TABS = [
  { key: 'historie', label: 'Historie zpráv' },
  { key: 'auto', label: 'Automatické' },
  { key: 'rucni', label: 'Ruční odeslání' },
  { key: 'kampane', label: 'Kampaně' },
  { key: 'sablony', label: 'Šablony' },
]
const SUB_KEYS = SUB_TABS.map(t => t.key)

// Výška seznamu konverzací na mobilu: dynamický viewport (lišta prohlížeče), jinak 100vh.
// Odečet = horní lišta + odsazení stránky + řada kanálů + spodní rezerva Layoutu (60 px) → stránka neroluje.
const VH = typeof CSS !== 'undefined' && CSS.supports?.('height', '100dvh') ? '100dvh' : '100vh'
const LIST_OFFSET_PHONE = 192
const LIST_OFFSET_TABLET = 204

export default function Messages() {
  const debugMode = useDebugMode()
  const isMobile = useIsMobile()
  const isTabletUp = useMediaQuery('(min-width: 768px)')
  // Nízký displej (telefon na šířku): pevná výška seznamu by přetekla → seznam teče ve stránce a roluje jen ona.
  const listOffset = isTabletUp ? LIST_OFFSET_TABLET : LIST_OFFSET_PHONE
  const isShortViewport = useMediaQuery(`(max-height: ${320 + listOffset - 1}px)`)
  const location = useLocation()
  const navigate = useNavigate()
  // Kanál i druhá řada jsou v adrese: /zpravy?tab=email&pohled=sablony
  const [channel] = useTabParam(CHANNEL_KEYS)
  const [subTab, setSubTab] = useTabParam(SUB_KEYS, { param: 'pohled', page: 'Messages' })
  // Hodnocení jízd: data běží na celé stránce, aby odznak záložky (nízká nevyřízená + nepřečtené komentáře) byl vidět všude
  const ratings = useRatings()
  const channelBadges = { ratings: ratings.summary.badge }

  const [selected, setSelected] = useState(null)
  const [showNew, setShowNew] = useState(false)

  // Mobil: otevřená konverzace = záznam v historii, takže systémové „zpět“
  // (gesto na Androidu/iOS, tlačítko prohlížeče) zavře chat místo opuštění Zpráv. Desktop = jen stav.
  const historyThreadId = location.state?.mgChatThread || null
  const prevHistoryThreadId = useRef(historyThreadId)
  const threadCache = useRef({}) // otevřené konverzace podle id — „vpřed“ v prohlížeči je znovu otevře

  // Rozepsaná odpověď a úpravy AI návrhů mimo ChatPanel: při přechodu přes 1024 px (otočení tabletu,
  // změna okna) se mobilní/desktopový ChatPanel vymění a text se nesmí ztratit. Objekt se nemění, jen obsah.
  const chatDraft = useRef({ reply: '', aiEdits: {} })
  function resetChatDraft() {
    const d = chatDraft.current
    d.reply = ''
    for (const k of Object.keys(d.aiEdits)) delete d.aiEdits[k]
  }

  function pushThreadEntry(threadId, replace = false, search = location.search) {
    navigate(location.pathname + search, { replace, state: { ...(location.state || {}), mgChatThread: threadId } })
  }

  function openThread(thread, search) {
    threadCache.current[thread.id] = thread
    setSelected(thread)
    // Aktuální záznam už konverzaci nese (po „vpřed“, opakované otevření) → nahradit, ne přidat další,
    // jinak by první „zpět“ nic neudělalo.
    if (isMobile) pushThreadEntry(thread.id, !!historyThreadId, search)
  }

  function closeThread() {
    if (historyThreadId && historyThreadId === selected?.id) navigate(-1)
    else setSelected(null)
  }

  // Zastaralý záznam (reload s otevřeným chatem) odstraň, aby „zpět“ vždy odpovídalo otevřenému chatu.
  function clearHistoryThread() {
    const { mgChatThread, ...rest } = location.state || {}
    navigate(location.pathname + location.search, { replace: true, state: Object.keys(rest).length ? rest : null })
  }
  useEffect(() => {
    if (location.state?.mgChatThread) clearHistoryThread()
  }, [])

  useEffect(() => {
    const popped = prevHistoryThreadId.current !== historyThreadId
    prevHistoryThreadId.current = historyThreadId
    if (!isMobile || channel !== 'chat') return
    if (!selected) {
      // „Vpřed“ na záznam s konverzací → znovu ji otevři (jinak by seznam stál na záznamu chatu a „zpět“ nic neudělalo).
      if (popped && historyThreadId) {
        const cached = threadCache.current[historyThreadId]
        if (cached) setSelected(cached)
        else clearHistoryThread()
      }
      return
    }
    if (historyThreadId === selected.id) return
    if (popped) setSelected(null) // „zpět“ → zpět na seznam konverzací
    else pushThreadEntry(selected.id, !!historyThreadId) // tablet otočený z desktopové šířky: chat zůstane otevřený
  }, [isMobile, channel, historyThreadId])

  // Mobil: zavřená konverzace = prázdné pole pro další (text nesmí přejít k jinému zákazníkovi).
  useEffect(() => { if (isMobile && !selected) resetChatDraft() }, [isMobile, selected])
  // Odchod z kanálu Chat = ChatPanel zanikne i s rozepsaným textem (jako dřív).
  useEffect(() => { if (channel !== 'chat') resetChatDraft() }, [channel])

  // Hodnocení → „Odpovědět“: přepne na Chat a otevře konverzaci zákazníka (mobil i se záznamem v historii).
  function openThreadFromRatings(thread) {
    selectChannel('chat')
    openThread(thread, '')   // adresa Chatu (location.search je v tomto okamžiku ještě z Hodnocení)
  }

  function handleThreadUpdate(updated) {
    if (threadCache.current[updated.id]) threadCache.current[updated.id] = updated
    setSelected(updated)
  }

  function renderSubTab() {
    switch (subTab) {
      case 'auto': return <AutoMessagesTab channel={channel} />
      case 'rucni': return <ManualSendTab channel={channel} />
      case 'kampane': return <CampaignsTab channel={channel} />
      case 'sablony': return <MessageTemplatesTab channel={channel} />
      default: return <MessageLogTab channel={channel} />
    }
  }

  // Jiný kanál začíná vždy na Historii (jako dosud); obě hodnoty se mění jedním zápisem do adresy
  function goTo(tab, pohled) {
    const sp = new URLSearchParams()
    if (tab !== CHANNEL_KEYS[0]) sp.set('tab', tab)
    if (pohled && pohled !== SUB_KEYS[0]) sp.set('pohled', pohled)
    const q = sp.toString()
    navigate(location.pathname + (q ? `?${q}` : ''), { replace: true, state: location.state })
  }
  function selectChannel(key) { debugLog('tab.switch', 'Messages', { tab: key }); goTo(key) }

  // Odkazy zvenku: ?channel=ratings ze zvonku a ?tab=sablony (Šablony patří pod kanál → SMS)
  useEffect(() => {
    const sp = new URLSearchParams(location.search)
    const c = sp.get('channel')
    if (c) goTo(CHANNEL_KEYS.includes(c) ? c : channel, sp.get('pohled'))
    else if (SUB_KEYS.includes(sp.get('tab'))) goTo('sms', sp.get('tab'))
  }, [location.search])

  return (
    <div className="mg-msgs">
      {/* DIAGNOSTIKA */}
      {debugMode && (
        <div className="mb-3 p-3 rounded-card" style={{ background: '#fffbeb', border: '1px solid #fbbf24', fontSize: 13, fontFamily: 'monospace', color: '#78350f' }}>
          <strong>DIAGNOSTIKA Messages</strong><br/>
          <div>channel: {channel}, subTab: {subTab}</div>
          <div>selected thread: {selected ? `${selected.id?.slice(-8)} (${selected.profiles?.full_name || '—'})` : 'žádný'}</div>
        </div>
      )}

      {/* Hlavní tabs */}
      {isMobile ? (
        <ChatMobileChannelTabs channels={CHANNELS} active={channel} onSelect={selectChannel} badges={channelBadges} />
      ) : (
        <Tabs tabs={CHANNELS.map(c => ({ ...c, badge: channelBadges[c.key] }))} active={channel} onChange={selectChannel} />
      )}
      {!NO_SUB_TABS.includes(channel) && <Tabs small tabs={SUB_TABS} active={subTab} onChange={setSubTab} />}

      {/* Obsah */}
      {channel === 'chat' ? (
        <>
          {isMobile ? (
            <>
              {/* Mobil: seznam konverzací přes celou šířku, otevřený chat = celoobrazovkový překryv */}
              <div className="bg-white rounded-card shadow-card overflow-hidden" style={isShortViewport ? undefined : { height: `calc(${VH} - ${listOffset}px)`, minHeight: 320 }}>
                <ThreadList mobile selectedId={selected?.id} onSelect={openThread} onNewThread={() => setShowNew(true)} />
              </div>
              {selected && <ChatPanel mobile thread={selected} onThreadUpdate={handleThreadUpdate} onBack={closeThread} draft={chatDraft} />}
            </>
          ) : (
          <div className="flex bg-white rounded-card shadow-card overflow-hidden" style={{ height: 'calc(100vh - 200px)' }}>
            <div className="flex-shrink-0" style={{ width: 320, borderRight: '1px solid #d4e8e0' }}>
              <ThreadList selectedId={selected?.id} onSelect={setSelected} onNewThread={() => setShowNew(true)} />
            </div>
            {/* minWidth 0: na užším desktopu (1024–1200 px) se panel vejde vedle seznamu a Odeslat zůstane vidět */}
            <div className="flex-1" style={{ minWidth: 0 }}>
              <ChatPanel thread={selected} onThreadUpdate={handleThreadUpdate} draft={chatDraft} />
            </div>
          </div>
          )}

          {showNew && <NewThreadModal onClose={() => setShowNew(false)} onCreated={openThread} />}
        </>
      ) : channel === 'ratings' ? (
        <RatingsTab ratings={ratings} onOpenThread={openThreadFromRatings} />
      ) : (
        renderSubTab()
      )}
    </div>
  )
}
