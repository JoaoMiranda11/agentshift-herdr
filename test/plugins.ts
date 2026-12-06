// Os plugins embutidos do repositório, para os testes: o índice do repositório vem vazio (o instalador o gera na casa),
// e a maior parte dos testes roda como a casa de quem usa todos os provedores. `test/setup.ts` liga todos antes de cada
// arquivo; o teste "sem plugin" chama `usarPlugins([])`.
import agy from "../mod/agentshift/plugins/agy/plugin.js";
import codex from "../mod/agentshift/plugins/codex/plugin.js";
import cursor from "../mod/agentshift/plugins/cursor/plugin.js";
import deepseek from "../mod/agentshift/plugins/deepseek/plugin.js";
import esperas from "../mod/agentshift/plugins/esperas/plugin.js";
import fireworks from "../mod/agentshift/plugins/fireworks/plugin.js";
import grok from "../mod/agentshift/plugins/grok/plugin.js";
import kiro from "../mod/agentshift/plugins/kiro/plugin.js";
import portas from "../mod/agentshift/plugins/portas/plugin.js";

/** Na ordem do catálogo antigo (antes dos plugins); a vista ordena pela `posicao` de cada provedor. */
export const TODOS = [codex, agy, kiro, grok, deepseek, cursor, fireworks, esperas, portas];
export const IDS = TODOS.map((p) => p.id);
