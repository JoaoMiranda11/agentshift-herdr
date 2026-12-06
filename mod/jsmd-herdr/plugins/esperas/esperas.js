// As esperas do `~/.claude/orchestration/delegate.sh`: quando um agente bate na cota, o delegate grava em
// `state/<agente>.cooldown` a época (em segundos) em que ele volta, e pula o agente até lá. Porte de
// `esperaDoDelegate` de `daemon/src/provedores.ts` (`main`). A pasta é a do daemon, `dirname(delegate.sh)/state`; o
// `$DELEGATE_STATE` não chega ao mod. Quais agentes: os dos provedores instalados (`ctx.agentes()` no `plugin.js`).

export const pastaDasEsperas = (casa) => `${casa}/.claude/orchestration/state`;

/** O texto de um `.cooldown` → até quando (ms), se ainda está em espera; senão undefined. */
export function lerEspera(texto, agora) {
  if (typeof texto !== "string") return undefined;
  const s = Number(texto.trim());
  return texto.trim() && Number.isFinite(s) && s * 1000 > agora ? s * 1000 : undefined;
}
