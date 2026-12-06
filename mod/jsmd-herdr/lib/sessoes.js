// Puro: lê o que o script `scripts/sessoes.mjs` devolve e prepara as linhas do menu "Retomar sessão".
// Nada aqui toca a plataforma; a vista `novo` roda o script e passa a saída para cá.

export const MAX_POR_PROGRAMA = 20;
export const PROGRAMAS = [
  { chave: "claude", nome: "Claude", argv: (id) => ["claude", "--resume", id] },
  { chave: "codex", nome: "Codex", argv: (id) => ["codex", "resume", id] },
];

/** O argv de retomada de uma sessão, ou null se o programa ou o id não servem. */
export function argvDeRetomada(chave, id) {
  const p = PROGRAMAS.find((x) => x.chave === chave);
  return p && typeof id === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(id) ? p.argv(id) : null;
}

const limpa = (lista) => (Array.isArray(lista) ? lista : [])
  .filter((s) => s && typeof s.id === "string" && s.id)
  .map((s) => ({ id: s.id, titulo: typeof s.titulo === "string" ? s.titulo : "", quando: Number.isFinite(s.quando) ? s.quando : 0 }))
  .sort((a, b) => b.quando - a.quando)
  .slice(0, MAX_POR_PROGRAMA);

/**
 * Lê o stdout do script. Devolve `{ estado, claude, codex, cortado }`; estado: "ok" (há sessões), "vazio" (nenhuma),
 * "invalido" (a saída não é o que se espera). Nunca lança.
 */
export function lerSessoes(stdout) {
  let o;
  try { o = JSON.parse(String(stdout ?? "")); } catch { o = null; }
  if (!o || typeof o !== "object" || Array.isArray(o) || (!Array.isArray(o.claude) && !Array.isArray(o.codex))) {
    return { estado: "invalido", claude: [], codex: [], cortado: false };
  }
  const claude = limpa(o.claude), codex = limpa(o.codex);
  return { estado: claude.length + codex.length ? "ok" : "vazio", claude, codex, cortado: o.cortado === true };
}

/** Texto do título: o dado, ou um aviso quando a sessão não tem texto. Corta com reticências. */
export function tituloCurto(titulo, max = 44) {
  const t = String(titulo ?? "").replace(/\s+/g, " ").trim();
  if (!t) return "(sem título)";
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

/** "agora", "5 min", "3 h", "2 d", "4 sem": a idade de `quando` (ms) em `agora`. */
export function idade(quando, agora = Date.now()) {
  const s = Math.max(0, Math.floor((agora - quando) / 1000));
  if (s < 60) return "agora";
  if (s < 3600) return `${Math.floor(s / 60)} min`;
  if (s < 86400) return `${Math.floor(s / 3600)} h`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)} d`;
  return `${Math.floor(s / (7 * 86400))} sem`;
}
