import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import { Empty, Loading, LoadError } from '../ui/States'
import { dateTimeText } from '../../lib/format'
import { AGENTS } from '../../lib/aiAgents'
import { useIsMobile } from '../../hooks/useIsMobile'

export default function AiActivityLog({ limit = 20 }) {
  const [actions, setActions] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const isMobile = useIsMobile() // mobil/tablet: větší „Obnovit“, seznam bez vnořeného scrollu (posouvá se celý panel)

  useEffect(() => { load() }, [])

  async function load() {
    setLoading(true)
    try {
      const { data, error: e } = await supabase
        .from('ai_actions')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(limit)
      if (e) throw e
      setError(null); setActions(data || [])
    } catch (e) { setError(e); setActions([]) }
    finally { setLoading(false) }
  }

  function getAgentForTool(tool) {
    for (const a of AGENTS) {
      if (a.tools.includes(tool) || a.readTools.includes(tool)) return a
    }
    return null
  }

  if (loading) return <Loading compact />
  if (error) return <LoadError error={error} onRetry={load} what="historii akcí" />

  if (actions.length === 0) return (
    <Empty compact>Copilot zatím nic neprovedl.</Empty>
  )

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <span className="text-sm font-bold" style={{ color: '#0f1a14' }}>Co Copilot provedl ({actions.length})</span>
        <button onClick={load} style={{ fontSize: 11, color: '#2563eb', background: 'none', border: 'none', cursor: 'pointer', ...(isMobile ? { fontSize: 13, minHeight: 36, padding: '0 4px 0 12px' } : null) }}>Obnovit</button>
      </div>
      <div style={{ maxHeight: isMobile ? 'none' : 400, overflow: 'auto' }}>
        {actions.map((a, i) => {
          const agent = getAgentForTool(a.tool)
          const isOk = a.success !== false
          return (
            <div key={a.id || i} style={{
              padding: '8px 10px', marginBottom: 4, borderRadius: 8,
              border: '1px solid ' + (isOk ? '#d4e8e0' : '#fecaca'),
              background: isOk ? '#f8fcfa' : '#fef2f2',
            }}>
              <div className="flex items-center gap-2">
                <span style={{ fontSize: 13 }}>{agent?.icon || '⚙️'}</span>
                <span className="text-sm font-bold" style={{ color: '#0f1a14', flex: 1 }}>
                  {a.tool}
                </span>
                <span style={{
                  fontSize: 10, padding: '1px 6px', borderRadius: 8,
                  background: isOk ? '#dcfce7' : '#fee2e2',
                  color: isOk ? '#166534' : '#dc2626',
                  fontWeight: 600,
                }}>
                  {isOk ? 'PROVEDENO' : 'CHYBA'}
                </span>
              </div>
              {a.result?.summary && (
                <div className="text-sm mt-1" style={{ color: '#666', fontSize: 11 }}>
                  {a.result.summary}
                </div>
              )}
              <div className="text-sm" style={{ color: '#999', fontSize: isMobile ? 11 : 10, marginTop: 2 }}>
                {a.created_at ? dateTimeText(a.created_at) : ''}
                {agent ? ` — ${agent.name}` : ''}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
