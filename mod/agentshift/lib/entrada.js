// A Entrada (M3, D58/D75): itens avulsos, sem épico, por pasta. Puro: o formato e as operações; quem lê e grava o
// arquivo passa `io` ({ ler, gravar }). O arquivo é `<casa>/data/agentshift-mod/entrada/<idDaPasta>.json`, ou
// `fora.json` para "fora de pasta". Só o texto vira ticket, e só pelo clique (a vista cuida disso).
import { caminhosDe } from "./caminhos.js";

export const FORA = "fora";
export const MAX_TEXTO = 8000;
export const PASTA_DA_ENTRADA = (casa) => caminhosDe(casa).entrada;

/** O nome do arquivo de uma pasta (null = fora de pasta). Id com caractere fora de `[A-Za-z0-9._-]` é recusado. */
export function arquivoDaPasta(casa, idPasta) {
  const nome = idPasta ?? FORA;
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(nome)) throw new Error(`id de pasta inválido: ${nome}`);
  return `${PASTA_DA_ENTRADA(casa)}/${nome}.json`;
}

/** O id de pasta de um arquivo da Entrada (`.../entrada/x.json` → "x"; "fora" → null); outro caminho → undefined. */
export function pastaDoArquivo(caminho) {
  const m = /(?:^|\/)([^/]+)\.json$/.exec(String(caminho));
  if (!m) return undefined;
  return m[1] === FORA ? null : m[1];
}

const texto = (t) => (typeof t === "string" ? t.replace(/\r\n/g, "\n").trim().slice(0, MAX_TEXTO) : "");

function itemValido(i) {
  if (!i || typeof i !== "object" || typeof i.id !== "string" || !i.id) return null;
  const t = texto(i.texto);
  if (!t) return null;
  const item = { id: i.id, texto: t, criado: Number.isFinite(i.criado) ? i.criado : 0, origem: "local" };
  const p = i.promovido;
  if (p && typeof p === "object" && typeof p.epico === "string" && typeof p.ticket === "string") {
    item.promovido = { epico: p.epico, ticket: p.ticket, em: Number.isFinite(p.em) ? p.em : 0 };
  }
  return item;
}

/** O que está no arquivo (texto ou objeto), tolerante: o que não reconhece, ignora. */
export function normalizar(bruto) {
  let r = bruto;
  if (typeof r === "string") {
    try {
      r = JSON.parse(r);
    } catch {
      r = null;
    }
  }
  const vistos = new Set();
  const itens = [];
  for (const i of Array.isArray(r?.itens) ? r.itens : []) {
    const v = itemValido(i);
    if (v && !vistos.has(v.id)) {
      vistos.add(v.id);
      itens.push(v);
    }
  }
  return { v: 1, itens };
}

export const serializar = (estado) => `${JSON.stringify({ v: 1, itens: estado.itens }, null, 2)}\n`;

const novoId = (agora) => `i-${agora.toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** Acrescenta um item (texto vazio é recusado). Devolve o estado novo; `id` é o do item criado. */
export function acrescentar(estado, textoBruto, { agora = Date.now(), id = novoId(agora) } = {}) {
  const t = texto(textoBruto);
  if (!t) throw new Error("o texto está vazio");
  return { v: 1, itens: [...estado.itens, { id, texto: t, criado: agora, origem: "local" }] };
}

const achar = (estado, id) => {
  const i = estado.itens.find((x) => x.id === id);
  if (!i) throw new Error("o item não existe mais");
  return i;
};

/** Troca o texto de um item ainda não promovido. */
export function editar(estado, id, textoBruto) {
  const i = achar(estado, id);
  if (i.promovido) throw new Error("o item já virou ticket");
  const t = texto(textoBruto);
  if (!t) throw new Error("o texto está vazio");
  return { v: 1, itens: estado.itens.map((x) => (x === i ? { ...x, texto: t } : x)) };
}

export function apagar(estado, id) {
  achar(estado, id);
  return { v: 1, itens: estado.itens.filter((x) => x.id !== id) };
}

/** Marca o item como promovido a ticket (fica no arquivo, riscado). */
export function marcarPromovido(estado, id, { epico, ticket, em = Date.now() }) {
  const i = achar(estado, id);
  return { v: 1, itens: estado.itens.map((x) => (x === i ? { ...x, promovido: { epico, ticket, em } } : x)) };
}

/** Mais novos em cima. */
export const ordenados = (estado) => [...estado.itens].sort((a, b) => b.criado - a.criado);

/** O título sugerido para o ticket: a primeira linha com texto, até 80 caracteres. */
export function tituloDoTexto(t) {
  const linha = String(t ?? "").split("\n").map((l) => l.trim()).find(Boolean) ?? "Item da Entrada";
  return linha.length > 80 ? `${linha.slice(0, 79).trimEnd()}…` : linha;
}

/**
 * Lê o arquivo, aplica `f` (estado → estado novo) e grava com o texto lido como esperado. Se o arquivo mudou por fora
 * entre a leitura e a gravação (recusa), relê e tenta de novo uma vez. Devolve `{ estado, bruto }` (o gravado).
 * `io`: { ler(caminho) → string|null, gravar(caminho, texto, esperado) }.
 */
export async function mudar(io, caminho, f) {
  for (let tentativa = 0; ; tentativa++) {
    const bruto = await io.ler(caminho);
    const novo = f(normalizar(bruto));
    const saida = serializar(novo);
    try {
      await io.gravar(caminho, saida, bruto ?? null);
      return { estado: novo, bruto: saida };
    } catch (e) {
      if (tentativa >= 1) throw e;
    }
  }
}

/** Só leitura: `{ estado, bruto }` (arquivo ausente = vazio). */
export async function ler(io, caminho) {
  const bruto = await io.ler(caminho);
  return { estado: normalizar(bruto), bruto: bruto ?? null };
}
