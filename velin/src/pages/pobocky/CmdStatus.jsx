import { commandLabel, commandOutcome } from './commandResult'

const TONE = { green: { background: '#dcfce7', color: '#166534' }, red: { background: '#fee2e2', color: '#b91c1c' }, amber: { background: '#fef3c7', color: '#92400e' }, blue: { background: '#dbeafe', color: '#1d4ed8' } }

/** Řádek „Otevřít Kóje 3 — odemčeno“ pod tlačítky; bez příkazu nic. */
export default function CmdStatus({ command, className = 'mt-2' }) {
  if (!command) return null
  const o = commandOutcome(command)
  return (
    <div role="status" className={`rounded-lg text-[12px] font-semibold ${className}`} style={{ padding: '6px 10px', overflowWrap: 'anywhere', ...TONE[o.tone] }}>
      <b>{commandLabel(command.command, command.params)}</b> — {o.text}
    </div>
  )
}
