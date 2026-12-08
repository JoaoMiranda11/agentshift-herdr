// O espaço de um chat (HERDR-115, spec `docs/specs/espaco-do-chat`). Puro: a ponte (`vistas/estado.js`,
// `moverParaEspaco`) roda o `hc` e os comandos.
//
// Medido (pesquisa 6.29): um terminal que ganha os rótulos `herdr.space=<id>` e `herdr.tab=<id novo>` depois de nascer
// é adotado numa aba nova daquele espaço, sem tirar o foco de onde ele está; com painel, só o rótulo não move (antes,
// `terminal.park`); a aba nasce sem nome (o número) e o `tab.rename` pelo id dá o nome. O `terminal.keep` não aceita
// espaço: põe a aba no espaço à frente, que era o bug.

export const ROTULO_DO_ESPACO = "herdr.space";
export const ROTULO_DA_ABA = "herdr.tab";

/**
 * O espaço desta máquina da pasta `pasta` (id), o ativo primeiro (a ordem de `ondeNasceOGestor`), ou null.
 * `espacos`: `spaces()`; `info.get(id)?.pasta`: a pasta do espaço (a cena).
 * @param {{ pasta: string | null | undefined, espacos?: any[], info?: Map<string, any> }} p
 * @returns {string | null}
 */
export function espacoDaPasta({ pasta, espacos = [], info = new Map() }) {
  if (!pasta) return null;
  const daPasta = (espacos ?? []).filter((s) => s && !s.machine && info.get(s.id)?.pasta === pasta);
  return (daPasta.find((s) => s.active) ?? daPasta[0])?.id ?? null;
}

/**
 * Os espaços desta máquina para o menu "Mover para o espaço…": os da pasta `pasta` primeiro, depois os outros, cada
 * grupo na ordem do herdr; sem o espaço `atual` (onde o chat já está). `[{ id, nome, daPasta }]`.
 * @param {{ pasta?: string | null, espacos?: any[], info?: Map<string, any>, atual?: string | null }} p
 */
export function ordemDosEspacos({ pasta = null, espacos = [], info = new Map(), atual = null }) {
  const locais = (espacos ?? []).filter((s) => s && !s.machine && s.id !== atual);
  const daPasta = (s) => Boolean(pasta) && info.get(s.id)?.pasta === pasta;
  return [...locais.filter(daPasta), ...locais.filter((s) => !daPasta(s))].map((s) => ({ id: s.id, nome: s.name ?? s.id, daPasta: daPasta(s) }));
}

/** Um id de aba nosso (o herdr adota um id desconhecido como aba nova). `sorte`: letras e dígitos. */
export const idDeAba = (agora, sorte) => `tbjh${Math.floor(agora).toString(36)}${String(sorte).replace(/[^a-z0-9]/g, "")}`;

/** Os argumentos do `hc` que põem o terminal numa aba nova `aba` do espaço `espaco`. */
export const argsDoRotulo = (terminal, espaco, aba) => ["label", terminal, `${ROTULO_DO_ESPACO}=${espaco}`, `${ROTULO_DA_ABA}=${aba}`];

/**
 * Os pedidos de aba (aba → `{ terminal, nome, focar, desde }`) cujo terminal já tem painel na aba pedida (`prontos`:
 * falta dar o nome e, se pedido, o foco) e os que passaram do prazo sem aparecer (`vencidos`).
 */
export function pedidosProntos(pedidos, paineis, agora, prazoMs) {
  const prontos = [];
  const vencidos = [];
  for (const [aba, p] of pedidos) {
    if ((paineis ?? []).some((x) => x?.terminal === p.terminal && x?.tab === aba)) {
      prontos.push({ aba, terminal: p.terminal, nome: p.nome ?? null, focar: Boolean(p.focar) });
    } else if (agora - p.desde > prazoMs) vencidos.push(aba);
  }
  return { prontos, vencidos };
}
