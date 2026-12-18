// ===== ai-public-agent/tools-defs.ts =====
// Úplný seznam nástrojů webového agenta. Definice jsou vyčleněné z index.ts (2026-12-17) beze změny obsahu, aby šel
// seznam sestavit i bez spuštění funkce (testovací harness — viz preview.ts): katalog a znalosti (tools-defs-catalog.ts),
// založení rezervace (tools-defs-create.ts), existující rezervace (tools-defs-manage.ts). Živé nástroje sdílené
// s aplikací (get_knowledge, předplatné, platby, storno, kalendář poboček) přidává liveToolDefs('web').
import { liveToolDefs } from '../_shared/agent-knowledge/live-tools.ts';
import { CATALOG_TOOLS } from './tools-defs-catalog.ts';
import { CREATE_TOOLS } from './tools-defs-create.ts';
import { MANAGE_TOOLS } from './tools-defs-manage.ts';
export const PUBLIC_TOOLS = [
  ...CATALOG_TOOLS,
  ...CREATE_TOOLS,
  ...MANAGE_TOOLS,
  ...liveToolDefs('web')
];
