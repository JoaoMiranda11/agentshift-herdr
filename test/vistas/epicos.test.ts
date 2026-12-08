// A janela Épicos com os calços: o programa de tickets e o `hc` respondem pelo `fx.responder`.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import JsmdHerdr from "../../mod/jsmd-herdr/main.js";
import { achar, clicar, clicarDireito, estilo, texto, todos } from "../calco/gpui-kit.js";
import { comandar, contagem, dispararVigia, fx, recusarVigia, vigiasPendentes, zerar } from "../calco/herdr.js";
import { montar } from "../calco/montar.ts";
import { aba, espaco } from "./cena.ts";

const CASA = "/casa/.config/herdr-app";
const ok = (dado: unknown) => ({ code: 0, stdout: JSON.stringify({ ok: true, ...(dado as object) }) + "\n", stderr: "" });
const tk = (id: string, titulo: string, estado: string, extra = {}) => ({ id, titulo, estado, execucao: "", terminal: "", relato: "", motivo: "", historico: [], ...extra });
const EPICOS: any[] = [
  { id: "login", titulo: "Login novo", pasta: "p-loja", tickets: [
    tk("t1", "Tela", "andando", { execucao: "x1", terminal: "w1" }), tk("t2", "API", "a-fazer"), tk("t3", "Docs", "pronto", { relato: "r" }),
    tk("t4", "Infra", "bloqueado", { motivo: "pasta não confiada" }),
  ] },
  { id: "busca", titulo: "Busca", pasta: "p-site", tickets: [] },
];
const gestor = (extra = {}) => ({ address: "t7", name: "gestor-login", state: "live", status: "working", program: { name: "Claude" }, labels: { "jsmd-herdr.epico": "login", "jsmd-herdr.papel": "gestor" }, ...extra });
const trabalhador = (extra = {}) => ({ address: "t8", name: "w1", state: "live", status: "working", program: { name: "Claude" }, labels: { "jsmd-herdr.epico": "login", "jsmd-herdr.ticket": "t1", "jsmd-herdr.execucao": "x1" }, ...extra });

let chamadasDeTickets: string[][] = [];
let hcs: string[][] = [];
// O chat sem painel ganha a aba no espaço da pasta do épico (s1) pelos rótulos (HERDR-115), não pelo `terminal.keep`.
const rotulos = () => hcs.filter((x) => x[0] === "label");
const semRotulos = () => hcs.filter((x) => x[0] !== "label");
const rotulo = (t: string) => ["label", t, "herdr.space=s1", expect.stringMatching(/^herdr\.tab=tbjh[a-z0-9]+$/)];
let respostaDoHc: (args: string[]) => any = () => ({ code: 0, stdout: "{}", stderr: "" });
function responder() {
  fx.responder = (cmd: string, args: string[]) => {
    if (cmd === "hc") {
      hcs.push(args);
      return respostaDoHc(args);
    }
    if (cmd === "node" && String(args[0]).endsWith("tickets.mjs")) {
      const a = args.slice(1);
      chamadasDeTickets.push(a);
      if (a[0] === "listar") {
        const i = a.indexOf("--pasta");
        return ok({ epicos: i >= 0 ? EPICOS.filter((e) => e.pasta === a[i + 1]) : EPICOS, erros: [], proximo: null, cortado: false });
      }
      if (a[0] === "reconciliar") return ok({ epico: "login", mudancas: [{ ticket: "t1", de: "andando", para: "a-fazer", motivo: "x" }], orfaos: [] });
      return ok({ mudou: true });
    }
    return { code: 0, stdout: "", stderr: "" };
  };
}
const REPO_DA_LOJA = {
  v: 1, repos: { "r-loja": { nome: "loja", comum: "/w/loja/.git", maquina: null, raiz: "" } }, sugestoes: {},
  pastas: { [JSON.stringify([null, "/w/loja"])]: { comum: "/w/loja/.git", topo: "/w/loja" } },
};
const listares = () => chamadasDeTickets.filter((a) => a[0] === "listar");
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

afterEach(async () => {
  for (const m of abertas.splice(0)) await m.fechar();
});
beforeEach(() => {
  zerar();
  chamadasDeTickets = [];
  hcs = [];
  respostaDoHc = () => ({ code: 0, stdout: "{}", stderr: "" });
  fx.espacos = [espaco("s1", "loja", { active: true, folder: "/w/loja", tabs: [aba("a1", "x", { active: true })] })];
  fx.compartilhado["jsmd-herdr.pastas"] = {
    v: 1, atribuicoes: {},
    pastas: [
      { id: "p-loja", nome: "Loja", cor: "ansi2", dobrada: false, regras: [{ tipo: "caminho", caminho: "/w/loja", maquina: null }] },
      { id: "p-site", nome: "Site", cor: "ansi4", dobrada: false, regras: [] },
    ],
  };
  fx.compartilhado["jsmd-herdr.escopo"] = { v: 1, escopo: "p-loja", ultimo: {} };
  // a pasta do espaço é um repositório (o gestor, com worktree nova, só nasce num)
  fx.compartilhado["jsmd-herdr.repos"] = REPO_DA_LOJA;
  // o trabalhador do t1 (andando) vivo: sem ninguém vivo no épico, a janela reconciliaria sozinha (testes abaixo)
  fx.terminais = [trabalhador()];
  responder();
});

describe("janela Épicos", () => {
  it("mostra os épicos da pasta em foco, os tickets por estado e a contagem; lê só com --pasta", async () => {
    const m = await aparecer();
    const a = m.render();
    expect(listares()).toEqual([["listar", "--pasta", "p-loja", "--casa", CASA]]);
    const t = texto(a);
    expect(t).toContain("Épicos de Loja");
    expect(t).toContain("Login novo");
    expect(t).not.toContain("Busca");
    for (const s of ["Tela", "API", "Docs", "Infra", "pasta não confiada", "gestor parado"]) expect(t).toContain(s);
    expect(texto(achar(a, "conta-login-andando"))).toBe("1 Andando");
    expect(estilo(achar(a, "conta-login-andando"), "tooltip")).toContain("1 ticket");
    expect(() => achar(a, "conta-login-revisao")).toThrow(); // estado sem ticket não vira selo
    expect(texto(achar(a, "ep-resumo-login"))).toMatch(/\d+ de \d+ prontos?/);
    expect(texto(achar(a, "ep-estado-login-bloqueado"))).toBe("BLOQUEADO · 1");
  });

  it("'Todas' lê tudo e agrupa por pasta", async () => {
    fx.compartilhado["jsmd-herdr.escopo"] = { v: 1, escopo: null, ultimo: {} };
    const m = await aparecer();
    const a = m.render();
    expect(listares()[0]).toEqual(["listar", "--casa", CASA]);
    expect(texto(achar(a, "ep-pasta-p-loja"))).toBe("Loja");
    expect(texto(achar(a, "ep-pasta-p-site"))).toBe("Site");
    expect(texto(a)).toContain("Busca");
  });

  it("quem está no ticket aparece pelo rótulo, com o estado nosso; o clique foca o terminal", async () => {
    fx.terminais = [gestor(), trabalhador()];
    fx.agentes = [{ address: "t8", status: "working" }];
    const m = await aparecer();
    const a = m.render();
    expect(texto(achar(a, "tk-quem-login-t1-t8"))).toContain("w1");
    expect(texto(achar(a, "tk-quem-login-t1-t8"))).toContain("trabalhando");
    // o trabalhador nasce em segundo plano (`hc run --bg`): sem painel, o clique espia (o foco falhava com "no such pane")
    clicar(a, "tk-quem-login-t1-t8", m.cx);
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "terminal.peek", args: { terminal: "t8" } });
    fx.paineis = [{ id: "pn8", terminal: "t8" }];
    clicar(m.render(), "tk-quem-login-t1-t8", m.cx);
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "agent.focus", args: { terminal: "t8" } });
    expect(texto(achar(a, "ep-gestor-login"))).toBe("gestor trabalhando");
    // O gestor nasce em segundo plano (`hc run --bg`): sem painel, "Ir ao gestor" dá uma aba a ele (o `pane.focus` de
    // antes falhava com "no such pane", conferência de 2026-12-05).
    clicar(a, "ep-ir-login", m.cx);
    await m.assentar();
    expect(rotulos()).toEqual([rotulo("t7")]);
    expect(() => achar(a, "ep-iniciar-login")).toThrow();
  });

  it("HERDR-115: com o foco num espaço de outra pasta, 'Ir ao gestor' abre a aba no espaço da pasta do épico, com o nome, e vai a ela", async () => {
    fx.espacos = [
      espaco("s1", "loja", { folder: "/w/loja", tabs: [aba("a1", "x", { active: true })] }),
      espaco("s2", "outra", { active: true, folder: "/w/outra", tabs: [aba("a2", "y", { active: true })] }),
    ];
    fx.terminais = [gestor({ address: "t31" }), trabalhador()];
    const m = await aparecer();
    clicar(m.render(), "ep-ir-login", m.cx);
    await m.assentar();
    expect(rotulos()).toEqual([rotulo("t31")]); // s1, a da pasta, não o s2 à frente
    expect(fx.chamadas.run.some((r: any) => r.nome === "terminal.keep" || r.nome === "terminal.park")).toBe(false);
    const idDaAba = rotulos()[0][3].slice("herdr.tab=".length);
    // a aba ainda não apareceu: nada de nome nem foco
    m.render();
    expect(fx.chamadas.run.some((r: any) => r.nome === "tab.rename")).toBe(false);
    fx.paineis = [{ id: "pn31", terminal: "t31", tab: idDaAba }];
    m.render();
    expect(fx.chamadas.run.slice(-2)).toEqual([
      { nome: "tab.rename", args: { id: idDaAba, name: "gestor-login" } },
      { nome: "pane.focus", args: { terminal: "t31" } },
    ]);
    m.render();
    expect(fx.chamadas.run.filter((r: any) => r.nome === "tab.rename")).toHaveLength(1); // uma vez só
  });

  it("HERDR-115: sem espaço da pasta do épico aberto, 'Ir ao gestor' espia, sem mudar o gestor de lugar", async () => {
    fx.espacos = [espaco("s2", "outra", { active: true, folder: "/w/outra", tabs: [aba("a2", "y", { active: true })] })];
    fx.terminais = [gestor({ address: "t32" }), trabalhador()];
    const m = await aparecer();
    clicar(m.render(), "ep-ir-login", m.cx);
    await m.assentar();
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "terminal.peek", args: { terminal: "t32" } });
    expect(rotulos()).toEqual([]);
    // espiou, fechou a espiada e clicou de novo logo: espia de novo (a trava de 10 s é só do pedido de aba)
    clicar(m.render(), "ep-ir-login", m.cx);
    expect(fx.chamadas.run.filter((r: any) => r.nome === "terminal.peek")).toHaveLength(2);
  });

  it("HERDR-115: o hc label falhando vira aviso de erro, e um novo clique tenta de novo", async () => {
    respostaDoHc = (args) => (args[0] === "label" ? { code: 3, stdout: "", stderr: "no such terminal" } : { code: 0, stdout: "{}", stderr: "" });
    fx.terminais = [gestor({ address: "t33" }), trabalhador()];
    const m = await aparecer();
    clicar(m.render(), "ep-ir-login", m.cx);
    await m.assentar();
    const aviso = achar(m.render(), "ep-aviso");
    expect(texto(aviso)).toContain("Não deu para mover gestor-login");
    expect(texto(aviso)).toContain("no such terminal");
    clicar(m.render(), "ep-ir-login", m.cx);
    await m.assentar();
    expect(rotulos()).toHaveLength(2);
  });

  it("HERDR-119: botão direito na linha do gestor abre 'Mover para o espaço…'; escolher leva o gestor para lá, sem tirar o foco", async () => {
    fx.espacos = [
      espaco("s1", "loja", { active: true, folder: "/w/loja", tabs: [aba("a1", "x", { active: true })] }),
      espaco("s2", "outra", { folder: "/w/outra", tabs: [aba("a2", "y", { active: true })] }),
      espaco("m/s9", "longe", { folder: "/w/loja", machine: "m" }),
    ];
    fx.terminais = [gestor({ address: "t41" }), trabalhador()];
    const m = await aparecer();
    clicarDireito(m.render(), "ep-gestor-login", m.cx);
    const ov = fx.overlays.at(-1);
    expect(ov.props).toEqual({ view: "pasta", modo: "mover-chat", chat: { terminal: "t41", nome: "gestor-login", pasta: "p-loja", atual: null } });
    // o menu: os espaços desta máquina, os da pasta do épico primeiro
    const menu = ligar(ov.props);
    const a = menu.render();
    expect(todos(a).map((e: any) => e.elId).filter((id: any) => String(id).startsWith("mover-para-"))).toEqual(["mover-para-s1", "mover-para-s2"]);
    expect(estilo(achar(a, "mover-para-s1"), "tooltip")).toContain("da pasta do épico");
    clicar(a, "mover-para-s2", menu.cx);
    await menu.assentar();
    await m.assentar();
    expect(rotulos()).toEqual([["label", "t41", "herdr.space=s2", expect.stringMatching(/^herdr\.tab=tbjh/)]]);
    const idDaAba = rotulos()[0][3].slice("herdr.tab=".length);
    fx.paineis = [{ id: "pn41", terminal: "t41", tab: idDaAba }];
    m.render();
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "tab.rename", args: { id: idDaAba, name: "gestor-login" } }); // sem foco
  });

  it("HERDR-119: o gestor já num espaço: o menu não o oferece de novo, e escolher outro o tira de lá (park)", async () => {
    fx.espacos = [
      espaco("s1", "loja", { active: true, folder: "/w/loja", tabs: [aba("a1", "x", { active: true })] }),
      espaco("s2", "outra", { folder: "/w/outra", tabs: [aba("a2", "y", { active: true })] }),
    ];
    fx.terminais = [gestor({ address: "t42" }), trabalhador()];
    fx.agentes = [{ address: "t42", space: "s1", status: "working" }];
    fx.paineis = [{ id: "pn42", terminal: "t42", tab: "a1" }];
    const m = await aparecer();
    clicarDireito(m.render(), "ep-gestor-login", m.cx);
    const menu = ligar(fx.overlays.at(-1).props);
    const a = menu.render();
    expect(() => achar(a, "mover-para-s1")).toThrow();
    clicar(a, "mover-para-s2", menu.cx);
    await menu.assentar();
    expect(fx.chamadas.run).toContainEqual({ nome: "terminal.park", args: { terminal: "t42" } });
    expect(rotulos()).toEqual([["label", "t42", "herdr.space=s2", expect.stringMatching(/^herdr\.tab=tbjh/)]]);
  });

  it("gestor com painel (já numa aba): 'Ir ao gestor' foca o painel, sem outra aba", async () => {
    fx.terminais = [gestor()];
    fx.paineis = [{ id: "pn7", terminal: "t7" }];
    const m = await aparecer();
    const a = m.render();
    clicar(a, "ep-ir-login", m.cx);
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "pane.focus", args: { terminal: "t7" } });
    clicar(a, "ep-gestor-login", m.cx);
    expect(fx.chamadas.run.some((r: any) => r.nome === "terminal.keep")).toBe(false);
  });

  it("o estado do gestor aparece uma vez só (nada de 'gestor espera você · espera você')", async () => {
    fx.terminais = [gestor({ status: "blocked", address: "t27" })];
    const m = await aparecer();
    const t = texto(achar(m.render(), "ep-gestor-login"));
    expect(t.match(/espera você/g)).toHaveLength(1);
  });

  it("épico sem ticket: sem selos de contagem, com a frase do que fazer", async () => {
    const antes = EPICOS[0].tickets;
    EPICOS[0].tickets = [];
    try {
      const m = await aparecer();
      const a = m.render();
      expect(() => achar(a, "contagens-login")).toThrow();
      expect(texto(achar(a, "ep-login"))).toContain("Sem tickets ainda");
    } finally {
      EPICOS[0].tickets = antes;
    }
  });

  it("gestor bloqueado: 'espera você' com o fundo de alerta, e o botão vai a ele (nada de reenviar)", async () => {
    fx.terminais = [gestor({ status: "blocked", address: "t17" })]; // outro endereço: a aba do t7 saiu no teste acima (uma por 10 s)
    const m = await aparecer();
    const a = m.render();
    expect(texto(achar(a, "ep-gestor-login"))).toContain("gestor espera você");
    expect(estilo(achar(a, "ep-gestor-login"), "bg")).toBe(fx.tema.blocked + "26");
    expect(() => achar(a, "ep-iniciar-login")).toThrow();
    clicar(a, "ep-ir-login", m.cx);
    await m.assentar();
    expect(rotulos()).toEqual([rotulo("t17")]);
    expect(semRotulos()).toEqual([]);
  });

  it("pasta fora de repositório com worktree nova: 'Iniciar gestor' desativado, a dica diz por quê e o que fazer", async () => {
    fx.compartilhado["jsmd-herdr.repos"] = { v: 1, repos: {}, sugestoes: {}, pastas: { [JSON.stringify([null, "/w/loja"])]: { nao: true } } };
    const m = await aparecer();
    const b = achar(m.render(), "ep-iniciar-login");
    expect(estilo(b, "tooltip")).toContain("/w/loja não é um repositório git");
    expect(() => clicar(m.render(), "ep-iniciar-login", m.cx)).toThrow(/on_click/); // desativado
    // pelo comando (a paleta) também não nasce: a recusa vira aviso
    comandar("epicos.iniciar:p-loja|login");
    await m.assentar();
    expect(hcs.filter((a) => a[0] === "run")).toEqual([]);
    expect(texto(m.render())).toContain("não é um repositório git");
    // com a equipe na mesma pasta (sem worktree), pode
    fx.compartilhado["jsmd-herdr.equipe"] = { v: 1, pastas: { "p-loja": { worktree: "mesma" } } };
    expect(estilo(achar(m.render(), "ep-iniciar-login"), "tooltip")).toContain("Iniciar o gestor do épico em /w/loja");
  });

  it("iniciar o gestor: grava as orientações, hc run com rótulos, espera a subida e manda só o caminho e o id", async () => {
    respostaDoHc = (args) => {
      if (args[0] === "run") return { code: 0, stdout: JSON.stringify({ address: "t7", name: "gestor-login", state: "live", turn: 0 }), stderr: "" };
      // a forma medida: `ended: true` mesmo com o terminal vivo (é a espera que acabou)
      if (args[0] === "wait") return { code: 0, stdout: JSON.stringify({ children: [], ended: true, exit_code: null, reason: "status", signal: null, status: "idle", terminal: "t7", turn: 0 }), stderr: "" };
      if (args[0] === "send") return { code: 0, stdout: JSON.stringify({ started: true }), stderr: "" };
      return { code: 0, stdout: "{}", stderr: "" };
    };
    const m = await aparecer();
    clicar(m.render(), "ep-iniciar-login", m.cx);
    await m.assentar();
    await m.assentar();
    const dir = `${CASA}/data/jsmd-herdr-mod/orientacoes/p-loja`;
    const gravados = fx.chamadas.writeTextFile.map((w: any) => w.caminho);
    expect(gravados).toEqual([`${dir}/gestor.md`, `${dir}/trabalhador.md`]);
    expect(fx.arquivos[`${dir}/gestor.md`]).toContain("No máximo 2 trabalhadores");
    expect(fx.arquivos[`${dir}/gestor.md`]).toContain("uso.mjs claude");
    expect(hcs[0]).toEqual(["run", "--bg", "--json", "--name", "gestor-login", "--label", "jsmd-herdr.epico=login", "--label", "jsmd-herdr.papel=gestor", "--label", "jsmd-herdr.pasta=p-loja", "--cwd", "/w/loja", "--", "claude", "--model", "sonnet", "--effort", "medium"]);
    expect(hcs[1]).toEqual(["wait", "t7", "--json", "--timeout", "30"]);
    expect(hcs[2][0]).toBe("send");
    expect(hcs[2][2]).toContain(`${dir}/gestor.md`);
    expect(hcs[2][2]).toContain("login");
    for (const titulo of ["Tela", "API", "Login novo"]) expect(hcs[2][2]).not.toContain(titulo);
    expect(listares().length).toBe(2); // releu depois da ação
    expect(texto(achar(m.render(), "ep-aviso"))).toContain("Gestor do épico login iniciado");
    expect(fx.chamadas.notify).toEqual([]); // sem toast: o fechar dele larga a chamada que voa em outra cópia (M3)
  });

  it("o gestor pedindo confiança na subida: não responde por você; a primeira mensagem fica pendente e vai sozinha, uma vez", async () => {
    respostaDoHc = (args) => {
      if (args[0] === "run") return { code: 0, stdout: JSON.stringify({ address: "t7" }), stderr: "" };
      if (args[0] === "wait") return { code: 0, stdout: JSON.stringify({ reason: "status", status: "blocked", turn: 0 }), stderr: "" };
      return { code: 0, stdout: JSON.stringify({ started: true }), stderr: "" };
    };
    const m = await aparecer();
    clicar(m.render(), "ep-iniciar-login", m.cx);
    await m.assentar();
    expect(hcs.map((a) => a[0])).toEqual(["run", "wait"]); // nem keys, nem send
    expect(fx.compartilhado["jsmd-herdr.gestor-pendente"]).toEqual({ v: 1, epicos: { login: { terminal: "t7", pasta: "p-loja", desde: expect.any(Number) } } });
    expect(texto(achar(m.render(), "ep-aviso"))).toMatch(/confiar na pasta/);
    // o herdr redesenha a cada mudança de estado: bloqueado, depois sem estado (respondendo), nada sai
    for (const status of ["blocked", null]) {
      fx.terminais = [gestor({ status, turn: 0 })];
      const a = m.render();
      await m.assentar();
      expect(texto(achar(a, "ep-gestor-login"))).toContain("esperando você confiar na pasta");
      expect(texto(achar(a, "ep-ir-login"))).toBe("Ir ao gestor");
      expect(() => achar(a, "ep-iniciar-login")).toThrow();
    }
    expect(hcs.filter((a) => a[0] === "send")).toEqual([]);
    // a pessoa confiou: idle sem turno → a primeira mensagem vai, com só o caminho e o id
    fx.terminais = [gestor({ status: "idle", turn: 0 })];
    m.render();
    await m.assentar();
    const envios = hcs.filter((a) => a[0] === "send");
    expect(envios).toHaveLength(1);
    expect(envios[0][1]).toBe("t7");
    expect(envios[0][2]).toContain(`${CASA}/data/jsmd-herdr-mod/orientacoes/p-loja/gestor.md`);
    for (const titulo of ["Tela", "API", "Login novo"]) expect(envios[0][2]).not.toContain(titulo);
    expect(fx.compartilhado["jsmd-herdr.gestor-pendente"]).toEqual({ v: 1, epicos: {} });
    expect(texto(achar(m.render(), "ep-aviso"))).toContain("depois da confiança na pasta");
    expect(fx.chamadas.notify).toEqual([]);
    // mais desenhos com o mesmo estado (e outra cópia) não mandam de novo
    const outra = await aparecer();
    for (let i = 0; i < 3; i++) {
      m.render();
      outra.render();
      await m.assentar();
    }
    expect(hcs.filter((a) => a[0] === "send")).toHaveLength(1);
    expect(texto(achar(m.render(), "ep-gestor-login"))).not.toContain("confiar");
  });

  it("gestor codex no diálogo de confiança (D77): sem estado, a tela diz; fica pendente com a folga de um turno e vai sozinho", async () => {
    fx.compartilhado["jsmd-herdr.equipe"] = { v: 1, pastas: { "p-loja": { provedores: ["codex"], gestor: { programa: "codex", modelo: "gpt-5.6-luna", esforco: "low" } } } };
    const tela = readFileSync(join(import.meta.dirname, "../fixtures/codex/confianca-0.173.0.txt"), "utf8");
    let lidas = 0;
    respostaDoHc = (args) => {
      if (args[0] === "run") return { code: 0, stdout: JSON.stringify({ address: "t7" }), stderr: "" };
      // o codex no diálogo não informa estado: o wait só volta no tempo esgotado (medido, pesquisa 6.12)
      if (args[0] === "wait") return { code: 0, stdout: JSON.stringify({ ended: false, reason: "timeout", status: null, turn: 0, exit_code: null }), stderr: "" };
      if (args[0] === "read") return { code: 0, stdout: JSON.stringify({ complete: true, how: "screen", text: lidas++ === 0 ? "\n› Ask Codex to do anything" : tela }), stderr: "" };
      return { code: 0, stdout: JSON.stringify({ started: true }), stderr: "" };
    };
    const m = await aparecer();
    clicar(m.render(), "ep-iniciar-login", m.cx);
    await m.assentar();
    await m.assentar();
    // espera curta, lê a tela (a abertura ainda), espera de novo, lê (o diálogo): pendente; nem tecla nem mensagem
    expect(hcs.map((a) => a[0])).toEqual(["run", "wait", "read", "wait", "read"]);
    expect(hcs[1]).toEqual(["wait", "t7", "--json", "--timeout", "3"]);
    expect(fx.compartilhado["jsmd-herdr.gestor-pendente"]).toEqual({ v: 1, epicos: { login: { terminal: "t7", pasta: "p-loja", desde: expect.any(Number), folga: 1 } } });
    expect(texto(achar(m.render(), "ep-aviso"))).toMatch(/confiar na pasta/);
    // a pessoa confiou (pela fila ou no terminal): o codex anda um turno sozinho e fica idle; a mensagem vai, uma vez
    fx.terminais = [gestor({ status: "working", turn: 0 })];
    m.render();
    await m.assentar();
    fx.terminais = [gestor({ status: "idle", turn: 1 })];
    m.render();
    await m.assentar();
    expect(hcs.filter((a) => a[0] === "send")).toHaveLength(1);
    expect(hcs.filter((a) => a[0] === "keys")).toEqual([]);
  });

  it("gestor codex com o hc wait falhando na hora (not_found): sai na primeira volta com o erro do hc, sem laço de wait + read", async () => {
    fx.compartilhado["jsmd-herdr.equipe"] = { v: 1, pastas: { "p-loja": { provedores: ["codex"], gestor: { programa: "codex" } } } };
    respostaDoHc = (args) => {
      if (args[0] === "run") return { code: 0, stdout: JSON.stringify({ address: "t7" }), stderr: "" };
      if (args[0] === "wait") return { code: 3, stdout: JSON.stringify({ error: { kind: "not_found", message: "terminal t7 not found" } }), stderr: "" };
      return { code: 0, stdout: JSON.stringify({ text: "" }), stderr: "" };
    };
    const m = await aparecer();
    clicar(m.render(), "ep-iniciar-login", m.cx);
    for (let i = 0; i < 4; i++) await m.assentar(); // relógio de verdade: nada de Date.now() andando 4 s por chamada
    expect(hcs.filter((a) => a[0] === "wait").length).toBeLessThanOrEqual(2);
    expect(hcs.filter((a) => a[0] === "read")).toEqual([]);
    expect(hcs.filter((a) => a[0] === "send")).toEqual([]);
    expect(texto(achar(m.render(), "ep-aviso"))).toContain("terminal t7 not found");
  });

  it("gestor codex com o hc wait sem JSON: também sai na primeira volta", async () => {
    fx.compartilhado["jsmd-herdr.equipe"] = { v: 1, pastas: { "p-loja": { provedores: ["codex"], gestor: { programa: "codex" } } } };
    respostaDoHc = (args) => {
      if (args[0] === "run") return { code: 0, stdout: JSON.stringify({ address: "t7" }), stderr: "" };
      if (args[0] === "wait") return { code: 0, stdout: "", stderr: "" };
      return { code: 0, stdout: JSON.stringify({ text: "" }), stderr: "" };
    };
    const m = await aparecer();
    clicar(m.render(), "ep-iniciar-login", m.cx);
    for (let i = 0; i < 4; i++) await m.assentar();
    expect(hcs.filter((a) => a[0] === "wait")).toHaveLength(1);
    expect(texto(achar(m.render(), "ep-aviso"))).toContain("o hc não esperou o gestor (codex)");
  });

  it("gestor codex que não informa estado nem mostra o diálogo em 30 s: erro, sem colar a mensagem às cegas", async () => {
    fx.compartilhado["jsmd-herdr.equipe"] = { v: 1, pastas: { "p-loja": { provedores: ["codex"], gestor: { programa: "codex" } } } };
    let agora = 1_000_000;
    vi.spyOn(Date, "now").mockImplementation(() => (agora += 4000));
    respostaDoHc = (args) => {
      if (args[0] === "run") return { code: 0, stdout: JSON.stringify({ address: "t7" }), stderr: "" };
      if (args[0] === "wait") return { code: 0, stdout: JSON.stringify({ ended: false, reason: "timeout", status: null, turn: 0, exit_code: null }), stderr: "" };
      if (args[0] === "read") return { code: 0, stdout: JSON.stringify({ text: "\n› Ask Codex to do anything" }), stderr: "" };
      return { code: 0, stdout: "{}", stderr: "" };
    };
    const m = await aparecer();
    clicar(m.render(), "ep-iniciar-login", m.cx);
    for (let i = 0; i < 6; i++) await m.assentar();
    vi.restoreAllMocks();
    expect(hcs.filter((a) => a[0] === "send")).toEqual([]);
    expect(hcs.filter((a) => a[0] === "wait").length).toBeLessThanOrEqual(10);
    expect(texto(achar(m.render(), "ep-aviso"))).toMatch(/não informou estado/);
  });

  it("duas cópias à mostra veem o gestor idle ao mesmo tempo: uma mensagem só", async () => {
    fx.compartilhado["jsmd-herdr.gestor-pendente"] = { v: 1, epicos: { login: { terminal: "t7", pasta: "p-loja" } } };
    let soltar: () => void = () => {};
    respostaDoHc = (args) => (args[0] === "send" ? new Promise((r) => (soltar = () => r({ code: 0, stdout: "{}", stderr: "" }))) : { code: 0, stdout: "{}", stderr: "" });
    const a = ligar();
    const b = ligar();
    fx.terminais = [gestor({ status: "idle", turn: 0 })];
    a.render();
    b.render();
    for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r));
    a.render();
    b.render();
    for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r));
    expect(hcs.filter((x) => x[0] === "send")).toHaveLength(1);
    soltar();
    await a.assentar();
    expect(hcs.filter((x) => x[0] === "send")).toHaveLength(1);
  });

  it("o `hc send` da primeira mensagem largado pela plataforma: a pendência fica e, passado o prazo, o core decide (uma entrega só)", async () => {
    // `assentar` espera as chamadas que voam, e esta nunca volta: a poeira baixa por voltas do laço de eventos
    const poeira = async () => { for (let i = 0; i < 40; i++) await new Promise((r) => setImmediate(r)); };
    const largadas: (() => void)[] = []; // soltas no fim: o calço conta a chamada que voa, e os testes seguintes esperariam por ela
    for (const chegou of [false, true]) {
      fx.compartilhado["jsmd-herdr.gestor-pendente"] = { v: 1, epicos: { login: { terminal: "t7", pasta: "p-loja", desde: Date.now() } } };
      hcs = [];
      let envios = 0;
      // o primeiro `hc send` nunca volta (uma recarga do herdr-app largou a tarefa, pesquisa 6.10); o core diz se chegou
      respostaDoHc = (args) => {
        if (args[0] === "send") return envios++ === 0 ? new Promise((r) => largadas.push(() => r({ code: 1, stdout: "", stderr: "tarde" }))) : { code: 0, stdout: "{}", stderr: "" };
        if (args[0] === "ls") return { code: 0, stdout: JSON.stringify({ terminals: [gestor({ status: "idle", turn: chegou ? 1 : 0 })] }), stderr: "" };
        return { code: 0, stdout: "{}", stderr: "" };
      };
      fx.terminais = [trabalhador(), gestor({ status: "idle", turn: 0 })];
      const m = ligar();
      m.render();
      await poeira();
      expect(hcs.filter((a) => a[0] === "send")).toHaveLength(1);
      // a pendência não saiu antes da entrega: fica marcada como "enviando"
      expect(fx.compartilhado["jsmd-herdr.gestor-pendente"].epicos.login).toEqual(expect.objectContaining({ terminal: "t7", enviadoEm: expect.any(Number) }));
      // dentro do prazo, outros desenhos não mandam de novo
      m.render();
      await poeira();
      expect(hcs.filter((a) => a[0] === "send")).toHaveLength(1);
      // passado o prazo (o da ação em curso também), o `terminals()` ainda o mostra parado: confere no core antes de reenviar
      const agora = Date.now() + (chegou ? 200_000 : 100_000);
      vi.spyOn(Date, "now").mockImplementation(() => agora);
      m.render();
      await poeira();
      m.render();
      await poeira();
      vi.restoreAllMocks();
      expect(hcs.some((a) => a[0] === "ls" && a.includes("jsmd-herdr.epico=login")), "conferiu no core").toBe(true);
      expect(hcs.filter((a) => a[0] === "send")).toHaveLength(chegou ? 1 : 2);
      expect(fx.compartilhado["jsmd-herdr.gestor-pendente"]).toEqual({ v: 1, epicos: {} });
    }
    for (const soltar of largadas) soltar();
    await poeira();
  });

  describe("o reenvio da primeira mensagem (revisão da fatia P)", () => {
    const poeira = async () => { for (let i = 0; i < 40; i++) await new Promise((r) => setImmediate(r)); };
    let largadas: ((r: any) => void)[] = [];
    let noCore: any = null;
    let lsFalha = false;
    beforeEach(() => {
      largadas = [];
      noCore = gestor({ status: "idle", turn: 0 });
      lsFalha = false;
      fx.compartilhado["jsmd-herdr.gestor-pendente"] = { v: 1, epicos: { login: { terminal: "t7", pasta: "p-loja", desde: Date.now() } } };
      let envios = 0;
      respostaDoHc = (args) => {
        if (args[0] === "send") return envios++ === 0 ? new Promise((r) => largadas.push(r)) : { code: 0, stdout: "{}", stderr: "" };
        if (args[0] === "ls") return lsFalha ? { code: 1, stdout: "", stderr: "core fora" } : { code: 0, stdout: JSON.stringify({ terminals: [noCore] }), stderr: "" };
        return { code: 0, stdout: "{}", stderr: "" };
      };
      fx.terminais = [trabalhador(), gestor({ status: "idle", turn: 0 })];
    });
    afterEach(async () => {
      for (const soltar of largadas) soltar({ code: 1, stdout: "", stderr: "tarde" });
      await poeira();
    });
    /** Um desenho com o relógio `ms` à frente (passa os prazos do envio e da ação em curso). */
    async function depois(m: any, ms: number) {
      const agora = Date.now() + ms;
      vi.spyOn(Date, "now").mockImplementation(() => agora);
      m.render();
      await poeira();
      m.render();
      await poeira();
      vi.restoreAllMocks();
    }
    const envios = () => hcs.filter((a) => a[0] === "send").length;
    const aviso = (m: any) => { try { return texto(achar(m.render(), "ep-aviso")); } catch { return ""; } };

    it("o core diz bloqueado (ou sem estado): não reenvia nem esquece; fica para a próxima conferência", async () => {
      const m = ligar();
      m.render();
      await poeira();
      noCore = gestor({ status: "blocked", turn: 0 });
      await depois(m, 100_000);
      expect(envios()).toBe(1);
      expect(fx.compartilhado["jsmd-herdr.gestor-pendente"].epicos.login).toBeTruthy();
      expect(aviso(m)).not.toMatch(/Pare a árvore/);
    });

    it("o `hc send` lento que volta depois do reenvio não limpa nem avisa erro", async () => {
      const m = ligar();
      m.render();
      await poeira();
      await depois(m, 100_000); // reenvia (core idle sem turno) e o reenvio volta ok
      expect(envios()).toBe(2);
      expect(fx.compartilhado["jsmd-herdr.gestor-pendente"]).toEqual({ v: 1, epicos: {} });
      // um épico novo pendente noutro gestor não pode sumir com a volta tardia
      fx.compartilhado["jsmd-herdr.gestor-pendente"] = { v: 1, epicos: { login: { terminal: "t7", pasta: "p-loja", desde: Date.now(), enviadoEm: Date.now() + 5 } } };
      largadas.shift()!({ code: 1, stdout: "", stderr: "tarde" });
      await poeira();
      expect(fx.compartilhado["jsmd-herdr.gestor-pendente"].epicos.login).toBeTruthy();
      expect(aviso(m)).not.toMatch(/não foi/);
    });

    it("o `hc ls` da conferência falhando: avisa que tenta de novo; desiste e diz \"Pare a árvore\" só depois de 3 falhas", async () => {
      lsFalha = true;
      const m = ligar();
      m.render();
      await poeira();
      for (let i = 1; i <= 2; i++) {
        await depois(m, 100_000 * i);
        expect(fx.compartilhado["jsmd-herdr.gestor-pendente"].epicos.login?.falhas, `falha ${i}`).toBe(i);
        expect(aviso(m), `falha ${i}`).not.toMatch(/Pare a árvore/);
        expect(aviso(m), `falha ${i}`).toMatch(/tento de novo/);
      }
      await depois(m, 300_000);
      expect(fx.compartilhado["jsmd-herdr.gestor-pendente"]).toEqual({ v: 1, epicos: {} });
      expect(aviso(m)).toMatch(/Pare a árvore/);
      expect(envios()).toBe(1);
    });
  });

  it("pendência de um gestor que saiu (a pessoa escolheu não confiar), que já andou ou que sumiu há tempo: esquecida, sem mensagem", async () => {
    fx.compartilhado["jsmd-herdr.gestor-pendente"] = { v: 1, epicos: {
      login: { terminal: "t7", pasta: "p-loja", desde: Date.now() }, busca: { terminal: "t3", pasta: "p-site", desde: Date.now() },
      velho: { terminal: "t4", pasta: "p-loja", desde: Date.now() - 120_000 }, novo: { terminal: "t6", pasta: "p-loja", desde: Date.now() },
    } };
    fx.terminais = [trabalhador(), gestor({ state: "finished", exit_code: 0 }), gestor({ address: "t3", labels: { "jsmd-herdr.epico": "busca", "jsmd-herdr.papel": "gestor" }, status: "idle", turn: 2 })];
    const m = await aparecer();
    await m.assentar();
    // o recém-lançado que a lista ainda não trouxe fica esperando
    expect(Object.keys(fx.compartilhado["jsmd-herdr.gestor-pendente"].epicos)).toEqual(["novo"]);
    expect(hcs.filter((x) => x[0] === "send")).toEqual([]);
  });

  it("hc recusando o lançamento vira aviso de erro, sem send", async () => {
    respostaDoHc = () => ({ code: 1, stdout: JSON.stringify({ error: { kind: "spawn_failed", message: "cannot start \"claude\"" } }), stderr: "" });
    const m = await aparecer();
    clicar(m.render(), "ep-iniciar-login", m.cx);
    await m.assentar();
    expect(hcs.map((a) => a[0])).toEqual(["run"]);
    expect(texto(achar(m.render(), "ep-aviso"))).toContain("cannot start");
  });

  it("sem onde iniciar (pasta sem espaço nem regra de caminho), o botão fica parado e diz por quê", async () => {
    fx.compartilhado["jsmd-herdr.escopo"] = { v: 1, escopo: "p-site", ultimo: {} };
    const m = await aparecer();
    const b = achar(m.render(), "ep-iniciar-busca");
    expect(estilo(b, "tooltip")).toMatch(/abra um espaço/);
    expect(b.tratadores.on_click).toBeUndefined();
  });

  it("um comando de iniciar repetido (duas cópias) não abre dois gestores", async () => {
    let soltar: () => void = () => {};
    respostaDoHc = (args) => args[0] === "run" ? new Promise((r) => (soltar = () => r({ code: 0, stdout: JSON.stringify({ address: "t7" }), stderr: "" }))) : { code: 0, stdout: "{}", stderr: "" };
    const a = await aparecer();
    const b = await aparecer();
    comandar("epicos.iniciar:p-loja|login");
    // com o `hc run` preso, `assentar` não volta: só deixa as tarefas andarem
    for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r));
    expect(hcs.filter((x) => x[0] === "run")).toHaveLength(1);
    soltar();
    await a.assentar();
    expect(hcs.filter((x) => x[0] === "run")).toHaveLength(1);
  });

  it("ação largada pela plataforma (a chamada nunca volta) não prende o botão para sempre: vence em 90 s", async () => {
    let largar: () => void = () => {};
    respostaDoHc = (args) => (args[0] === "run" ? new Promise((r) => (largar = () => r({ code: 1, stdout: "", stderr: "x" }))) : { code: 0, stdout: "{}", stderr: "" });
    const m = await aparecer();
    clicar(m.render(), "ep-iniciar-login", m.cx);
    for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
    expect(texto(achar(m.render(), "ep-iniciar-login"))).toBe("Iniciando…");
    const agora = Date.now();
    const relogio = vi.spyOn(Date, "now").mockReturnValue(agora + 91_000);
    try {
      const b = achar(m.render(), "ep-iniciar-login");
      expect(texto(b)).toBe("Iniciar gestor");
      expect(b.tratadores.on_click).toBeDefined();
    } finally {
      relogio.mockRestore();
      largar(); // o calço só fecha a vista sem chamada voando
      await m.assentar();
    }
  });

  it("parar a árvore: pede confirmação; confirmado, mata o gestor, depois quem sobreviveu, e reconcilia sem eles", async () => {
    fx.terminais = [gestor(), trabalhador({ address: "t9", name: "sobra" })];
    respostaDoHc = (args) => {
      if (args[0] === "kill" && args[1] === "t9") return { code: 3, stdout: JSON.stringify({ error: { kind: "not_found" } }), stderr: "" };
      // o core já tem um trabalhador que o terminals() do app ainda não trouxe (t10), e o t9 que já morreu
      if (args[0] === "ls") return { code: 0, stdout: JSON.stringify({ terminals: [{ address: "t9", state: "live" }, { address: "t10", name: "w-novo", state: "live" }] }), stderr: "" };
      return { code: 0, stdout: "{}", stderr: "" };
    };
    const m = await aparecer();
    clicar(m.render(), "ep-parar-login", m.cx);
    expect(hcs).toEqual([]);
    const ov = fx.overlays.at(-1);
    expect(ov.props).toMatchObject({ view: "confirmar", acao: "jsmd-herdr.epicos.parar-ja:p-loja|login", rotulo: "Parar" });
    expect(ov.props.texto).toContain("2 terminais");
    comandar("epicos.parar-ja:p-loja|login");
    await m.assentar();
    expect(hcs).toEqual([["kill", "t7", "--json"], ["kill", "t9", "--json"], ["ls", "--json", "--label", "jsmd-herdr.epico=login"], ["kill", "t10", "--json"]]);
    const rec = chamadasDeTickets.find((a) => a[0] === "reconciliar")!;
    expect(rec.slice(0, 6)).toEqual(["reconciliar", "--epico", "login", "--pasta", "p-loja", "--terminais"]);
    const lista = JSON.parse(rec[6]).terminals;
    expect(lista.map((x: any) => [x.address, x.state])).toEqual([["t7", "finished"], ["t9", "finished"]]);
    expect(lista[1].labels["jsmd-herdr.ticket"]).toBe("t1");
    expect(texto(achar(m.render(), "ep-aviso"))).toContain("Árvore parada: 3 terminal(is)");
    expect(fx.chamadas.notify).toEqual([]);
    // reler pelo botão dispensa o aviso de sucesso (o de erro fica até o X)
    clicar(m.render(), "ep-atualizar", m.cx);
    expect(() => achar(m.render(), "ep-aviso")).toThrow();
  });

  it("parar sem nada rodando fica parado; o kill que falha vira aviso", async () => {
    fx.terminais = [];
    const m = await aparecer();
    await m.assentar(); // a reconciliação sozinha (ninguém vivo no épico) acaba
    expect(() => achar(m.render(), "ep-parar-login")).toThrow(); // nada a parar: o botão não aparece
    fx.terminais = [gestor()];
    respostaDoHc = () => ({ code: 1, stdout: "", stderr: "socket fechado" });
    m.render();
    comandar("epicos.parar-ja:p-loja|login");
    await m.assentar();
    expect(texto(achar(m.render(), "ep-aviso"))).toContain("socket fechado");
  });

  it("ticket andando sem ninguém vivo no épico: reconcilia sozinho, uma vez por mudança dos terminais", async () => {
    // o core (na hora) confirma: ninguém do épico vivo; a lista que vai ao programa é a dele
    respostaDoHc = (args) => ({ code: 0, stdout: JSON.stringify({ terminals: args.includes("--label") ? [] : [{ address: "t1", name: null, state: "live" }] }), stderr: "" });
    fx.terminais = [];
    const m = await aparecer();
    await m.assentar();
    const recs = () => chamadasDeTickets.filter((a) => a[0] === "reconciliar");
    expect(recs()).toHaveLength(1);
    expect(hcs.slice(0, 2)).toEqual([["ls", "--json", "--label", "jsmd-herdr.epico=login"], ["ls", "--json"]]);
    expect(recs()[0].slice(0, 5)).toEqual(["reconciliar", "--epico", "login", "--pasta", "p-loja"]);
    expect(JSON.parse(recs()[0][6]).terminals.map((t: any) => t.address)).toEqual(["t1"]);
    await m.assentar();
    expect(listares().length).toBeGreaterThanOrEqual(2); // releu depois
    // a fixture continua com t1 andando: sem mudança nos terminais, nada de novo (sem laço)
    for (let i = 0; i < 4; i++) {
      m.render();
      await m.assentar();
    }
    expect(recs()).toHaveLength(1);
    // os terminais mudaram (um gestor de outro épico nasceu): mais uma tentativa
    fx.terminais = [gestor({ address: "t3", labels: { "jsmd-herdr.epico": "busca", "jsmd-herdr.papel": "gestor" } })];
    m.render();
    await m.assentar();
    expect(recs()).toHaveLength(2);
    // com o trabalhador vivo, não
    fx.terminais = [trabalhador()];
    m.render();
    await m.assentar();
    expect(recs()).toHaveLength(2);
  });

  it("iniciar no meio de uma reconciliação sozinha espera ela acabar (não é descartado, e o gestor não nasce no meio)", async () => {
    let soltarLs: () => void = () => {};
    respostaDoHc = (args) => {
      if (args[0] === "ls" && args.includes("--label")) return new Promise((r) => (soltarLs = () => r({ code: 0, stdout: JSON.stringify({ terminals: [] }), stderr: "" })));
      if (args[0] === "ls") return { code: 0, stdout: JSON.stringify({ terminals: [] }), stderr: "" };
      if (args[0] === "run") return { code: 0, stdout: JSON.stringify({ address: "t7" }), stderr: "" };
      if (args[0] === "wait") return { code: 0, stdout: JSON.stringify({ status: "idle", turn: 0 }), stderr: "" };
      return { code: 0, stdout: "{}", stderr: "" };
    };
    fx.terminais = [];
    const m = ligar();
    m.render();
    for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r));
    m.render(); // a lista chegou: o épico vira candidato e a reconciliação começa (o hc ls fica preso)
    for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r));
    expect(hcs.map((a) => a[0])).toEqual(["ls"]);
    comandar("epicos.iniciar:p-loja|login");
    for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r));
    expect(hcs.map((a) => a[0])).toEqual(["ls"]); // o iniciar espera
    soltarLs();
    await m.assentar();
    await m.assentar();
    const ordem = [...hcs.map((a) => a[0])];
    expect(ordem.indexOf("run")).toBeGreaterThan(ordem.lastIndexOf("ls"));
    expect(chamadasDeTickets.findIndex((a) => a[0] === "reconciliar")).toBeGreaterThanOrEqual(0);
    expect(hcs.filter((a) => a[0] === "run")).toHaveLength(1);
  });

  it("o terminals() do app atrasado não engana: com alguém do épico vivo no core, não reconcilia", async () => {
    // medido na M3: o gestor recém-lançado ainda faltava no terminals() quando já tinha iniciado um ticket
    respostaDoHc = (args) => ({ code: 0, stdout: JSON.stringify({ terminals: args.includes("--label") ? [{ address: "t12", name: "gestor-login", state: "live" }] : [] }), stderr: "" });
    fx.terminais = [];
    const m = await aparecer();
    await m.assentar();
    expect(hcs).toEqual([["ls", "--json", "--label", "jsmd-herdr.epico=login"]]);
    expect(chamadasDeTickets.filter((a) => a[0] === "reconciliar")).toEqual([]);
    // hc fora do ar: não reconcilia, avisa
    respostaDoHc = () => ({ code: 1, stdout: "", stderr: "socket fechado" });
    fx.terminais = [gestor({ address: "t3", labels: { "jsmd-herdr.epico": "busca", "jsmd-herdr.papel": "gestor" } })];
    m.render();
    await m.assentar();
    expect(chamadasDeTickets.filter((a) => a[0] === "reconciliar")).toEqual([]);
    expect(texto(achar(m.render(), "ep-aviso"))).toContain("socket fechado");
  });

  it("parar a árvore passa as worktrees do repositório ao reconciliar e mata os órfãos que ele apontar", async () => {
    fx.terminais = [gestor()];
    const base = fx.responder;
    fx.responder = (cmd: string, args: string[], o: any) => {
      if (cmd === "git") return { code: 0, stdout: "worktree /w/loja\nHEAD abc\nbranch refs/heads/main\n\nworktree /w/loja-wt-t1\nHEAD def\n", stderr: "" };
      if (cmd === "node" && args[1] === "reconciliar") {
        chamadasDeTickets.push(args.slice(1));
        return ok({ epico: "login", mudancas: [], orfaos: ["t7", "t5"] });
      }
      return base(cmd, args, o);
    };
    const m = await aparecer();
    comandar("epicos.parar-ja:p-loja|login");
    await m.assentar();
    const git = fx.chamadas.exec.find((c: any) => c.comando === "git");
    expect(git.args).toEqual(["-C", "/w/loja", "worktree", "list", "--porcelain"]);
    const rec = chamadasDeTickets.find((a) => a[0] === "reconciliar")!;
    expect(rec[rec.indexOf("--worktrees") + 1]).toContain("worktree /w/loja-wt-t1");
    // t7 (o gestor) já morreu; t5 é o órfão
    expect(hcs.filter((x) => x[0] === "kill")).toEqual([["kill", "t7", "--json"], ["kill", "t5", "--json"]]);
  });

  it("mover um ticket só pelo programa, para os destinos que valem", async () => {
    const m = await aparecer();
    clicar(m.render(), "tk-mover-login-t1", m.cx);
    let a = m.render();
    expect(texto(achar(a, "mover-login-t1"))).toBe("A fazer Bloqueado");
    clicar(a, "mover-login-t1-bloqueado", m.cx);
    await m.assentar();
    const mv = chamadasDeTickets.find((x) => x[0] === "mover")!;
    expect(mv).toEqual(["mover", "--epico", "login", "--pasta", "p-loja", "--ticket", "t1", "--estado", "bloqueado", "--motivo", "bloqueado na janela Épicos", "--casa", CASA]);
    a = m.render();
    expect(() => achar(a, "mover-login-t1")).toThrow();
    clicar(a, "tk-mover-login-t3", m.cx);
    expect(texto(achar(m.render(), "mover-login-t3"))).toBe("A fazer");
  });

  it("relê pela vigia de epicos/<pasta>, quando os rótulos mudam e ao trocar de escopo; não com o estado do agente", async () => {
    const m = await aparecer();
    expect(vigiasPendentes()).toEqual([`${CASA}/data/jsmd-herdr-mod/epicos/p-loja`]);
    dispararVigia(`${CASA}/data/jsmd-herdr-mod/epicos/p-loja`, ["x"]);
    await m.assentar();
    await m.assentar();
    expect(listares()).toHaveLength(2);
    fx.terminais = [trabalhador(), trabalhador({ address: "t9", name: "w9" })];
    m.render();
    await m.assentar();
    expect(listares()).toHaveLength(3);
    fx.terminais = [trabalhador(), trabalhador({ address: "t9", name: "w9", status: "idle" })];
    m.render();
    await m.assentar();
    expect(listares()).toHaveLength(3);
    fx.compartilhado["jsmd-herdr.escopo"] = { v: 1, escopo: "p-site", ultimo: {} };
    m.render();
    await m.assentar();
    expect(listares().at(-1)).toEqual(["listar", "--pasta", "p-site", "--casa", CASA]);
    expect(vigiasPendentes()).toEqual([`${CASA}/data/jsmd-herdr-mod/epicos/p-site`]);
    m.esconder();
    await m.avancar(65_000);
    expect(vigiasPendentes()).toEqual([]);
    const n = contagem("exec");
    await m.avancar(10 * 60_000);
    expect(contagem("exec")).toBe(n);
  });

  it("a pasta do escopo ainda não existe: vigia a de cima e, avisada, tenta a de baixo de novo", async () => {
    const dados = `${CASA}/data/jsmd-herdr-mod`;
    const m = await aparecer();
    recusarVigia(`${dados}/epicos/p-loja`);
    await m.assentar();
    m.render();
    expect(vigiasPendentes()).toEqual([`${dados}/epicos`]);
    recusarVigia(`${dados}/epicos`);
    await m.assentar();
    m.render();
    expect(vigiasPendentes()).toEqual([dados]);
    const lidas = listares().length;
    dispararVigia(dados, [`${dados}/epicos/p-loja/login.md`]);
    await m.assentar();
    await m.assentar();
    expect(listares().length).toBe(lidas + 1);
    expect(vigiasPendentes()).toEqual([`${dados}/epicos/p-loja`]);
  });

  it("programa de tickets indisponível: a janela diz, sem quebrar", async () => {
    fx.responder = () => ({ code: 127, stdout: "", stderr: "" });
    const m = await aparecer();
    expect(texto(achar(m.render(), "ep-erro"))).toContain("node não encontrado");
  });

  it("o botão de novo épico abre o diálogo na pasta em foco; sem pasta, diz o que fazer", async () => {
    const m = await aparecer();
    clicar(m.render(), "ep-novo", m.cx);
    expect(fx.overlays.at(-1).props).toEqual({ view: "epicos", modo: "novo-epico", pasta: "p-loja", nomeDaPasta: "Loja" });
    fx.compartilhado["jsmd-herdr.escopo"] = { v: 1, escopo: null, ultimo: {} };
    fx.espacos = [espaco("s9", "solto", { active: true, folder: "/outro" })];
    const a = m.render();
    expect(estilo(achar(a, "ep-novo"), "tooltip")).toMatch(/foque uma pasta/);
    clicar(a, "ep-novo", m.cx);
    expect(fx.overlays).toHaveLength(1);
  });
});

describe("editar o épico e dispensar a faixa das instruções", () => {
  it("o lápis do cartão abre o diálogo de editar com o título do épico", async () => {
    const m = await aparecer();
    clicar(m.render(), "ep-editar-login", m.cx);
    expect(fx.overlays.at(-1).props).toEqual({ view: "epicos", modo: "editar-epico", pasta: "p-loja", epico: "login", titulo: "Login novo" });
  });

  it("o × dispensa a faixa de vez (por épico, em shared); o Planejar segue dizendo por quê", async () => {
    EPICOS[0].temInstrucoes = false;
    try {
      const m = await aparecer();
      clicar(m.render(), "ep-sem-instrucoes-x-login", m.cx);
      expect(fx.compartilhado["jsmd-herdr.epicos-ui"]).toEqual({ v: 1, dispensados: ["login"] });
      const a = m.render();
      expect(() => achar(a, "ep-sem-instrucoes-login")).toThrow();
      expect(estilo(achar(a, "ep-planejar-login"), "tooltip")).toMatch(/Dê instruções ao épico antes/);
      const outra = await aparecer(); // outra cópia da janela lê o mesmo shared
      expect(() => achar(outra.render(), "ep-sem-instrucoes-login")).toThrow();
    } finally {
      delete EPICOS[0].temInstrucoes;
    }
  });
});

describe("diálogos de épico e ticket", () => {
  it("editar o épico: título e instruções vêm preenchidos; salvar grava os dois, fecha e pede releitura", async () => {
    const antes = fx.responder;
    fx.responder = (cmd: string, args: string[]) => {
      if (cmd === "node" && args[1] === "listar") return ok({ epicos: [{ ...EPICOS[0], instrucoes: "Use TDD." }], erros: [], proximo: null, cortado: false });
      return antes(cmd, args);
    };
    const m = ligar({ view: "epicos", modo: "editar-epico", overlay: "ov6", pasta: "p-loja", epico: "login", titulo: "Login novo" });
    m.render();
    await m.assentar();
    let a = m.render();
    expect(texto(a)).toContain('Editar o épico "Login novo"');
    expect(achar(a, "ep-campo-titulo").estado.value()).toBe("Login novo");
    expect(achar(a, "ep-campo-texto").estado.value()).toBe("Use TDD.");
    achar(a, "ep-campo-titulo").estado.set_value("Login de novo");
    achar(a, "ep-campo-texto").estado.set_value("Use TDD e revise.");
    a = m.render();
    clicar(a, "ep-criar", m.cx);
    await m.assentar();
    expect(chamadasDeTickets.find((x) => x[0] === "titulo")).toEqual(["titulo", "--epico", "login", "--pasta", "p-loja", "--titulo", "Login de novo", "--casa", CASA]);
    expect(chamadasDeTickets.find((x) => x[0] === "instrucoes")?.slice(0, 5)).toEqual(["instrucoes", "--epico", "login", "--pasta", "p-loja"]);
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "jsmd-herdr.epicos.atualizar", args: undefined });
    expect(fx.fechados).toEqual(["ov6"]);
  });

  it("editar o épico sem mudar o título não chama o titulo", async () => {
    const m = ligar({ view: "epicos", modo: "editar-epico", overlay: "ov7", pasta: "p-loja", epico: "login", titulo: "Login novo" });
    m.render();
    await m.assentar();
    clicar(m.render(), "ep-criar", m.cx);
    await m.assentar();
    expect(chamadasDeTickets.some((x) => x[0] === "titulo")).toBe(false);
    expect(chamadasDeTickets.some((x) => x[0] === "instrucoes")).toBe(true);
  });

  it("novo ticket: a descrição vai por arquivo, apagado depois; fecha e pede releitura", async () => {
    const m = ligar({ view: "epicos", modo: "novo-ticket", overlay: "ov3", pasta: "p-loja", epico: "login", titulo: "Login novo" });
    let a = m.render();
    expect(texto(a)).toContain('Novo ticket em "Login novo"');
    expect(achar(a, "ep-criar").tratadores.on_click).toBeUndefined();
    achar(a, "ep-campo-titulo").estado.digitar("Tela de login", m.cx);
    achar(a, "ep-campo-texto").estado.digitar("Fazer a tela.\nCom teste.", m.cx);
    a = m.render();
    clicar(a, "ep-criar", m.cx);
    await m.assentar();
    const w = fx.chamadas.writeTextFile[0];
    expect(w.caminho).toMatch(new RegExp(`^${CASA}/data/jsmd-herdr-mod/tmp/descricao-.*\\.md$`));
    expect(w.texto).toBe("Fazer a tela.\nCom teste.");
    expect(w.esperado).toBeNull();
    const novo = chamadasDeTickets.find((x) => x[0] === "ticket-novo")!;
    expect(novo).toEqual(["ticket-novo", "--epico", "login", "--pasta", "p-loja", "--titulo", "Tela de login", "--descricao-arquivo", w.caminho, "--casa", CASA]);
    expect(fx.chamadas.exec.find((c: any) => c.comando === "rm")?.args).toEqual(["-f", "--", w.caminho]);
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "jsmd-herdr.epicos.atualizar", args: undefined });
    expect(fx.fechados).toEqual(["ov3"]);
  });

  it("novo épico com instruções; recusa do programa fica no diálogo", async () => {
    const m = ligar({ view: "epicos", modo: "novo-epico", overlay: "ov4", pasta: "p-loja", nomeDaPasta: "Loja" });
    fx.responder = (cmd: string, args: string[]) => (cmd === "node" ? { code: 1, stdout: JSON.stringify({ ok: false, erro: "já existe", codigo: 1 }), stderr: "" } : { code: 0, stdout: "", stderr: "" });
    const a = m.render();
    achar(a, "ep-campo-titulo").estado.digitar("Login", m.cx);
    achar(a, "ep-campo-texto").estado.digitar("Use TDD.", m.cx);
    clicar(m.render(), "ep-criar", m.cx);
    await m.assentar();
    const ex = fx.chamadas.exec.find((c: any) => c.comando === "node")!;
    expect(ex.args.slice(1, 6)).toEqual(["epico-novo", "--pasta", "p-loja", "--titulo", "Login"]);
    expect(ex.args).toContain("--instrucoes");
    expect(texto(achar(m.render(), "ep-dialogo-erro"))).toBe("já existe");
    expect(fx.fechados).toEqual([]);
  });

  it("Esc fecha; o diálogo ignora os comandos da janela", async () => {
    const m = ligar({ view: "epicos", modo: "novo-epico", overlay: "ov5", pasta: "p-loja" });
    comandar("epicos.iniciar:p-loja|login");
    await m.assentar();
    expect(hcs).toEqual([]);
    achar(m.render(), "ep-dialogo").tratadores.on_key_down({ key: "escape" }, { ...m.cx, stop_propagation() {} });
    expect(fx.fechados).toEqual(["ov5"]);
  });
});
