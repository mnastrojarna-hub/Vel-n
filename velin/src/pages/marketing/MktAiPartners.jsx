import { useState } from 'react'
import Button from '../../components/ui/Button'
import { LoadError, Empty } from '../../components/ui/States'
import { CreateApiKeyModal, RevokeApiKeyConfirm } from '../analyza/ApiKeyModals'
import { dateText } from '../../lib/format'
import { Muted, num } from './mktUi'
import { Fold, plural } from './mktFold'
import { SortTable } from './mktStats'
import { SCOPES, pairs } from './mktAi'

// Partneři s přístupem k našemu rozhraní (tabulka api_keys). Celý klíč se ukáže jen jednou při vytvoření.
const live = (p) => p.is_active && !p.revoked_at
const scopes = (p) => (p.scopes || []).map(s => SCOPES[s] || s).join(', ')

export default function MktAiPartners({ part, topPartners, onChanged, onCreated }) {
  const [create, setCreate] = useState(false)
  const [revoke, setRevoke] = useState(null)
  const rows = part.data || []
  // databáze počty vrací podle jména partnera (jen 10 nejaktivnějších)
  const by = new Map(pairs(topPartners, 'partner_name')), count = (p) => by.get(p.partner_name) || 0
  const columns = [
    { key: 'partner_name', label: 'Partner', str: true, full: true, bold: true, cell: p => p.partner_name },
    { key: 'partner_email', label: 'E-mail', str: true, cell: p => p.partner_email || '—' },
    { key: 'key_prefix', label: 'Začátek klíče', str: true, cell: p => <code style={{ background: '#f1faf7', padding: '2px 6px', borderRadius: 4 }}>{p.key_prefix}…</code> },
    { key: 'scopes', label: 'Smí', str: true, value: scopes, cell: scopes },
    { key: 'rate_limit_rpm', label: 'Dotazů za minutu nejvýš', right: true, cell: p => num(p.rate_limit_rpm) },
    { key: 'requests', label: 'Dotazů v období', right: true, bold: true, value: count, cell: p => num(count(p)) },
    { key: 'last_used_at', label: 'Naposledy', value: p => (p.last_used_at ? new Date(p.last_used_at).getTime() : null), cell: p => (p.last_used_at ? dateText(p.last_used_at) : '—') },
    { key: 'status', label: 'Stav', value: p => (live(p) ? 1 : 0), cell: p => <b style={{ color: live(p) ? '#166534' : '#991b1b' }}>{live(p) ? 'Platí' : 'Zrušený'}</b> },
    { key: 'act', label: '', right: true, noSort: true, cell: p => (live(p) ? <button type="button" onClick={() => setRevoke(p)} className="underline cursor-pointer text-sm font-bold max-lg:min-h-[40px]" style={{ background: 'none', border: 'none', padding: 0, color: '#b91c1c' }}>Zrušit klíč</button> : '') },
  ]
  if (part.missing) return null
  return (
    <>
      <Fold id="ai.partners" title="Partneři s přístupem k našim datům" summary={part.error ? 'Nepodařilo se načíst' : rows.length ? `${plural(rows.length, ['partner', 'partneři', 'partnerů'])}, platných ${rows.filter(live).length}` : 'zatím žádný'} right={<Button small onClick={() => setCreate(true)}>Nový klíč</Button>}>
        <LoadError error={part.error} onRetry={onChanged} what="partnery" />
        <div className="mb-3"><Muted>Každý partner má vlastní klíč a vlastní strop dotazů. Celý klíč se ukáže jen jednou, hned po vytvoření.</Muted></div>
        {rows.length ? <SortTable columns={columns} rows={rows} rowKey={p => p.id} stack="tablet" /> : !part.error && <Empty compact>Zatím žádný partner. Klíč vytvoříte tlačítkem „Nový klíč“.</Empty>}
      </Fold>
      {create && <CreateApiKeyModal onClose={() => setCreate(false)} onCreated={onCreated} />}
      {revoke && <RevokeApiKeyConfirm apiKey={revoke} onClose={() => setRevoke(null)} onRevoked={onChanged} />}
    </>
  )
}
