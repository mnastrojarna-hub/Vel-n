import test from 'node:test'
import assert from 'node:assert/strict'
import { buildShotPrompt, buildImagePrompt, buildPlatePrompt, buildEditPrompt, shotRefs } from '../src/studio/shotPrompt.js'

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
