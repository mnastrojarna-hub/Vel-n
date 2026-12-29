import { useState, useEffect, useRef } from 'react'
import { supabase } from '../lib/supabase'
import { debugAction } from '../lib/debugLog'
import { useDebugMode } from '../hooks/useDebugMode'
import Button from '../components/ui/Button'
import AiConfirmDialog from '../components/ai/AiConfirmDialog'
import AiAgentPanel from '../components/ai/AiAgentPanel'
import { LiveAgentsList, LiveAgentSettings } from '../components/ai/LiveAgents'
import { canSeeSection } from '../lib/velinSections'
import AiAgentConfig from '../components/ai/AiAgentConfig'
import AiActivityLog from '../components/ai/AiActivityLog'
import { loadAgentConfig, saveAgentConfig, getEnabledTools, getAgentCorrections, AGENTS } from '../lib/aiAgents'
import { buildAgentPromptsText } from '../lib/aiAgentPrompts'
import { buildAllAgentMemory, autoExtractFlash } from '../lib/aiAgentMemory'
import { recordOutcome } from '../lib/aiLearning'
import { sanitizeHtml } from '../lib/sanitize'
import { useIsMobile, useMediaQuery } from '../hooks/useIsMobile'
import { renderMarkdownMobile, useCopilotKeyboard, CopilotComposerMobile } from './AICopilotMobile'
import { useTabParam } from '../components/ui/Tabs'
import { Empty, LoadError } from '../components/ui/States'
import { ask, tell } from '../lib/ask'
import { dateText, plural } from '../lib/format'
import { staffErr } from '../lib/staffError'
import AiCopilotPhoneHeader from '../components/ai/AiCopilotPhoneHeader'

// Telefon na šířku (nízký displej). Karta chatu pak sahá od 12 px pod lištou až nad plovoucí
// tlačítko LOG (34 px od spodu); záporné okraje ruší horní md:p-6 a spodní rezervu 60 px obsahu
// Layoutu, aby se stránka neposouvala. Výška pro zprávy ~170 px místo ~124 px (844×390).
const LOW_PHONE = '(max-width: 1023px) and (max-height: 520px)'
const LOW_PHONE_CARD = { height: 'calc(100dvh - 112px)', marginBottom: -20 }

const QUICK_ACTIONS = [
  { cat: '📊 Přehledy', items: ['Kompletní denní přehled', 'Jak jsme na tom vs. minulý měsíc?', 'Týdenní statistiky'] },
  { cat: '📋 Briefing a priority', items: ['Denní briefing celé firmy', 'Co má dnes prioritu?', 'Zkontroluj zdraví AI agentů'] },
  { cat: '🏍️ Flotila a servis', items: ['Stav celé flotily', 'Které motorky potřebují servis?', 'STK a pojistky — co končí?'] },
  { cat: '🆘 SOS a zákazníci', items: ['Aktivní SOS incidenty', 'Noví zákazníci tento měsíc', 'Segmentace zákazníků'] },
  { cat: '💰 Finance a sklad', items: ['Finanční přehled měsíce', 'Stav skladu — co dochází?', 'Nezaplacené faktury'] },
  { cat: '📈 Analýza', items: ['Výkon poboček', 'Žebříček motorek', 'Optimální složení flotily', 'Návštěvnost webu za 30 dní', 'Kolik návštěvníků webu dojde k rezervaci?', 'Statistiky mobilní aplikace', 'Přehled AI konverzací'] },
  { cat: '📚 Nápověda a návody', items: ['Jak funguje rezervační flow na webu?', 'Co všechno umí mobilní aplikace?', 'Jak potvrdím QR platbu rezervace?', 'Jak funguje věrnostní program?', 'Jak řešit SOS incident?'] },
  { cat: '⚡ Akce (zapisují)', items: ['Přepni motorku XY do stavu V servisu', 'Zablokuj zákazníka XY', 'Vytvoř slevový kód SLEVA20 na 20 %'] },
]

// Briefing, priority a zdraví agentů (dřív tlačítka v AI Řediteli) fungují i s vypnutým Orchestrátorem.
// Prázdný seznam = všechny nástroje, ten se nesmí zúžit.
const BRIEFING_TOOLS = ['generate_daily_briefing', 'get_priority_queue', 'check_agent_health']
const withBriefingTools = (tools) => (tools.length ? [...new Set([...tools, ...BRIEFING_TOOLS])] : tools)

function renderMarkdown(text) {
  if (!text) return ''
  let html = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
  html = html.replace(/`([^`]+)`/g, '<code style="background:#f1faf7;padding:1px 4px;border-radius:3px;font-size:12px">$1</code>')
  html = html.replace(/^- (.+)$/gm, '<li style="margin-left:16px;list-style:disc">$1</li>')
  html = html.replace(/(<li[^>]*>.*<\/li>\n?)+/g, (m) => `<ul style="margin:4px 0">${m}</ul>`)
  html = html.replace(/\n/g, '<br/>')
  html = html.replace(/<br\/><ul/g, '<ul').replace(/<\/ul><br\/>/g, '</ul>')
  return html
}

export default function AICopilot({ admin }) {
  // Nastavení živých agentů smí ten, kdo dřív směl do AI Ředitele (oprávnění `orchestrator`)
  const canSetLive = canSeeSection(admin, 'orchestrator')
  const [liveAgent, setLiveAgent] = useState(null)
  const debugMode = useDebugMode()
  const [conversations, setConversations] = useState([])
  const [activeConv, setActiveConv] = useState(null)
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState(null)
  const [openCats, setOpenCats] = useState({})
  const [pendingActions, setPendingActions] = useState(null)
  const [agentConfig, setAgentConfig] = useState(() => loadAgentConfig())
  const [sidebarTab, setSidebarTab] = useTabParam(['chat', 'agenti', 'aktivita'], { page: 'AICopilot' })
  const [convErr, setConvErr] = useState(null)
  const [configAgentId, setConfigAgentId] = useState(null)
  const bottomRef = useRef(null)
  const msgsRef = useRef(null)
  // Mobil/tablet (< 1024 px): větší dotykové cíle. Telefon (< 768 px, i na šířku — nízký displej):
  // jeden panel naráz — chat, nebo postranní panel (konverzace / agenti / historie) s tlačítkem zpět.
  // Při psaní s otevřenou klávesnicí je chat v překryvu přes viditelnou plochu. Desktop beze změny.
  const isMobile = useIsMobile()
  const isPhone = useMediaQuery(`(max-width: 767px), ${LOW_PHONE}`)
  const isLowPhone = useMediaQuery(LOW_PHONE)
  const kbd = useCopilotKeyboard(isMobile)
  const [mView, setMView] = useState('chat')
  const showSide = !isPhone || mView === 'side'
  const showChat = !isPhone || mView === 'chat'

  useEffect(() => { loadConversations() }, [])
  useEffect(() => {
    // Mobil/tablet: posouvat jen seznam zpráv (ne celou stránku); prázdný úvod (rychlé akce) nechat nahoře
    if (isMobile) {
      const el = msgsRef.current
      if (el && messages.length && showChat) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
      return
    }
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, mView, kbd.open])

  const enabledCount = AGENTS.filter(a => agentConfig[a.id]?.enabled).length

  async function loadConversations() {
    try {
      const { data, error: e } = await supabase.from('ai_conversations').select('*').order('updated_at', { ascending: false }).limit(20)
      if (e) throw e
      setConvErr(null); setConversations(data || [])
      if (data && data.length > 0 && !activeConv) selectConversation(data[0])
    } catch (e) { setConvErr(e); setConversations([]) }
  }

  function selectConversation(conv) { setActiveConv(conv); setMessages(conv.messages || []) }

  async function deleteConversation(e, convId) {
    e.stopPropagation()
    if (!(await ask('Smazat tuto konverzaci?', { danger: true, confirmLabel: 'Smazat' }))) return
    const { error: e2 } = await supabase.from('ai_conversations').delete().eq('id', convId)
    if (e2) { await tell('Konverzaci se nepodařilo smazat: ' + staffErr(e2), { danger: true }); return }
    setConversations(c => c.filter(x => x.id !== convId))
    if (activeConv?.id === convId) { setActiveConv(null); setMessages([]) }
  }

  async function startNew() {
    try {
      const { data, error } = await debugAction('startNew', 'AICopilot', () =>
        supabase.from('ai_conversations').insert({ title: 'Nová konverzace', messages: [] }).select().single(), { title: 'Nová konverzace' })
      if (error) throw error
      if (data) { setActiveConv(data); setMessages([]); setConversations(c => [data, ...c]) }
    } catch (e) { await tell('Novou konverzaci se nepodařilo založit: ' + staffErr(e), { danger: true }) }
  }

  function getLastUserMessage() {
    for (let i = messages.length - 1; i >= 0; i--) { if (messages[i].role === 'user') return messages[i].content }
    return null
  }

  async function handleSendWithMessage(msg) {
    if (!msg || sending) return
    setError(null)
    const userMsg = { role: 'user', content: msg, timestamp: new Date().toISOString() }
    const newMessages = [...messages, userMsg]
    setMessages(newMessages)
    setInput('')
    setSending(true)

    try {
      let convId = activeConv?.id
      if (!convId) {
        const { data } = await debugAction('handleSend:createConv', 'AICopilot', () =>
          supabase.from('ai_conversations').insert({ title: msg.slice(0, 50), messages: [] }).select().single(), { title: msg.slice(0, 50) })
        convId = data.id
        setActiveConv(data)
        setConversations(c => [data, ...c])
      }

      const enabledIds = AGENTS.filter(a => agentConfig[a.id]?.enabled).map(a => a.id)
      const { data, error: fnError } = await debugAction('handleSend:invoke', 'AICopilot', () =>
        supabase.functions.invoke('ai-copilot', {
          body: {
            message: msg, conversation_id: convId, conversation_history: newMessages,
            enabled_tools: withBriefingTools(getEnabledTools(agentConfig)),
            agent_corrections: getAgentCorrections(agentConfig),
            agent_prompts: buildAgentPromptsText(enabledIds),
            agent_memory: buildAllAgentMemory(enabledIds),
          },
        }), { message: msg, conversation_id: convId })

      if (fnError) throw fnError
      if (data?.error_code === 'overloaded') {
        setError('overloaded')
        const errMsg = { role: 'assistant', content: 'AI je momentálně přetížená. Zkuste to za minutu.', timestamp: new Date().toISOString() }
        setMessages([...newMessages, errMsg])
        return
      }

      const aiMsg = { role: 'assistant', content: data?.response || 'AI momentálně nedostupný', timestamp: new Date().toISOString() }
      const allMessages = [...newMessages, aiMsg]
      setMessages(allMessages)

      // Auto-extract flash memory from all enabled agents
      for (const aid of enabledIds) autoExtractFlash(aid, data?.response)

      // Check for pending actions
      if (data?.pending_actions && data.pending_actions.length > 0) {
        setPendingActions(data.pending_actions)
      }

      await supabase.from('ai_conversations').update({ messages: allMessages, updated_at: new Date().toISOString() }).eq('id', convId)
    } catch (e) {
      const status = e?.status || e?.context?.status
      let errText = 'AI momentálně nedostupný. Zkuste to později.'
      let errCode = null
      if (status === 401) { errText = 'Sezení vypršelo. Přihlaste se znovu.'; errCode = 'auth' }
      else if (status === 429 || e?.message?.includes('overloaded')) { errText = 'AI je přetížená. Zkuste za minutu.'; errCode = 'overloaded' }
      setMessages(m => [...m, { role: 'assistant', content: errText, timestamp: new Date().toISOString(), isError: true }])
      setError(errCode || e.message)
    } finally { setSending(false) }
  }

  async function handleConfirm() {
    if (!pendingActions) return
    setSending(true)
    try {
      const { data, error: fnError } = await supabase.functions.invoke('ai-copilot', {
        body: { mode: 'execute', actions: pendingActions },
      })
      if (fnError) throw fnError   // dřív se i po chybě vypsalo „Akce provedeny.“
      // Record learning outcomes
      if (data?.executed_actions) {
        for (const ea of data.executed_actions) {
          const agent = AGENTS.find(a => a.tools.includes(ea.tool))
          if (agent) recordOutcome(agent.id, ea.tool, {}, ea.result, ea.success)
        }
      }
      const resultMsg = { role: 'assistant', content: data?.response || 'Akce provedeny.', timestamp: new Date().toISOString() }
      const allMessages = [...messages, resultMsg]
      setMessages(allMessages)
      if (activeConv?.id) await supabase.from('ai_conversations').update({ messages: allMessages, updated_at: new Date().toISOString() }).eq('id', activeConv.id)
    } catch (e) {
      setMessages(m => [...m, { role: 'assistant', content: `Nepodařilo se ověřit, že se akce provedla: ${staffErr(e)} Než ji zkusíte znovu, zkontrolujte ve Velínu, jestli se něco nezměnilo.`, timestamp: new Date().toISOString(), isError: true }])
    } finally { setPendingActions(null); setSending(false) }
  }

  function handleReject() {
    setMessages(m => [...m, { role: 'assistant', content: 'Akce zamítnuty uživatelem.', timestamp: new Date().toISOString() }])
    setPendingActions(null)
  }

  function handleEdit() {
    setPendingActions(null)
    setInput('Uprav předchozí návrh: ')
  }

  return (
    <>
      {pendingActions && <AiConfirmDialog actions={pendingActions} onConfirm={handleConfirm} onReject={handleReject} onEdit={handleEdit} />}
      {configAgentId && <AiAgentConfig agentId={configAgentId} onClose={() => setConfigAgentId(null)} />}

      {debugMode && (
        <div className="mb-3 p-3 rounded-card" style={{ background: '#fffbeb', border: '1px solid #fbbf24', fontSize: 13, fontFamily: 'monospace', color: '#78350f' }}>
          <strong>DIAGNOSTIKA AICopilot</strong><br/>
          conversations: {conversations.length}, activeConv: {activeConv ? activeConv.id?.slice(-8) : 'žádná'}, messages: {messages.length}, sending: {String(sending)}, agents: {enabledCount}/{AGENTS.length}
          {error && <div style={{ color: '#dc2626' }}>ERROR: {error}</div>}
        </div>
      )}

      <div className={`flex rounded-card shadow-card overflow-hidden bg-white${isLowPhone && !kbd.style && !debugMode ? ' md:-mt-3' : ''}`} style={kbd.style || (isLowPhone ? LOW_PHONE_CARD : { height: isMobile ? 'max(calc(100dvh - 140px), 240px)' : 'calc(100vh - 140px)' })}>
        {/* Sidebar */}
        <div className="flex-shrink-0 flex flex-col" style={isPhone ? { width: '100%', display: showSide ? undefined : 'none' } : { width: isMobile ? 290 : 240, borderRight: '1px solid #d4e8e0' }}>
          <div className="p-3" style={{ borderBottom: '1px solid #d4e8e0', ...(isPhone ? { display: 'flex', gap: 8 } : null) }}>
            {isPhone && (
              <button onClick={() => setMView('chat')} className="shrink-0 rounded-btn text-sm font-bold cursor-pointer" style={{ padding: '0 12px', minHeight: 40, background: '#f1faf7', border: '1px solid #d4e8e0', color: '#0f1a14' }}>‹ Zpět</button>
            )}
            <Button green onClick={() => { startNew(); setLiveAgent(null); setMView('chat') }} style={{ width: '100%', fontSize: 13, padding: '6px 12px', ...(isMobile ? { minHeight: 40, justifyContent: 'center' } : null) }}>+ Nová konverzace</Button>
          </div>

          {/* Sidebar tabs */}
          <div style={{ display: 'flex', borderBottom: '1px solid #d4e8e0' }}>
            {[
              { id: 'chat', icon: '💬', label: 'Konverzace' },
              { id: 'agenti', icon: '🤖', label: `Agenti (${enabledCount})` },
              { id: 'aktivita', icon: '📋', label: 'Historie' },
            ].map(t => (
              <button key={t.id} onClick={() => { setSidebarTab(t.id); if (t.id !== 'agenti') setLiveAgent(null) }} style={{
                flex: 1, padding: isMobile ? '10px 2px' : '6px 4px', fontSize: isPhone ? 12 : isMobile ? 11 : 10, fontWeight: sidebarTab === t.id ? 700 : 400,
                ...(isMobile ? { whiteSpace: 'nowrap', minHeight: 40 } : null),
                border: 'none', cursor: 'pointer', background: sidebarTab === t.id ? '#f1faf7' : '#fff',
                color: sidebarTab === t.id ? '#0f1a14' : '#999',
                borderBottom: sidebarTab === t.id ? '2px solid #74FB71' : 'none',
              }}>{t.icon} {t.label}</button>
            ))}
          </div>

          {sidebarTab === 'agenti' ? (
            <div className="flex-1 overflow-auto">
              {canSetLive && <LiveAgentsList active={liveAgent} onOpen={id => { setLiveAgent(id); setMView('chat') }} />}
              <AiAgentPanel config={agentConfig} onChange={setAgentConfig} onConfigAgent={setConfigAgentId} />
            </div>
          ) : sidebarTab === 'aktivita' ? (
            <div className="flex-1 overflow-auto p-2">
              <AiActivityLog limit={30} />
            </div>
          ) : (
            <div className="flex-1 overflow-auto">
              {convErr && <div className="p-2"><LoadError error={convErr} onRetry={loadConversations} what="konverzace" /></div>}
              {!convErr && conversations.length === 0 && <Empty compact>Zatím žádná konverzace.</Empty>}
              {conversations.map(c => (
                <div key={c.id} onClick={() => { selectConversation(c); setMView('chat') }} className="cursor-pointer transition-colors" style={{
                  padding: '10px 14px', background: activeConv?.id === c.id ? '#f1faf7' : 'transparent',
                  borderBottom: '1px solid #d4e8e0', borderLeft: activeConv?.id === c.id ? '3px solid #74FB71' : '3px solid transparent',
                }}>
                  <div className="flex items-center justify-between">
                    <div className="text-sm font-bold truncate" style={{ color: '#0f1a14', flex: 1 }}>{c.title || 'Konverzace'}</div>
                    <button onClick={(e) => deleteConversation(e, c.id)} className="ml-1 flex-shrink-0 rounded-full hover:bg-red-100 transition-colors" style={{ width: isMobile ? 36 : 22, height: isMobile ? 36 : 22, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#9ca3af', fontSize: 14, lineHeight: 1 }} title="Smazat">✕</button>
                  </div>
                  <div className="text-sm mt-0.5" style={{ color: '#1a2e22' }}>{c.updated_at ? dateText(c.updated_at) : ''}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Nastavení živého agenta (místo chatu; na telefonu „Zpět“ vrátí seznam agentů) */}
        {liveAgent && showChat && <LiveAgentSettings key={liveAgent} agentId={liveAgent} onClose={() => { setLiveAgent(null); setMView('side') }} />}

        {/* Chat */}
        <div className={isMobile ? 'flex-1 flex flex-col min-w-0' : 'flex-1 flex flex-col'} style={showChat && !liveAgent ? undefined : { display: 'none' }}>
          {isPhone ? (kbd.open && kbd.height < 500 ? null :
            <AiCopilotPhoneHeader compact={isLowPhone} enabledCount={enabledCount} onBack={() => setMView('side')} />
          ) : (
          <div className="p-4 flex items-center" style={{ borderBottom: '1px solid #d4e8e0' }}>
            <span className="text-sm font-extrabold" style={{ color: '#0f1a14' }}>AI Copilot</span>
            <span className="ml-2 text-sm" style={{ color: '#1a2e22' }}>— {plural(enabledCount, 'aktivní agent', 'aktivní agenti', 'aktivních agentů')}</span>
          </div>
          )}

          {messages.length > 50 && (
            <div style={{ background: '#fef3c7', borderBottom: '1px solid #fbbf24', padding: '6px 14px', fontSize: 13, color: '#92400e' }}>
              Dlouhá konverzace ({messages.length} zpráv) — zvažte začít novou pro lepší výkon
            </div>
          )}

          <div ref={msgsRef} className="flex-1 overflow-auto p-4 space-y-3" style={{ background: '#f8fcfa' }}>
            {messages.length === 0 && (
              <div className="text-center py-8">
                <div className="text-3xl mb-3">🤖</div>
                <div className="text-sm font-bold" style={{ color: '#0f1a14' }}>AI Copilot — čtení i zápis</div>
                <div className="text-sm mt-1 mb-4" style={{ color: '#1a2e22' }}>
                  {plural(enabledCount, 'agent', 'agenti', 'agentů')} · přes 100 nástrojů · plný přístup k celé databázi + encyklopedie a návod k obsluze systému
                </div>
                <div className={isPhone ? 'grid grid-cols-1 gap-2 text-left' : 'grid grid-cols-2 gap-2 text-left'} style={{ maxWidth: 600, margin: '0 auto' }}>
                  {QUICK_ACTIONS.map(qa => (
                    <div key={qa.cat} style={{ border: '1px solid #d4e8e0', borderRadius: 8, overflow: 'hidden' }}>
                      <button onClick={() => setOpenCats(o => ({ ...o, [qa.cat]: !o[qa.cat] }))} className="w-full text-left text-sm font-bold cursor-pointer flex items-center justify-between" style={{ padding: '8px 12px', background: openCats[qa.cat] ? '#f1faf7' : '#fff', color: '#0f1a14', ...(isMobile ? { minHeight: 44 } : null) }}>
                        {qa.cat}
                        <span style={{ fontSize: 10, color: '#1a2e22' }}>{openCats[qa.cat] ? '▲' : '▼'}</span>
                      </button>
                      {openCats[qa.cat] && (
                        <div style={{ borderTop: '1px solid #d4e8e0' }}>
                          {qa.items.map(q => (
                            <button key={q} onClick={() => handleSendWithMessage(q)} className="w-full text-left text-sm cursor-pointer hover:bg-green-50 transition-colors" style={{ padding: isMobile ? '10px 12px' : '6px 12px', color: '#1a2e22', borderBottom: '1px solid #f1faf7' }}>{q}</button>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {messages.map((m, i) => (
              <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'} gap-2`}>
                {m.role === 'assistant' && <div className="flex-shrink-0 text-lg mt-1">🤖</div>}
                <div className={isPhone ? 'rounded-card max-w-[85%] min-w-0' : 'rounded-card max-w-[75%]'} style={{ padding: '10px 14px', background: m.role === 'user' ? '#74FB71' : '#fff', color: m.role === 'user' ? '#1a2e22' : '#0f1a14', boxShadow: '0 2px 8px rgba(15,26,20,.06)', ...(isMobile ? { overflowWrap: 'anywhere' } : null) }}>
                  {m.role === 'user' ? (
                    <p className="text-sm" style={{ lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>{m.content}</p>
                  ) : (
                    <div className="text-sm" style={{ lineHeight: 1.6 }} dangerouslySetInnerHTML={{ __html: sanitizeHtml(isMobile ? renderMarkdownMobile(m.content, renderMarkdown) : renderMarkdown(m.content)) }} />
                  )}
                  <div className="flex items-center gap-2 mt-1">
                    <span className="text-sm" style={{ color: m.role === 'user' ? '#1a6a18' : '#1a2e22' }}>{m.timestamp ? new Date(m.timestamp).toLocaleTimeString('cs-CZ') : ''}</span>
                    {m.isError && <button onClick={() => { const q = getLastUserMessage(); if (q) handleSendWithMessage(q) }} className="text-sm cursor-pointer hover:underline" style={{ color: '#2563eb', background: 'none', border: 'none', padding: 0, ...(isMobile ? { minHeight: 32, padding: '0 6px' } : null) }}>Zkusit znovu</button>}
                  </div>
                </div>
                {m.role === 'user' && <div className="flex-shrink-0 text-lg mt-1">👤</div>}
              </div>
            ))}

            {sending && (
              <div className="flex justify-start gap-2">
                <div className="flex-shrink-0 text-lg mt-1">🤖</div>
                <div className="rounded-card" style={{ padding: '10px 14px', background: '#fff', boxShadow: '0 2px 8px rgba(15,26,20,.06)' }}>
                  <div className="text-sm" style={{ color: '#1a2e22' }}>Procházím data…</div>
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {isMobile ? (
            <CopilotComposerMobile value={input} onChange={setInput} onSend={() => handleSendWithMessage(input.trim())} sending={sending} setFocused={kbd.setFocused} />
          ) : (
          <div className="p-3 flex gap-2" style={{ borderTop: '1px solid #d4e8e0' }}>
            <textarea value={input} onChange={e => setInput(e.target.value)} placeholder="Napište dotaz nebo příkaz…" className="flex-1 rounded-btn text-sm outline-none" style={{ padding: '10px 14px', background: '#f1faf7', border: '1px solid #d4e8e0', minHeight: 44, maxHeight: 120, resize: 'vertical' }} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSendWithMessage(input.trim()) } }} />
            <Button green onClick={() => handleSendWithMessage(input.trim())} disabled={sending || !input.trim()}>
              {sending ? '...' : 'Odeslat'}
            </Button>
          </div>
          )}
        </div>
      </div>
    </>
  )
}
