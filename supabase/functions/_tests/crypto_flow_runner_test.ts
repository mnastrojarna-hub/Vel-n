// ===== _tests/crypto_flow_runner_test.ts =====
// Krypto (2026-12-14): flow testy celých handlerů crypto-sync / crypto-payment / potvrzení plateb potřebují import mapu
// (serve zachytí handler, supabase-js = falešná DB). Aby je pokrylo i běžné
// `deno test -A --no-check supabase/functions/_tests/`, spustí je tenhle test v PODPROCESU s import mapou
// (storno-flow-map.json; testy fungují pod oběma mapami). Při běhu s import mapou (testy běží přímo) nebo bez
// oprávnění `run` se přeskočí. Vratky kryptem (storno_crypto_refund_flow_test.ts) spouští storno_hotfix_test.ts.
const MAPPED = (() => { try { return import.meta.resolve('https://esm.sh/@supabase/supabase-js@2').startsWith('file:') } catch { return false } })()
const CAN_RUN = (() => { try { return Deno.permissions.querySync({ name: 'run' }).state === 'granted' } catch { return false } })()
const FLOW_FILES = ['./crypto_sync_flow_test.ts', './crypto_confirm_flow_test.ts', './crypto_payment_flow_test.ts',
  './crypto_hardening_sync_flow_test.ts', './crypto_hardening_admin_flow_test.ts'] // + zpevnění H1–H9, M10–M15, L17–L22
const FLOW_MIN = 2 + 12 + 7 + 7 + 7 // počet flow testů ve FLOW_FILES (ubyl-li by některý, runner selže)

Deno.test({ name: 'krypto flow testy celých handlerů (podproces s import mapou storno-flow-map.json)', ignore: MAPPED || !CAN_RUN, fn: async () => {
  const p = (f: string) => new URL(f, import.meta.url).pathname
  const out = await new Deno.Command(Deno.execPath(), {
    args: ['test', '--allow-all', '--no-check', `--import-map=${p('./storno-flow-map.json')}`, ...FLOW_FILES.map(p)],
    env: { NO_COLOR: '1' }, stdout: 'piped', stderr: 'piped',
  }).output()
  const txt = new TextDecoder().decode(out.stdout) + '\n' + new TextDecoder().decode(out.stderr)
  const m = /(\d+) passed \| (\d+) failed(?: \| (\d+) ignored)?/.exec(txt)
  if (!out.success || !m || Number(m[1]) < FLOW_MIN || m[2] !== '0' || Number(m[3] || 0) > 0) {
    throw new Error(`krypto flow testy neprošly (exit ${out.code}):\n${txt.slice(-6000)}`)
  }
} })
