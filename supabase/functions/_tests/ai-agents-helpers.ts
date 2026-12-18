// ===== _tests/ai-agents-helpers.ts =====
// Společná kontrola textů AI agentů (prompt, témata get_knowledge, odpovědi nástrojů) na zastaralé formulace.

/** Zastaralé / zakázané formulace. „rezervace dopředu“ smí zaznít jen jako zákaz (nikdy / neříkej). */
export function staleHits(text: string): string[] {
  const hits: string[] = []
  const add = (label: string, re: RegExp, ok?: (ctx: string) => boolean) => {
    for (const m of text.matchAll(new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g'))) {
      const ctx = text.slice(Math.max(0, m.index! - 160), m.index! + m[0].length + 40)
      if (!ok || !ok(ctx)) hits.push(`${label}: …${ctx.replace(/\s+/g, ' ')}…`)
    }
  }
  add('ruční potvrzení převodu', /ručně potvrd|potvrdíme ručně|ruční potvrzení platby/i)
  add('zimní uzavírka natvrdo', /listopad/i)
  // Majitel 2026-12-17: SOS telefon je nonstop, běžné dotazy denně 8:00–19:00 (i o víkendu); žádná „zimní uzavírka 2027“.
  add('telefon jen v pracovní dny / není nonstop', /Po–Pá\s*8|Mon–Fri\s*8|Mo–Fr\s*8|telefon\S*\s+(NENÍ|není) nonstop|pracovní dny 8/i)
  add('běžná podpora nonstop', /(infolink\S*|hotline|běžn\S* dotaz\S*)[^.;\n]{0,40}(24\/7|nonstop)/i)
  add('rok 2027 natvrdo', /od roku 2027|v roce 2027/i)
  add('vypnutá služba: „připravujeme“', /Předplatné zatím nenabízíme|připravujeme ho|řekni, že zatím ne\b/i)
  add('pronájem jen na fyzickou osobu (web umí firemní údaje)', /fakturujeme JEN na fyzickou|na IČO\/firmu pronájem nelze/i)
  add('rezervace dopředu', /rezervac\S*\s+dopředu/i, (c) => /nikdy|neříkej/i.test(c))
  add('dřívější provozovatel', /Semorádov/i)
  add('undefined v textu', /\bundefined\b/)
  return hits
}
