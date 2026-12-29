// ─── Je řídicí jednotka připojená? Jediné místo s hranicí pro celé Pobočky. ───
// Jednotka se hlásí každých 30 s (heartbeat_s + status_report_s); 70 s = dvě hlášení po sobě nedorazila.
export const ONLINE_MS = 70 * 1000

export const isOnline = (dev, now = Date.now()) =>
  !!(dev?.last_seen_at && now - new Date(dev.last_seen_at).getTime() < ONLINE_MS)

/** Stav připojení slovy: { key: 'online'|'offline'|'unpaired', label, tone }. */
export function deviceState(dev, now = Date.now()) {
  if (isOnline(dev, now)) return { key: 'online', label: 'Připojená', tone: 'green' }
  if (!dev?.last_seen_at) return { key: 'unpaired', label: 'Nespárovaná', tone: 'amber' }
  return { key: 'offline', label: 'Nepřipojená', tone: 'red' }
}
