// Sessões fixadas: o pin nativo do herdr (`terminal.pin {terminal, pinned}`). Medido em 2026-12-07 na bancada: vale
// para qualquer terminal, agente ou não (o Remote Control também), grava a etiqueta `herdr.pinned: "1"` no terminal
// (todo cliente do herdr vê; some quando o terminal acaba) e o `agents()` passa a trazer `pinned: true`. Uma aba está
// fixada quando um terminal dela está. Puro: as vistas passam o que leram do herdr.

import { agenteDaAba } from "./arvore.js";

/** O terminal (de `terminals()`) tem o pin do herdr. */
export const estaFixado = (term) => term?.labels?.["herdr.pinned"] === "1";

/** Os endereços dos terminais fixados. */
export const fixadosDe = (terms) => new Set((terms ?? []).filter(estaFixado).map((t) => t.address));

/** As abas fixadas primeiro (como no navegador), cada grupo na ordem do herdr. */
export const fixadasPrimeiro = (abas) => [...(abas ?? []).filter((a) => a?.fixada), ...(abas ?? []).filter((a) => !a?.fixada)];

/**
 * Os `terminal.pin` que fixam ou soltam uma aba. Fixada: solta todo terminal fixado dela. Senão: fixa o agente que fala
 * pela aba, ou o terminal focado dela.
 */
export function pinsDaAba(aba, paineis, agentes, fixados) {
  const terminais = (paineis ?? []).filter((p) => p?.tab === aba?.id && p.terminal);
  const presos = terminais.filter((p) => fixados?.has(p.terminal));
  if (presos.length) return presos.map((p) => ({ terminal: p.terminal, pinned: false }));
  const alvo = agenteDaAba(aba, agentes)?.address ?? (terminais.find((p) => p.focused) ?? terminais[0])?.terminal;
  return alvo ? [{ terminal: alvo, pinned: true }] : [];
}
