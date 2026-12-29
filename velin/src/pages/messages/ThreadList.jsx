import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import { debugAction, debugLog, debugError } from '../../lib/debugLog'
import { dateText } from '../../lib/format'

import SearchInput from '../../components/ui/SearchInput'
import Button from '../../components/ui/Button'
import { Loading, Empty, LoadError } from '../../components/ui/States'
import { likeTerm } from './messageHelpers'
import ChatMobileThreadItem from './ChatMobileThreadItem'

export default function ThreadList({ selectedId, onSelect, onNewThread, mobile = false }) {
  const [threads, setThreads] = useState([])
  const [unreadCounts, setUnreadCounts] = useState({})
  const [loading, setLoading] = useState(true)
  const [loadErr, setLoadErr] = useState(null)
  const defaultFilters = { search: '', sortBy: 'last_message_at' }
  const [filters, setFilters] = useState(() => {
    try {
      const saved = localStorage.getItem('velin_threads_filters')
      if (saved) return { ...defaultFilters, ...JSON.parse(saved) }
    } catch {}
    return defaultFilters
  })
  useEffect(() => { try { localStorage.setItem('velin_threads_filters', JSON.stringify(filters)) } catch { /* plné/blokované úložiště nesmí shodit stránku */ } }, [filters])

  const search = filters.search
  const sortBy = filters.sortBy

  useEffect(() => { load() }, [search, sortBy])

  // Client-side sort for fields from joined tables
  function sortThreads(data) {
    if (!data) return []
    const sorted = [...data]
    switch (sortBy) {
      case 'customer':
        return sorted.sort((a, b) => {
          const nameA = (a.profiles?.full_name || '').toLowerCase()
          const nameB = (b.profiles?.full_name || '').toLowerCase()
          return nameA.localeCompare(nameB, 'cs')
        })
      case 'subject':
        return sorted.sort((a, b) => {
          const subA = (a.subject || '').toLowerCase()
          const subB = (b.subject || '').toLowerCase()
          if (!subA && !subB) return new Date(b.last_message_at) - new Date(a.last_message_at)
          if (!subA) return 1
          if (!subB) return -1
          const cmp = subA.localeCompare(subB, 'cs')
          if (cmp !== 0) return cmp
          return new Date(b.last_message_at) - new Date(a.last_message_at)
        })
      case 'created_at':
        return sorted.sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      default: // last_message_at
        return sorted.sort((a, b) => new Date(b.last_message_at || b.created_at) - new Date(a.last_message_at || a.created_at))
    }
  }

  async function load() {
    setLoading(true)
    try {
      debugLog('ThreadList', 'load', { search, sortBy })
      const term = likeTerm(search)
      let query = supabase
        .from('message_threads')
        .select(term ? '*, profiles!inner(full_name, email)' : '*, profiles(full_name, email)')
        .order('last_message_at', { ascending: false })
      if (term) query = query.or(`full_name.ilike.%${term}%,email.ilike.%${term}%`, { referencedTable: 'profiles' })
      const { data, error } = await debugAction('message_threads.list', 'ThreadList', () => query)
      if (error) throw error
      setThreads(sortThreads(data || [])); setLoadErr(null)
      setLoading(false)

      // Load unread counts per thread
      if (data && data.length > 0) {
        const ids = data.map(t => t.id)
        const { data: msgs } = await debugAction('messages.unreadCounts', 'ThreadList', () =>
          supabase
            .from('messages')
            .select('thread_id')
            .in('thread_id', ids)
            .is('read_at', null)
            .eq('direction', 'customer')
        )
        const counts = {}
        ;(msgs || []).forEach(m => { counts[m.thread_id] = (counts[m.thread_id] || 0) + 1 })
        setUnreadCounts(counts)
      }
    } catch (e) {
      debugError('ThreadList', 'load', e)
      setLoadErr(e)
      setLoading(false)
    }
  }

  // Realtime subscription for new/updated threads
  useEffect(() => {
    const channel = supabase
      .channel('thread-list-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'message_threads' }, () => {
        load()
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, () => {
        load()
      })
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [search])

  return (
    <div className="flex flex-col h-full">
      <div className="p-3" style={{ borderBottom: '1px solid #d4e8e0' }}>
        <div className="flex items-center gap-2 mb-2">
          <span className="text-sm font-extrabold uppercase tracking-wide flex-1" style={{ color: '#1a2e22' }}>
            Konverzace
          </span>
          {mobile
            ? <Button green small onClick={onNewThread} style={{ minHeight: 40, padding: '8px 16px' }}>+ Nová</Button>
            : <Button green small onClick={onNewThread}>+ Nová</Button>}
        </div>
        <SearchInput value={search} onChange={v => setFilters(f => ({ ...f, search: v }))} placeholder="Hledat…" fullWidth={mobile} />
        <select value={sortBy} onChange={e => setFilters(f => ({ ...f, sortBy: e.target.value }))}
          className="w-full rounded-btn text-sm font-extrabold uppercase tracking-wide cursor-pointer outline-none mt-2"
          style={{ padding: mobile ? '9px 10px' : '6px 10px', background: '#f1faf7', border: '1px solid #d4e8e0', color: '#1a2e22' }}>
          <option value="last_message_at">Dle poslední zprávy</option>
          <option value="customer">Dle zákazníka (A-Z)</option>
          <option value="subject">Dle předmětu (A-Z)</option>
          <option value="created_at">Dle data vytvoření</option>
        </select>
      </div>
      <div className="flex-1 overflow-auto">
        {loadErr && <div className="p-3"><LoadError error={loadErr} onRetry={load} what="konverzace" /></div>}
        {loading && threads.length === 0 ? <Loading compact /> : threads.length === 0 ? (
          !loadErr && <Empty>{search ? 'Žádná konverzace neodpovídá hledání' : 'Žádné konverzace'}</Empty>
        ) : (
          threads.map((t, idx) => {
            // Group headers for customer/subject sort
            let groupHeader = null
            if (sortBy === 'customer') {
              const name = t.profiles?.full_name || 'Neznámý zákazník'
              const prev = idx > 0 ? (threads[idx - 1].profiles?.full_name || 'Neznámý zákazník') : null
              if (idx === 0 || name !== prev) {
                groupHeader = name
              }
            } else if (sortBy === 'subject') {
              const subj = t.subject || 'Bez předmětu'
              const prev = idx > 0 ? (threads[idx - 1].subject || 'Bez předmětu') : null
              if (idx === 0 || subj !== prev) {
                groupHeader = subj
              }
            }
            return (
              <div key={t.id}>
                {groupHeader && (
                  <div className={`${mobile ? 'text-[11px] truncate' : 'text-[10px]'} font-extrabold uppercase tracking-wider px-4 py-2`}
                    style={{ background: '#f1faf7', color: '#1a2e22', borderBottom: '1px solid #d4e8e0' }}>
                    {groupHeader}
                  </div>
                )}
                {mobile ? (
                  <ChatMobileThreadItem
                    thread={t}
                    selected={t.id === selectedId}
                    unreadCount={unreadCounts[t.id] || 0}
                    onClick={() => onSelect(t)}
                  />
                ) : (
                <ThreadItem
                  thread={t}
                  selected={t.id === selectedId}
                  unreadCount={unreadCounts[t.id] || 0}
                  onClick={() => onSelect(t)}
                />
                )}
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}

function ThreadItem({ thread, selected, unreadCount, onClick }) {
  const hasUnread = unreadCount > 0
  const isClosed = thread.status === 'closed'
  return (
    <div
      onClick={onClick}
      className="cursor-pointer transition-colors"
      style={{
        padding: '12px 16px',
        background: selected ? '#f1faf7' : 'transparent',
        borderBottom: '1px solid #d4e8e0',
        borderLeft: selected ? '3px solid #74FB71' : '3px solid transparent',
        opacity: isClosed ? 0.6 : 1,
      }}
    >
      <div className="flex items-center gap-2">
        {hasUnread && <span className="inline-block w-2 h-2 rounded-full" style={{ background: '#74FB71' }} />}
        <span className="text-sm" style={{ fontWeight: hasUnread ? 700 : 500, color: '#0f1a14' }}>
          {thread.profiles?.full_name || 'Zákazník'}
        </span>
        {hasUnread && (
          <span className="flex items-center justify-center"
            style={{
              minWidth: 18, height: 18, borderRadius: 9,
              background: '#74FB71', color: '#1a2e22',
              fontSize: 9, fontWeight: 800, padding: '0 5px',
            }}>
            {unreadCount}
          </span>
        )}
        <span className="ml-auto text-sm" style={{ color: '#1a2e22' }}>
          {thread.last_message_at ? dateText(thread.last_message_at) : ''}
        </span>
      </div>
      <div className="text-sm mt-1 truncate" style={{ color: '#1a2e22' }}>
        {thread.profiles?.email || ''}
      </div>
      <div className="flex items-center gap-1.5 mt-1">
        {thread.subject && (
          <span className="text-sm truncate" style={{ color: '#1a2e22', fontWeight: hasUnread ? 600 : 400 }}>
            {thread.subject}
          </span>
        )}
        {isClosed && (
          <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded"
            style={{ background: '#f3f4f6', color: '#1a2e22' }}>
            uzavřeno
          </span>
        )}
      </div>
    </div>
  )
}
