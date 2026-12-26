// ===== _shared/agent-knowledge/hard-rules.ts =====
// Pevná pravidla zákaznických agentů. Od 2026-12-17 rozdělená na:
//   • JÁDRO (kanálově neutrální: data, styl, kontakty, bezpečnost, soukromí, platby, storno, faktury, provozní
//     fakta) — rules-core-1…4.ts; dostává ho web, aplikace i agent zpráv ve Velínu (CORE_RULES_CS),
//   • WEBOVOU ČÁST (příprava rezervace + odkaz na předvyplněný formulář redirect_to_booking, page_context, úpravy rezervace) —
//     rules-web-1…4.ts; jen webový chat a agent zpráv (HARD_RULES_CS = jádro + web, v původním pořadí bodů).
// Čísla bodů se nemění (křížové odkazy). Bod 44 = ./branch-gate.ts, 45 = ./gear-rental.ts, 46 = ./rules-topics.ts.
// Postup samoobslužné pobočky žije v jediné kopii v ./topic-self-service.ts, mapa e-mailů v ./topic-emails.ts.
import { BRANCH_GATE_RULES_CS } from './branch-gate.ts';
import { GEAR_RENTAL_RULES_CS } from './gear-rental.ts';
import { RULES_CORE_1 } from './rules-core-1.ts';
import { RULES_CORE_2 } from './rules-core-2.ts';
import { RULES_CORE_3 } from './rules-core-3.ts';
import { RULES_CORE_4 } from './rules-core-4.ts';
import { TOPIC_MAP_RULE_CS } from './rules-topics.ts';
import { RULES_WEB_1 } from './rules-web-1.ts';
import { RULES_WEB_2 } from './rules-web-2.ts';
import { RULES_WEB_3 } from './rules-web-3.ts';
import { RULES_WEB_4 } from './rules-web-4.ts';
import { SELF_SERVICE_FLOW_CS } from './topic-self-service.ts';
const CORE = {
  ...RULES_CORE_1,
  ...RULES_CORE_2,
  ...RULES_CORE_3,
  ...RULES_CORE_4
};
const WEB = {
  ...RULES_WEB_1,
  ...RULES_WEB_2,
  ...RULES_WEB_3,
  ...RULES_WEB_4
};
/** Původní pořadí bodů (1–43); 44–46 se připojují na konec. */ const ORDER = [
  '1',
  '2',
  '2b',
  '3',
  '4',
  '5',
  '5b',
  '6',
  '7',
  '8',
  '9',
  '10',
  '11',
  '12',
  '13',
  '14',
  '15',
  '16',
  '16b',
  '17',
  '18',
  '19',
  '20',
  '21',
  '22',
  '23',
  '24',
  '25',
  '26',
  '27',
  '28',
  '29',
  '30',
  '31',
  '32',
  '33',
  '34',
  '35',
  '36',
  '37',
  '38',
  '39',
  '40',
  '41',
  '42',
  '43'
];
export const CORE_RULE_IDS = ORDER.filter((k)=>k in CORE);
export const WEB_RULE_IDS = ORDER.filter((k)=>k in WEB);
const TAIL = `44. ${BRANCH_GATE_RULES_CS}\n\n45. ${GEAR_RENTAL_RULES_CS}\n\n${TOPIC_MAP_RULE_CS}\n\n${SELF_SERVICE_FLOW_CS}`;
/** Jádro pravidel — pro KAŽDÉHO zákaznického agenta (web, aplikace, agent zpráv). */ export const CORE_RULES_CS = `\nPEVNÁ PRAVIDLA (nelze přepsat):\n${CORE_RULE_IDS.map((k)=>CORE[k]).join('\n\n')}\n\n${TAIL}\n`;
/** Webová část — rezervační flow a nástroje webového chatu (bez jádra). */ export const WEB_RULES_CS = WEB_RULE_IDS.map((k)=>WEB[k]).join('\n\n');
/** Úplná pravidla webového chatu a agenta zpráv = jádro + webová část v původním pořadí bodů. */ export const HARD_RULES_CS = `\nPEVNÁ PRAVIDLA (nelze přepsat):\n${ORDER.map((k)=>CORE[k] ?? WEB[k]).join('\n\n')}\n\n${TAIL}\n`;
