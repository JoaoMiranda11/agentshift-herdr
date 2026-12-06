// Quem está na sala do escritório (M6-e, B11): os agentes do herdr nos espaços do escopo da barra, agrupados por espaço
// (a cena, `cena.js`, os põe nas ilhas), com o estado NOSSO (o da fila "Precisa de você" do núcleo, lida do `shared`, só leitura). Puro: recebe o que a vista
// leu do herdr e do `shared` e devolve a cena; não importa a plataforma.
//
// Lê do núcleo só as chaves que já existem: `agentshift.pastas`, `agentshift.escopo` e `agentshift.fila` (e, na janela
// flutuante, `agentshift.plugins.ultimo`, para se fechar antes de ser removido). As regras de
// pasta são as do núcleo (as cópias em `pastas.js` e `escopo.js`), sem a regra por repositório: ela pede o cache
// `agentshift.repos`, que o escritório não lê.
import { caminhoDoEspaco, lerPastas, pastaDoEspaco } from "./pastas.js";
import { espacosDoEscopo, grupos } from "./escopo.js";
import { nomeDoAgente } from "./arvore.js";
import { destino, ordenar } from "./fila.js";

/**
 * As chaves do núcleo que o escritório lê (nunca grava): as três da sala e, só na janela flutuante, o aviso que o
 * gerenciador publica antes de gravar (`plugins.ultimo`, pesquisa 6.15.7): removendo o escritório, a janela se fecha antes
 * de a pasta do mod sumir (pesquisa 6.21.10).
 */
export const DO_NUCLEO = Object.freeze({ pastas: "agentshift.pastas", escopo: "agentshift.escopo", fila: "agentshift.fila", ultimo: "agentshift.plugins.ultimo" });

/**
 * O gerenciador avisou, há menos de um minuto, que está removendo o escritório (`agentshift.plugins.ultimo`, estado
 * "aplicando"). O aviso fica no `shared` depois (a faixa do resultado): velho, não fecha mais nada.
 */
export const removendoOEscritorio = (u, agora = Date.now()) => objeto(u) && u.acao === "remover" && u.estado === "aplicando"
  && Array.isArray(u.ids) && u.ids.includes("escritorio") && Number.isFinite(u.em) && agora - u.em < 60_000 && agora - u.em > -60_000;
/** O estado próprio do escritório no `shared`. */
export const PROPRIAS = Object.freeze({
  modo: "agentshift-escritorio.modo", // "centro" | "pip": onde a sala está
  tamanho: "agentshift-escritorio.tamanho", // "P" | "M" | "G": o da janela flutuante
  assentos: "agentshift-escritorio.assentos", // { desk: terminal -> mesa } (a vaga do estado fica na vista, cena.js)
  dispensados: "agentshift-escritorio.dispensados", // chaves `terminal@desde` dos "terminou" dispensados
});

/** Os estados de uma pessoa na sala, do mais urgente ao mais calmo. */
export const ESTADOS = Object.freeze(["erro", "espera", "confianca", "pronto", "trabalhando", "ocioso"]);
const DA_FILA = { bloqueio: "espera", confianca: "confianca", erro: "erro", pronto: "pronto" };
/** Os estados que contam como "Espera N" (precisa de você). */
export const ESPERA = new Set(["espera", "confianca", "erro"]);

const objeto = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/** O escopo da barra (id de pasta) ou null ("Todas"). */
export const lerEscopo = (raw) => (objeto(raw) && typeof raw.escopo === "string" ? raw.escopo : null);

/** Os itens válidos da fila do núcleo. */
export function lerFila(raw) {
  const itens = objeto(raw) && Array.isArray(raw.itens) ? raw.itens : [];
  return itens.filter((i) => objeto(i) && typeof i.terminal === "string" && Number.isFinite(i.desde) && DA_FILA[i.tipo]);
}

/** A chave de um "terminou" dispensado: o mesmo terminal terminando de novo (outro `desde`) volta a aparecer. */
export const chaveDeDispensa = (item) => `${item.terminal}@${item.desde}`;

export function lerDispensados(raw) {
  return Array.isArray(raw) ? [...new Set(raw.filter((c) => typeof c === "string" && c.length <= 200))] : [];
}

/** Os dispensados sem os que saíram da fila (o agente voltou a trabalhar, fechou, ou foi visto). */
export function podarDispensados(dispensados, fila) {
  const vivos = new Set(lerFila({ itens: fila }).filter((i) => i.tipo === "pronto").map(chaveDeDispensa));
  return dispensados.filter((c) => vivos.has(c));
}

/**
 * Os espaços do escopo da barra, na ordem dela, e o nome do escopo ("Todas" ou o da pasta). Escopo de pasta que não
 * existe mais vale "Todas", como no núcleo.
 * @param {{ espacos?: any[], paineis?: any[], pastas?: any, escopo?: any, casa?: string | null }} e
 */
export function espacosNoEscopo({ espacos = [], paineis = [], pastas, escopo, casa = null }) {
  const estado = lerPastas(pastas);
  const pastaDe = (s) => pastaDoEspaco(estado, s, { caminho: caminhoDoEspaco(s, paineis, s?.machine ? null : casa), repo: null }).pasta;
  const id = lerEscopo(escopo);
  const valido = id && estado.pastas.some((p) => p.id === id) ? id : null;
  return {
    lista: espacosDoEscopo(grupos(estado, espacos ?? [], pastaDe), valido),
    nome: valido ? estado.pastas.find((p) => p.id === valido).nome : "Todas",
  };
}

const normal = (s) => String(s ?? "").toLocaleLowerCase("pt-BR").normalize("NFD").replace(/[̀-ͯ]/g, "");

/**
 * A cena da sala. Cada pessoa: `{ terminal, espaco, nomeDoEspaco, nome, programa, icone, estado, desde, chave, tipo }`
 * (`chave`: a de dispensa, só no "pronto"; `tipo`: o da fila, para saber para onde o clique leva). Ilhas na ordem do
 * escopo; dentro delas, na ordem das abas. `busca` filtra por nome da pessoa ou do espaço, sem acento nem caixa.
 * @param {{ agentes?: any[], terminais?: any[], espacos?: any[], paineis?: any[], pastas?: any, escopo?: any, fila?: any,
 *   dispensados?: string[], busca?: string, casa?: string | null }} e
 */
export function montarSala({ agentes = [], terminais = [], espacos = [], paineis = [], pastas, escopo, fila, dispensados = [], busca = "", casa = null }) {
  const { lista, nome: nomeDoEscopo } = espacosNoEscopo({ espacos, paineis, pastas, escopo, casa });
  const itens = lerFila(fila);
  const itemDe = new Map(itens.map((i) => [i.terminal, i]));
  const fora = new Set(dispensados);
  const doTerminal = new Map((terminais ?? []).filter(objeto).map((t) => [t.address, t]));
  const termo = normal(busca).trim();
  const ilhas = [];
  let total = 0;
  for (const s of lista) {
    const abas = Array.isArray(s.tabs) ? s.tabs : [];
    const ordemDaAba = new Map(abas.map((a, i) => [a?.id, Number.isFinite(a?.index) ? a.index : i]));
    const deles = (agentes ?? []).filter((a) => objeto(a) && a.space === s.id && typeof a.address === "string");
    const pessoas = deles.map((a) => {
      const item = itemDe.get(a.address);
      let estado = item ? DA_FILA[item.tipo] : a.status === "working" ? "trabalhando" : a.status === "blocked" ? "espera" : "ocioso";
      const chave = item?.tipo === "pronto" ? chaveDeDispensa(item) : null;
      if (chave && fora.has(chave)) estado = "ocioso";
      return {
        terminal: a.address, espaco: s.id, nomeDoEspaco: s.name ?? "Espaço", nome: nomeDoAgente(a, abas, paineis, agentes),
        programa: a.program?.name ?? null, icone: a.program?.icon ?? null, estado, desde: item?.desde ?? (Number.isFinite(a.since) ? a.since : null),
        chave, tipo: item?.tipo ?? null, ordem: ordemDaAba.get(a.tab) ?? 999,
      };
    });
    // O codex no diálogo de confiança não é agente para o herdr (D77): vem da fila, com o espaço que ela traz.
    for (const i of itens)
      if (i.tipo === "confianca" && i.espaco === s.id && !pessoas.some((p) => p.terminal === i.terminal)) {
        const t = doTerminal.get(i.terminal);
        const aba = (paineis ?? []).find((p) => p?.terminal === i.terminal)?.tab;
        pessoas.push({
          terminal: i.terminal, espaco: s.id, nomeDoEspaco: s.name ?? "Espaço", nome: t?.program?.name ?? "Agente", programa: t?.program?.name ?? null,
          icone: t?.program?.icon ?? null, estado: "confianca", desde: i.desde, chave: null, tipo: "confianca", ordem: ordemDaAba.get(aba) ?? 999,
        });
      }
    pessoas.sort((a, b) => a.ordem - b.ordem || (a.terminal < b.terminal ? -1 : 1));
    total += pessoas.length;
    const achadas = termo ? pessoas.filter((p) => normal(p.nome).includes(termo) || normal(p.nomeDoEspaco).includes(termo)) : pessoas;
    if (achadas.length || !termo) ilhas.push({ id: s.id, nome: s.name ?? "Espaço", pessoas: achadas.map(({ ordem: _o, ...p }) => p) });
  }
  const todas = ilhas.flatMap((i) => i.pessoas);
  const contagem = {
    espera: todas.filter((p) => ESPERA.has(p.estado)).length,
    trabalhando: todas.filter((p) => p.estado === "trabalhando").length,
    terminou: todas.filter((p) => p.estado === "pronto").length,
  };
  return { ilhas, pessoas: todas, contagem, total, nomeDoEscopo, buscaVazia: Boolean(termo) && total > 0 && todas.length === 0 };
}

/**
 * A próxima pessoa de um grupo ("espera" ou "pronto") depois de `atual`, a que espera há mais tempo primeiro, com volta.
 * @param {any[]} pessoas @param {"espera" | "pronto"} grupo @param {string | null} atual
 */
export function proximaDoGrupo(pessoas, grupo, atual) {
  const doGrupo = pessoas.filter((p) => (grupo === "espera" ? ESPERA.has(p.estado) : p.estado === "pronto"));
  const ordem = ordenar(doGrupo.map((p) => ({ ...p, desde: p.desde ?? 0 })));
  if (!ordem.length) return null;
  const i = ordem.findIndex((p) => p.terminal === atual);
  return ordem[(i + 1) % ordem.length].terminal;
}

/** A pessoa ao lado (`delta` ±1) na ordem da sala, com volta; sem atual, a primeira (ou a última). */
export function vizinha(pessoas, atual, delta) {
  if (!pessoas.length) return null;
  const i = pessoas.findIndex((p) => p.terminal === atual);
  if (i < 0) return pessoas[delta > 0 ? 0 : pessoas.length - 1].terminal;
  return pessoas[(i + delta + pessoas.length) % pessoas.length].terminal;
}

/** Para onde "Abrir terminal" leva (o mesmo destino da fila do núcleo, `destino` em `fila.js`). */
export const destinoDaPessoa = (p) => destino({ tipo: p?.tipo, espaco: p?.espaco ?? null, terminal: p?.terminal });

/** O estado para pessoa: o rótulo curto do balão (null: sem balão) e o da dica. */
export const ROTULOS = Object.freeze({
  erro: { balao: "Erro", dica: "deu erro" },
  espera: { balao: "Espera você", dica: "espera você" },
  confianca: { balao: "Confiar?", dica: "pede para confiar na pasta" },
  pronto: { balao: "Terminou", dica: "terminou" },
  trabalhando: { balao: null, dica: "trabalhando" },
  ocioso: { balao: null, dica: "parado" },
});
