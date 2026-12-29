import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { AGENTS, loadAgentConfig, getEnabledTools, getAgentCorrections } from '../lib/aiAgents'
import { loadAutonomyRules, saveAutonomyRules, SCHEDULES, RISK_AUTO } from '../lib/aiAutonomy'
import Tabs, { useTabParam } from '../components/ui/Tabs'
import { dateText, plural } from '../lib/format'
import { staffErr } from '../lib/staffError'
import Button from '../components/ui/Button'
import AiConfirmDialog from '../components/ai/AiConfirmDialog'
import AiAutonomyPanel from '../components/ai/AiAutonomyPanel'
import AiAgentSettingsPanel from '../components/ai/AiAgentSettingsPanel'
import AiAgentFindingsPanel from '../components/ai/AiAgentFindingsPanel'
import AppAgentSettingsPanel from '../components/ai/AppAgentSettingsPanel'
import WebAgentSettingsPanel from '../components/ai/WebAgentSettingsPanel'
import CustomerMessagesAgentSettingsPanel from '../components/ai/CustomerMessagesAgentSettingsPanel'
import { useIsMobile, useMediaQuery } from '../hooks/useIsMobile'

export default function AiOrchestrator() {
  const [briefing, setBriefing] = useState(null)
  const [priorities, setPriorities] = useState(null)
  const [health, setHealth] = useState(null)
  const [loading, setLoading] = useState('')
  const [rules, setRules] = useState(() => loadAutonomyRules())
  const [pending, setPending] = useState(null)
  // Mobil/tablet (< 1024 px): hlavičky karet se zalamují
  const isMobile = useIsMobile()
  const isPhone = useMediaQuery('(max-width: 767px)')
  const ruleLabel = isPhone ? { display: 'flex', flexDirection: 'column', gap: 4, width: '100%' } : null

  const config = loadAgentConfig()
  const enabledAgents = AGENTS.filter(a => config[a.id]?.enabled)

  async function callTool(toolName, input = {}) {
    setLoading(toolName)
    try {
      const { data, error } = await supabase.functions.invoke('ai-copilot', {
        body: {
          message: `Zavolej nástroj ${toolName} a výsledky prezentuj strukturovaně v češtině. Pokud jsou problémy, navrhni řešení.`,
          enabled_tools: [...getEnabledTools(config), 'generate_daily_briefing', 'check_agent_health', 'get_priority_queue'],
          agent_corrections: getAgentCorrections(config),
        },
      })
      if (error) throw error
      return data
    } catch (e) { return { response: `Nepodařilo se načíst: ${staffErr(e)}` } }
    finally { setLoading('') }
  }

  async function runBriefing() {
    const data = await callTool('generate_daily_briefing')
    setBriefing(data)
  }

  async function runPriorities() {
    const data = await callTool('get_priority_queue')
    setPriorities(data)
  }

  async function runHealth() {
    const data = await callTool('check_agent_health')
    setHealth(data)
  }

  function updateRule(agentId, field, value) {
    const next = { ...rules, [agentId]: { ...rules[agentId], [field]: value } }
    setRules(next)
    saveAutonomyRules(next)
  }

  const tabs = [
    { id: 'findings', label: 'Nálezy agentů', icon: '🔎' },
    { id: 'agents', label: 'Nastavení', icon: '⚙️' },
    { id: 'briefing', label: 'Briefing', icon: '📋' },
    { id: 'priorities', label: 'Priority', icon: '🔥' },
    { id: 'health', label: 'Zdraví agentů', icon: '💚' },
    { id: 'autonomy', label: 'Autonomie', icon: '🤖' },
    { id: 'learning', label: 'Učení a autonomie', icon: '🎓' },
    { id: 'app-agent', label: 'SOS agent', icon: '🆘' },
    { id: 'web-agent', label: 'Web agent', icon: '🌐' },
    { id: 'customer-messages', label: 'Správce zpráv', icon: '✉️' },
  ]

  const [tab, setTab] = useTabParam(tabs.map(t => t.id), { page: 'AiOrchestrator' })

  return (
    <>
      {pending && <AiConfirmDialog actions={pending} onConfirm={() => setPending(null)} onReject={() => setPending(null)} onEdit={() => setPending(null)} />}
      <div className="mb-4">
        <h1 className="text-lg font-extrabold" style={{ color: '#0f1a14' }}>
          👔 AI Orchestrátor — Ředitel firmy
        </h1>
        <p className="text-sm" style={{ color: '#666' }}>
          {plural(enabledAgents.length, 'aktivní agent', 'aktivní agenti', 'aktivních agentů')} · řízení a dohled na jednom místě
        </p>
      </div>

      <Tabs tabs={tabs.map(t => ({ key: t.id, label: `${t.icon} ${t.label}` }))} active={tab} onChange={setTab} small />

      {/* Findings Tab */}
      {tab === 'findings' && (
        <div className="rounded-card bg-white p-4 shadow-card">
          <AiAgentFindingsPanel />
        </div>
      )}

      {/* Agent Settings Tab */}
      {tab === 'agents' && (
        <div className="rounded-card bg-white p-4 shadow-card">
          <AiAgentSettingsPanel />
        </div>
      )}

      {/* Briefing Tab */}
      {tab === 'briefing' && (
        <div className="rounded-card bg-white p-4 shadow-card">
          <div className={isMobile ? 'flex flex-wrap items-center justify-between gap-2 mb-3' : 'flex items-center justify-between mb-3'}>
            <span className="text-sm font-bold" style={{ color: '#0f1a14' }}>Denní briefing — {dateText(new Date())}</span>
            <Button green onClick={runBriefing} disabled={!!loading} style={{ fontSize: 12, padding: '6px 14px', minHeight: isMobile ? 40 : undefined }}>
              {loading === 'generate_daily_briefing' ? 'Připravuji…' : 'Vygenerovat briefing'}
            </Button>
          </div>
          {briefing ? (
            <div className="text-sm" style={{ lineHeight: 1.7, color: '#1a2e22', whiteSpace: 'pre-wrap', ...(isMobile ? { overflowWrap: 'anywhere' } : null) }}>
              {briefing.response || JSON.stringify(briefing, null, 2)}
            </div>
          ) : (
            <div className="text-sm" style={{ color: '#999', textAlign: 'center', padding: 40 }}>
              Klikněte na „Vygenerovat briefing“ — připraví denní přehled celé firmy
            </div>
          )}
        </div>
      )}

      {/* Priorities Tab */}
      {tab === 'priorities' && (
        <div className="rounded-card bg-white p-4 shadow-card">
          <div className={isMobile ? 'flex flex-wrap items-center justify-between gap-2 mb-3' : 'flex items-center justify-between mb-3'}>
            <span className="text-sm font-bold" style={{ color: '#0f1a14' }}>Fronta priorit</span>
            <Button green onClick={runPriorities} disabled={!!loading} style={{ fontSize: 12, padding: '6px 14px', minHeight: isMobile ? 40 : undefined }}>
              {loading ? 'Načítám…' : 'Načíst priority'}
            </Button>
          </div>
          {priorities ? (
            <div className="text-sm" style={{ lineHeight: 1.7, color: '#1a2e22', whiteSpace: 'pre-wrap', ...(isMobile ? { overflowWrap: 'anywhere' } : null) }}>
              {priorities.response || JSON.stringify(priorities, null, 2)}
            </div>
          ) : (
            <div className="text-sm" style={{ color: '#999', textAlign: 'center', padding: 40 }}>
              Klikněte pro zobrazení prioritních úkolů vyžadujících pozornost
            </div>
          )}
        </div>
      )}

      {/* Health Tab */}
      {tab === 'health' && (
        <div className="rounded-card bg-white p-4 shadow-card">
          <div className={isMobile ? 'flex flex-wrap items-center justify-between gap-2 mb-3' : 'flex items-center justify-between mb-3'}>
            <span className="text-sm font-bold" style={{ color: '#0f1a14' }}>Zdraví AI agentů</span>
            <Button green onClick={runHealth} disabled={!!loading} style={{ fontSize: 12, padding: '6px 14px', minHeight: isMobile ? 40 : undefined }}>
              {loading ? 'Kontroluji…' : 'Zkontrolovat'}
            </Button>
          </div>
          <div className="grid grid-cols-3 gap-3">
            {enabledAgents.map(a => (
              <div key={a.id} style={{ padding: 10, borderRadius: 10, border: '1px solid #d4e8e0', background: '#f8fcfa' }}>
                <div className="flex items-center gap-2 mb-1">
                  <span>{a.icon}</span>
                  <span className="text-sm font-bold" style={{ color: '#0f1a14' }}>{a.name}</span>
                </div>
                <div className="text-sm" style={{ color: '#666' }}>
                  Plán: {SCHEDULES[rules[a.id]?.schedule || 'manual']?.label || 'Manuální'}
                </div>
                <div className="text-sm" style={{ color: config[a.id]?.enabled ? '#22c55e' : '#ef4444' }}>
                  {config[a.id]?.enabled ? 'Aktivní' : 'Vypnutý'}
                </div>
              </div>
            ))}
          </div>
          {health && (
            <div className="mt-3 text-sm" style={{ lineHeight: 1.7, color: '#1a2e22', whiteSpace: 'pre-wrap', ...(isMobile ? { overflowWrap: 'anywhere' } : null) }}>
              {health.response || JSON.stringify(health, null, 2)}
            </div>
          )}
        </div>
      )}

      {/* Autonomy Tab */}
      {tab === 'autonomy' && (
        <div className="rounded-card bg-white p-4 shadow-card">
          <div className="text-sm font-bold mb-3" style={{ color: '#0f1a14' }}>Pravidla autonomie pro každého agenta</div>
          <div className="space-y-2">
            {AGENTS.filter(a => config[a.id]?.enabled).map(a => {
              const r = rules[a.id] || {}
              return (
                <div key={a.id} style={{ padding: '10px 12px', borderRadius: 10, border: '1px solid #d4e8e0' }}>
                  <div className="flex items-center gap-2 mb-2">
                    <span>{a.icon}</span>
                    <span className="text-sm font-bold" style={{ color: '#0f1a14', flex: 1 }}>{a.name}</span>
                  </div>
                  <div className="flex gap-3 flex-wrap">
                    <label className="text-sm" style={{ color: '#666', ...ruleLabel }}>
                      Plán:
                      <select value={r.schedule || 'manual'} onChange={e => updateRule(a.id, 'schedule', e.target.value)}
                        style={{ marginLeft: 4, fontSize: 12, padding: isMobile ? '6px 8px' : '2px 6px', borderRadius: 4, border: '1px solid #d4e8e0', maxWidth: isMobile ? '100%' : undefined, ...(isPhone ? { marginLeft: 0, width: '100%' } : null) }}>
                        {Object.entries(SCHEDULES).map(([k, v]) => <option key={k} value={k}>{v.icon} {v.label}</option>)}
                      </select>
                    </label>
                    <label className="text-sm" style={{ color: '#666', ...ruleLabel }}>
                      Potvrdit samo:
                      <select value={r.autoConfirmRisk || 'none'} onChange={e => updateRule(a.id, 'autoConfirmRisk', e.target.value)}
                        style={{ marginLeft: 4, fontSize: 12, padding: isMobile ? '6px 8px' : '2px 6px', borderRadius: 4, border: '1px solid #d4e8e0', maxWidth: isMobile ? '100%' : undefined, ...(isPhone ? { marginLeft: 0, width: '100%' } : null) }}>
                        {Object.entries(RISK_AUTO).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                      </select>
                    </label>
                  </div>
                  {r.autoTasks && (
                    <div className="mt-1 text-sm" style={{ color: '#999', fontSize: 11 }}>
                      Automatické úkoly: {r.autoTasks.join(', ')}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Learning & Autonomy Tab */}
      {tab === 'learning' && <AiAutonomyPanel />}

      {/* App Agent Settings Tab */}
      {tab === 'app-agent' && (
        <div className="rounded-card bg-white p-4 shadow-card">
          <AppAgentSettingsPanel />
        </div>
      )}

      {/* Web Agent Settings Tab */}
      {tab === 'web-agent' && (
        <div className="rounded-card bg-white p-4 shadow-card">
          <WebAgentSettingsPanel />
        </div>
      )}

      {/* Customer Messages Agent Settings Tab */}
      {tab === 'customer-messages' && (
        <div className="rounded-card bg-white p-4 shadow-card">
          <CustomerMessagesAgentSettingsPanel />
        </div>
      )}
    </>
  )
}
