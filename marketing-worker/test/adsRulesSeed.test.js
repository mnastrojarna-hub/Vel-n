import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { parseRules, missingRules } from '../src/ads/rulesSeed.js'

test('pravidla správce: ze souboru se berou jen řádky s odrážkou, bez duplicit', () => {
  const got = parseRules('# Nadpis\n\ntext okolo\n- Prahu vždy vyluč z cílení všech kampaní.\n-  prahu vždy  vyluč z cílení všech kampaní.\n- krátké\n- Žádné kampaně pro zahraničí ani v cizích jazycích.\n')
  assert.deepEqual(got, ['Prahu vždy vyluč z cílení všech kampaní.', 'Žádné kampaně pro zahraničí ani v cizích jazycích.'])
})

test('pravidla správce: přidá se jen to, co v databázi chybí (i vypnuté pravidlo se počítá jako existující)', () => {
  assert.deepEqual(missingRules(['Prahu vždy vyluč.', 'Bez dětských motorek.'], ['prahu  vždy vyluč.']), ['Bez dětských motorek.'])
})

test('pravidla správce: soubor v repozitáři obsahuje pravidla majitele a žádná čísla kampaní ani částky', () => {
  const text = fs.readFileSync(new URL('../seed/ads/pravidla.md', import.meta.url), 'utf8'), rules = parseRules(text)
  assert.ok(rules.length >= 6)
  for (const word of ['Prahu', 'značky', 'zahraničí', 'Dětské motorky', 'úvodní stránku']) assert.ok(rules.some((r) => r.includes(word)), word)
  assert.ok(!/\d{4,}|Kč/.test(rules.join(' ')))
})
