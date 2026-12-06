// Cópia de mod/jsmd-herdr/lib/fila.js (um mod não importa arquivo de outro; test/copias.test.ts confere que não diverge).
// Fila "Precisa de você": bloqueios, erros, terminais prontos e o codex parado no diálogo de confiança da pasta
// (tipo "confianca", D77: quem o acha é a tela na subida, `lib/confianca.js`; o herdr não o vê como agente). Funções puras sobre `{ v: 1, itens, vistos }`.
// `vistos`: terminais que você focou depois de terminarem. O `done` do herdr só vira `idle` com a janela ativa e o
// terminal à vista (pesquisa 6.3.5), então um `done` pode continuar `done` depois de visto: sem essa memória, ele
// voltaria à fila. Sai de `vistos` quando volta a trabalhar ou bloquear. O `desde` de bloqueio e pronto vem do
// `since` do agente quando o core informa (herdr-app 0.1.19); sem ele, de quando a fila viu o estado.
import { igual } from "./igual.js";

const MIN = 60_000;
const HORA = 60 * MIN;
const DIA = 24 * HORA;

/**
 * `confianca`: [{ terminal, espaco, desde, pasta? }], os terminais achados no diálogo de confiança (o espaço vem do painel
 * que os mostra; um trabalhador lançado em segundo plano não tem espaço, e leva a `pasta` do épico pelo rótulo
 * `jsmd-herdr.pasta`, para cair no escopo dela).
 * @param {any} fila
 * @param {{ agentes?: any[], terminais?: any[], focado?: any, agora: number, confianca?: { terminal: string, espaco: string | null, desde: number, pasta?: string | null }[] }} cena
 */
export function reconciliar(fila, { agentes, terminais, focado, agora, confianca = [] }) {
  const antigos = Array.isArray(fila?.itens) ? fila.itens : [];
  const porTerminal = new Map(antigos.map((i) => [i.terminal, i]));
  const emErro = new Map((terminais ?? []).filter((t) => t.status === "error").map((t) => [t.address, t]));
  const foco = new Set([focado?.terminal, focado?.agent].filter(Boolean));
  const doAgente = new Map((agentes ?? []).map((a) => [a.address, a]));
  const vistosAntes = Array.isArray(fila?.vistos) ? fila.vistos : [];
  const vistos = new Set(vistosAntes.filter((t) => doAgente.get(t) && doAgente.get(t).status !== "working" && doAgente.get(t).status !== "blocked"));
  for (const a of doAgente.values()) if (foco.has(a.address) && (a.status === "done" || porTerminal.get(a.address)?.tipo === "pronto")) vistos.add(a.address);

  const alvo = (ag) => {
    const velho = porTerminal.get(ag.address);
    let tipo = null;
    if (emErro.has(ag.address)) tipo = "erro";
    else if (ag.status === "blocked") tipo = "bloqueio";
    else if (ag.status === "done") tipo = vistos.has(ag.address) ? null : "pronto";
    else if (ag.status === "idle" && velho?.tipo === "pronto" && !foco.has(ag.address)) tipo = "pronto";
    if (!tipo) return null;
    // `since` (herdr-app 0.1.19): quando o core viu o estado mudar. Vale para o que vem do próprio estado (bloqueio,
    // pronto pelo done); o pronto que segue no idle e o erro (do terminal) ficam com o desde guardado. Relógio de
    // outra máquina adiantado não põe o desde no futuro.
    const doEstado = tipo === "bloqueio" || (tipo === "pronto" && ag.status === "done");
    const since = doEstado && Number.isFinite(ag.since) ? Math.min(ag.since, agora) : null;
    const desde = since ?? (velho && velho.tipo === tipo ? velho.desde : agora);
    // `fundo`: filho em segundo plano que espera a pessoa (lib/filhos.js `filhosQueEsperam`); não tem painel para focar.
    return { terminal: ag.address, espaco: ag.space, tipo, desde, ...(ag.fundo ? { fundo: true } : {}) };
  };

  // Terminal em erro que não é de agente (ou que `agents()` não lista): endereço e espaço vêm de `terminals()`.
  const soTerminal = (t) => {
    const velho = porTerminal.get(t.address);
    return { terminal: t.address, espaco: t.space ?? null, tipo: "erro", desde: velho && velho.tipo === "erro" ? velho.desde : agora };
  };
  const naConfianca = new Map((confianca ?? []).filter((c) => c && typeof c.terminal === "string").map((c) => [c.terminal, c]));
  const deConfianca = (c) => {
    const velho = porTerminal.get(c.terminal);
    const desde = velho?.tipo === "confianca" ? velho.desde : Number.isFinite(c.desde) ? Math.min(c.desde, agora) : agora;
    const pasta = !c.espaco && typeof c.pasta === "string" && c.pasta ? { pasta: c.pasta } : {};
    return { terminal: c.terminal, espaco: c.espaco ?? null, ...pasta, tipo: "confianca", desde };
  };
  // Mantém a ordem dos itens que já existiam; os novos vêm depois, na ordem dos agentes.
  const itens = [];
  for (const velho of antigos) {
    const ag = doAgente.get(velho.terminal);
    const novo = naConfianca.has(velho.terminal) ? deConfianca(naConfianca.get(velho.terminal))
      : ag ? alvo(ag) : emErro.has(velho.terminal) ? soTerminal(emErro.get(velho.terminal)) : null;
    if (novo) itens.push(novo);
  }
  // O claude no diálogo de confiança É agente (informa `blocked`): o item dele é o de confiança, com o "Confiar".
  for (const ag of doAgente.values()) {
    if (porTerminal.has(ag.address)) continue;
    const novo = naConfianca.has(ag.address) ? deConfianca(naConfianca.get(ag.address)) : alvo(ag);
    if (novo) itens.push(novo);
  }
  for (const t of emErro.values()) if (!doAgente.has(t.address) && !porTerminal.has(t.address) && !naConfianca.has(t.address)) itens.push(soTerminal(t));
  for (const c of naConfianca.values()) if (!porTerminal.has(c.terminal) && !doAgente.has(c.terminal)) itens.push(deConfianca(c));
  const listaVistos = [...vistos];
  if (fila && igual(fila.itens, itens) && igual(vistosAntes, listaVistos)) return fila;
  return { v: 1, itens, vistos: listaVistos };
}

const GRUPO = { erro: 0, bloqueio: 1, confianca: 1, pronto: 2 };

export function ordenar(itens) {
  const grupo = (i) => GRUPO[i.tipo] ?? 1;
  return [...itens].sort((a, b) => grupo(a) - grupo(b) || a.desde - b.desde);
}

/** Contagem por selo do cabeçalho de notificações. */
export function contar(itens) {
  const c = { erro: 0, espera: 0, pronto: 0 };
  for (const i of itens ?? []) {
    if (i.tipo === "erro") c.erro++;
    else if (i.tipo === "bloqueio" || i.tipo === "confianca") c.espera++;
    else if (i.tipo === "pronto") c.pronto++;
  }
  return c;
}

/** Cor do tema para o tipo de item da fila (erro, espera, finalizado). */
export function corDoTipo(t, tipo) {
  if (tipo === "erro") return t.ansi1;
  if (tipo === "pronto") return t.ansi4;
  return t.ansi3;
}

/** A cor do selo mais urgente entre os itens (erro > espera > pronto). */
export function corMaisUrgente(t, itens) {
  const c = contar(itens);
  if (c.erro > 0) return t.ansi1;
  if (c.espera > 0) return t.ansi3;
  if (c.pronto > 0) return t.ansi4;
  return t.muted;
}

export function idade(desde, agora) {
  const ms = agora - desde;
  if (ms < MIN) return "agora";
  if (ms < HORA) return `${Math.floor(ms / MIN)} min`;
  if (ms < DIA) return `${Math.floor(ms / HORA)} h`;
  return `${Math.floor(ms / DIA)} d`;
}

/**
 * Para onde o clique leva. O codex no diálogo de confiança não é agente para o herdr (não informou estado): num painel,
 * `pane.focus`; lançado em segundo plano (um trabalhador do gestor), `terminal.peek` o mostra por cima da aba.
 */
export function destino(item) {
  if (item?.tipo === "confianca") return { name: item.espaco ? "pane.focus" : "terminal.peek", args: { terminal: item.terminal } };
  if (item?.fundo) return { name: "terminal.peek", args: { terminal: item.terminal } };
  return { name: "agent.focus", args: { terminal: item.terminal } };
}

/** O espaço que mostra o terminal (pelo painel que o tem), ou null: lançado em segundo plano não está em painel. */
export function espacoDoTerminal(endereco, paineis, espacos) {
  const aba = (paineis ?? []).find((p) => p?.terminal === endereco)?.tab;
  if (!aba) return null;
  return (espacos ?? []).find((s) => (s?.tabs ?? []).some((t) => t?.id === aba))?.id ?? null;
}
