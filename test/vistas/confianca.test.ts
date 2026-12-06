// O codex parado no diálogo de confiança da pasta (D77), nas vistas: o `topo` lê a tela do codex só na subida, só à
// mostra, a cada 2 s e por no máximo 30 s; achado o diálogo, o item vai à fila "Precisa de você" e a `barra` o mostra
// com "Confiar", que relê a tela e aperta a tecla que ela pede.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AgentShift from "../../mod/agentshift/main.js";
import { achar, clicar, estilo, texto, todos } from "../calco/gpui-kit.js";
import { contagem, fx, zerar } from "../calco/herdr.js";
import { montar } from "../calco/montar.ts";
import { vigiarConfianca, zerarConfianca } from "../../mod/agentshift/lib/confianca-do-mod.js";
import { reconciliarFila } from "../../mod/agentshift/vistas/estado.js";
import { aba, espaco } from "./cena.ts";

const TELA = readFileSync(join(import.meta.dirname, "../fixtures/codex/confianca-0.173.0.txt"), "utf8");
const ABERTURA = "\n  >_ OpenAI Codex (v0.173.0)\n\n› Ask Codex to do anything\n\n  ? for shortcuts";
const T0 = 1_000_000_000;
const CODEX = { key: "codex", name: "Codex", icon: null, tint: false, tile: null, color: null, shell: false, agent: true };
const codex = (address: string, extra: Record<string, any> = {}) => ({
  address, argv: ["codex", "--no-daemon"], state: "live", status: null, reported: false, turn: 0, created_ms: T0 - 2000, cwd: "/w/api-wt",
  name: null, labels: {}, program: CODEX, foreground: { name: "codex" }, exit_code: null, ...extra,
});
const leituras = () => fx.chamadas.hc.filter((c: any) => c.args[0] === "read");
const teclas = () => fx.chamadas.hc.filter((c: any) => c.args[0] === "keys");
let telas: Record<string, string> = {};

beforeEach(() => {
  zerar();
  zerarConfianca();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(T0);
  telas = {};
  fx.espacos = [espaco("s1", "api", { active: true, folder: "/w/api", tabs: [aba("tb1", "servidor", { active: true }), aba("tb2", "codex")] })];
  fx.paineis = [{ pane: "p2", terminal: "t5", tab: "tb2", title: "", name: null, cwd: "/w/api-wt", status: null, program: CODEX, focused: false }];
  fx.compartilhado["agentshift.escopo"] = { v: 1, escopo: null, ultimo: {} };
  fx.responder = (cmd: string, args: string[]) => {
    if (cmd === "hc" && args[0] === "read") return { code: 0, stdout: JSON.stringify({ complete: true, how: "screen", text: telas[args[1]] ?? "" }), stderr: "" };
    if (cmd === "hc" && args[0] === "keys") return { code: 0, stdout: "{}", stderr: "" };
    return { code: 0, stdout: "", stderr: "" };
  };
});
afterEach(() => vi.useRealTimers());

/** Anda o relógio do calço e o `Date.now()` juntos, de 1 em 1 s (a ponte lê o `Date.now()`). */
async function andar(m: any, ms: number) {
  for (let feito = 0; feito < ms; feito += 1000) {
    vi.setSystemTime(Date.now() + 1000);
    await m.avancar(1000);
  }
}
const topo = () => montar(AgentShift, { props: { view: "topo" } });
const barra = () => montar(AgentShift, { props: { view: "barra" } });

describe("topo: lê a tela do codex só na subida", () => {
  it("parado (nenhum codex na subida): 10 min à mostra, nenhum hc", async () => {
    fx.terminais = [codex("t5", { reported: true, status: "idle" }), { address: "t1", argv: ["/bin/bash"], status: null, turn: 0, state: "live", program: { key: "shell" } }];
    const m = topo();
    m.render();
    await andar(m, 10 * 60_000);
    expect(contagem("hc")).toBe(0);
  });

  it("acha o diálogo: põe na fila como confianca, com o desde do terminal, e para de ler", async () => {
    fx.terminais = [codex("t5")];
    telas.t5 = ABERTURA; // a abertura vem antes do diálogo (medido: ~1 s)
    const m = topo();
    m.render();
    await m.assentar();
    expect(leituras()).toHaveLength(1);
    expect(fx.compartilhado["agentshift.confianca"]).toBeUndefined();
    telas.t5 = TELA;
    await andar(m, 2000);
    expect(leituras()).toHaveLength(2);
    expect(fx.compartilhado["agentshift.confianca"]).toEqual({ v: 1, terminais: { t5: { desde: T0 - 2000 } } });
    m.render();
    expect(fx.compartilhado["agentshift.fila"].itens).toEqual([{ terminal: "t5", espaco: "s1", tipo: "confianca", desde: T0 - 2000 }]);
    await andar(m, 60_000);
    expect(leituras()).toHaveLength(2); // achado: não lê mais
  });

  it("depois de confiar o codex informa estado: sai da fila e do estado, sem ler nada", async () => {
    fx.terminais = [codex("t5")];
    telas.t5 = TELA;
    const m = topo();
    m.render();
    await m.assentar();
    m.render();
    expect(fx.compartilhado["agentshift.fila"].itens).toHaveLength(1);
    fx.terminais = [codex("t5", { reported: true, status: "working" })];
    m.render();
    expect(fx.compartilhado["agentshift.confianca"].terminais).toEqual({});
    expect(fx.compartilhado["agentshift.fila"].itens).toEqual([]);
    expect(leituras()).toHaveLength(1);
  });

  it("prazo: sem diálogo, lê a cada 2 s e desiste depois de 30 s", async () => {
    fx.terminais = [codex("t5")];
    telas.t5 = ABERTURA;
    const m = topo();
    m.render();
    await andar(m, 60_000);
    const n = leituras().length;
    expect(n).toBeGreaterThanOrEqual(14);
    expect(n).toBeLessThanOrEqual(16);
    await andar(m, 10 * 60_000);
    expect(leituras()).toHaveLength(n);
  });

  it("escondido não lê: em cada esconderijo, um codex novo na subida e 10 min sem hc; ao voltar, lê na hora", async () => {
    const m = topo();
    m.render();
    await m.assentar();
    let n = 0;
    for (const como of ["painel", "aba", "janela"] as const) {
      // um codex novo a cada volta (o de antes já passaria do prazo e não provaria nada)
      const t = `t-${como}`;
      fx.terminais = [codex(t, { created_ms: Date.now() })];
      telas[t] = ABERTURA;
      m.esconder(como);
      await andar(m, 10 * 60_000);
      expect(leituras(), como).toHaveLength(n);
      // de volta: o de antes passou do teto pela criação (5 min); um codex recém-criado é lido na hora
      const novo = `${t}-2`;
      fx.terminais = [codex(novo, { created_ms: Date.now() })];
      telas[novo] = ABERTURA;
      m.mostrar();
      await m.assentar();
      n++;
      expect(leituras().map((c: any) => c.args[1]).at(-1), como).toBe(novo);
      expect(leituras(), como).toHaveLength(n);
    }
  });

  it("a cópia que armou a espera foi descartada (troca de layout): a nova cópia arma de novo e segue lendo", async () => {
    fx.terminais = [codex("t5", { created_ms: T0 })];
    telas.t5 = ABERTURA;
    const a = topo();
    a.render();
    await a.assentar();
    expect(leituras()).toHaveLength(1);
    await a.fechar(); // o timer dela some sem disparar
    const b = topo();
    b.render();
    await andar(b, 4000);
    expect(leituras().length).toBeGreaterThanOrEqual(2);
  });

  it("leitura que nunca volta (a recarga largou a tarefa, pesquisa 6.10) vence em 10 s e a próxima sai", async () => {
    fx.terminais = [codex("t5", { created_ms: T0 })];
    telas.t5 = TELA;
    // a cópia que começou a leitura teve a tarefa largada: o spawn dela nunca roda, e o lendo fica marcado
    vigiarConfianca({ spawn: () => {}, timer: { after: () => {} } }, { agora: Date.now(), dono: "largada" });
    expect(leituras()).toHaveLength(0);
    const m = topo();
    m.render();
    await andar(m, 8000);
    expect(leituras()).toHaveLength(0); // ainda "lendo"
    await andar(m, 4000);
    expect(leituras()).toHaveLength(1);
    expect(fx.compartilhado["agentshift.confianca"].terminais).toEqual({ t5: { desde: T0 } });
  });

  it("não lê claude, terminal comum, nem codex que já andou um turno", async () => {
    fx.terminais = [
      { address: "t1", argv: ["claude"], status: null, reported: false, turn: 0, state: "live", program: { key: "claude" } },
      codex("t2", { turn: 1, status: "idle", reported: true }),
      codex("t3", { state: "finished", exit_code: 0 }),
    ];
    const m = topo();
    m.render();
    await andar(m, 60_000);
    expect(contagem("hc")).toBe(0);
  });
});

describe("barra: o item de confiança e o Confiar", () => {
  const comItem = (extra: Record<string, any> = {}, espacoDoItem: string | null = "s1") => {
    fx.terminais = [codex("t5", extra)];
    fx.compartilhado["agentshift.confianca"] = { v: 1, terminais: { t5: { desde: T0 - 120_000 } } };
    fx.compartilhado["agentshift.fila"] = { v: 1, vistos: [], itens: [{ terminal: "t5", espaco: espacoDoItem, tipo: "confianca", desde: T0 - 120_000 }] };
  };

  it("num espaço: ícone e nome do codex, a palavra, a origem, a idade e o botão; o clique na linha leva ao painel", () => {
    comItem();
    const m = barra();
    const a = m.render();
    const item = achar(a, "precisa-t5");
    expect(texto(item)).toBe("Codex confiar na pasta? api Confiar 2 min");
    expect(estilo(achar(a, "palavra-t5"), "text_color")).toBe(fx.tema.ansi3);
    expect(estilo(item, "tooltip")).toBe("Ver o terminal: o codex espera você confiar na pasta /w/api-wt");
    expect(estilo(achar(a, "confiar-t5"), "tooltip")).toMatch(/^Confiar na pasta \/w\/api-wt e seguir/);
    clicar(a, "precisa-t5", m.cx);
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "pane.focus", args: { terminal: "t5" } });
  });

  it("trabalhador do gestor em segundo plano: origem pelo ticket e pelo épico, e o clique espia o terminal", () => {
    comItem({ name: "w-t1-x-abc", labels: { "agentshift.epico": "login", "agentshift.ticket": "t1" } }, null);
    const m = barra();
    const a = m.render();
    expect(texto(achar(a, "precisa-t5"))).toBe("w-t1-x-abc confiar na pasta? ticket t1 · épico login Confiar 2 min");
    clicar(a, "precisa-t5", m.cx);
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "terminal.peek", args: { terminal: "t5" } });
  });

  it("Confiar relê a tela e aperta a tecla que ela pede, sem levar ao terminal", async () => {
    comItem();
    telas.t5 = TELA;
    const m = barra();
    clicar(m.render(), "confiar-t5", m.cx);
    await m.assentar();
    expect(leituras().map((c: any) => c.args)).toEqual([["read", "t5", "--json"]]);
    expect(teclas().map((c: any) => c.args)).toEqual([["keys", "t5", "enter", "--json"]]);
    expect(fx.chamadas.run).toEqual([]);
  });

  it("Confiar com o diálogo já fora da tela (a pessoa respondeu no terminal): não aperta nada, tira o item, e a fila o solta no desenho seguinte", async () => {
    comItem();
    telas.t5 = ABERTURA;
    const m = barra();
    clicar(m.render(), "confiar-t5", m.cx);
    await m.assentar();
    expect(teclas()).toEqual([]);
    expect(fx.compartilhado["agentshift.confianca"].terminais).toEqual({});
    topo().render(); // o desenho seguinte do topo reconcilia a fila
    expect(fx.compartilhado["agentshift.fila"].itens).toEqual([]);
  });

  it("Confiar com o codex que já saiu do diálogo (informou estado) e a tela ainda velha: nenhuma tecla", async () => {
    comItem({ reported: true, status: "working" });
    telas.t5 = TELA;
    const m = barra();
    clicar(m.render(), "confiar-t5", m.cx);
    await m.assentar();
    expect(teclas()).toEqual([]);
  });

  it("Confiar com o hc read falhando: o item fica, nenhuma tecla, e o erro aparece na linha até o desenho seguinte", async () => {
    comItem();
    fx.responder = (cmd: string, args: string[]) => (cmd === "hc" && args[0] === "read" ? { code: 1, stdout: "", stderr: "socket fechado" } : { code: 0, stdout: "{}", stderr: "" });
    const m = barra();
    clicar(m.render(), "confiar-t5", m.cx);
    await m.assentar();
    expect(teclas()).toEqual([]);
    expect(fx.compartilhado["agentshift.confianca"].terminais).toEqual({ t5: { desde: T0 - 120_000 } });
    const a = m.ultimo();
    expect(texto(achar(a, "precisa-t5"))).toContain("o hc não leu a tela (socket fechado)");
    expect(estilo(achar(a, "erro-t5"), "text_color")).toBe(fx.tema.ansi1);
    expect(fx.chamadas.notify).toEqual([]); // sem toast (pesquisa 6.10)
    expect(texto(achar(m.render(), "precisa-t5"))).not.toContain("o hc não leu");
  });
});

describe("fila: item velho no shared não ganha do estado de agora (a cópia aviso, com a janela minimizada)", () => {
  it("o codex virou agente bloqueado: a fila traz o bloqueio, não a confiança", () => {
    fx.compartilhado["agentshift.confianca"] = { v: 1, terminais: { t5: { desde: T0 - 120_000 } } };
    fx.terminais = [codex("t5", { reported: true, status: "blocked" })];
    fx.agentes = [{ address: "t5", space: "s1", status: "blocked", since: T0 - 1000, program: CODEX }];
    reconciliarFila(T0);
    expect(fx.compartilhado["agentshift.fila"].itens).toEqual([{ terminal: "t5", espaco: "s1", tipo: "bloqueio", desde: T0 - 1000 }]);
    expect(fx.chamadas.setShared.filter((c: any) => c.chave === "agentshift.confianca")).toEqual([]); // não publica
  });
});

describe("claude no diálogo de confiança (regra do núcleo; tela medida, fatia P)", () => {
  const TELA_CLAUDE = readFileSync(join(import.meta.dirname, "../fixtures/claude/confianca-2.1.332.txt"), "utf8");
  const CLAUDE = { key: "claude", name: "Claude", icon: null, tint: false, tile: null, color: null, shell: false, agent: true };
  // o que o `hc get` mediu: `blocked` (kind permission, msg "trust this folder"), reported, turno 0, a frente é o claude
  const claude = (extra: Record<string, any> = {}) => ({
    address: "t9", argv: ["claude", "--model", "haiku"], state: "live", status: "blocked", reported: true, turn: 0, created_ms: T0 - 1000,
    cwd: "/w/api", name: null, labels: {}, program: CLAUDE, foreground: { name: "claude" }, exit_code: null, ...extra,
  });
  beforeEach(() => {
    fx.paineis = [{ pane: "p9", terminal: "t9", tab: "tb2", title: "", name: null, cwd: "/w/api", status: "blocked", program: CLAUDE, focused: false }];
    fx.terminais = [claude()];
    fx.agentes = [{ address: "t9", space: "s1", tab: "tb2", status: "blocked", since: T0 - 900, program: CLAUDE, name: "Claude" }];
    telas.t9 = TELA_CLAUDE;
    const antes = fx.responder;
    fx.responder = (cmd: string, args: string[], o: any) => (cmd === "hc" && args[0] === "get"
      ? { code: 0, stdout: JSON.stringify({ address: "t9", status: estadoNoCore, turn: 0 }), stderr: "" }
      : antes(cmd, args, o));
    estadoNoCore = { state: "blocked", kind: "permission", msg: "trust this folder", app: "claude-code" };
  });
  let estadoNoCore: any = null;

  it("Confiar no claude confere no core que o bloqueio é o da confiança (kind e msg); outro bloqueio, nenhuma tecla", async () => {
    fx.compartilhado["agentshift.confianca"] = { v: 1, terminais: { t9: { desde: T0 - 1000 } } };
    fx.compartilhado["agentshift.fila"] = { v: 1, vistos: [], itens: [{ terminal: "t9", espaco: "s1", tipo: "confianca", desde: T0 - 1000 }] };
    estadoNoCore = { state: "blocked", kind: "permission", msg: "Claude needs your permission to use Bash", app: "claude-code" };
    const m = barra();
    clicar(m.render(), "confiar-t9", m.cx);
    await m.assentar();
    expect(fx.chamadas.hc.some((c: any) => c.args[0] === "get" && c.args[1] === "t9")).toBe(true);
    expect(teclas()).toEqual([]);
  });

  it("o topo lê a tela uma vez; a fila traz \"confiar na pasta?\" com o Confiar, não um \"espera você\" comum", async () => {
    const m = topo();
    m.render();
    await m.assentar();
    m.render();
    expect(leituras().map((c: any) => c.args[1])).toEqual(["t9"]);
    expect(fx.compartilhado["agentshift.confianca"].terminais).toEqual({ t9: { desde: T0 - 1000 } });
    expect(fx.compartilhado["agentshift.fila"].itens).toEqual([{ terminal: "t9", espaco: "s1", tipo: "confianca", desde: T0 - 1000 }]);
    await andar(m, 60_000);
    expect(leituras()).toHaveLength(1); // achado: não lê mais
    const b = barra();
    const a = b.render();
    expect(texto(achar(a, "precisa-t9"))).toContain("confiar na pasta?");
    expect(estilo(achar(a, "precisa-t9"), "tooltip")).toBe("Ver o terminal: o claude espera você confiar na pasta /w/api");
    // Confiar: relê a tela e aperta o que ela pede ("No, exit" marcada: seta para baixo e Enter)
    clicar(a, "confiar-t9", b.cx);
    await b.assentar();
    expect(teclas().map((c: any) => c.args)).toEqual([["keys", "t9", "down", "enter", "--json"]]);
  });

  it("bloqueio de outra coisa (a tela não é o diálogo) segue \"espera você\"; o claude que já andou um turno nem se lê", async () => {
    telas.t9 = "Allow command?\n❯ 1. Yes\n  2. No";
    const m = topo();
    m.render();
    await m.assentar();
    m.render();
    expect(fx.compartilhado["agentshift.fila"].itens).toEqual([{ terminal: "t9", espaco: "s1", tipo: "bloqueio", desde: T0 - 900 }]);
    zerarConfianca();
    fx.chamadas.hc.length = 0;
    fx.terminais = [claude({ turn: 2 })];
    const n = topo();
    n.render();
    await andar(n, 10_000);
    expect(leituras()).toEqual([]);
  });
});

describe("trabalhador em segundo plano no diálogo: o item leva a pasta do épico (rótulo agentshift.pasta)", () => {
  beforeEach(() => {
    fx.compartilhado["agentshift.pastas"] = { v: 1, atribuicoes: {}, pastas: [
      { id: "p-api", nome: "API", cor: "ansi2", dobrada: false, regras: [{ tipo: "caminho", caminho: "/w/api", maquina: null }] },
      { id: "p-site", nome: "Site", cor: "ansi4", dobrada: false, regras: [] },
    ] };
    fx.paineis = []; // em segundo plano: nenhum painel o mostra
    fx.terminais = [codex("t5", { name: "w-t1-x-abc", labels: { "agentshift.epico": "login", "agentshift.ticket": "t1", "agentshift.pasta": "p-api" } })];
    fx.compartilhado["agentshift.confianca"] = { v: 1, terminais: { t5: { desde: T0 - 120_000 } } };
  });

  it("a fila guarda a pasta; com a pasta em foco ele aparece nela e não no \"esperando em outras pastas\"", () => {
    reconciliarFila(T0);
    expect(fx.compartilhado["agentshift.fila"].itens).toEqual([{ terminal: "t5", espaco: null, pasta: "p-api", tipo: "confianca", desde: T0 - 120_000 }]);
    fx.compartilhado["agentshift.escopo"] = { v: 1, escopo: "p-api", ultimo: {} };
    expect(texto(achar(barra().render(), "precisa-t5"))).toContain("confiar na pasta?");
    expect(() => achar(topo().render(), "fora-do-escopo")).toThrow();
    // noutra pasta em foco, ele é de fora
    fx.compartilhado["agentshift.escopo"] = { v: 1, escopo: "p-site", ultimo: {} };
    expect(() => achar(barra().render(), "precisa-t5")).toThrow();
    expect(texto(achar(topo().render(), "fora-do-escopo"))).toContain("1");
  });
});

describe("codex no diálogo num painel: a pílula da aba e a linha na barra também marcam (o item da fila é a fonte)", () => {
  beforeEach(() => {
    fx.terminais = [codex("t5")];
    fx.compartilhado["agentshift.confianca"] = { v: 1, terminais: { t5: { desde: T0 - 120_000 } } };
    fx.compartilhado["agentshift.fila"] = { v: 1, vistos: [], itens: [{ terminal: "t5", espaco: "s1", tipo: "confianca", desde: T0 - 120_000 }] };
  });

  it("a pílula da aba do codex leva a marca de \"espera você\"", () => {
    const a = topo().render();
    const [marca] = achar(a, "aba-tb2").filhos;
    expect(estilo(marca, "size")).toBe(8);
    expect(estilo(marca, "bg")).toBe(fx.tema.blocked);
  });

  it("a barra traz a linha dele sob o espaço, com a marca; o clique leva ao painel (para o herdr ele não é agente)", () => {
    const m = barra();
    const a = m.render();
    const linha = achar(a, "agente-t5");
    expect(texto(linha)).toContain("codex");
    expect(estilo(achar(linha, "estado-t5").filhos[0], "bg")).toBe(fx.tema.blocked);
    // a dica é dela: ela não se arrasta (não entra na ordem do herdr)
    expect(estilo(linha, "tooltip")).not.toMatch(/arraste/);
    expect(estilo(linha, "tooltip")).toMatch(/confiar na pasta/);
    clicar(a, "agente-t5", m.cx);
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "pane.focus", args: { terminal: "t5" } });
  });
});
