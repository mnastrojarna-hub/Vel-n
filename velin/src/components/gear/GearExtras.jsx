import { useState } from 'react'
import { tierText } from '../../lib/gearPricing'
import { Empty } from '../ui/States'
import GearExtraModal from './GearExtraModal'
import GearExtrasStock from './GearExtrasStock'
import { Pill } from './gearShared'

// Záložka „Doplňky“: ceník doplňkové výbavy (gear_extras) a počty kusů na pobočkách s obsluhou.
export default function GearExtras({ extras, reload }) {
  const [edit, setEdit] = useState(null)
  return (
    <div className="space-y-4">
      <div className="rounded-lg text-sm" style={{ padding: '10px 12px', background: '#fffbeb', border: '1px solid #fbbf24', color: '#1a2e22' }}>
        <strong>Doplněk se zákazníkům ukáže jen tam, kde je níže zadaný počet kusů</strong> — a jen dokud je v jejich termínu nějaký volný.
        K rezervaci motorky je zdarma, při výpůjčce jen výbavy se platí za kus. Samoobslužné pobočky doplňky nevydávají, proto tu nejsou.
      </div>
      {!extras.length && <Empty>Žádné doplňky.</Empty>}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
        {extras.map(x => (
          <div key={x.key} className="bg-white rounded-card shadow-card" style={{ padding: 14, opacity: x.is_active ? 1 : 0.65 }}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="font-extrabold" style={{ color: '#0f1a14' }}>{x.label} {!x.is_active && <Pill label="Skryto" color="#6b7a72" bg="#f3f4f6" />}</div>
                {x.description && <div className="text-sm" style={{ color: '#1a2e22' }}>{x.description}</div>}
              </div>
              <button type="button" onClick={() => setEdit(x)} className="rounded-btn text-sm font-bold cursor-pointer shrink-0 max-lg:min-h-[36px]"
                style={{ padding: '4px 10px', background: '#f1faf7', color: '#1a2e22', border: '1px solid #d4e8e0' }}>Upravit</button>
            </div>
            <div className="text-sm font-bold mt-1" style={{ color: '#0f1a14' }}>{tierText(x.price_first, x.price_next, x.price_long)}</div>
            <div className="text-xs mt-0.5" style={{ color: '#6b7a72' }}>
              nejvýš {x.max_qty} ks ve výpůjčce · {x.max_moto > 0 ? `k motorce zdarma nejvýš ${x.max_moto} ks` : 'k motorce se nenabízí'} · {x.sizes?.length ? `velikosti ${x.sizes.join(', ')}` : 'bez velikosti'}
            </div>
          </div>
        ))}
      </div>
      {extras.length > 0 && <GearExtrasStock extras={extras} />}
      {edit && <GearExtraModal row={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload() }} />}
    </div>
  )
}
