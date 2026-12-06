// Ponte para o programa único de tickets (`scripts/tickets.mjs`, D56): o mod nunca grava um épico por conta própria,
// sempre por aqui. Roda com o Node que o instalador gravou e devolve o JSON da resposta; erro do programa (código ≠ 0)
// vira `{ ok: false, erro, codigo }`, e a falta do Node também, para a vista mostrar e nunca quebrar.
import { appHome, exec } from "herdr";
import { SCRIPT_DE_TICKETS, caminhosDe } from "./caminhos.js";
import { caminhoDoNode } from "./node-do-mod.js";
import { jsonDaUltimaLinha } from "./shell.js";

export { SCRIPT_DE_TICKETS };
const PRAZO_MS = 15_000;

/** Caminho absoluto do programa de tickets na casa (é o que vai nas orientações do gestor e do trabalhador). */
export const caminhoDosTickets = () => caminhosDe(appHome()).tickets;

/**
 * `tickets(["listar", "--pasta", id])` → o objeto da resposta (`ok: true`), ou `{ ok: false, erro, codigo }`.
 * `--casa` é posto aqui. Código 4 é "ocupado": quem chama pode tentar de novo depois.
 */
export async function tickets(args) {
  let r;
  try {
    r = await exec(await caminhoDoNode(), [caminhoDosTickets(), ...args, "--casa", appHome()], { timeout: PRAZO_MS });
  } catch (e) {
    return { ok: false, codigo: 127, erro: `node não encontrado: instale o Node 18+ ou reinstale o AgentShift (${e?.message ?? e})` };
  }
  const dado = jsonDaUltimaLinha(r.stdout);
  if (dado && typeof dado === "object") return r.code === 0 ? { ok: true, ...dado } : { ok: false, codigo: r.code, ...dado };
  if (r.code === 127) return { ok: false, codigo: 127, erro: "node não encontrado: instale o Node 18+ ou reinstale o AgentShift" };
  return { ok: false, codigo: r.code || 1, erro: (r.stderr || r.stdout || "o programa de tickets não respondeu").trim().slice(0, 300) };
}
