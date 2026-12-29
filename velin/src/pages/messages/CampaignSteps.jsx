import Badge from '../../components/ui/Badge'
import Card from '../../components/ui/Card'
import { Table, TRow, TH, TD } from '../../components/ui/Table'
import { LoadError } from '../../components/ui/States'
import { plural } from '../../lib/format'
import { CAMPAIGN_SEGMENTS, CHANNEL_LABELS, COUNTRY_OPTIONS, LANGUAGE_OPTIONS, calcSmsSegments } from './messageHelpers'

// Odejde naplánovaná kampaň sama? Rozhoduje hlavní vypínač nad seznamem kampaní (broadcastSchedule.js).
export function ScheduleNote({ on }) {
  return (
    <div className="rounded-card text-sm" style={{ padding: 12, ...(on ? { background: '#f0fdf0', border: '1px solid #86efac', color: '#166534' } : { background: '#fffbeb', border: '1px solid #fbbf24', color: '#78350f' }) }}>
      {on ? 'Kampaň odejde sama v zadaný čas (nejpozději o 5 minut později). Do té doby ji můžete zrušit v seznamu kampaní.'
        : 'Automatické odesílání je vypnuté — kampaň se jen uloží s termínem a sama neodejde. Zapíná ho majitel nad seznamem kampaní. Pro odeslání teď zvolte „Odeslat ihned“.'}
    </div>
  )
}

export function CampaignStep2({ segment, setSegment, filterCountry, setFilterCountry, filterLanguage, setFilterLanguage, recipientCount, recipientCountLoading, countErr, onRetryCount, channel }) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        {CAMPAIGN_SEGMENTS.map(s => (
          <div
            key={s.value}
            onClick={() => setSegment(s.value)}
            className="cursor-pointer rounded-card"
            style={{
              padding: 12,
              border: segment === s.value ? '2px solid #74FB71' : '2px solid #d4e8e0',
              background: segment === s.value ? '#f0fdf0' : '#fff',
            }}
          >
            <div className="flex items-center gap-2 mb-1">
              <span style={{ fontSize: 20 }}>{s.icon}</span>
              <span className="text-sm font-extrabold" style={{ color: '#0f1a14' }}>{s.label}</span>
            </div>
            <div style={{ fontSize: 12, color: '#6b7280' }}>{s.desc}</div>
          </div>
        ))}
      </div>

      <div>
        <div className="text-sm font-extrabold uppercase tracking-wide mb-2" style={{ color: '#1a2e22' }}>
          Filtrovat podle
        </div>
        <div className="flex gap-3">
          <div className="flex-1">
            <label className="block text-sm font-bold mb-1" style={{ color: '#1a2e22' }}>Země původu</label>
            <select
              value={filterCountry}
              onChange={e => setFilterCountry(e.target.value)}
              className="w-full rounded-btn text-sm outline-none cursor-pointer"
              style={{ padding: '8px 12px', background: '#f1faf7', border: '1px solid #d4e8e0', color: '#1a2e22' }}
            >
              {COUNTRY_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
          <div className="flex-1">
            <label className="block text-sm font-bold mb-1" style={{ color: '#1a2e22' }}>Jazyk aplikace</label>
            <select
              value={filterLanguage}
              onChange={e => setFilterLanguage(e.target.value)}
              className="w-full rounded-btn text-sm outline-none cursor-pointer"
              style={{ padding: '8px 12px', background: '#f1faf7', border: '1px solid #d4e8e0', color: '#1a2e22' }}
            >
              {LANGUAGE_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
        </div>
        {(filterCountry || filterLanguage) && (
          <div className="flex items-center gap-2 mt-2">
            {filterCountry && <Badge label={`Země: ${COUNTRY_OPTIONS.find(o => o.value === filterCountry)?.label}`} color="#2563eb" bg="#dbeafe" />}
            {filterLanguage && <Badge label={`Jazyk: ${LANGUAGE_OPTIONS.find(o => o.value === filterLanguage)?.label}`} color="#7c3aed" bg="#ede9fe" />}
            <button
              onClick={() => { setFilterCountry(''); setFilterLanguage('') }}
              className="text-sm font-bold cursor-pointer border-none rounded-btn"
              style={{ padding: '3px 8px', background: '#fee2e2', color: '#dc2626' }}
            >
              Zrušit filtry
            </button>
          </div>
        )}
      </div>

      <div className="flex items-center gap-3 py-2">
        {countErr ? <LoadError error={countErr} onRetry={onRetryCount} what="počet příjemců" /> : recipientCountLoading ? (
          <span className="text-sm" style={{ color: '#6b7280' }}>Počítám příjemce…</span>
        ) : (
          <div className="flex items-center gap-2">
            <span style={{ fontSize: 24 }}>👥</span>
            <span className="text-2xl font-black" style={{ color: '#1a8a18' }}>{plural(recipientCount, 'příjemce', 'příjemci', 'příjemců')}</span>
          </div>
        )}
      </div>

      {recipientCount === 0 && !recipientCountLoading && !countErr && (
        <div className="rounded-card" style={{ padding: 12, background: '#fee2e2', border: '1px solid #fca5a5', fontSize: 13, color: '#dc2626' }}>
          V této skupině není nikdo, komu by kampaň mohla přijít. Zvolte jinou skupinu.
        </div>
      )}

      <div className="rounded-card" style={{ padding: 12, background: '#fffbeb', border: '1px solid #fbbf24', fontSize: 13, color: '#78350f' }}>
        Kampaň dostanou jen zákazníci se souhlasem s marketingem a se zapnutým tímto kanálem — počet výše už s tím počítá.
      </div>

      {channel === 'whatsapp' && (
        <div className="rounded-card" style={{ padding: 12, background: '#dbeafe', border: '1px solid #93c5fd', fontSize: 13, color: '#1e40af' }}>
          Reklamní zprávy na WhatsApp potřebují šablonu schválenou Metou.
          Když šablona nemá vyplněné ID schválené šablony, zprávy se nedoručí.
        </div>
      )}
    </div>
  )
}

export function CampaignStep3({ variables, templateVars, setTemplateVars, previewText, estimatePrice, sampleRecipients, recipientCount, channel }) {
  return (
    <div className="space-y-4">
      {variables.length > 0 && (
        <div>
          <div className="text-sm font-extrabold uppercase tracking-wide mb-2" style={{ color: '#1a2e22' }}>
            Proměnné v šabloně
          </div>
          <div className="space-y-2">
            {variables.map(v => (
              <div key={v}>
                <label className="block text-sm font-bold mb-1" style={{ color: '#1a2e22' }}>{`{{${v}}}`}</label>
                <input
                  type="text"
                  value={templateVars[v] || ''}
                  onChange={e => setTemplateVars(prev => ({ ...prev, [v]: e.target.value }))}
                  placeholder={`Hodnota pro ${v}`}
                  className="w-full rounded-btn text-sm outline-none"
                  style={{ padding: '8px 12px', background: '#f1faf7', border: '1px solid #d4e8e0' }}
                />
              </div>
            ))}
          </div>
        </div>
      )}

      <div>
        <div className="text-sm font-extrabold uppercase tracking-wide mb-2" style={{ color: '#1a2e22' }}>
          Náhled zprávy
        </div>
        <div className="rounded-card" style={{ padding: 12, background: '#f8fcfa', border: '1px solid #d4e8e0', fontFamily: 'monospace', fontSize: 12, whiteSpace: 'pre-wrap', maxHeight: 200, overflow: 'auto', color: '#1a2e22' }}>
          {previewText || '(prázdná zpráva)'}
        </div>
        {channel === 'sms' && (
          <div className="text-sm mt-1" style={{ color: '#6b7280' }}>
            {calcSmsSegments(previewText).chars} znaků · {calcSmsSegments(previewText).segments} SMS na jednoho příjemce
          </div>
        )}
      </div>

      <div className="rounded-card" style={{ padding: 12, background: '#f0fdf0', border: '1px solid #86efac', fontSize: 13, color: '#166534' }}>
        {estimatePrice()}
      </div>

      {sampleRecipients.length > 0 && (
        <div>
          <div className="text-sm font-extrabold uppercase tracking-wide mb-2" style={{ color: '#1a2e22' }}>
            Ukázka příjemců ({recipientCount} celkem)
          </div>
          <Table>
            <thead><TRow header><TH>Jméno</TH><TH>{channel === 'email' ? 'E-mail' : 'Telefon'}</TH></TRow></thead>
            <tbody>
              {sampleRecipients.map(r => (
                <TRow key={r.id}>
                  <TD>{r.full_name || '—'}</TD>
                  <TD mono>{channel === 'email' ? r.email : r.phone}</TD>
                </TRow>
              ))}
            </tbody>
          </Table>
        </div>
      )}
    </div>
  )
}

export function CampaignStep4({ scheduleOn, name, selectedTemplate, recipientCount, channel, scheduleMode, setScheduleMode, scheduledAt, setScheduledAt, confirmed, setConfirmed, estimatePrice }) {
  return (
    <div className="space-y-4">
      <Card>
        <div className="space-y-2" style={{ fontSize: 13 }}>
          <div className="flex gap-2">
            <span className="font-extrabold uppercase tracking-wide" style={{ color: '#1a2e22', minWidth: 100 }}>Kampaň:</span>
            <span className="font-bold" style={{ color: '#0f1a14' }}>{name}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="font-extrabold uppercase tracking-wide" style={{ color: '#1a2e22', minWidth: 100 }}>Kanál:</span>
            <Badge label={CHANNEL_LABELS[channel]} color="#2563eb" bg="#dbeafe" />
          </div>
          <div className="flex gap-2">
            <span className="font-extrabold uppercase tracking-wide" style={{ color: '#1a2e22', minWidth: 100 }}>Šablona:</span>
            <span style={{ color: '#0f1a14' }}>{selectedTemplate?.name || '—'}</span>
          </div>
          <div className="flex gap-2">
            <span className="font-extrabold uppercase tracking-wide" style={{ color: '#1a2e22', minWidth: 100 }}>Příjemci:</span>
            <span className="font-bold" style={{ color: '#1a8a18' }}>{recipientCount}</span>
          </div>
          <div className="flex gap-2">
            <span className="font-extrabold uppercase tracking-wide" style={{ color: '#1a2e22', minWidth: 100 }}>Odhad ceny:</span>
            <span className="font-bold" style={{ color: '#1a8a18' }}>{estimatePrice()}</span>
          </div>
        </div>
      </Card>

      <div>
        <div className="text-sm font-extrabold uppercase tracking-wide mb-2" style={{ color: '#1a2e22' }}>
          Způsob odeslání
        </div>
        <div className="flex gap-3">
          <div
            onClick={() => setScheduleMode('now')}
            className="cursor-pointer rounded-card flex-1"
            style={{
              padding: 12,
              border: scheduleMode === 'now' ? '2px solid #74FB71' : '2px solid #d4e8e0',
              background: scheduleMode === 'now' ? '#f0fdf0' : '#fff',
            }}
          >
            <div className="flex items-center gap-2">
              <span style={{ fontSize: 18 }}>🚀</span>
              <span className="text-sm font-extrabold" style={{ color: '#0f1a14' }}>Odeslat ihned</span>
            </div>
          </div>
          <div
            onClick={() => setScheduleMode('scheduled')}
            className="cursor-pointer rounded-card flex-1"
            style={{
              padding: 12,
              border: scheduleMode === 'scheduled' ? '2px solid #74FB71' : '2px solid #d4e8e0',
              background: scheduleMode === 'scheduled' ? '#f0fdf0' : '#fff',
            }}
          >
            <div className="flex items-center gap-2">
              <span style={{ fontSize: 18 }}>📅</span>
              <span className="text-sm font-extrabold" style={{ color: '#0f1a14' }}>Naplánovat</span>
            </div>
          </div>
        </div>
      </div>

      {scheduleMode === 'scheduled' && (
        <div className="flex gap-3">
          <div className="flex-1">
            <label className="block text-sm font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>Datum</label>
            <input
              type="date"
              value={scheduledAt ? scheduledAt.split('T')[0] : ''}
              onChange={e => {
                const time = scheduledAt ? scheduledAt.split('T')[1] || '09:00' : '09:00'
                setScheduledAt(e.target.value + 'T' + time)
              }}
              className="w-full rounded-btn text-sm outline-none"
              style={{ padding: '8px 12px', background: '#f1faf7', border: '1px solid #d4e8e0', color: '#1a2e22' }}
            />
          </div>
          <div className="flex-1">
            <label className="block text-sm font-extrabold uppercase tracking-wide mb-1" style={{ color: '#1a2e22' }}>Čas</label>
            <input
              type="time"
              value={scheduledAt ? scheduledAt.split('T')[1] || '09:00' : '09:00'}
              onChange={e => {
                const date = scheduledAt ? scheduledAt.split('T')[0] : new Date().toISOString().split('T')[0]
                setScheduledAt(date + 'T' + e.target.value)
              }}
              className="w-full rounded-btn text-sm outline-none"
              style={{ padding: '8px 12px', background: '#f1faf7', border: '1px solid #d4e8e0', color: '#1a2e22' }}
            />
          </div>
        </div>
      )}

      {scheduleMode === 'scheduled' && <ScheduleNote on={scheduleOn} />}

      <label className="flex items-start gap-3 cursor-pointer rounded-card" style={{ padding: 12, background: confirmed ? '#f0fdf0' : '#f8fcfa', border: confirmed ? '2px solid #74FB71' : '2px solid #d4e8e0' }}>
        <input
          type="checkbox"
          checked={confirmed}
          onChange={e => setConfirmed(e.target.checked)}
          className="accent-[#1a8a18] mt-0.5"
          style={{ width: 18, height: 18 }}
        />
        <span className="text-sm" style={{ color: '#1a2e22', lineHeight: 1.5 }}>
          Rozumím, že odesílám <strong>{recipientCount}</strong> marketingových zpráv přes <strong>{CHANNEL_LABELS[channel]}</strong>.
          Tuto akci nelze vrátit zpět.
        </span>
      </label>
    </div>
  )
}
