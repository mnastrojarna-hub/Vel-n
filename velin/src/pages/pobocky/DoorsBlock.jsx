import Button from '../../components/ui/Button'
import { Empty } from '../../components/ui/States'
import { Btn, Chip, HintChip, doorKindLabel } from '../BranchRpiUi'
import { hasHw } from './useSelfService'
import Field from './Field'

// ─── Technik: dveře pobočky (branch_doors). Jednotka zná jen dveře, které mají zapojení (hw). ───
const NO_HW_TITLE = 'Bez zapojení jednotka tyto dveře nezná a kód je neotevře. Doplňte ho tlačítkem nahoře nebo ručně v „Zapojení dveří“.'
const LABEL_TITLE = 'Vlastní název šatny. Zobrazí se ve Velíně i na displeji pobočky místo výchozího „Šatna“ — pozor, do cizích jazyků se nepřekládá. Prázdné = výchozí název. Kóje motorek mají vždy jen číslo.'

export default function DoorsBlock({ ss }) {
  const { doors, busy, ensureDoors, saveDoor, deleteDoor } = ss
  return (
    <>
      <div className="mb-3 flex items-center gap-3 flex-wrap">
        <Button small disabled={busy} onClick={ensureDoors}>{busy ? 'Pracuji…' : 'Doplnit chybějící dveře a zapojení'}</Button>
        <span className="text-[13px] flex-1" style={{ color: '#4a6357', minWidth: 220 }}>Založí dveře podle čísel kójí u motorek a šatnu; dveřím bez zapojení doplní výchozí (HW mapu).</span>
      </div>
      {doors.length === 0
        ? <Empty compact hint="Nejdřív dejte motorkám čísla kójí (Provoz → Motorky a kóje), pak klikněte „Doplnit chybějící dveře a zapojení“.">Žádné dveře.</Empty>
        : (
          <div className="space-y-1">
            {doors.map(d => {
              const locker = d.door_kind === 'accessories'
              return (
                <div key={d.id} className="flex items-center gap-2 p-2 rounded-lg flex-wrap" style={{ background: locker ? '#eff6ff' : '#f1faf7', border: '1px solid #d4e8e0' }}>
                  <span className="font-bold text-sm" style={{ color: '#0f1a14', minWidth: 64 }}>{doorKindLabel(d)}</span>
                  {hasHw(d) ? <Chip>zóna {d.hw?.zone ?? '?'}</Chip> : <HintChip tone="amber" title={NO_HW_TITLE}>bez zapojení</HintChip>}
                  {d.is_active === false && <Chip tone="gray">vypnuté</Chip>}
                  {locker && <Field label="Popis" value={d.label} onCommit={v => saveDoor(d.id, { label: v })} width={180} title={LABEL_TITLE} />}
                  <span className="ml-auto"><Btn small tone="red" onClick={() => deleteDoor(d.id)}>Smazat</Btn></span>
                </div>
              )
            })}
          </div>
        )}
    </>
  )
}

/** Souhrn do nadpisu: „7 kójí + šatna“ podle skutečných dveří pobočky. */
export function doorsSummary(doors) {
  const bays = doors.filter(d => d.door_kind === 'motorcycle').length
  const locker = doors.some(d => d.door_kind === 'accessories')
  return `${bays} ${bays === 1 ? 'kóje' : bays >= 2 && bays <= 4 ? 'kóje' : 'kójí'}${locker ? ' + šatna' : ''}`
}
