// Fechar com confirmação (como o `close-plan` do over9k): quando perguntar e o que dizer. Tudo puro.
// `agentes`: os de `agents()` do herdr (`address`, `tab`, `space`, `status`). Alvo: { terminal } | { tab } | { space }.

const OCUPADO = new Set(["working", "blocked"]);

/** Os agentes que o fechamento do alvo encerra. */
export function alcancados(agentes, alvo) {
  const lista = Array.isArray(agentes) ? agentes : [];
  if (alvo?.terminal != null) return lista.filter((a) => a.address === alvo.terminal);
  if (alvo?.tab != null) return lista.filter((a) => a.tab === alvo.tab);
  if (alvo?.space != null) return lista.filter((a) => a.space === alvo.space);
  return [];
}

/** Pergunta se algum agente alcançado trabalha ou espera você, ou se é um espaço inteiro. Terminal e aba ociosos fecham direto. */
export function precisaConfirmar(agentes, alvo) {
  if (alvo?.space != null) return true;
  return alcancados(agentes, alvo).some((a) => OCUPADO.has(a.status));
}

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

/** O texto do diálogo: a pergunta, o que termina e quantos ainda trabalham ou esperam. `nome`: o nome do alvo, se houver. */
/** @param {any[]} agentes @param {any} alvo @param {string} [nome] */
export function textoDaConfirmacao(agentes, alvo, nome = undefined) {
  const quem = alvo?.space != null ? "o espaço" : alvo?.tab != null ? "a aba" : "o terminal";
  const pergunta = `Fechar ${quem}${nome ? ` "${nome}"` : ""}?`;
  const ags = alcancados(agentes, alvo);
  if (!ags.length) return `${pergunta} Tudo o que roda nele termina.`;
  const trabalhando = ags.filter((a) => a.status === "working").length;
  const esperando = ags.filter((a) => a.status === "blocked").length;
  const estados = [trabalhando && `${plural(trabalhando, "trabalhando", "trabalhando")}`, esperando && `${esperando} esperando você`].filter(Boolean);
  const fim = `Isto encerra ${plural(ags.length, "agente", "agentes")}${estados.length ? ` (${estados.join(", ")})` : ""}.`;
  return `${pergunta} ${fim}`;
}

/** Texto do diálogo ao arquivar sessão ocupada; ocioso não pergunta. */
export function textoArquivar(nome, estado) {
  const n = nome ? `"${nome}"` : "Esta sessão";
  if (estado === "blocked") return `${n} está esperando você. Encerrar e arquivar a sessão?`;
  if (estado === "working") return `${n} ainda está trabalhando. Encerrar e arquivar a sessão?`;
  return null;
}
