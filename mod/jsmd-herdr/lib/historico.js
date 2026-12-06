// O histórico de foco: os terminais que tiveram o foco, do mais recente ao mais antigo, sem repetir, com um cursor
// para voltar e avançar como no navegador. `lista[cursor]` é onde a pessoa está; o que fica antes do cursor (índices
// menores) é o "avançar". Focar outro terminal depois de voltar corta o "avançar" e põe o novo na frente. Terminal que
// fechou não sai da lista: voltar e avançar o pulam. Puro: o `topo` alimenta e publica (`jsmd-herdr.historico`).

export const CHAVE = "jsmd-herdr.historico";

/** @typedef {{ v: number, lista: string[], cursor: number }} Historico */
/** @typedef {{ indice: number, terminal: string, passando: string[] }} Ida */
/** @typedef {(terminal: string) => boolean} Vivo */
export const LIMITE = 50;

/** O histórico guardado em `shared`, saneado. Vazio: `{ v: 1, lista: [], cursor: 0 }`. */
export function lerHistorico(raw) {
  const r = raw && typeof raw === "object" ? raw : {};
  const lista = [...new Set((Array.isArray(r.lista) ? r.lista : []).filter((t) => typeof t === "string" && t))].slice(0, LIMITE);
  const c = Number.isInteger(r.cursor) ? r.cursor : 0;
  return { v: 1, lista, cursor: lista.length ? Math.min(Math.max(c, 0), lista.length - 1) : 0 };
}

/** Onde a pessoa está, ou null. */
export const atual = (h) => h.lista[h.cursor] ?? null;

/**
 * O foco chegou a `terminal`. Se é onde o cursor já está, devolve o mesmo objeto (nada a publicar). Senão corta o
 * "avançar", tira a ocorrência antiga e põe o terminal na frente, com o cursor nele.
 */
export function visitar(h, terminal, limite = LIMITE) {
  if (!terminal || atual(h) === terminal) return h;
  const resto = h.lista.slice(h.cursor).filter((t) => t !== terminal);
  return { v: 1, lista: [terminal, ...resto].slice(0, limite), cursor: 0 };
}

// `vivo(terminal)`: o terminal ainda existe. Anda de `de` na direção dada (+1 = mais antigo) até um vivo que não é
// o de agora.
function andar(h, de, direcao, vivo) {
  const aqui = atual(h);
  for (let i = de + direcao; i >= 0 && i < h.lista.length; i += direcao) {
    const t = h.lista[i];
    if (t !== aqui && vivo(t)) return { indice: i, terminal: t };
  }
  return null;
}

/** O terminal anterior (mais antigo) ainda vivo: `{ indice, terminal }` ou null. */
export const anterior = (/** @type {Historico} */ h, /** @type {Vivo} */ vivo = () => true) => andar(h, h.cursor, 1, vivo);
/** O seguinte (o "avançar") ainda vivo: `{ indice, terminal }` ou null. */
export const seguinte = (/** @type {Historico} */ h, /** @type {Vivo} */ vivo = () => true) => andar(h, h.cursor, -1, vivo);

/** O cursor vai para `indice` (a pessoa chegou lá por voltar ou avançar): a lista não muda. */
export const irPara = (h, indice) => (indice === h.cursor || indice < 0 || indice >= h.lista.length ? h : { ...h, cursor: indice });

/**
 * Voltar ou avançar (`direcao` -1 = voltar, +1 = avançar) pedido agora, com uma ida ainda a caminho (`indo`) ou não.
 * Devolve a ida nova `{ terminal, indice, passando }` ou null (não há para onde ir). O cursor só muda quando o foco
 * chegar (`observar`): até lá, o foco em algum terminal de `passando` (de onde se saiu) não conta como visita.
 * @param {Historico} h @param {number} direcao @param {Vivo} [vivo] @param {Ida | null} [indo] @returns {Ida | null}
 */
export function pedirIda(h, direcao, vivo = () => true, indo = null) {
  const base = indo ? { ...h, cursor: indo.indice } : h;
  const alvo = direcao < 0 ? anterior(base, vivo) : seguinte(base, vivo);
  if (!alvo) return null;
  const passando = [...new Set([...(indo?.passando ?? []), atual(h), indo?.terminal].filter(Boolean))];
  return { ...alvo, passando };
}

/**
 * O que o foco de agora faz ao histórico: `{ historico, indo }`. Sem ida a caminho, é uma visita. Com ida: chegar ao
 * alvo move o cursor; estar ainda num terminal de onde se saiu espera; qualquer outro foco desiste da ida e é visita.
 * @param {Historico} h @param {string | null | undefined} terminal @param {Ida | null} [indo]
 * @returns {{ historico: Historico, indo: Ida | null }}
 */
export function observar(h, terminal, indo = null) {
  if (!terminal) return { historico: h, indo };
  if (indo) {
    if (terminal === indo.terminal) {
      const chegou = h.lista[indo.indice] === terminal ? irPara(h, indo.indice) : visitar(h, terminal);
      return { historico: chegou, indo: null };
    }
    if (indo.passando.includes(terminal)) return { historico: h, indo };
  }
  return { historico: visitar(h, terminal), indo: null };
}

/**
 * Os agentes na ordem do mais recente: o de agora primeiro, depois os outros na ordem do histórico, e os nunca focados
 * por último, na ordem em que vieram. `agentes`: `{ address }`.
 * @template {{ address: string }} A
 * @param {A[] | null | undefined} agentes @param {Historico} h @returns {A[]}
 */
export function porRecencia(agentes, h) {
  const aqui = atual(h);
  const ordem = aqui ? [aqui, ...h.lista.filter((t) => t !== aqui)] : h.lista;
  const posicao = new Map(ordem.map((t, i) => [t, i]));
  const n = ordem.length;
  return (agentes ?? []).map((a, i) => ({ a, i, p: posicao.get(a.address) ?? n }))
    .sort((x, y) => x.p - y.p || x.i - y.i).map((x) => x.a);
}
