// Cópia de mod/jsmd-herdr/lib/escopo.js (um mod não importa arquivo de outro; test/copias.test.ts confere que não diverge).
// Escopo e navegação entre espaços: o que a barra mostra, para onde ir ao trocar, fechar ou seguir o foco.
import { chaveDoEspaco } from "./pastas.js";
import { aplicarOrdemGravada } from "./ordem.js";
// Tudo puro: devolve valores novos, não muda o que recebe. Não importa nada do herdr.

const porIndice = (a, b) => (a.index ?? 0) - (b.index ?? 0);

// `pastaDe(s)` devolve o id da pasta do espaço ou null; id que não existe no estado cai em "Fora de pasta".
export function grupos(estadoPastas, espacos, pastaDe) {
  const pastas = estadoPastas?.pastas ?? [];
  const existentes = new Set(pastas.map((p) => p.id));
  const porPasta = new Map(pastas.map((p) => [p.id, []]));
  const fora = [];
  for (const s of espacos ?? []) {
    const id = pastaDe(s);
    if (id != null && existentes.has(id)) porPasta.get(id).push(s);
    else fora.push(s);
  }
  const saida = pastas.map((p) => ({ pasta: p, espacos: porPasta.get(p.id).sort(porIndice) }));
  if (fora.length) saida.push({ pasta: null, espacos: fora.sort(porIndice) });
  return saida;
}

// Lista plana na ordem desenhada. Escopo null = todos; pasta dobrada continua na lista.
export function espacosDoEscopo(gs, escopo) {
  const lista = [];
  for (const g of gs) {
    if (escopo == null || g.pasta?.id === escopo) lista.push(...g.espacos);
  }
  return lista;
}

// Id do vizinho com volta. Ativo fora da lista: delta > 0 dá o primeiro, senão o último.
export function vizinho(lista, idAtivo, delta) {
  if (!lista.length) return null;
  const i = lista.findIndex((s) => s.id === idAtivo);
  if (i < 0) return (delta > 0 ? lista[0] : lista[lista.length - 1]).id;
  const n = lista.length;
  return lista[(((i + delta) % n) + n) % n].id;
}

// Como `vizinho`, mas pula os espaços de pasta dobrada (`dobrado(s)`), menos o ativo. Sem nada aberto, volta ao `vizinho`.
export function vizinhoAberto(lista, idAtivo, delta, dobrado) {
  const abertos = lista.filter((s) => s.id === idAtivo || !dobrado(s));
  return vizinho(abertos.length ? abertos : lista, idAtivo, delta);
}

// N-ésimo espaço (1..9) da lista; fora do tamanho, null.
export function enesimo(lista, n) {
  if (!Number.isInteger(n) || n < 1 || n > 9) return null;
  return lista[n - 1]?.id ?? null;
}

// Para onde ir quando o espaço ativo some: o de cima que ainda existe; se era o primeiro, o de baixo.
export function aoFechar(listaAntes, idsAgora, idAtivoAntes) {
  const vivos = new Set(idsAgora);
  if (idAtivoAntes == null || vivos.has(idAtivoAntes)) return null;
  const i = listaAntes.findIndex((s) => s.id === idAtivoAntes);
  if (i < 0) return null;
  for (let j = i - 1; j >= 0; j--) if (vivos.has(listaAntes[j].id)) return listaAntes[j].id;
  for (let j = i + 1; j < listaAntes.length; j++) if (vivos.has(listaAntes[j].id)) return listaAntes[j].id;
  return null;
}

// Troca de escopo: lembra o espaço ativo no escopo que sai e diz qual espaço selecionar no novo (id ou null).
export function trocarEscopo(estadoEscopo, novo, listaNova, ativo, chave = chaveDoEspaco) {
  const saindo = estadoEscopo.escopo ?? "*";
  const ultimo = ativo ? { ...estadoEscopo.ultimo, [saindo]: chave(ativo) } : estadoEscopo.ultimo;
  const estado = { ...estadoEscopo, escopo: novo ?? null, ultimo };
  if (ativo && listaNova.some((s) => s.id === ativo.id)) return { estado, selecionar: null };
  const lembrado = ultimo?.[novo ?? "*"];
  const alvo = (lembrado != null && listaNova.find((s) => chave(s) === lembrado)) || listaNova[0];
  return { estado, selecionar: alvo?.id ?? null };
}

// Com escopo em foco e o ativo fora dele, o escopo passa a ser a pasta do ativo (sem pasta: Todas).
export function escopoSeguindo(estadoEscopo, ativo, pastaDoAtivo) {
  if (estadoEscopo.escopo == null || !ativo) return estadoEscopo;
  const pasta = pastaDoAtivo ?? null;
  if (pasta === estadoEscopo.escopo) return estadoEscopo;
  return { ...estadoEscopo, escopo: pasta };
}

/**
 * Agentes dos espaços da lista: ordem da lista; dentro do espaço, `ordem.porEspaco[chave]` quando houver, senão chegada.
 * `chaveEspaco(s)` default = `chaveDoEspaco(s)`.
 */
export function agentesDoEscopo(agentes, lista, ordem = null, chaveEspaco = chaveDoEspaco) {
  const gravadas = ordem?.porEspaco ?? {};
  const saida = [];
  for (const s of lista) {
    const noEspaco = agentes.filter((a) => a.space === s.id);
    if (!noEspaco.length) continue;
    const chave = chaveEspaco(s);
    const chegada = noEspaco.map((a) => a.address);
    const ordenados = aplicarOrdemGravada(chegada, gravadas[chave]);
    const por = new Map(noEspaco.map((a) => [a.address, a]));
    for (const addr of ordenados) {
      const a = por.get(addr);
      if (a) saida.push(a);
    }
  }
  return saida;
}

// Endereço do próximo agente com volta. Sem focado na lista: delta > 0 dá o primeiro, senão o último.
export function proximoAgente(agentes, enderecoFocado, delta) {
  if (!agentes.length) return null;
  const i = agentes.findIndex((a) => a.address === enderecoFocado);
  if (i < 0) return (delta > 0 ? agentes[0] : agentes[agentes.length - 1]).address;
  const n = agentes.length;
  return agentes[(((i + delta) % n) + n) % n].address;
}

// Itens da fila cujo espaço está fora do escopo. `pastaDoEspacoId(idDoEspaco, item)` → id da pasta ou null (o item vai junto:
// sem espaço, ele pode levar a pasta do épico).
export function itensFora(itensDaFila, escopo, pastaDoEspacoId) {
  if (escopo == null) return [];
  return (itensDaFila ?? []).filter((it) => (pastaDoEspacoId(it.espaco, it) ?? null) !== escopo);
}

// Todas -> primeira pasta -> ... -> última -> Todas. Escopo que não existe mais conta como Todas.
export function proximoEscopo(estadoPastas, escopo) {
  const ids = (estadoPastas?.pastas ?? []).map((p) => p.id);
  const i = escopo == null ? -1 : ids.indexOf(escopo);
  return i + 1 < ids.length ? ids[i + 1] : null;
}
