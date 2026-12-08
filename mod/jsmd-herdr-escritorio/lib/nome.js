// Cópia de mod/jsmd-herdr/lib/nome.js (um mod não importa arquivo de outro; test/copias.test.ts confere que não diverge).
// Só a aba do topo corta por letras (as abas dividem a largura); as linhas da barra cortam pela largura (`truncate`).
export const MAX_NOME = { aba: 20 };

// Medido em 2026-12-04 (test/fixtures/u0, teste REAL de test/bancada/nome.test.ts): o Claude Code põe "Claude Code"
// até a primeira mensagem e depois o título que ele dá à sessão, sem símbolo na frente; o Codex põe o nome da pasta e
// depois "<primeira mensagem> | <pasta>". Os prefixos abaixo vêm da referência herdr-pets (outras versões e programas).
const PREFIXOS = ["[ ! ]", "[ . ]", "✦", "⠋", "✋", "⏳"];
const ENDERECO = /^(?:[^/\s]+\/)?t\d+$/u;
const PROMPT = /^[\w.-]+@[\w.-]+(?:$|[:\s])/u;

/**
 * Nome de sessão no título do terminal, quando ele identifica algo além do próprio programa. `pasta`: a do painel,
 * quando se sabe; o título que é só o nome dela não é nome de sessão, e o " | <pasta>" do fim (Codex) sai.
 * @param {unknown} titulo
 * @param {{ name?: string, key?: string } | null | undefined} programa
 * @param {string | null} [pasta]
 */
export function tituloUtil(titulo, programa, pasta = null) {
  if (typeof titulo !== "string") return null;
  let nome = titulo.trim();
  for (;;) {
    const prefixo = PREFIXOS.find((p) => nome.startsWith(p));
    if (!prefixo) break;
    nome = nome.slice(prefixo.length).replace(/^\uFE0F?\s*(?:[-–—](?:\s+|$))?/u, "");
  }
  const base = typeof pasta === "string" ? pasta.replace(/\/+$/u, "").split("/").pop() : "";
  if (base) {
    if (nome === base) return null;
    if (nome.endsWith(` | ${base}`)) nome = nome.slice(0, -base.length - 3).trimEnd();
  }
  if (!nome || /^[~/]/u.test(nome) || ENDERECO.test(nome) || PROMPT.test(nome)) return null;
  const minusculo = nome.toLowerCase();
  return minusculo === programa?.name?.toLowerCase() || minusculo === programa?.key?.toLowerCase() ? null : nome;
}

/** O limite inclui a reticência e preserva os pontos de código do começo (onde fica o ticket). */
export function nomeCurto(nome, max) {
  const letras = [...nome];
  if (letras.length <= max) return nome;
  if (max <= 0) return "";
  return letras.slice(0, max - 1).join("").trimEnd() + "…";
}

/** Nome inteiro para a dica comum às abas e linhas de agente. `extra` ("fixada") vai nos parênteses, depois do programa. */
export const nomeComPrograma = (nome, programa, extra = null) => {
  const partes = [programa?.name && programa.name !== nome ? programa.name : null, extra].filter(Boolean);
  return partes.length ? `${nome} (${partes.join(", ")})` : nome;
};
