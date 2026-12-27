import test from 'node:test'
import assert from 'node:assert/strict'
import { buildShotPrompt, buildImagePrompt, buildPlatePrompt, buildEditPrompt, buildFramePrompt, buildMotionPrompt, shotRefs } from '../src/studio/shotPrompt.js'
import { pitchFilter, pitchOf } from '../src/studio/pitch.js'
import { framesOk } from '../src/studio/clipCheck.js'

const assets = {
  baba: { key: 'baba', prompt: 'Baba: headwrap, no goggles, one screwdriver.', images: [{ path: 'reference/a.png' }, { path: 'reference/b.png', primary: true }] },
  vesnice: { key: 'vesnice', prompt: 'A dusty village.', images: [] },
  rany: { key: 'rany', prompt: 'Rany: magenta headscarf.', images: [{ path: 'reference/r.png', primary: true }] },
}
const series = { style_prompt: '3D film look.', negative_prompt: 'text' }

test('zadání záběru obsahuje popis podoby jen toho, co je v záběru', () => {
  const p = buildShotPrompt({ prompt: '@baba fixes the engine in @vesnice', characters: ['baba', 'baba'], location_key: 'vesnice' }, assets, series)
  assert.match(p, /@baba: Baba: headwrap, no goggles, one screwdriver\./)
  assert.match(p, /\nvesnice: A dusty village\./)
  assert.match(p, /not the facial expression/)
  assert.doesNotMatch(p, /@vesnice|magenta/)          // místo bez obrázku nesmí mít odkaz na obrázek
  assert.equal(p.split('headwrap').length, 2)          // popis jen jednou
  assert.match(p, /no audible voices/)
  assert.match(p, /3D film look\. Avoid: text$/)
})

test('k záběru jde hlavní obrázek; neznámý klíč nic nerozbije', () => {
  assert.deepEqual(shotRefs({ characters: ['baba', 'neznamy'], location_key: 'vesnice' }, assets), [{ id: 'baba', path: 'reference/b.png' }])
  assert.equal(buildShotPrompt({ prompt: 'A road.', characters: [], location_key: '' }, assets, { style_prompt: '', negative_prompt: '' }).split('\n')[0], 'A road.')
})

test('obrázek: nehybný začátek bez textu; podle scény jen když je přiložena', () => {
  const s = { image_prompt: '@baba kneels', prompt: '@baba runs', characters: ['baba'], location_key: '' }
  const p = buildImagePrompt(s, assets, series)
  assert.match(p, /@baba kneels/)
  assert.doesNotMatch(p, /runs|@scene/)
  assert.match(p, /no text, letters or captions/)
  assert.match(buildImagePrompt(s, assets, series, true), /@scene shows the empty location.*do not copy the framing/)
  assert.match(p, /physically plausible/)
  assert.match(buildPlatePrompt('Empty lane.', series), /No people, no animals, no vehicles[\s\S]*Empty lane\./)
  assert.match(buildImagePrompt({ ...s, image_prompt: '' }, assets, series), /@baba runs/)   // starší scénář bez zadání obrázku
})

test('video ze schváleného obrázku začíná přesně jím', () => {
  const s = { prompt: '@baba runs', characters: ['baba'], location_key: '' }
  assert.match(buildShotPrompt(s, assets, series, true), /^@start is the approved opening frame/)
  assert.doesNotMatch(buildShotPrompt(s, assets, series), /@start/)
})

test('úprava obrázku: mění se jen zadaná věc, současný obrázek je @prev', async () => {
  const { openaiPrompt, openaiUsd } = await import('../src/studio/openaiImage.js')
  const a = { baba: { key: 'baba', prompt: 'Thin man.', images: [{ path: 'b.png' }] } }
  const p = buildEditPrompt({ characters: ['baba'], image_prompt: '@baba squats by the wheel' }, a, { style_prompt: 'Stylized 3D.' }, 'Put his palm on the tyre.')
  assert.match(p, /@prev is the current picture[\s\S]*change only this:\n\nPut his palm on the tyre\.[\s\S]*@baba squats by the wheel[\s\S]*Stylized 3D\./)
  assert.equal(openaiPrompt('x', []), 'x')
  assert.match(openaiPrompt('@prev stays', [{ id: 'prev' }, { id: 'baba' }]), /^Input images, in this order: image 1 is @prev; image 2 is @baba\..*\n\n@prev stays$/)
  // 200 tokenů textu, 4000 tokenů obrázků na vstupu, 2060 na výstupu
  assert.equal(openaiUsd({ input_tokens: 4200, input_tokens_details: { image_tokens: 4000, text_tokens: 200 }, output_tokens: 2060 }).toFixed(4), '0.0948')
})

test('další okamžik záběru: stejná kamera a místo jako první obrázek, mění se jen zadaný rozdíl', () => {
  const shot = { characters: ['baba'], location_key: 'vesnice', image_prompt: '@baba sits on the moped.', prompt: 'x' }
  const end = buildFramePrompt(shot, assets, series, 'The front wheel is back on the ground.', 'end')
  assert.match(end, /@prev is the opening frame/)
  assert.match(end, /final moment/)
  assert.match(end, /same camera position/)
  assert.match(end, /The front wheel is back on the ground\./)
  assert.match(buildFramePrompt(shot, assets, series, 'Halfway.', 'mid'), /middle moment/)
})

test('video z klíčových snímků: drží se jich, mluví jen mluvčí, žádné hlasy ve zvuku', () => {
  const shot = { characters: ['baba', 'rany'], prompt: 'omni', meta: { motion: '@baba leans forward slowly.' } }
  const p = buildMotionPrompt(shot, assets, series, { mid: true, end: true, speak: { name: 'baba', seconds: 2.4 } })
  assert.match(p, /Start exactly with @start, pass through the moment shown in @mid/)
  assert.match(p, /finish exactly with @end/)
  assert.match(p, /baba leans forward slowly/)          // jména bez @ — v tomto režimu nejsou vzory postav
  assert.doesNotMatch(p, /@baba/)
  assert.match(p, /baba says one short sentence during the first 3 seconds/)
  assert.match(p, /no audible voices/)
  assert.match(p, /Baba: headwrap/)
  const silent = buildMotionPrompt(shot, assets, series, { end: true })
  assert.match(silent, /Start exactly with @start and finish exactly with @end\./)
  assert.match(silent, /Nobody speaks/)
  assert.match(buildMotionPrompt(shot, assets, series), /^Start exactly with @start\. /)
})

test('výška hlasu: výchozí bez posunu, nastavení z předlohy platí, tempo se nemění', () => {
  assert.equal(pitchOf({ key: 'baba' }), 0)
  assert.equal(pitchOf({ key: 'baba', ext: { voice_pitch: 2 } }), 2)
  assert.equal(pitchOf({ key: 'rany' }), 0)
  assert.equal(pitchOf({ key: 'rany', ext: { voice_pitch: 40 } }), 12)
  assert.equal(pitchFilter(0), null)
  assert.match(pitchFilter(7), /^rubberband=pitch=1\.\d+:formant=shifted:pitchq=quality,rubberband=pitch=1\.\d+:formant=preserved/)
  const [, rate, tempo] = /asetrate=44100\*([\d.]+),aresample=44100,atempo=([\d.]+)/.exec(pitchFilter(7, false))
  assert.ok(Math.abs(Number(rate) * Number(tempo) - 1) < 0.001)   // délka zůstává
})

test('kontrola klipu: jiný první snímek neprojde, neměřený projde', () => {
  assert.equal(framesOk({ first: 0.995, last: 0.64 }), true)
  assert.equal(framesOk({ first: 0.217, last: 0.9 }), false)   // záběr 1 dílu 1: video začalo jiným obrazem
  assert.equal(framesOk({ first: 0.8, last: 0.3 }), false)
  assert.equal(framesOk({ first: null, last: null }), true)
  assert.equal(framesOk({ first: 0.6 }, { clip_min_first: 0.5 }), true)
})

test('host dílu: karta, dočasná předloha a klíče ze scénáře', async () => {
  const { buildGuestPrompt } = await import('../src/studio/shotPrompt.js')
  const { withGuests } = await import('../src/studio/common.js')
  const { cleanGuests, SCRIPT_SCHEMA } = await import('../src/studio/context.js')
  assert.ok(SCRIPT_SCHEMA.required.includes('guests'))
  // klíč malými písmeny, nikdy stejný jako stálá předloha, nejvýš dva
  const g = cleanGuests([{ key: 'Host', kind: 'character', name: 'motorkář', look: 'A tall rider in a grey suit.' }, { key: 'baba', kind: 'character', name: 'x', look: 'y' },
    { key: 'host stroj', kind: 'prop', name: 'jeho motorka', look: 'A big white adventure motorcycle.' }, { key: 'treti', kind: 'prop', name: 'z', look: 'z' }], new Set(['baba', 'moped']))
  assert.deepEqual(g.map((x) => x.key), ['host', 'host_stroj'])
  // bez karty je host jen popis, s kartou dostane obrázek jako každá předloha; stálá předloha má přednost
  const a = withGuests({ baba: assets.baba }, { guests: g, art: { guests: { host: 'episodes/x/guest-host.jpg' } } }, { default_voice_id: 'v1' })
  assert.equal(a.baba, assets.baba)
  assert.deepEqual(a.host.images, [{ path: 'episodes/x/guest-host.jpg', primary: true }])
  assert.equal(a.host.voice_id, 'v1')
  assert.equal(a.host_stroj.voice_id, '')
  assert.deepEqual(a.host_stroj.images, [])
  assert.deepEqual(shotRefs({ characters: ['baba', 'host', 'host_stroj'] }, a).map((r) => r.id), ['baba', 'host'])
  const p = buildImagePrompt({ characters: ['baba', 'host'], image_prompt: '@host stands left of @baba.' }, a, series)
  assert.match(p, /@host: A tall rider in a grey suit\./)
  assert.match(buildGuestPrompt(g[0].look, 'character', series), /ONE single character[\s\S]*A tall rider in a grey suit\.[\s\S]*3D film look\./)
  assert.match(buildGuestPrompt(g[1].look, 'prop', series), /ONE single object or vehicle/)
})

test('video: kola jedoucího vozidla se točí', () => {
  const p = buildMotionPrompt({ characters: ['baba'], meta: { motion: '@baba rides along the road.' } }, assets, series, { end: true })
  assert.match(p, /both of its wheels roll/)
  assert.match(p, /never slides on frozen wheels/)
})

test('seznam hlasů pro výběr ve Velínu: řádek nese ukázku v daném jazyce a údaje k použití hlasu', async () => {
  const { catalogEntry, catalogPath, CATALOG_LANGS } = await import('../src/studio/voiceCatalog.js')
  const v = { voice_id: 'abc', public_owner_id: 'own', name: 'Honza', age: 'middle_aged', accent: 'standard', descriptive: 'calm', use_case: 'narrative_story',
    description: ' Klidný\n  český hlas. ', preview_url: 'https://x/en.mp3', verified_languages: [{ language: 'en', preview_url: 'https://x/en2.mp3' }, { language: 'cs', preview_url: 'https://x/cs.mp3' }] }
  const e = catalogEntry(v, 'cs')
  assert.equal(e.preview, 'https://x/cs.mp3')
  assert.deepEqual([e.voice_id, e.owner, e.name, e.age, e.accent, e.tags, e.note], ['abc', 'own', 'Honza', 'middle aged', 'standard', 'calm, narrative story', 'Klidný český hlas.'])
  assert.equal(catalogEntry({ ...v, verified_languages: null }, 'cs').preview, 'https://x/en.mp3')
  assert.equal(catalogEntry({ voice_id: 'x' }, 'cs').preview, '')
  assert.equal(catalogPath('cs'), 'voices/katalog-cs.json')
  assert.ok(CATALOG_LANGS.includes('cs'))
})
