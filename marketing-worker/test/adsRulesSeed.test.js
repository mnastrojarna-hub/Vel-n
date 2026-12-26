import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { parseRules, missingRules, parseRetired, toRetire } from '../src/ads/rulesSeed.js'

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
  for (const word of ['Praha', 'Performance Max', 'Velké Němčice', 'značky', 'zahraničí', 'Dětské motorky', 'úvodní stránku']) assert.ok(rules.some((r) => r.includes(word)), word)
  assert.ok(!/\d{4,}|Kč/.test(rules.join(' ')))
})

test('pravidla správce: nahrazené znění se nepřidává a v databázi se vypne jen nezměněné pravidlo majitele', () => {
  const text = '- Praha jen v Performance Max, jinak ji vyluč.\n- NAHRAZENO: Prahu vždy vyluč z cílení všech kampaní.\n'
  assert.deepEqual(parseRules(text), ['Praha jen v Performance Max, jinak ji vyluč.'])
  assert.deepEqual(parseRetired(text), ['Prahu vždy vyluč z cílení všech kampaní.'])
  const rows = [{ id: 1, body: 'prahu vždy  vyluč z cílení všech kampaní.', source: 'owner', active: true }, { id: 2, body: 'Prahu vždy vyluč z cílení všech kampaní.', source: 'learned', active: true },
    { id: 3, body: 'Prahu vždy vyluč z cílení všech kampaní.', source: 'owner', active: false }, { id: 4, body: 'Prahu vyluč, kromě léta.', source: 'owner', active: true }]
  assert.deepEqual(toRetire(parseRetired(text), rows).map((r) => r.id), [1])
  const repo = fs.readFileSync(new URL('../seed/ads/pravidla.md', import.meta.url), 'utf8')
  assert.ok(parseRetired(repo).length >= 1 && !parseRules(repo).some((r) => parseRetired(repo).includes(r)))
})
