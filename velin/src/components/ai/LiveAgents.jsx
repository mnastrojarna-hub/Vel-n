// AI Copilot → Agenti → „Agenti pro zákazníky“: nastavení tří živých agentů, kteří odpovídají zákazníkům
// (dřív AI Ředitel; panely i místo uložení v app_settings jsou stejné).
import AppAgentSettingsPanel from './AppAgentSettingsPanel'
import WebAgentSettingsPanel from './WebAgentSettingsPanel'
import CustomerMessagesAgentSettingsPanel from './CustomerMessagesAgentSettingsPanel'

export const LIVE_AGENTS = [
  { id: 'sos', icon: '🆘', label: 'SOS agent', desc: 'Radí zákazníkovi v aplikaci na cestě', Panel: AppAgentSettingsPanel },
  { id: 'web', icon: '🌐', label: 'Web agent', desc: 'Odpovídá v chatu na webu', Panel: WebAgentSettingsPanel },
  { id: 'zpravy', icon: '✉️', label: 'Správce zpráv', desc: 'Navrhuje odpovědi ve Zprávách', Panel: CustomerMessagesAgentSettingsPanel },
]

export function LiveAgentsList({ active, onOpen }) {
  return (
    <div style={{ padding: '12px 12px 0' }}>
      <div className="text-sm font-extrabold mb-2" style={{ color: '#0f1a14' }}>Agenti pro zákazníky</div>
      {LIVE_AGENTS.map(a => (
        <button key={a.id} type="button" onClick={() => onOpen(a.id)} className="w-full flex items-center gap-2 text-left cursor-pointer mb-1.5"
          style={{ padding: '8px 10px', borderRadius: 10, minHeight: 44, background: active === a.id ? '#f1faf7' : '#fff', border: `1px solid ${active === a.id ? '#74FB71' : '#d4e8e0'}` }}>
          <span style={{ fontSize: 16 }}>{a.icon}</span>
          <span className="min-w-0">
            <span className="block font-bold" style={{ fontSize: 12, color: '#0f1a14' }}>{a.label}</span>
            <span className="block" style={{ fontSize: 11, color: '#666' }}>{a.desc}</span>
          </span>
        </button>
      ))}
    </div>
  )
}

export function LiveAgentSettings({ agentId, onClose }) {
  const agent = LIVE_AGENTS.find(a => a.id === agentId)
  if (!agent) return null
  const { Panel } = agent
  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0">
      <div className="p-3 flex items-center gap-3" style={{ borderBottom: '1px solid #d4e8e0' }}>
        <button type="button" onClick={onClose} className="shrink-0 rounded-btn text-sm font-bold cursor-pointer"
          style={{ padding: '0 12px', minHeight: 40, background: '#f1faf7', border: '1px solid #d4e8e0', color: '#0f1a14' }}>← Zpět</button>
        <span className="text-sm font-extrabold min-w-0" style={{ color: '#0f1a14' }}>{agent.icon} {agent.label} — nastavení</span>
      </div>
      <div className="flex-1 overflow-auto p-4"><Panel /></div>
    </div>
  )
}
