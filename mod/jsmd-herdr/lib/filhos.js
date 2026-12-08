// Chats filhos na barra: quem fica aninhado sob o pai, ordem, tipo (subagente ou relato), promoção e recolhimento.
// Puro: lê `terminals()`, `agents()` e `jsmd-herdr.filhos` já montados; quem grava é `mudarFilhos` (vistas/estado.js).

import { tituloUtil } from "./nome.js";

const V = 1;
const ROTULO_PAPEL = "jsmd-herdr.papel";
const PAPEL_RELATO = "relato";

/** O estado gravado, corrigido. */
export function lerFilhos(raw) {
  const r = raw && typeof raw === "object" ? raw : {};
  const lista = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string") : []);
  return { v: V, promovidos: lista(r.promovidos), dobrados: lista(r.dobrados), comPainelNosso: lista(r.comPainelNosso) };
}

/** Endereços mortos saem (como `limparOrdem`). `vivos`: endereços de terminais vivos. */
export function limparFilhos(estado, vivos) {
  const filtrar = (xs) => xs.filter((a) => vivos.has(a));
  const promovidos = filtrar(estado.promovidos);
  const dobrados = filtrar(estado.dobrados);
  const comPainelNosso = filtrar(estado.comPainelNosso);
  if (promovidos.length === estado.promovidos.length && dobrados.length === estado.dobrados.length
    && comPainelNosso.length === estado.comPainelNosso.length) return estado;
  return { v: V, promovidos, dobrados, comPainelNosso };
}

export function terminalVivo(t) {
  return t && t.state !== "finished";
}

/** Subagente ou agente de relato (`jsmd-herdr.papel=relato`). */
export function tipoDoFilho(term) {
  const labels = term?.labels && typeof term.labels === "object" ? term.labels : {};
  return labels[ROTULO_PAPEL] === PAPEL_RELATO ? "relato" : "sub";
}

/**
 * Quem fica sob quem na barra. Medido (pesquisa 6.17): filho em segundo plano não vem em `agents()`, só em
 * `terminals()`; ao ganhar aba (`terminal.keep`) passa a vir em `agents()`.
 * - Principal: terminal sem pai vivo, ou promovido que já ganhou a aba (está em `agentes`).
 * - Os outros ficam sob o ancestral principal mais próximo (o neto, sob o avô), se esse ancestral é um agente da barra;
 *   senão ficam de fora, como antes. Promovido que ainda não tem aba (ou que não informa estado e por isso nunca vem
 *   em `agents()`) continua sob o pai, marcado `promovido`: é dali que se desfaz.
 * Devolve `{ filhosPorPai: Map<pai, [{ term, promovido }]>` na ordem de criação, `aninhados: Set`, `paiDe: Map` e
 * `porEndereco: Map` dos vivos `}`.
 */
export function arvoreDeFilhos(terminais, agentes, estado) {
  const promovidos = new Set(estado.promovidos);
  const vivos = (terminais ?? []).filter(terminalVivo);
  const porEndereco = new Map(vivos.map((t) => [t.address, t]));
  const naBarra = new Set((agentes ?? []).map((a) => a.address));
  const principal = (t) => !t.parent || !porEndereco.has(t.parent) || (promovidos.has(t.address) && naBarra.has(t.address));
  const aninhados = new Set();
  const paiDe = new Map();
  const filhosPorPai = new Map();
  const criado = (t) => (Number.isFinite(t.created_ms) ? t.created_ms : Infinity);
  for (const t of [...vivos].sort((a, b) => criado(a) - criado(b))) {
    if (principal(t)) continue;
    const vistos = new Set([t.address]); // `parent` em círculo não prende o desenho
    let pai = porEndereco.get(t.parent);
    while (pai && !principal(pai) && !vistos.has(pai.address)) {
      vistos.add(pai.address);
      pai = porEndereco.get(pai.parent);
    }
    if (!pai || !principal(pai) || !naBarra.has(pai.address)) continue;
    aninhados.add(t.address);
    paiDe.set(t.address, pai.address);
    if (!filhosPorPai.has(pai.address)) filhosPorPai.set(pai.address, []);
    filhosPorPai.get(pai.address).push({ term: t, promovido: promovidos.has(t.address) });
  }
  return { filhosPorPai, aninhados, paiDe, porEndereco };
}

/**
 * O espaço do pai de um filho: o do ancestral que está na barra (o mesmo de `arvoreDeFilhos`), ou null. É para onde o
 * filho promovido vai (HERDR-115, decisão 9 da spec `espaco-do-chat`), não para o espaço à frente.
 * @returns {string | null}
 */
export function espacoDoPai(terminais, agentes, estado, terminal) {
  const { paiDe } = arvoreDeFilhos(terminais, agentes, estado);
  const pai = paiDe.get(terminal);
  return (pai && (agentes ?? []).find((a) => a.address === pai)?.space) || null;
}

/**
 * Agentes que ganham linha própria na barra: os que não estão sob um pai.
 * @param {any[]} agentes
 * @param {Set<string>} aninhados
 */
export function agentesVisiveis(agentes, aninhados) {
  return (agentes ?? []).filter((a) => !aninhados.has(a.address));
}

/**
 * Os filhos sob um pai que esperam a pessoa, na forma que `reconciliar` (lib/fila.js) lê um agente: entram em
 * Notificações no espaço do pai. Só a espera: o "finalizado" de um filho é assunto do pai dele, que o herdr avisa.
 * `fundo`: sem painel, o clique espia (`terminal.peek`) em vez de focar.
 */
export function filhosQueEsperam(terminais, agentes, estado) {
  const { aninhados, paiDe, porEndereco } = arvoreDeFilhos(terminais, agentes, estado);
  const espacoDe = new Map((agentes ?? []).map((a) => [a.address, a.space ?? null]));
  return [...aninhados].map((e) => porEndereco.get(e)).filter((t) => t.status === "blocked" && !espacoDe.has(t.address))
    .map((t) => ({ address: t.address, status: "blocked", space: espacoDe.get(paiDe.get(t.address)) ?? null, fundo: true }));
}

export function paiDobrado(estado, enderecoPai) {
  return estado.dobrados.includes(enderecoPai);
}

export function alternarDobrarFilhos(estado, enderecoPai) {
  const set = new Set(estado.dobrados);
  if (set.has(enderecoPai)) set.delete(enderecoPai);
  else set.add(enderecoPai);
  return { ...estado, v: V, dobrados: [...set] };
}

export function promoverFilho(estado, endereco) {
  const promovidos = estado.promovidos.includes(endereco) ? estado.promovidos : [...estado.promovidos, endereco];
  return { ...estado, v: V, promovidos };
}

export function voltarAFilho(estado, endereco) {
  return { ...estado, v: V, promovidos: estado.promovidos.filter((x) => x !== endereco) };
}

export function marcarPainelNosso(estado, endereco) {
  if (estado.comPainelNosso.includes(endereco)) return estado;
  return { ...estado, v: V, comPainelNosso: [...estado.comPainelNosso, endereco] };
}

export function desmarcarPainelNosso(estado, endereco) {
  return { ...estado, v: V, comPainelNosso: estado.comPainelNosso.filter((x) => x !== endereco) };
}

/**
 * O nome de um filho: o título útil que ele pôs no terminal (lib/nome.js), o nome dado no `hc run`, o programa.
 * @param {any} term
 * @param {any} [agente]
 */
export function nomeDoFilho(term, agente = null) {
  if (agente?.pane_name) return agente.pane_name;
  const pasta = term?.cwd ?? null;
  return tituloUtil(agente?.title, agente?.program ?? term?.program, pasta) ?? tituloUtil(term?.title, term?.program, pasta)
    ?? (term?.name || agente?.program?.name || term?.program?.name || "Terminal");
}

/**
 * Estado NOSSO de um filho (o vocabulário de `estadoNosso`, lib/arvore.js): com aba, o do agente e do item da fila;
 * em segundo plano, o que o terminal informa. O `done` de quem está em segundo plano não vira "finalizado" para a
 * pessoa (ver `filhosQueEsperam`): fica parado.
 */
export function estadoDoFilho(term, agente, item, estadoNossoDe) {
  if (agente) return estadoNossoDe(item, agente);
  if (item || term?.status === "error" || term?.status === "blocked") return "blocked";
  return term?.status === "working" ? "working" : null;
}

/** De quem é o filho, para a linha dele em Notificações: "subagente de {pai} · {espaço}". */
export function origemDoFilho(term, nomePai, espacoNome) {
  const papel = tipoDoFilho(term) === "relato" ? "relato" : "subagente";
  return [`${papel} de ${nomePai}`, espacoNome].filter(Boolean).join(" · ");
}

/** O terminal está num painel (o de quem roda em segundo plano não está). */
export function temPainel(endereco, paineis) {
  return (paineis ?? []).some((p) => p?.terminal === endereco);
}
