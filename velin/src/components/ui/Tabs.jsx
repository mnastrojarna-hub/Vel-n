import { useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'
import { debugLog } from '../../lib/debugLog'

/**
 * Záložka uložená v adrese (?tab=…) — obnovení stránky ani odkaz ji neztratí.
 * `keys` = platné klíče, první je výchozí (v adrese se nepíše); `aliases` = dřívější klíče → nové.
 */
export function useTabParam(keys, { param = 'tab', aliases = {}, page = '' } = {}) {
  const [params, setParams] = useSearchParams()
  const raw = params.get(param)
  const wanted = aliases[raw] || raw
  const tab = keys.includes(wanted) ? wanted : keys[0]
  const setTab = useCallback((k) => {
    if (page) debugLog('tab.switch', page, { tab: k })
    setParams(prev => {
      const p = new URLSearchParams(prev)
      if (k === keys[0]) p.delete(param); else p.set(param, k)
      return p
    }, { replace: true })
  }, [setParams, param, page, keys[0]])   // eslint-disable-line react-hooks/exhaustive-deps
  return [tab, setTab]
}

/** Řada záložek ve vzhledu Rezervací. `tabs` = [{ key, label, badge? }]; `small` = druhá úroveň. */
export default function Tabs({ tabs, active, onChange, small = false, className = '' }) {
  return (
    <div role="tablist" className={`flex gap-2 flex-wrap ${small ? 'mb-4' : 'mb-5'} ${className}`}>
      {tabs.filter(Boolean).map(t => {
        const on = t.key === active
        return (
          <button key={t.key} type="button" role="tab" aria-selected={on} onClick={() => onChange(t.key)}
            className={`rounded-btn font-extrabold cursor-pointer inline-flex items-center gap-1.5 max-lg:min-h-[40px] ${small ? 'text-xs px-3 py-1.5' : 'text-sm uppercase tracking-wide px-[18px] py-2'}`}
            style={{ background: on ? (small ? '#1a2e22' : '#74FB71') : '#f1faf7', color: on && small ? '#74FB71' : '#1a2e22', border: 'none', boxShadow: on && !small ? '0 4px 16px rgba(116,251,113,.35)' : 'none' }}>
            {t.label}
            {t.badge ? <span className="rounded-full" style={{ background: '#dc2626', color: '#fff', fontSize: 10, padding: '1px 7px' }}>{t.badge}</span> : null}
          </button>
        )
      })}
    </div>
  )
}
