// M7 (D85) na janela Épicos, com os calços: o botão "Planejar" (ativo com instruções; lança por argv com os rótulos;
// um por épico: com um vivo, vai a ele), as propostas sob o épico ("Propostas (n)"), o diálogo que mostra o texto e as
// dependências antes de Aprovar ou Descartar (uma por uma), as dependências e o aviso na linha do ticket, e o
// orçamento 4.1 com a janela fechada.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import JsmdHerdr from "../../mod/jsmd-herdr/main.js";
import { achar, clicar, clicarDireito, estilo, texto, todos } from "../calco/gpui-kit.js";
import { comandar, contagem, fx, zerar } from "../calco/herdr.js";
import { montar } from "../calco/montar.ts";
import { aba, espaco } from "./cena.ts";

const CASA = "/casa/.config/herdr-app";
const ok = (dado: unknown) => ({ code: 0, stdout: JSON.stringify({ ok: true, ...(dado as object) }) + "\n", stderr: "" });
const tk = (id: string, titulo: string, estado: string, extra = {}) => ({ id, titulo, estado, execucao: "", terminal: "", relato: "", motivo: "", historico: [], depende: [], dependePendente: [], aviso: "", ...extra });
let EPICOS: any[] = [];
let PROPOSTAS: any[] = [];
const planejador = (extra = {}) => ({ address: "t9", name: "plan-login", state: "live", status: "idle", program: { name: "Claude" }, labels: { "jsmd-herdr.epico": "login", "jsmd-herdr.papel": "planejador", "jsmd-herdr.pasta": "p-loja" }, ...extra });

let chamadas: string[][] = [];
let hcs: string[][] = [];
// O chat sem painel ganha a aba no espaço da pasta do épico (s1) pelos rótulos (HERDR-115), não pelo `terminal.keep`.
const rotulos = () => hcs.filter((x) => x[0] === "label");
const semRotulos = () => hcs.filter((x) => x[0] !== "label");
const rotulo = (t: string) => ["label", t, "herdr.space=s1", expect.stringMatching(/^herdr\.tab=tbjh[a-z0-9]+$/)];
let respostaDoHc: (args: string[]) => any = () => ({ code: 0, stdout: "{}", stderr: "" });
const opcao = (a: string[], nome: string) => a[a.indexOf(nome) + 1];
function responder() {
  fx.responder = (cmd: string, args: string[]) => {
    if (cmd === "hc") {
      hcs.push(args);
      return respostaDoHc(args);
    }
    if (cmd === "node" && String(args[0]).endsWith("tickets.mjs")) {
      const a = args.slice(1);
      chamadas.push(a);
      if (a[0] === "listar") return ok({ epicos: EPICOS, erros: [], proximo: null, cortado: false });
      if (a[0] === "propostas" && a.includes("--proposta")) {
        const p = PROPOSTAS.find((x) => x.id === opcao(a, "--proposta"));
        return p ? ok({ epico: { id: "login" }, proposta: p, cortado: false }) : { code: 3, stdout: JSON.stringify({ ok: false, erro: "a proposta não existe", codigo: 3 }), stderr: "" };
      }
      if (a[0] === "propostas") return ok({ epicos: PROPOSTAS.length ? [{ id: "login", pasta: "p-loja", propostas: PROPOSTAS.map(({ descricao: _d, dependencias: _x, ...r }) => r) }] : [], erros: [], cortado: false });
      if (a[0] === "aprovar") return ok({ ticket: tk("t9", "x", "a-fazer", { origem: "planejador" }) });
      if (a[0] === "descartar") return ok({ avisados: [] });
      return ok({ mudou: true });
    }
    return { code: 0, stdout: "", stderr: "" };
  };
}
const abertas: any[] = [];
const ligar = (props: any = { view: "epicos" }) => {
  const m = montar(JsmdHerdr, { props });
  abertas.push(m);
  return m;
};
async function aparecer(props?: any) {
  const m = ligar(props);
  m.render();
  await m.assentar();
  return m;
}
const TRES = () => [
  { id: "p1", titulo: "Modelo de dados", depende: [], criado: "", aviso: "", descricao: "Criar a tabela.\n\nPronto quando: o teste passa.", dependencias: [] },
  { id: "p2", titulo: "Rota da API", depende: ["p1"], criado: "", aviso: "", descricao: "POST /login.", dependencias: [{ id: "p1", tipo: "proposta", titulo: "Modelo de dados" }] },
  { id: "p3", titulo: "Tela", depende: ["p1", "t1"], criado: "", aviso: "a dependência p0 foi descartada antes de virar ticket", descricao: "A tela.", dependencias: [{ id: "p1", tipo: "proposta", titulo: "Modelo de dados" }, { id: "t1", tipo: "ticket", titulo: "Já feito", estado: "pronto" }] },
];

afterEach(async () => {
  for (const m of abertas.splice(0)) await m.fechar();
});
beforeEach(() => {
  zerar();
  chamadas = [];
  hcs = [];
  respostaDoHc = () => ({ code: 0, stdout: "{}", stderr: "" });
  EPICOS = [{ id: "login", titulo: "Login novo", pasta: "p-loja", temInstrucoes: true, tickets: [tk("t1", "Já feito", "pronto", { relato: "r" })] }];
  PROPOSTAS = [];
  fx.espacos = [espaco("s1", "loja", { active: true, folder: "/w/loja", tabs: [aba("a1", "x", { active: true })] })];
  fx.compartilhado["jsmd-herdr.pastas"] = {
    v: 1, atribuicoes: {},
    pastas: [{ id: "p-loja", nome: "Loja", cor: "ansi2", dobrada: false, regras: [{ tipo: "caminho", caminho: "/w/loja", maquina: null }] }],
  };
  fx.compartilhado["jsmd-herdr.escopo"] = { v: 1, escopo: "p-loja", ultimo: {} };
  fx.terminais = [];
  responder();
});

describe("Épicos: o planejador (M7)", () => {
  it("as propostas são lidas ao lado dos épicos (o listar não as traz) e aparecem sob o épico: Propostas (3), cada linha com o título", async () => {
    PROPOSTAS = TRES();
    const m = await aparecer();
    expect(chamadas.map((a) => a.slice(0, 3))).toEqual([["listar", "--pasta", "p-loja"], ["propostas", "--pasta", "p-loja"]]);
    const a = m.render();
    expect(texto(achar(a, "ep-propostas-cabeca-login"))).toContain("Propostas (3)");
    expect(texto(achar(a, "pr-login-p1"))).toContain("Modelo de dados");
    expect(texto(achar(a, "pr-login-p2"))).toContain("Rota da API");
    expect(texto(achar(a, "pr-login-p2"))).toContain("← p1");
    expect(texto(achar(a, "pr-login-p3"))).toContain("Aviso: a dependência p0 foi descartada");
    // a linha não leva o texto da proposta
    expect(texto(a)).not.toContain("Criar a tabela");
    expect(estilo(achar(a, "pr-login-p1"), "tooltip")).toMatch(/ver o texto inteiro e as dependências/);
  });

  it("sem propostas, nada da seção; o erro de leitura das propostas vira faixa sem esconder os épicos", async () => {
    let m = await aparecer();
    expect(() => achar(m.render(), "ep-propostas-login")).toThrow();
    await m.fechar();
    fx.responder = (cmd: string, args: string[]) => {
      if (cmd === "node" && args[1] === "propostas") return { code: 2, stdout: JSON.stringify({ ok: false, erro: "comando desconhecido", codigo: 2 }), stderr: "" };
      if (cmd === "node") return ok({ epicos: EPICOS, erros: [], proximo: null });
      return { code: 0, stdout: "", stderr: "" };
    };
    m = await aparecer();
    const a = m.render();
    expect(texto(a)).toContain("Login novo");
    expect(texto(achar(a, "ep-erro-propostas"))).toContain("comando desconhecido");
  });

  it("Planejar fica ativo só com instruções no épico, e diz por quê", async () => {
    EPICOS[0].temInstrucoes = false;
    const m = await aparecer();
    let a = m.render();
    expect(achar(a, "ep-planejar-login").tratadores.on_click).toBeUndefined();
    expect(estilo(achar(a, "ep-planejar-login"), "tooltip")).toMatch(/Dê instruções ao épico antes/);
    // o atalho para escrever as instruções: abre o diálogo de editar o épico
    clicar(a, "ep-instrucoes-login", m.cx);
    expect(fx.overlays.at(-1).props).toMatchObject({ view: "epicos", modo: "editar-epico", pasta: "p-loja", epico: "login" });
    EPICOS[0].temInstrucoes = true;
    comandar("epicos.atualizar");
    await m.assentar();
    m.render();
    await m.assentar();
    a = m.render();
    expect(achar(a, "ep-planejar-login").tratadores.on_click).toBeDefined();
    expect(estilo(achar(a, "ep-planejar-login"), "tooltip")).toMatch(/propõe tickets/);
    expect(() => achar(a, "ep-instrucoes-login")).toThrow();
  });

  it("Planejar lança por argv com os rótulos e o programa e o modelo do gestor, manda só o caminho e o id, e dá uma aba ao chat", async () => {
    fx.compartilhado["jsmd-herdr.equipe"] = { v: 1, pastas: { "p-loja": { gestor: { programa: "claude", modelo: "opus", esforco: "high" } } } };
    respostaDoHc = (args) => {
      if (args[0] === "run") return { code: 0, stdout: JSON.stringify({ address: "t9", name: "plan-login" }), stderr: "" };
      if (args[0] === "wait") return { code: 0, stdout: JSON.stringify({ ended: true, exit_code: null, signal: null, status: "idle", turn: 0 }), stderr: "" };
      return { code: 0, stdout: JSON.stringify({ started: true }), stderr: "" };
    };
    const m = await aparecer();
    clicar(m.render(), "ep-planejar-login", m.cx);
    await m.assentar();
    await m.assentar();
    const dir = `${CASA}/data/jsmd-herdr-mod/orientacoes/p-loja`;
    expect(fx.chamadas.writeTextFile.map((w: any) => w.caminho)).toEqual([`${dir}/planejador.md`]);
    expect(fx.arquivos[`${dir}/planejador.md`]).toContain("Orientações do planejador");
    expect(hcs[0]).toEqual(["run", "--bg", "--json", "--name", "plan-login", "--label", "jsmd-herdr.epico=login", "--label", "jsmd-herdr.papel=planejador",
      "--label", "jsmd-herdr.pasta=p-loja", "--cwd", "/w/loja", "--", "claude", "--model", "opus", "--effort", "high"]);
    expect(hcs[1]).toEqual(["wait", "t9", "--json", "--timeout", "30"]);
    expect(hcs[2][0]).toBe("send");
    expect(hcs[2][2]).toContain(`${dir}/planejador.md`);
    expect(hcs[2][2]).not.toContain("Login novo");
    // a janela ainda não conhece o terminal: a aba espera ele aparecer nos `terminals()` (antes, o keep falharia)
    expect(rotulos()).toEqual([]);
    expect(texto(achar(m.render(), "ep-aviso"))).toContain("Planejador do épico login iniciado");
    fx.terminais = [planejador()];
    m.render();
    await m.assentar();
    expect(rotulos()).toEqual([rotulo("t9")]);
    m.render();
    await m.assentar();
    expect(rotulos()).toHaveLength(1); // uma vez só
  });

  it("um por épico: com um vivo, o botão vai a ele (aba se roda em segundo plano, foco se tem painel) e nada é lançado", async () => {
    fx.terminais = [planejador({ address: "t12" })];
    const m = await aparecer();
    let a = m.render();
    expect(() => achar(a, "ep-planejar-login")).toThrow();
    expect(texto(achar(a, "ep-planejador-login"))).toContain("planejador");
    clicar(a, "ep-ir-planejador-login", m.cx);
    await m.assentar();
    expect(rotulos()).toEqual([rotulo("t12")]);
    // o segundo "Planejar" (o comando, de outra cópia ou da paleta): vai ao vivo, sem hc
    fx.paineis = [{ id: "pn1", terminal: "t12" }];
    comandar("epicos.planejar:p-loja|login");
    await m.assentar();
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "pane.focus", args: { terminal: "t12" } });
    expect(semRotulos()).toEqual([]);
    a = m.render();
    expect(estilo(achar(a, "ep-parar-login"), "tooltip")).toMatch(/o planejador/);
  });

  it("HERDR-119: botão direito na linha do planejador abre 'Mover para o espaço…' com o terminal e a pasta do épico", async () => {
    fx.terminais = [planejador({ address: "t51" })];
    const m = await aparecer();
    clicarDireito(m.render(), "ep-planejador-login", m.cx);
    expect(fx.overlays.at(-1).props).toEqual({ view: "pasta", modo: "mover-chat", chat: { terminal: "t51", nome: "plan-login", pasta: "p-loja", atual: null } });
  });

  it("o comando planejar com duas cópias à mostra e o planejador vivo sem painel pede UMA aba (revisão)", async () => {
    fx.terminais = [planejador({ address: "t21" })];
    const a = await aparecer();
    const b = await aparecer();
    comandar("epicos.planejar:p-loja|login");
    await a.assentar();
    await b.assentar();
    expect(rotulos()).toEqual([rotulo("t21")]);
    expect(semRotulos()).toEqual([]);
  });

  it("o clique antes de a janela ver o planejador vivo: o core recusa o nome (name_taken) e a janela vai ao vivo, sem erro (revisão)", async () => {
    respostaDoHc = (args) => {
      if (args[0] === "run") return { code: 1, stdout: "", stderr: JSON.stringify({ error: { kind: "name_taken", message: 'a live terminal is already named "plan-login"' } }) };
      if (args[0] === "ls") return { code: 0, stdout: JSON.stringify({ terminals: [{ address: "t22", name: "plan-login", state: "live" }] }), stderr: "" };
      return { code: 0, stdout: "{}", stderr: "" };
    };
    const m = await aparecer();
    clicar(m.render(), "ep-planejar-login", m.cx);
    await m.assentar();
    expect(hcs.map((x) => x[0])).toEqual(["run", "ls", "label"]);
    expect(hcs[1]).toEqual(["ls", "--json", "--label", "jsmd-herdr.epico=login"]);
    expect(rotulos()).toEqual([rotulo("t22")]);
    expect(() => achar(m.render(), "ep-aviso")).toThrow();
  });

  it("o planejador parado no diálogo de confiança: a primeira mensagem fica pendente (à parte da do gestor) e vai sozinha", async () => {
    respostaDoHc = (args) => {
      if (args[0] === "run") return { code: 0, stdout: JSON.stringify({ address: "t13" }), stderr: "" };
      if (args[0] === "wait") return { code: 0, stdout: JSON.stringify({ status: "blocked", turn: 0 }), stderr: "" };
      return { code: 0, stdout: JSON.stringify({ started: true }), stderr: "" };
    };
    const m = await aparecer();
    clicar(m.render(), "ep-planejar-login", m.cx);
    await m.assentar();
    expect(hcs.map((a) => a[0])).toEqual(["run", "wait"]);
    expect(fx.compartilhado["jsmd-herdr.planejador-pendente"]).toEqual({ v: 1, epicos: { login: { terminal: "t13", pasta: "p-loja", desde: expect.any(Number) } } });
    expect(fx.compartilhado["jsmd-herdr.gestor-pendente"]).toBeUndefined();
    fx.terminais = [planejador({ address: "t13", status: "blocked", turn: 0 })];
    let a = m.render();
    await m.assentar();
    expect(rotulos()).toEqual([rotulo("t13")]); // a pessoa responde na aba
    expect(texto(achar(a, "ep-planejador-login"))).toContain("confiar na pasta");
    expect(hcs.filter((x) => x[0] === "send")).toEqual([]);
    fx.terminais = [planejador({ address: "t13", status: "idle", turn: 0 })];
    m.render();
    await m.assentar();
    const envios = hcs.filter((x) => x[0] === "send");
    expect(envios).toHaveLength(1);
    expect(envios[0][2]).toContain("orientacoes/p-loja/planejador.md");
    expect(fx.compartilhado["jsmd-herdr.planejador-pendente"]).toEqual({ v: 1, epicos: {} });
    a = m.render();
    expect(texto(achar(a, "ep-aviso"))).toContain("Planejador do épico login iniciado");
  });

  it("o planejador que sai logo na subida: aviso de erro e nenhuma aba para um terminal morto", async () => {
    respostaDoHc = (args) => {
      if (args[0] === "run") return { code: 0, stdout: JSON.stringify({ address: "t9" }), stderr: "" };
      if (args[0] === "wait") return { code: 0, stdout: JSON.stringify({ status: null, exit_code: 1, turn: 0 }), stderr: "" };
      return { code: 0, stdout: "{}", stderr: "" };
    };
    const m = await aparecer();
    clicar(m.render(), "ep-planejar-login", m.cx);
    await m.assentar();
    expect(texto(achar(m.render(), "ep-aviso"))).toContain("o planejador saiu logo depois de subir");
    expect(rotulos()).toEqual([]);
  });

  it("parar a árvore alcança o planejador (ele tem o rótulo do épico)", async () => {
    fx.terminais = [planejador()];
    respostaDoHc = (args) => (args[0] === "ls" ? { code: 0, stdout: JSON.stringify({ terminals: [] }), stderr: "" } : { code: 0, stdout: "{}", stderr: "" });
    const m = await aparecer();
    comandar("epicos.parar-ja:p-loja|login");
    await m.assentar();
    await m.assentar();
    expect(hcs.filter((a) => a[0] === "kill").map((a) => a[1])).toEqual(["t9"]);
  });

  it("o ticket mostra as dependências (com o estado de cada uma), a pendente e o aviso", async () => {
    EPICOS[0].tickets = [
      tk("t1", "Já feito", "pronto", { relato: "r" }), tk("t2", "Base", "andando"),
      tk("t3", "Tela", "a-fazer", { depende: ["t1", "t2"], dependePendente: ["p4"], aviso: "a dependência p2 foi descartada antes de virar ticket", origem: "planejador" }),
    ];
    const m = await aparecer();
    const a = m.render();
    expect(texto(achar(a, "tk-deps-login-t3"))).toBe("depende de t1 (pronto), t2 (andando); espera a proposta p4 virar ticket");
    expect(texto(achar(a, "tk-aviso-login-t3"))).toContain("p2 foi descartada");
    expect(() => achar(a, "tk-deps-login-t1")).toThrow();
  });

  it("com a janela fechada (escondida), nenhum timer nem exec novo (orçamento 4.1)", async () => {
    PROPOSTAS = TRES();
    const m = await aparecer();
    expect(texto(achar(m.render(), "ep-propostas-cabeca-login"))).toContain("Propostas (3)");
    m.esconder();
    await m.avancar(65_000);
    const criados = m.cx.timers.length;
    const execs = contagem("exec");
    const timers = m.cx.timers.filter((t: any) => !t.cancelado).length;
    await m.avancar(10 * 60_000);
    expect(contagem("exec")).toBe(execs);
    expect(m.cx.timers.filter((t: any) => !t.cancelado).length).toBeLessThanOrEqual(timers);
    expect(m.cx.timers.length).toBe(criados); // nenhum timer criado com ela escondida
  });
});

describe("Épicos: o diálogo da proposta (M7)", () => {
  it("abrir a linha abre o diálogo; ele mostra o título, o texto inteiro e as dependências antes de qualquer botão valer", async () => {
    PROPOSTAS = TRES();
    const m = await aparecer();
    clicar(m.render(), "pr-login-p3", m.cx);
    expect(fx.overlays.at(-1)).toMatchObject({ kind: "dialog", props: { view: "epicos", modo: "proposta", pasta: "p-loja", epico: "login", proposta: "p3", titulo: "Login novo" } });
    const d = ligar({ ...fx.overlays.at(-1).props, overlay: "ov1" });
    let a = d.render();
    expect(texto(a)).toContain("Lendo a proposta");
    expect(achar(a, "pr-aprovar").tratadores.on_click).toBeUndefined(); // sem o texto, nada de aprovar
    await d.assentar();
    a = d.render();
    expect(chamadas.at(-1)).toEqual(["propostas", "--epico", "login", "--pasta", "p-loja", "--proposta", "p3", "--casa", CASA]);
    expect(texto(a)).toContain("Tela");
    expect(texto(achar(a, "pr-texto"))).toContain("A tela.");
    expect(texto(achar(a, "pr-dep-p1"))).toContain("proposta ainda não aprovada");
    expect(texto(achar(a, "pr-dep-t1"))).toContain("ticket, pronto");
    expect(texto(achar(a, "pr-aviso"))).toContain("p0 foi descartada");
    expect(achar(a, "pr-aprovar").tratadores.on_click).toBeDefined();
    expect(todos(a).some((el: any) => /aprovar todas/i.test(texto(el)))).toBe(false);
  });

  it("Aprovar chama o programa só para esta proposta, pede releitura e fecha", async () => {
    PROPOSTAS = TRES();
    const d = ligar({ view: "epicos", modo: "proposta", overlay: "ov2", pasta: "p-loja", epico: "login", titulo: "Login novo", proposta: "p1" });
    await d.assentar();
    clicar(d.render(), "pr-aprovar", d.cx);
    await d.assentar();
    expect(chamadas.filter((a) => a[0] === "aprovar")).toEqual([["aprovar", "--epico", "login", "--pasta", "p-loja", "--proposta", "p1", "--casa", CASA]]);
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "jsmd-herdr.epicos.atualizar", args: undefined });
    expect(fx.fechados).toEqual(["ov2"]);
  });

  it("Descartar apaga só esta; recusa do programa fica no diálogo; Esc fecha", async () => {
    PROPOSTAS = TRES();
    const d = ligar({ view: "epicos", modo: "proposta", overlay: "ov3", pasta: "p-loja", epico: "login", titulo: "Login novo", proposta: "p2" });
    await d.assentar();
    clicar(d.render(), "pr-descartar", d.cx);
    await d.assentar();
    expect(chamadas.filter((a) => a[0] === "descartar")).toEqual([["descartar", "--epico", "login", "--pasta", "p-loja", "--proposta", "p2", "--casa", CASA]]);
    expect(fx.fechados).toEqual(["ov3"]);
    const outro = ligar({ view: "epicos", modo: "proposta", overlay: "ov4", pasta: "p-loja", epico: "login", proposta: "p1" });
    await outro.assentar();
    fx.responder = () => ({ code: 1, stdout: JSON.stringify({ ok: false, erro: "a proposta p1 não existe", codigo: 1 }), stderr: "" });
    clicar(outro.render(), "pr-aprovar", outro.cx);
    await outro.assentar();
    expect(texto(achar(outro.render(), "pr-erro"))).toContain("não existe");
    expect(fx.fechados).toEqual(["ov3"]);
    achar(outro.render(), "pr-dialogo").tratadores.on_key_down({ key: "escape" }, { ...outro.cx, stop_propagation() {} });
    expect(fx.fechados).toEqual(["ov3", "ov4"]);
  });
});
