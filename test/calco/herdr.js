// Calço do módulo `herdr`. O teste monta a cena em `fx` (agentes, espaços, tema, o que o `exec` responde) e lê o que o
// mod fez (`fx.chamadas`). Os nomes exportados que são da API precisam existir em tipos/herdr.d.ts (calco.test.ts
// confere), para o calço não inventar API; o que é só do calço está em SO_DO_CALCO lá.
import { atividade } from "./atividade.js";

/** As cores nomeadas do `theme()` (herdr.d.ts): as mesmas em tema claro e escuro. */
export const CORES_DO_TEMA = [
  "background", "surface", "canvas", "chrome", "popover", "raised", "hover", "selected", "border", "input", "foreground",
  "muted", "dim", "accent", "accent_foreground", "solid", "solid_foreground", "selection", "working", "blocked", "done",
  "idle", "unknown", ...Array.from({ length: 16 }, (_, i) => `ansi${i}`),
];

const TEMA_ESCURO = {
  background: "#101010", surface: "#181818", canvas: "#0c0c0c", chrome: "#141414", popover: "#1c1c1c", raised: "#202020",
  hover: "#262626", selected: "#2e2e2e", border: "#2a2a2a", input: "#1e1e1e", foreground: "#eeeeee", muted: "#aaaaaa",
  dim: "#777777", accent: "#7aa2f7", accent_foreground: "#0b1020", solid: "#eeeeee", solid_foreground: "#101010",
  selection: "#33467c", working: "#4ade80", blocked: "#f59e0b", done: "#60a5fa", idle: "#9ca3af", unknown: "#6b7280",
  ansi0: "#1d1f21", ansi1: "#cc6666", ansi2: "#b5bd68", ansi3: "#f0c674", ansi4: "#81a2be", ansi5: "#b294bb",
  ansi6: "#8abeb7", ansi7: "#c5c8c6", ansi8: "#969896", ansi9: "#de935f", ansi10: "#a1c659", ansi11: "#fad07a",
  ansi12: "#6fc3df", ansi13: "#d381c3", ansi14: "#76c7b7", ansi15: "#ffffff",
};

const JANELA_PADRAO = { platform: "linux", titlebar: "none", buttons: false, maximized: false, fullscreen: false, active: true, visible: true };

const NOMES_DAS_CHAMADAS = ["exec", "hc", "readTextFile", "writeTextFile", "watchFolder", "setShared", "notify", "run"];

function novaCena() {
  return {
    checando: false,
    agentes: [],
    espacos: [],
    terminais: [],
    paineis: [],
    focado: null,
    /** O que `shared()` lê e `setShared()` grava (em memória). */
    compartilhado: {},
    /** Cada chave que `shared()` leu, em ordem. */
    lidas: [],
    tema: { ...TEMA_ESCURO },
    /** `null` é "sem janela" (como durante o `herdr-app check`). Mude com `definirJanela`. */
    janela: { ...JANELA_PADRAO },
    props: {},
    layout: null,
    /** (comando, args, opcoes) => ExecResult | Promise<ExecResult>; o padrão responde vazio. `hc` chega como ("hc", args). */
    responder: () => ({ code: 0, stdout: "", stderr: "" }),
    /** (caminho, opcoes) => string | null | Promise; sem ele, vale `arquivos[caminho]`. */
    responderLeitura: undefined,
    /** Arquivos que `readTextFile` lê e `writeTextFile` grava. */
    arquivos: {},
    /** Registro de cada chamada, por nome: `fx.chamadas.exec[0] = { comando, args, opcoes }`. */
    chamadas: Object.fromEntries(NOMES_DAS_CHAMADAS.map((n) => [n, []])),
    /** Todas as chamadas registradas, na ordem em que vieram: `{ nome, dados }`. */
    ordem: [],
    overlays: [],
    fechados: [],
    comandos: [],
    esperandoComando: [],
    vigias: [],
    comandosDoApp: [],
    agentesConhecidos: [],
    arquivosEscolhidos: null,
    /** O que `pickFolder` devolve (null: a pessoa cancelou). */
    pastaEscolhida: null,
    /** Cada `setAgentOrder` recebido, em ordem. */
    ordensDeAgentes: [],
    casa: undefined,
    conferirEsperado: false,
    gravar: undefined,
  };
}

/** A cena é livre: cada teste põe o que o mod lê. */
export const fx = /** @type {any} */ (novaCena());

/** Volta tudo ao estado inicial (chamar no beforeEach). Esperas e vigias pendentes são largadas, sem resolver. */
export function zerar() {
  const n = novaCena();
  for (const k of Object.keys(fx)) delete fx[k];
  Object.assign(fx, n);
}

/** Quantas vezes o mod chamou `nome` (exec, hc, readTextFile, writeTextFile, watchFolder, setShared, notify, run). */
export const contagem = (nome) => fx.chamadas[nome].length;

/** Muda a janela: `definirJanela({ visible: false })` troca só esse campo; `definirJanela(null)` tira a janela. */
export function definirJanela(parcial) {
  fx.janela = parcial === null ? null : { ...(fx.janela ?? JANELA_PADRAO), ...parcial };
}
export const definirProps = (p) => void (fx.props = p);
export const definirLayout = (l) => void (fx.layout = l);
export const definirTema = (parcial) => void (fx.tema = { ...fx.tema, ...parcial });
export const definirChecando = (b) => void (fx.checando = Boolean(b));

// --- as chamadas que registram ---

const registrar = (nome, dados) => (fx.chamadas[nome].push(dados), fx.ordem.push({ nome, dados }), atividade.marcar());

export const checking = () => fx.checando;
export function exec(comando, args = [], opcoes = {}) {
  registrar("exec", { comando, args, opcoes });
  return atividade.voo(async () => fx.responder(comando, args, opcoes));
}
export function hc(args) {
  registrar("hc", { args });
  return atividade.voo(async () => fx.responder("hc", args, {}));
}
export const readTextFile = (caminho, opcoes = {}) => {
  registrar("readTextFile", { caminho, opcoes });
  return atividade.voo(async () => (fx.responderLeitura ? fx.responderLeitura(caminho, opcoes) : fx.arquivos[caminho]) ?? null);
};
/** Grava em `fx.arquivos`; com `fx.gravar` (caminho, texto), grava de verdade também. */
export const writeTextFile = (caminho, texto, esperado) => {
  registrar("writeTextFile", { caminho, texto, esperado });
  return atividade.voo(async () => {
    // Com `fx.conferirEsperado`, recusa como o herdr quando o arquivo não é mais o esperado (null: não existe).
    if (fx.conferirEsperado && (fx.arquivos[caminho] ?? null) !== (esperado ?? null)) throw new Error("stale snapshot");
    fx.arquivos[caminho] = texto;
    await fx.gravar?.(caminho, texto);
    return null;
  });
};
export const setShared = (k, v) => (registrar("setShared", { chave: k, valor: v }), (fx.compartilhado[k] = v), null);
export const run = (nome, args) => (registrar("run", { nome, args }), null);
export const notify = (n) => (registrar("notify", n), null);

// --- leitura da cena ---

export const home = () => "/casa";
/** `fx.casa` troca a casa do herdr-app (o de ponta a ponta usa a casa descartável de verdade). */
export const appHome = () => fx.casa ?? "/casa/.config/herdr-app";
export const agents = () => fx.agentes;
export const spaces = () => fx.espacos;
export const terminals = () => fx.terminais;
export const panes = () => fx.paineis;
export const focused = () => fx.focado;
export const machines = () => [{ name: null, layout: "ready" }];
export const theme = () => fx.tema;
/** `fx.ajustes` troca o `settings()` (ex.: `{ theme: "graphite" }`). */
export const settings = () => fx.ajustes ?? { dark: true };
/** `fx.temas` ({ name, light, colors }[]) e `fx.layouts` (nomes) são o que o herdr lista. */
export const themes = () => fx.temas ?? [];
export const layouts = () => fx.layouts ?? [];
/** As teclas do app (`keys()`): `fx.teclas` ({ section, keys, action }[]). */
export const keys = () => fx.teclas ?? [];
export const layout = () => fx.layout;
export const window = () => fx.janela;
export const props = () => fx.props;
/** Lê o `shared` e anota a chave em `fx.lidas` (o teste confere o que o mod leu). */
export const shared = (k) => (fx.lidas.push(k), fx.compartilhado[k]);
export const openOverlay = (spec) => (fx.overlays.push(spec), `ov${fx.overlays.length}`);
export const closeOverlay = (id) => (fx.fechados.push(id), null);
export const setAgentOrder = (enderecos) => (fx.ordensDeAgentes.push([...enderecos]), null);
export const playSound = () => null;
/** Os comandos do app (`herdr-app commands`): `fx.comandosDoApp`. */
export const commands = () => fx.comandosDoApp;
export const knownAgents = async () => fx.agentesConhecidos;
export const pickFiles = async () => fx.arquivosEscolhidos;
export const pickFolder = async () => fx.pastaEscolhida;

// --- comandos de teclado (nextCommand) ---

/** Entrega o próximo comando de `comandar`; sem nenhum, espera para sempre (como o herdr). */
export function nextCommand() {
  atividade.marcar();
  if (fx.comandos.length) return Promise.resolve(fx.comandos.shift());
  return new Promise((ok) => fx.esperandoComando.push(ok));
}
/**
 * O teste aperta a tecla. Como na plataforma, o comando chega a TODAS as cópias que esperam em `nextCommand`
 * (cada cópia à mostra do mod recebe todo comando do mod); sem ninguém esperando, fica para a próxima chamada.
 */
export function comandar(texto) {
  atividade.marcar();
  const quem = fx.esperandoComando.splice(0);
  if (quem.length) for (const ok of quem) ok(texto);
  else fx.comandos.push(texto);
}

// --- vigias de pasta (watchFolder) ---

/** Como o `FolderWatch` do herdr: uma promessa que resolve com os caminhos que mudaram; `cancel()` resolve com []. */
export function watchFolder(pasta) {
  registrar("watchFolder", { pasta });
  const v = { pasta };
  const p = new Promise((ok, falha) => {
    v.ok = ok;
    v.falha = falha;
  });
  const tirar = () => {
    const i = fx.vigias.indexOf(v);
    if (i >= 0) fx.vigias.splice(i, 1);
  };
  v.promessa = p;
  p.cancel = () => {
    tirar();
    v.ok([]);
    atividade.marcar();
  };
  // Resolver ou recusar tira da lista (uma espera pendente é uma vigia viva).
  const ok0 = v.ok, falha0 = v.falha;
  v.ok = (c) => (tirar(), ok0(c));
  v.falha = (e) => (tirar(), falha0(e));
  fx.vigias.push(v);
  return p;
}
/** As pastas com vigia pendente, na ordem em que foram pedidas (repetidas se pedidas mais de uma vez). */
export const vigiasPendentes = () => fx.vigias.map((v) => v.pasta);
/** O herdr avisa que `caminhos` mudaram em `pasta`: todas as vigias pendentes dela resolvem. Devolve quantas. */
export function dispararVigia(pasta, caminhos = []) {
  const alvos = fx.vigias.filter((v) => v.pasta === pasta);
  for (const v of alvos) v.ok(caminhos);
  atividade.marcar();
  return alvos.length;
}
/** A vigia de `pasta` falha (ex.: árvore grande demais): todas as pendentes dela rejeitam com `erro`. */
export function recusarVigia(pasta, erro = new Error("watch recusado")) {
  const alvos = fx.vigias.filter((v) => v.pasta === pasta);
  for (const v of alvos) v.falha(erro);
  atividade.marcar();
  return alvos.length;
}
