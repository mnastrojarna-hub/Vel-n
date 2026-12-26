import test from 'node:test'
import assert from 'node:assert/strict'
import { googleSeconds, googlePrompt, findVideo, googleUsdPerSecond } from '../src/studio/googleVideo.js'

test('Google video: délka — celé vteřiny 3–15, se dvěma snímky nejvýš 10', () => {
  assert.equal(googleSeconds(5, true), 5)
  assert.equal(googleSeconds(12, true), 10)
  assert.equal(googleSeconds(12, false), 12)
  assert.equal(googleSeconds(40, false), 15)
  assert.equal(googleSeconds(1, false), 3)
  assert.equal(googleSeconds(undefined, true), 5)
})

test('Google video: zadání říká slovy, který obrázek je první a který poslední snímek', () => {
  const two = googlePrompt('Start exactly with @start and finish exactly with @end.\n\nBaba rides.', true)
  assert.match(two, /^Two images are attached\. The first image is the exact first frame/)
  assert.match(two, /Start exactly with the first image and finish exactly with the second image\./)
  assert.doesNotMatch(two, /@start|@end/)
  const one = googlePrompt('Start exactly with @start.', false)
  assert.match(one, /^The attached image is the exact first frame/)
  assert.doesNotMatch(one, /second image/)
})

test('Google video: hotové video se v odpovědi najde jako soubor i jako vložená data', () => {
  const steps = (v) => ({ id: 'v1_x', status: 'completed', steps: [{ type: 'user_input', content: [{ type: 'image', data: 'AAA' }] }, { type: 'thought' }, { type: 'model_output', content: [{ type: 'video', mime_type: 'video/mp4', ...v }] }] })
  assert.equal(findVideo(steps({ uri: 'https://g/v1beta/files/abc:download?alt=media' })).uri, 'https://g/v1beta/files/abc:download?alt=media')
  assert.equal(findVideo(steps({ data: 'QUJD' })).data, 'QUJD')
  assert.equal(findVideo({ status: 'completed', steps: [{ type: 'user_input' }, { type: 'thought' }] }), null)   // nic nevrátil (pravidla obsahu)
  assert.equal(findVideo(null), null)
})

test('Google video: cena za vteřinu podle rozlišení, jde přepsat v nastavení', () => {
  assert.equal(googleUsdPerSecond({ resolution: '720p' }), 0.07)
  assert.equal(googleUsdPerSecond({ resolution: '1080p' }), 0.104)
  assert.equal(googleUsdPerSecond({}), 0.104)
  assert.equal(googleUsdPerSecond({ resolution: '720p', google_usd_per_s: 0.05 }), 0.05)
})
