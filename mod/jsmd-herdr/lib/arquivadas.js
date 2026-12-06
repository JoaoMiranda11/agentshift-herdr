// Sessões encerradas e guardadas para retomar (`jsmd-herdr.arquivadas`). Puro.
import { argvDeRetomada } from "./sessoes.js";

export const MAX_POR_ESPACO = 50;
export const MAX_VISIVEIS = 10;

const ID = /^[A-Za-z0-9_-]{1,80}$/;
const txt = (v) => typeof v === "string" && v !== "";

function normalizarEntrada(e) {
  if (!e || typeof e !== "object") return null;
  const programa = e.programa === "claude" || e.programa === "codex" ? e.programa : null;
  const id = typeof e.id === "string" && ID.test(e.id) ? e.id : null;
  if (!programa || !id) return null;
  return {
    programa,
    id,
    titulo: String(e.titulo ?? "").slice(0, 200),
    pasta: txt(e.pasta) ? e.pasta : null,
    quando: Number.isFinite(e.quando) ? e.quando : Date.now(),
  };
}

/** @typedef {{ programa: "claude"|"codex", id: string, titulo: string, pasta: string|null, quando: number }} EntradaArquivada */

/** Lê o blob gravado. */
export function lerArquivadas(raw) {
  const r = raw && typeof raw === "object" ? raw : {};
  const porEspaco = {};
  if (r.porEspaco && typeof r.porEspaco === "object" && !Array.isArray(r.porEspaco)) {
    for (const [chave, lista] of Object.entries(r.porEspaco)) {
      if (typeof chave !== "string") continue;
      const itens = (Array.isArray(lista) ? lista : []).map(normalizarEntrada).filter(Boolean)
        .sort((a, b) => b.quando - a.quando).slice(0, MAX_POR_ESPACO);
      if (itens.length) porEspaco[chave] = itens;
    }
  }
  const abertas = {};
  if (r.abertas && typeof r.abertas === "object" && !Array.isArray(r.abertas)) {
    for (const [chave, v] of Object.entries(r.abertas)) {
      if (typeof chave !== "string" || !v || typeof v !== "object") continue;
      abertas[chave] = { arquivadas: v.arquivadas === true, guardadas: v.guardadas === true };
    }
  }
  return { v: 1, porEspaco, abertas };
}

export function listaNoEspaco(estado, chave) {
  return estado.porEspaco[chave] ?? [];
}

export function visiveisNoEspaco(estado, chave) {
  return listaNoEspaco(estado, chave).slice(0, MAX_VISIVEIS);
}

export function secaoAberta(estado, chave, qual) {
  return estado.abertas[chave]?.[qual] === true;
}

export function alternarSecao(estado, chave, qual) {
  const atual = estado.abertas[chave] ?? { arquivadas: false, guardadas: false };
  const prox = { ...atual, [qual]: !atual[qual] };
  const abertas = { ...estado.abertas, [chave]: prox };
  if (!prox.arquivadas && !prox.guardadas) {
    const { [chave]: _fora, ...resto } = abertas;
    return { ...estado, abertas: resto };
  }
  return { ...estado, abertas };
}

/** Grava uma sessão arquivada no espaço (no topo, sem duplicar o mesmo id). */
export function arquivar(estado, chaveEspaco, entrada, agora = Date.now()) {
  const e = normalizarEntrada({ ...entrada, quando: entrada?.quando ?? agora });
  if (!e || !chaveEspaco) return estado;
  const antes = listaNoEspaco(estado, chaveEspaco).filter((x) => x.id !== e.id);
  const lista = [e, ...antes].slice(0, MAX_POR_ESPACO);
  return { ...estado, porEspaco: { ...estado.porEspaco, [chaveEspaco]: lista } };
}

export function esquecer(estado, chaveEspaco, id) {
  const lista = listaNoEspaco(estado, chaveEspaco).filter((x) => x.id !== id);
  const porEspaco = { ...estado.porEspaco };
  if (lista.length) porEspaco[chaveEspaco] = lista;
  else delete porEspaco[chaveEspaco];
  return { ...estado, porEspaco };
}

export function argvDeEntrada(entrada) {
  return argvDeRetomada(entrada.programa, entrada.id);
}