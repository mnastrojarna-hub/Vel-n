// ===== mkt-admin/status.ts =====
// Přehled „co je připojené“ pro Velín → Marketing → Nastavení. O přístupech říká jen ano / ne.
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { has, masterOn, type Row, type Settings } from '../_shared/mkt/core.ts'

export async function buildStatus(sb: SupabaseClient, missing: boolean, s: Settings): Promise<Row> {
  if (missing) return { success: true, sql: false }
  const { data: w } = await sb.from('mkt_settings').select('value, updated_at').eq('key', 'worker_status').maybeSingle()
  const { count: queued } = await sb.from('mkt_jobs').select('id', { count: 'exact', head: true }).eq('status', 'queued')
  const { count: running } = await sb.from('mkt_jobs').select('id', { count: 'exact', head: true }).eq('status', 'running')
  return {
    success: true,
    sql: true,
    master: masterOn(s),
    // přístupy uložené v Supabase (edge funkce)
    edge: {
      MKT_GITHUB_TOKEN: has('MKT_GITHUB_TOKEN'),
      MKT_META_TOKEN: has('MKT_META_TOKEN'),
      MKT_YT_CLIENT_ID: has('MKT_YT_CLIENT_ID'),
      MKT_YT_CLIENT_SECRET: has('MKT_YT_CLIENT_SECRET'),
      MKT_YT_REFRESH_TOKEN: has('MKT_YT_REFRESH_TOKEN'),
    },
    // přístupy uložené v GitHubu ohlašuje pracovník sám při každém běhu (mkt_settings.worker_status)
    worker: (w as { value?: Row } | null)?.value ?? null,
    worker_seen_at: (w as { updated_at?: string } | null)?.updated_at ?? null,
    jobs: { queued: queued ?? 0, running: running ?? 0 },
    kick_at: s.runtime.kick_at ?? null,
  }
}
