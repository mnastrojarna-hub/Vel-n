import { useState, useEffect } from 'react'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import { Empty, LoadError } from '../../components/ui/States'
import { SkuConventionInfo } from '../../components/ui/SkuTag'
import { useIsMobile } from '../../hooks/useIsMobile'
import { loadAccessoryTypes } from '../BranchHelpers'
import { StockReceiveLineMobile } from '../stock/StockLogistikaMobile'
import ReceiveLine from './ReceiveLine'
import { OcrBanners, PendingDeliveryNotes } from './ReceiveBanners'
import { Choice, Sel } from './ui'
import { physicalTypes } from './gear'
import { ITEM_CATS, catDef, lineSku } from './receiveLines'
import { useReceiveStock } from './useReceiveStock'

const SOURCES = [['ocr', '📷 Vyfotit / nahrát'], ['dl', 'Z dodacího listu'], ['invoice', 'Z přijaté faktury'], ['manual', 'Ručně']]
const docLabel = (d, isDl) => [isDl ? d.dl_number || '—' : d.number || '—', d.supplier_name || d.notes?.split('\n')[0], `${Array.isArray(d.items) ? d.items.length : 0} pol.`].filter(Boolean).join(' · ')

// Naskladnění: doklad (fotka, dodací list, faktura) nebo ručně → sklad
export default function ReceiveTab() {
  const r = useReceiveStock()
  const [accTypes, setAccTypes] = useState([])
  const isMobile = useIsMobile()
  useEffect(() => { loadAccessoryTypes().then(setAccTypes) }, [])
  const ready = r.lines.filter(l => lineSku(l) && Number(l.qty) > 0).length
  const Line = isMobile ? StockReceiveLineMobile : ReceiveLine

  return (
    <Card>
      <LoadError error={r.pendingError} onRetry={r.loadPendingDl} what="faktury bez dodacího listu" />
      <PendingDeliveryNotes rows={r.pendingDl} />
      <div className="flex items-center gap-2 mb-3 flex-wrap">
        <Choice options={SOURCES} value={r.docType} onChange={r.setDocType} />
        <span className="ml-auto max-lg:ml-0 max-lg:w-full"><SkuConventionInfo /></span>
      </div>
      <div className="flex items-center gap-2 mb-3 flex-wrap">
        {r.docType === 'ocr' && (
          <label className="rounded-btn text-sm font-bold cursor-pointer inline-flex items-center max-lg:min-h-[44px]" style={{ padding: '8px 16px', background: '#74FB71', color: '#1a2e22', opacity: r.ocrBusy ? 0.6 : 1 }}>
            {r.ocrBusy ? 'Čtu doklad…' : '📷 Vybrat nebo vyfotit doklad'}
            <input type="file" accept="image/*" capture="environment" style={{ display: 'none' }} disabled={r.ocrBusy}
              onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; r.handleOcr(f) }} />
          </label>
        )}
        {(r.docType === 'dl' || r.docType === 'invoice') && (
          <Sel value={r.docId} onChange={r.pickDoc} className="w-full sm:max-w-[420px]" aria-label="Doklad">
            <option value="">— vyberte doklad —</option>
            {r.docs.map(d => <option key={d.id} value={d.id}>{docLabel(d, r.docType === 'dl')}</option>)}
          </Sel>
        )}
        {r.docType === 'manual' && <Button small outline onClick={r.addLine}>+ Řádek</Button>}
      </div>
      <LoadError error={r.docsError} onRetry={r.loadDocs} what="doklady" />
      {r.docType === 'ocr' && <OcrBanners info={r.ocrInfo} />}
      <div className="text-xs mb-2" style={{ color: '#1a2e22', opacity: 0.75 }}>
        {r.docType === 'ocr'
          ? <>Vyfoťte fakturu nebo dodací list — doklad se sám přečte (a přeloží, když je cizojazyčný) a vypíše položky. Zkontrolujte druh, velikost nebo kategorii a počet, pak <b>Uložit</b>: doklad se zapíše do finančních událostí a zboží rovnou na sklad.</>
          : r.docType === 'manual' ? <>Přidejte řádky, vyplňte druh, velikost nebo kategorii a počet. <b>Uložit</b> přičte kusy na sklad.</>
          : <>Vyberte doklad, zkontrolujte u položek druh, velikost nebo kategorii a počet. <b>Uložit</b> přičte kusy na sklad.</>}
      </div>

      {r.lines.length === 0 ? <Empty compact>{r.docType === 'manual' ? 'Přidejte první řádek.' : r.docType === 'ocr' ? 'Zatím není načtený žádný doklad.' : 'Vyberte doklad.'}</Empty>
        : (
          <div className="flex flex-col gap-2">
            {r.lines.map((l, i) => (
              <Line key={i} line={l} cats={ITEM_CATS} def={catDef(l.cat)} types={physicalTypes(accTypes)}
                sizes={accTypes.find(t => t.key === l.type)?.sizes || []} sku={lineSku(l)}
                onChange={patch => r.updateLine(i, patch)} onRemove={() => r.removeLine(i)} />
            ))}
          </div>
        )}
      {r.lines.length > 0 && (
        <div className="flex justify-end items-center gap-3 mt-4">
          <Button onClick={r.discard} disabled={r.busy} style={{ background: '#fff', border: '1px solid #dc2626', color: '#dc2626' }}>Zahodit</Button>
          <Button green onClick={r.stockAll} disabled={r.busy}>{r.busy ? 'Ukládám…' : r.ocrInfo?.isProforma ? 'Uložit doklad (jen finance)' : `Uložit (${ready})`}</Button>
        </div>
      )}
    </Card>
  )
}
