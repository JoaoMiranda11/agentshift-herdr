import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AgentShift from "../../mod/agentshift/main.js";
import { achar, clicar, estilo, texto } from "../calco/gpui-kit.js";
import { fx, zerar } from "../calco/herdr.js";
import { montar } from "../calco/montar.ts";
import { aba, espaco } from "./cena.ts";

const P = "p-aaaaaaaa", Q = "p-bbbbbbbb";
const T0 = 1_800_000_000_000;

const agente = (address: string, space: string, tab: string, status: string, extra = {}) =>
  ({ address, space, tab, status, program: { name: "codex", key: "codex" }, title: "", pane_name: "", focused: false, ...extra });
const fila = (itens: unknown[], vistos: string[] = []) => void (fx.compartilhado["agentshift.fila"] = { v: 1, itens, vistos });
const geral = () => montar(AgentShift, { props: { view: "geral" } });

// Todos os elementos da árvore.
const todos = (el: any): any[] => (el && typeof el === "object" && el.filhos ? [el, ...el.filhos.flatMap(todos)] : []);
const cartoes = (a: any) => todos(a).filter((e) => e.elId?.startsWith("cartao-"));
const ordem = (t: string, nomes: string[]) => nomes.map((n) => t.indexOf(n));

beforeEach(() => {
  zerar();
  fx.espacos = [
    espaco("s1", "um", { index: 1, folder: "/a/1", active: true, tabs: [aba("t1", "servidor", { index: 1, active: true }), aba("t2", "testes", { index: 2 })] }),
    espaco("s2", "dois", { index: 2, folder: "/b/1", tabs: [aba("t3", "docs", { index: 1, active: true })] }),
    espaco("s3", "tres", { index: 3, folder: "/a/2", tabs: [aba("t4", "build", { index: 1, active: true })] }),
    espaco("s4", "quatro", { index: 4, folder: "/c", tabs: [aba("t5", "solto", { index: 1, active: true })] }),
  ];
  fx.compartilhado["agentshift.pastas"] = { v: 1, atribuicoes: {}, migrados: [], pastas: [
    { id: P, nome: "Pa", cor: "ansi2", dobrada: false, regras: [{ tipo: "caminho", caminho: "/a", maquina: null }] },
    { id: Q, nome: "Qb", cor: "ansi5", dobrada: false, regras: [{ tipo: "caminho", caminho: "/b", maquina: null }] },
  ] };
  fx.agentes = [
    agente("a1", "s1", "t1", "working"),
    agente("a2", "s1", "t2", "blocked"),
    agente("a3", "s2", "t3", "done"),
    agente("a4", "s3", "t4", "idle"),
  ];
  fila([
    { terminal: "a2", espaco: "s1", tipo: "bloqueio", desde: T0 },
    { terminal: "a3", espaco: "s2", tipo: "pronto", desde: T0 },
  ]);
});
afterEach(() => vi.useRealTimers());

// Largura da área (o `on_size_change` da raiz): larga dá o quadro de raias, estreita empilha as seções.
const largura = (m: any, w: number) => {
  achar(m.render(), "geral").tratadores.on_size_change({ width: w, height: 700 }, m.cx);
  return m.render();
};
const raias = (a: any) => todos(a).filter((e) => e.elId?.startsWith("raia-")).map((e) => e.elId.slice(5));

describe("geral: cartões", () => {
  it("todo cartão tem a mesma altura (o mesmo h) e ocupa a largura do lugar dele", () => {
    const cs = cartoes(geral().render());
    expect(cs).toHaveLength(5);
    for (const c of cs) {
      expect(estilo(c, "h")).toBe(80);
      expect(c.estilos.some(([n]: string[]) => n === "w_full")).toBe(true);
      expect(c.estilos.some(([n]: string[]) => n === "min_w")).toBe(true);
    }
  });

  it("empilhado (por pasta ou estreito), a grade tem colunas iguais: a última linha ganha vagas vazias", () => {
    fx.compartilhado["agentshift.geral"] = { v: 1, por: "pasta" };
    const a = geral().render();
    const linhas = todos(a).filter((e) => e.filhos.some((f: any) => f?.elId?.startsWith("cartao-")));
    expect(linhas.length).toBeGreaterThan(0);
    const larguras = new Set(linhas.map((l) => l.filhos.length));
    expect(larguras.size).toBe(1);
  });

  it("o cartão traz o ramo do git do painel do agente e a marca do estado", () => {
    fx.paineis = [{ pane: "p1", terminal: "a1", tab: "t1", branch: "main", cwd: "/a/1" }];
    const a = geral().render();
    expect(texto(achar(a, "cartao-t1"))).toContain("main");
    expect(todos(achar(a, "cartao-t1")).some((e) => e.tipo === "svg" && e.arg.endsWith("/spinner.svg"))).toBe(true); // trabalhando gira
    expect(texto(achar(a, "cartao-t3"))).not.toContain("main");
  });

  it("mostra nome da aba, espaço · pasta, ícone do programa e a palavra do estado", () => {
    const a = geral().render();
    const t2 = texto(achar(a, "cartao-t2"));
    expect(t2).toContain("testes");
    expect(t2).toContain("um · Pa");
    expect(t2).toContain("espera você");
    expect(texto(achar(a, "cartao-t5"))).toContain("solto");
    expect(texto(achar(a, "cartao-t5"))).toContain("parado");
    expect(achar(a, "cartao-t2").filhos[0].arg).toBeTypeOf("string"); // iconeDoPrograma
  });

  it("aba sem nome mostra o programa, nunca só o número", () => {
    fx.espacos[0].tabs[1] = aba("t2", "2", { index: 2, named: false });
    expect(texto(achar(geral().render(), "cartao-t2"))).toContain("codex");
    fx.agentes = [];
    expect(texto(achar(geral().render(), "cartao-t2"))).toContain("Terminal");
  });

  it("quem precisa de você ganha borda e fundo de alerta; os outros não", () => {
    const a = geral().render();
    const t2 = achar(a, "cartao-t2");
    expect(estilo(t2, "border_color")).toBe(fx.tema.blocked);
    expect(estilo(t2, "bg")).toBe(fx.tema.blocked + "26");
    expect(estilo(achar(a, "cartao-t1"), "border_color")).not.toBe(fx.tema.blocked);
    expect(estilo(achar(a, "cartao-t1"), "bg")).toBe(fx.tema.raised);
  });

  it("aba parada de um espaço sem agente ainda aparece", () => {
    expect(texto(geral().render())).toContain("quatro");
  });

  it("aba com mais de um agente diz quantos", () => {
    fx.agentes = [...fx.agentes, agente("a9", "s1", "t1", "idle")];
    expect(texto(achar(geral().render(), "cartao-t1"))).toContain("2 agentes");
  });
});

describe("geral: agrupamentos", () => {
  it("por estado, largo: as quatro raias lado a lado, sempre na mesma ordem, a vazia com uma frase", () => {
    const m = geral();
    fx.agentes = [agente("a1", "s1", "t1", "working")];
    fila([]);
    const a = largura(m, 1240);
    expect(raias(a)).toEqual(["blocked", "done", "working", "parado"]);
    expect(texto(achar(a, "raia-blocked"))).toContain("Espera você");
    expect(texto(achar(a, "raia-blocked"))).toContain("Ninguém espera você");
    expect(texto(achar(a, "raia-working"))).toContain("servidor");
    expect(texto(achar(a, "raia-parado"))).toContain("solto");
    // só o cartão de quem trabalha gira; o título da raia não
    const giram = (el: any) => todos(el).filter((e) => e.estilos?.some(([n]: string[]) => n === "spin")).length;
    expect(giram(achar(a, "raia-working"))).toBe(1);
    expect(giram(achar(a, "raia-blocked"))).toBe(0);
  });

  it("por estado, estreito: as seções empilham e as vazias somem; por pasta nunca é quadro", () => {
    const m = geral();
    expect(raias(largura(m, 700))).toEqual([]);
    fx.compartilhado["agentshift.geral"] = { v: 1, por: "pasta" };
    expect(raias(largura(m, 1240))).toEqual([]);
  });

  it("por estado (padrão): Espera você, Terminou, Trabalhando, Parado, vazios somem quando empilha", () => {
    const t = texto(geral().render());
    const i = ordem(t, ["Espera você", "Terminou", "Trabalhando", "Parado"]);
    expect(i.every((x) => x >= 0)).toBe(true);
    expect([...i].sort((a, b) => a - b)).toEqual(i);
    fx.agentes = [agente("a1", "s1", "t1", "working")];
    fila([]);
    const sem = texto(largura(geral(), 700));
    expect(sem).toContain("Trabalhando");
    expect(sem).not.toContain("Espera você ");
    expect(sem).not.toContain("Terminou");
  });

  it("o estado é o nosso: pronto na fila marca, done já visto não marca", () => {
    fx.agentes = [agente("visto", "s1", "t1", "done"), agente("novo", "s1", "t2", "idle")];
    fila([{ terminal: "novo", espaco: "s1", tipo: "pronto", desde: T0 }], ["visto"]);
    const a = geral().render();
    expect(texto(achar(a, "cartao-t2"))).toContain("finalizado");
    expect(texto(achar(a, "cartao-t1"))).toContain("parado");
  });

  it("o item da fila manda sobre o status do herdr", () => {
    fx.agentes = [agente("a2", "s1", "t2", "working")];
    fila([{ terminal: "a2", espaco: "s1", tipo: "bloqueio", desde: T0 }]);
    expect(texto(achar(geral().render(), "cartao-t2"))).toContain("espera você");
  });

  it("por pasta: grupos na ordem desenhada, com a pasta e as abas dentro", () => {
    fx.compartilhado["agentshift.geral"] = { v: 1, por: "pasta" };
    const t = texto(geral().render());
    const i = ordem(t, ["Pa", "servidor", "testes", "build", "Qb", "docs", "Fora de pasta", "solto"]);
    expect(i.every((x) => x >= 0)).toBe(true);
    expect([...i].sort((a, b) => a - b)).toEqual(i);
  });

  it("por pasta, o bloco da pasta leva o ícone de pasta na cor dela", () => {
    fx.compartilhado["agentshift.geral"] = { v: 1, por: "pasta" };
    const bloco = todos(geral().render()).find((e) => e.tipo === "svg" && e.arg.endsWith("/folder.svg"));
    expect(bloco).toBeTruthy();
  });

  it("só o escopo: abas de fora e grupos vazios não aparecem", () => {
    fx.compartilhado["agentshift.escopo"] = { v: 1, escopo: P, ultimo: {} };
    fx.compartilhado["agentshift.geral"] = { v: 1, por: "pasta" };
    const a = geral().render();
    const t = texto(a);
    expect(t).toContain("servidor");
    expect(t).toContain("build");
    expect(t).not.toContain("docs");
    expect(t).not.toContain("solto");
    expect(t).not.toContain("Qb");
    expect(t).not.toContain("Fora de pasta");
    expect(() => achar(a, "cartao-t3")).toThrow();
    fx.compartilhado["agentshift.geral"] = { v: 1, por: "estado" };
    expect(() => achar(geral().render(), "cartao-t5")).toThrow();
  });

  it("a alternância grava a escolha em shared e redesenha", () => {
    const m = geral();
    clicar(m.render(), "por-pasta", m.cx);
    expect(fx.compartilhado["agentshift.geral"]).toEqual({ v: 1, por: "pasta" });
    expect(texto(m.render())).toContain("Qb");
    clicar(m.render(), "por-estado", m.cx);
    expect(fx.compartilhado["agentshift.geral"]).toEqual({ v: 1, por: "estado" });
  });

  it("valor estranho no shared vale por estado", () => {
    fx.compartilhado["agentshift.geral"] = "lixo";
    expect(texto(geral().render())).toContain("Espera você");
  });

  it("sem aba no escopo, diz isso numa frase", () => {
    fx.compartilhado["agentshift.escopo"] = { v: 1, escopo: Q, ultimo: {} };
    fx.espacos = fx.espacos.filter((s: any) => s.id !== "s2");
    expect(texto(geral().render())).toContain("Nenhuma aba");
  });

  it("aba guardada (settled) não vira cartão", () => {
    fx.espacos[0].tabs[1].settled = true;
    expect(() => achar(geral().render(), "cartao-t2")).toThrow();
  });
});

describe("geral: cliques", () => {
  it("o cartão escolhe espaço e aba e volta aos terminais", () => {
    const m = geral();
    clicar(m.render(), "cartao-t3", m.cx);
    expect(fx.chamadas.run).toEqual([
      { nome: "space.select", args: { id: "s2" } },
      { nome: "tab.select", args: { id: "t3" } },
      { nome: "layout.select", args: { stack: "centro", child: "main" } },
    ]);
  });

  it("o botão de voltar leva aos terminais e diz a tecla", () => {
    const m = geral();
    const a = m.render();
    expect(estilo(achar(a, "voltar"), "tooltip")).toBe("Voltar aos terminais (ctrl-alt-g)");
    clicar(a, "voltar", m.cx);
    expect(fx.chamadas.run).toEqual([{ nome: "layout.select", args: { stack: "centro", child: "main" } }]);
  });

  it("todo elemento clicável tem dica", () => {
    for (const por of ["estado", "pasta"]) {
      fx.compartilhado["agentshift.geral"] = { v: 1, por };
      const sem = todos(geral().render()).filter((e) => e.tratadores.on_click && !e.estilos.some(([n]: string[]) => n === "tooltip"));
      expect(sem.map((e) => e.elId)).toEqual([]);
    }
  });
});

describe("geral: idade", () => {
  it("a idade de quem espera ou terminou anda com o relógio de 60 s, só à mostra", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(T0);
    const m = geral();
    expect(texto(achar(m.render(), "cartao-t2"))).toContain("espera você · agora");
    vi.setSystemTime(T0 + 3 * 60_000);
    await m.avancar(60_000);
    await m.avancar(60_000);
    expect(texto(achar(m.ultimo(), "cartao-t2"))).toContain("espera você · 3 min");
    expect(texto(achar(m.ultimo(), "cartao-t3"))).toContain("finalizado · 3 min");
    expect(texto(achar(m.ultimo(), "cartao-t1"))).not.toContain("min");
    m.esconder();
    const antes = m.renders();
    vi.setSystemTime(T0 + 13 * 60_000);
    await m.avancar(10 * 60_000);
    expect(m.renders()).toBe(antes);
    expect(m.cx.timers.filter((t: any) => t.tipo === "every").map((t: any) => t.ms)).toEqual([60_000]);
    m.mostrar();
    await m.assentar();
    expect(texto(m.ultimo())).toContain("13 min");
  });
});
