import { useBranchGateCode } from '../../lib/branchGate'
import { Chip } from '../BranchRpiUi'
import { TabDoorCodes } from '../BranchDoorCodes'
import Group from './Group'
import TempCodes from './TempCodes'

// ─── Provoz: všechny kódy pobočky na jednom místě — rezervace, krátkodobé, vjezdová brána, servisní hesla ───
const Row = ({ children }) => <div className="flex items-center gap-x-3 gap-y-1 flex-wrap rounded-lg text-sm" style={{ padding: '6px 10px', background: '#f8fcfa', border: '1px solid #d4e8e0', color: '#1a2e22' }}>{children}</div>

export default function CodesBlock({ data, temp, ss, selfService, branchId, branchName, canTech, activeCount }) {
  const gate = useBranchGateCode(branchId)
  const passwords = ss.codes.filter(c => c.is_active)
  return (
    <Group title="Kódy" summary={!data.errors.codes && data.codesLoaded && <span className="text-[13px]" style={{ color: '#4a6357' }}>platí: {activeCount}</span>}
      hint="Kód motorky a šatny vznikne sám, jakmile je rezervace potvrzená (zaplacená), a zákazník ho dostane, až má v pořádku doklady. Do té doby je zadržený.">
      <TabDoorCodes doorCodes={data.doorCodes} loading={!data.codesLoaded} loadError={data.errors.codes} without={data.without}
        branchId={branchId} branchName={branchName} onRefresh={data.loadCodes} selfService={selfService} />
      <TempCodes temp={temp} doors={ss.doors} />
      {(gate || (ss.active && !ss.loading)) && (
        <section className="mt-5">
          <h4 className="text-[13px] font-extrabold mb-2" style={{ color: '#1a2e22' }}>Stálé kódy</h4>
          <div className="space-y-1">
            {gate && (
              <Row>
                <span className="font-mono font-extrabold text-base" style={{ letterSpacing: 3 }}>{gate}</span>
                <b>Vjezdová brána</b><span style={{ color: '#4a6357' }}>schránka s klíčem; zákazník ho dostává jako první kód. Mění se v části Nastavení.</span>
              </Row>
            )}
            {passwords.map(c => (
              <Row key={c.id}>
                <span className="font-mono font-extrabold" title={canTech ? undefined : 'Heslo vidí jen technik (část Technik).'}>{canTech ? c.code : '••••••'}</span>
                <b>Servisní heslo</b>{c.label && <span>{c.label}</span>}
                <Chip tone={c.action === 'diagnostics' ? 'blue' : 'amber'}>{c.action === 'diagnostics' ? 'jen diagnostika' : 'otevře všechny dveře'}</Chip>
              </Row>
            ))}
            {ss.active && passwords.length === 0 && <p className="text-[13px] m-0" style={{ color: '#4a6357' }}>Žádné servisní heslo teď neplatí.</p>}
          </div>
          {passwords.length > 0 && <p className="text-[13px] mt-1 mb-0" style={{ color: '#4a6357' }}>Servisní hesla se přidávají a vypínají v části Technik → Servisní hesla.</p>}
        </section>
      )}
    </Group>
  )
}
