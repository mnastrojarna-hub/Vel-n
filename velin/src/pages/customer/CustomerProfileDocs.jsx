// Karta „Doklady a oprávnění“ v Profilu zákazníka. Čísla a platnosti dokladů jsou
// editovatelné (ukládá je „Uložit změny“ v CustomerDetail — jen změněná pole); každý
// doklad jde celý odebrat (fotky + údaje v profilu, CustomerDocRemoveModal).
// Platnost OP / pasu (id_verified_until / passport_verified_until) je jen záznam
// do smlouvy — brána kódů ke kóji ji neposuzuje.
// Štítek dokladu = VÝSLEDEK, podle kterého se vydávají kódy (docsResult.js); čtečka je jen poznámka.
import { useState } from 'react'
import Card from '../../components/ui/Card'
import Badge from '../../components/ui/Badge'
import { LoadError } from '../../components/ui/States'
import { kindOfDoc } from '../../lib/customerDocs'
import { C, fmtDate, SectionTitle, Field } from './profileUi'
import { missingText } from './docsResult'
import CustomerDocRemoveModal from './CustomerDocRemoveModal'

// part = { ok, text, note } z docsParts; null = ještě se zjišťuje / nepovedlo se
function ResultBadge({ part }) {
  const [bg, color, text] = !part ? ['#f3f4f6', '#6b7280', '…'] : part.ok ? ['#dcfce7', C.gdk, `✓ ${part.text}`] : ['#fef3c7', '#b45309', `✗ ${part.text}`]
  return <span className="inline-block rounded-full text-[11px] font-bold text-right" style={{ padding: '2px 9px', background: bg, color }}>{text}</span>
}
const readerNote = (at) => (at ? `Ověřeno čtečkou ${fmtDate(at)}` : 'Čtečkou neověřeno')

// footer: počet fotek v archivu + „Odebrat doklad“ (jen když je co odebrat)
function DocBox({ title, badge, note, children, photos, canRemove, onRemove }) {
  return (
    <div className="rounded-xl p-3.5 flex flex-col" style={{ background: C.g100, border: `1px solid ${C.g200}` }}>
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <span className="text-xs font-extrabold uppercase tracking-wide" style={{ color: C.dark }}>{title}</span>
        {badge}
      </div>
      <div className="space-y-2.5 flex-1">{children}</div>
      <div className="text-[11px] mt-2.5" style={{ color: C.muted }}>{note}</div>
      <div className="flex items-center justify-between gap-2 mt-1.5 pt-2.5" style={{ borderTop: `1px solid ${C.g200}` }}>
        <span className="text-[11px] font-bold" style={{ color: C.muted }}>
          {photos == null ? '' : photos ? `Fotky v archivu: ${photos}` : 'Bez fotek v archivu'}
        </span>
        {canRemove && (
          <button type="button" onClick={onRemove}
            className="text-xs font-extrabold uppercase tracking-wide cursor-pointer max-lg:min-h-[40px] max-lg:px-2"
            style={{ background: 'none', border: 'none', color: C.red }}>
            Odebrat doklad
          </button>
        )}
      </div>
    </div>
  )
}

/** `check` = výsledek useCustomerDocs (fotky + verdikt). */
export default function CustomerProfileDocs({ customer, set, onPatched, check }) {
  const { docs, parts, vs, error, reload } = check
  const [removing, setRemoving] = useState(null) // 'id' | 'passport' | 'dl'
  const groups = customer.license_group || []

  const byKind = { id: [], passport: [], dl: [] }
  for (const d of docs || []) { const k = kindOfDoc(d); if (k) byKind[k].push(d) }
  const photos = (k) => (docs ? byKind[k].length : null)
  const any = (...v) => v.some(x => x != null && String(x).trim() !== '')
  const can = {
    id: byKind.id.length > 0 || any(customer.id_verified_at, customer.id_verified_until),
    passport: byKind.passport.length > 0 || any(customer.passport_verified_at, customer.passport_verified_until),
    dl: byKind.dl.length > 0 || any(customer.license_number, customer.license_expiry, customer.license_verified_at, customer.license_verified_until),
  }
  const box = (k) => ({ photos: photos(k), canRemove: can[k], onRemove: () => setRemoving(k) })

  async function removed(patch) {
    onPatched?.(patch)
    setRemoving(null)
    await reload()   // onPatched změní uložený profil → výsledek se přepočte i sám
  }

  return (
    <Card className="lg:col-span-2">
      <SectionTitle right={vs && (
        <span className="text-xs font-extrabold text-right" style={{ color: vs.allOk ? C.gdk : '#b45309' }}>
          {vs.allOk ? '✓ Doklady v pořádku' : `✗ ${missingText(vs)}`}
        </span>
      )}>Doklady a oprávnění</SectionTitle>
      <LoadError error={error} onRetry={reload} what="fotky a stav dokladů" />
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
        <DocBox title="Doklad totožnosti" badge={<ResultBadge part={parts?.id} />} note={readerNote(customer.id_verified_at)} {...box('id')}>
          <Field label="Číslo dokladu" value={customer.id_number} onChange={v => set('id_number', v)} />
          <Field label="Platnost do" value={customer.id_verified_until} onChange={v => set('id_verified_until', v)} type="date" />
        </DocBox>

        <DocBox title="Řidičský průkaz" badge={<ResultBadge part={parts?.dl} />} note={readerNote(customer.license_verified_at)} {...box('dl')}>
          <Field label="Číslo ŘP" value={customer.license_number} onChange={v => set('license_number', v)} />
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wide mb-1" style={{ color: C.muted }}>Skupiny</div>
            <div className="flex flex-wrap gap-1">
              {groups.length > 0 ? groups.map(g => <Badge key={g} label={g} color={C.gdk} bg="#dcfce7" />) : <span className="text-sm" style={{ color: C.faint }}>{'—'}</span>}
            </div>
          </div>
          <Field label="Platnost ŘP do" value={customer.license_expiry} onChange={v => set('license_expiry', v)} type="date" />
        </DocBox>

        <DocBox title="Cestovní pas" badge={vs?.passportOk ? <ResultBadge part={{ ok: true, text: 'V pořádku' }} /> : <span className="text-[11px] font-bold" style={{ color: C.muted }}>{docs ? 'stačí místo OP' : ''}</span>} note={readerNote(customer.passport_verified_at)} {...box('passport')}>
          <Field label="Platnost do" value={customer.passport_verified_until} onChange={v => set('passport_verified_until', v)} type="date" />
        </DocBox>
      </div>

      {removing && (
        <CustomerDocRemoveModal kind={removing} customer={customer} docsByKind={byKind}
          onClose={() => setRemoving(null)} onRemoved={removed} />
      )}
    </Card>
  )
}
