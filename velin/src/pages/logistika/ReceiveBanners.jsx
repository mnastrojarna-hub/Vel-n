import { czk, dateText } from '../../lib/format'

const TONES = {
  red: { background: '#fff5f5', color: '#b91c1c', border: '1px solid #fca5a5' },
  orange: { background: '#fff7ed', color: '#b45309', border: '1px solid #fdba74' },
  blue: { background: '#eef6ff', color: '#1d4ed8', border: '1px solid #bfdbfe' },
  green: { background: '#e3f6e8', color: '#15803d', border: '1px solid #bbf7d0' },
}
const Banner = ({ tone, children }) => (
  <div className="mb-2 rounded-[14px] text-sm font-bold" style={{ padding: '8px 12px', ...TONES[tone] }}>{children}</div>
)

/** Faktury naskladněné bez dodacího listu. */
export function PendingDeliveryNotes({ rows }) {
  if (!rows.length) return null
  return (
    <div className="mb-3 rounded-[14px]" style={{ padding: '10px 12px', ...TONES.orange }}>
      <div className="text-sm font-extrabold mb-1">⚠ Chybí dodací list ({rows.length})</div>
      <div className="text-xs font-semibold mb-2" style={{ color: '#92400e' }}>Faktury naskladněné bez dodacího listu. Až dorazí, naskladněte ho z fotky — spáruje se a zboží se znovu nepřičte.</div>
      <div className="flex flex-col gap-1">
        {rows.slice(0, 6).map(r => (
          <div key={r.id} className="text-xs flex items-center gap-2 flex-wrap max-sm:pb-1.5 max-sm:border-b max-sm:border-[#fed7aa]" style={{ color: '#7c2d12' }}>
            <span className="font-bold">{r.supplier_name || 'dodavatel neuveden'}</span>
            {r.doc_number ? <span className="font-mono">· {r.doc_number}</span> : null}
            {r.variable_symbol ? <span>· VS {r.variable_symbol}</span> : null}
            <span>· {czk(r.amount_czk || 0)}</span>
            {r.created_at && <span style={{ opacity: 0.8 }}>· {dateText(r.created_at)}</span>}
          </div>
        ))}
        {rows.length > 6 && <div className="text-xs" style={{ color: '#92400e' }}>…a další {rows.length - 6}</div>}
      </div>
    </div>
  )
}

/** Co se s přečteným dokladem po uložení stane (záloha, duplicita, majetek, souhrn, údaje dokladu). */
export function OcrBanners({ info }) {
  if (!info) return null
  const isDl = info.type === 'delivery_note'
  const dup = info.dup?.status !== 'new' ? info.dup : null
  const asset = info.assetDup?.status !== 'new' ? info.assetDup : null
  const facts = [['Č. dokladu', info.number], ['Částka', info.amount != null ? czk(info.amount) : null], ['Splatnost', info.due], ['Vystaveno', info.issue],
    ['VS', info.vs], ['IČO', info.ico], ['Č. účtu', info.bank], ['Platba', info.pay]].filter(([, v]) => v)
  return (
    <>
      {info.isProforma && <Banner tone="red">⚠ Zálohová faktura — zboží zatím nedorazilo, <b>nenaskladňuje se</b>. Po uložení se zapíše jen do finančních událostí.</Banner>}
      {dup && (dup.status === 'duplicate_full'
        ? <Banner tone="red">⛔ Tento doklad už je zaevidovaný{dup.match?.created_at ? ` (${dateText(dup.match.created_at)})` : ''}: {isDl ? 'zboží je naskladněné' : 'je ve skladu i ve financích'}. Uložením vznikne duplicita (před uložením se ještě zeptáme).</Banner>
        : <Banner tone="orange">{dup.status === 'need_stock'
          ? '↪ Tato faktura už je ve financích — uložení doplní jen naskladnění (do financí se znovu nezapíše).'
          : '↪ Toto zboží už je naskladněné — uložení doplní jen finance (sklad se znovu nenavýší).'}</Banner>)}
      {asset && (asset.status === 'duplicate_full'
        ? <Banner tone="red">⛔ Tento majetek už je kompletně evidovaný{asset.label ? `: ${asset.label}` : ''} (cena i doklad). Uložením vznikne duplicita.</Banner>
        : <Banner tone="blue">ℹ {asset.kind === 'motorcycle' ? 'Tato motorka už je ve flotile' : 'Tento majetek už existuje'}{asset.label ? `: ${asset.label}` : ''}. Po schválení události se k němu jen <b>doplní chybějící doklad</b> (cena, faktura, odpisy) — nevznikne podruhé.</Banner>)}
      {!info.isProforma && (
        <Banner tone="green">
          ✓ {isDl ? 'Dodací list' : 'Faktura'}: {info.supplier || 'dodavatel neuveden'}{info.number ? ` · ${info.number}` : ''} · položek: {info.count}
          {info.lang && info.lang !== 'cs' ? ` · přeloženo z „${info.lang}“` : ''}
          {info.currency && info.currency !== 'CZK' ? (info.fxFailed ? ` · ⚠ kurz ČNB se nenačetl — ceny jsou v ${info.currency}` : ` · ceny převedeny z ${info.currency} na Kč (ČNB ${info.fxDate || ''})`) : ''}
          <div className="text-xs font-semibold mt-1" style={{ color: '#1a2e22' }}>
            Zatím se nic nezapsalo. Po kliknutí na <b>Uložit</b> se doklad zapíše do Finance → Účetnictví → Finanční události a zboží se naskladní.{info.needsReview ? ' Doklad se četl špatně — zkontrolujte údaje.' : ''}
          </div>
        </Banner>
      )}
      {facts.length > 0 && (
        <div className="mb-2 text-xs flex flex-wrap gap-x-4 gap-y-1 rounded-[14px]" style={{ color: '#1a2e22', padding: '6px 10px', background: '#f1faf7', border: '1px solid #e2eee8' }}>
          {facts.map(([k, v]) => <span key={k}><b>{k}:</b> {v}</span>)}
        </div>
      )}
    </>
  )
}
