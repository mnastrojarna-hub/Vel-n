import test from 'node:test'
import assert from 'node:assert/strict'
import { tally, builtIds, googleState, kindOf, blurReason, whyFailed } from '../src/ads/buildsCheck.js'

const rows = [
  { platform: 'google_ads', status: 'built', campaign_id: '111', spec: { type: 'search' } },
  { platform: 'google_ads', status: 'built', campaign_id: '222', spec: {} },
  { platform: 'google_ads', status: 'built', campaign_id: '333', spec: { type: 'pmax' } },
  { platform: 'google_ads', status: 'built', campaign_id: '444', spec: { type: 'display' } },
  { platform: 'google_ads', status: 'failed', campaign_id: null, spec: { type: 'search' }, result: { stage: 'write' } },
  { platform: 'meta_ads', status: 'failed', campaign_id: null, spec: {}, result: { stage: 'creative' } },
  { platform: 'meta_ads', status: 'built', campaign_id: '999', spec: {} },
]

test('počty návrhů podle typu a stavu — bez názvů a částek', () => {
  assert.deepEqual(tally(rows), [
    'Facebook a Instagram — nepovedlo se (krok creative): 1', 'Facebook a Instagram — založena: 1',
    'Performance Max — založena: 1', 'bannery — založena: 1', 'vyhledávání — nepovedlo se (krok write): 1', 'vyhledávání — založena: 2',
  ])
  assert.equal(kindOf({ platform: 'google_ads', spec: null }), 'vyhledávání')
  assert.deepEqual(tally([]), [])
})

test('do dotazu na Google jdou jen založené kampaně Google Ads', () => {
  const ids = builtIds(rows)
  assert.deepEqual(ids, { all: ['111', '222', '333', '444'], search: ['111', '222'], pmax: ['333'], display: ['444'] })
  assert.deepEqual(builtIds([{ platform: 'google_ads', status: 'built', campaign_id: 'x; DROP', spec: {} }]).all, [])
  assert.deepEqual(builtIds([{ platform: 'google_ads', status: 'built', campaign_id: '12 OR 1=1', spec: {} }]).all, ['1211'])
})

test('stav podle Googlu: existují a jsou pozastavené', () => {
  const g = [{ campaign: { id: '111', status: 'PAUSED' } }, { campaign: { id: '222', status: 'PAUSED' } }, { campaign: { id: '333', status: 'ENABLED' } }]
  assert.deepEqual(googleState(['111', '222', '333', '444'], g), { vede_velin: 4, nasel_google: 3, pozastavenych: 2, zapnutych: 1, jiny_stav: 0 })
  assert.deepEqual(googleState([], []), { vede_velin: 0, nasel_google: 0, pozastavenych: 0, zapnutych: 0, jiny_stav: 0 })
})

test('důvod selhání v protokolu: bez názvů, bez částek a čísel účtů, kód chyby zůstane', () => {
  const t = blurReason('podklad reklamy „duvody-ducati“: Aplikace je v režimu vývoje (kód 100/1885183), účet 123456789012345, rozpočet 640 Kč')
  assert.equal(t, 'podklad reklamy …: Aplikace je v režimu vývoje (kód 100/1885183), účet N, rozpočet N Kč')
  const w = whyFailed([
    { platform: 'meta_ads', status: 'failed', spec: {}, result: { reasons: ['podklad „a“: chyba (kód 100)'] } },
    { platform: 'meta_ads', status: 'failed', spec: {}, result: { reasons: ['podklad „b“: chyba (kód 100)'] } },
    { platform: 'google_ads', status: 'built', spec: {}, result: { reasons: ['nic'] } },
  ])
  assert.deepEqual(w, ['2× Facebook a Instagram: podklad …: chyba (kód 100)'])
})
