// Resolver se e como arquivar uma sessão (id do argv ou da lista de sessões). Puro.
import { PROGRAMAS } from "./sessoes.js";

const ID = /^[A-Za-z0-9_-]{1,80}$/;

/** O id de retomada no argv do terminal, se já estiver lá. */
export function idDoArgv(argv) {
  if (!Array.isArray(argv)) return null;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--resume" && typeof argv[i + 1] === "string" && ID.test(argv[i + 1])) return argv[i + 1];
    if (argv[i] === "resume" && typeof argv[i + 1] === "string" && ID.test(argv[i + 1])) return argv[i + 1];
  }
  return null;
}

/** `claude` | `codex` se o programa pode arquivar nesta máquina; senão null. */
export function programaArquivavel(programa, remoto) {
  if (remoto) return null;
  const chave = programa?.key ?? (typeof programa?.name === "string" ? programa.name.toLowerCase() : "");
  return PROGRAMAS.some((p) => p.chave === chave) ? chave : null;
}

/** Candidatas para arquivar: casa pelo título; com ambiguidade devolve até 3 mais recentes. */
export function candidatas(lista, titulo) {
  const limpa = (Array.isArray(lista) ? lista : []).filter((s) => s && typeof s.id === "string" && ID.test(s.id));
  const t = String(titulo ?? "").replace(/\s+/g, " ").trim().toLowerCase();
  if (!t) return limpa.slice(0, 3);
  const iguais = limpa.filter((s) => String(s.titulo ?? "").toLowerCase() === t)
    .sort((a, b) => (b.quando ?? 0) - (a.quando ?? 0));
  if (iguais.length) return iguais.slice(0, 3);
  const parecidos = limpa.filter((s) => String(s.titulo ?? "").toLowerCase().includes(t));
  if (parecidos.length) return parecidos.slice(0, 3);
  return limpa.slice(0, 3);
}

export function precisaEscolher(cands) {
  return Array.isArray(cands) && cands.length > 1;
}