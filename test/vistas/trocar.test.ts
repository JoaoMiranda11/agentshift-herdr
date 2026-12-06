import { afterEach, beforeEach, describe, expect, it } from "vitest";
import AgentShift from "../../mod/agentshift/main.js";
import { abrirTrocar, LIGACOES, seletorAberto, selecaoInicial } from "../../mod/agentshift/vistas/trocar.js";
import { achar, clicar, estilo, texto, todos } from "../calco/gpui-kit.js";
import { fx, zerar } from "../calco/herdr.js";
import { montar, type Montada } from "../calco/montar.ts";
import { aba, espaco } from "./cena.ts";

const claude = { key: "claude", name: "Claude Code", icon: null, tint: false, tile: null, color: null, shell: false, agent: true };
const agente = (address: string, space: string, tab: string, status = "idle") =>
  ({ address, space, tab, status, program: claude, title: "", pane_name: "", focused: false });

// Três agentes: a1 (aba "um", espaço api), a2 (aba "dois", api), b1 (aba "tres", espaço site). Foco em a2; o histórico
// diz que antes foi b1, e a1 nunca teve o foco.
function cena() {
  fx.espacos = [
    espaco("s1", "api", { active: true, tabs: [aba("t1", "um"), aba("t2", "dois", { active: true })] }),
    espaco("s2", "site", { index: 2, tabs: [aba("t3", "tres", { active: true })] }),
  ];
  fx.agentes = [agente("a1", "s1", "t1"), agente("a2", "s1", "t2"), agente("b1", "s2", "t3", "working")];
  fx.focado = { space: "s1", tab: "t2", pane: "p", terminal: "a2", agent: "a2", cwd: null };
  fx.compartilhado["agentshift.historico"] = { v: 1, lista: ["a2", "b1"], cursor: 0 };
}

const PROPS = { view: "trocar", overlay: "ov7" };
const linhas = (a: any) => todos(a).filter((e: any) => String(e.elId ?? "").startsWith("trocar-") && e.elId !== "trocar");
const ordem = (a: any) => linhas(a).map((e: any) => e.elId.slice(7));
const escolhida = (a: any) => linhas(a).filter((e: any) => estilo(e, "bg") === fx.tema.selected).map((e: any) => e.elId.slice(7));
const tecla = (m: Montada, key: string, modifiers = {}) => {
  let parou = false;
  achar(m.render(), "trocar").tratadores.on_key_down({ key, keystroke: key, modifiers }, { ...m.cx, stop_propagation: () => (parou = true) });
  return parou;
};
const acao = (m: Montada, nome: string) => {
  const raiz = achar(m.render(), "trocar");
  const [, , fn] = raiz.estilos.find(([n, a]: any[]) => n === "on_action" && a === nome);
  fn({ action: nome }, m.cx);
};
const modificadores = (m: Montada, mods: Record<string, boolean>) =>
  achar(m.render(), "trocar").tratadores.on_modifiers_changed({ modifiers: { control: false, shift: false, alt: false, platform: false, ...mods } }, m.cx);

let abertas: Montada[] = [];
const abrir = (props: Record<string, unknown> = PROPS) => {
  const m = montar(AgentShift, { props });
  abertas.push(m);
  return m;
};

beforeEach(() => {
  zerar();
  cena();
});
afterEach(async () => {
  for (const m of abertas) await m.fechar();
  abertas = [];
});

describe("trocar", () => {
  it("lista os agentes do mais recente ao mais antigo, os nunca focados por último, com o segundo escolhido", () => {
    const a = abrir().render();
    expect(ordem(a)).toEqual(["a2", "b1", "a1"]);
    expect(escolhida(a)).toEqual(["b1"]);
  });

  it("cada linha: ícone do programa, nome da aba, espaço, marca do estado e dica", () => {
    const a = abrir().render();
    const b1 = achar(a, "trocar-b1");
    expect(texto(b1)).toContain("tres");
    expect(texto(b1)).toContain("site");
    expect(todos(b1).some((e: any) => e.tipo === "svg" && String(e.arg).endsWith("terminal.svg"))).toBe(true);
    expect(todos(b1).some((e: any) => e.tipo === "svg" && String(e.arg).endsWith("spinner.svg"))).toBe(true); // trabalhando
    for (const l of linhas(a)) expect(String(estilo(l, "tooltip"))).toMatch(/^Ir para /);
    expect(estilo(b1, "tooltip")).toBe("Ir para tres (site)");
  });

  it("só os agentes do escopo", () => {
    fx.compartilhado["agentshift.pastas"] = { v: 1, atribuicoes: {}, migrados: [], pastas: [
      { id: "p-aaaaaaaa", nome: "Pa", cor: "ansi2", dobrada: false, regras: [{ tipo: "caminho", caminho: "/a", maquina: null }] },
    ] };
    fx.espacos[0].folder = "/a/1";
    fx.compartilhado["agentshift.escopo"] = { v: 1, escopo: "p-aaaaaaaa", ultimo: {} };
    expect(ordem(abrir().render())).toEqual(["a2", "a1"]);
  });

  it("selecaoInicial: o segundo quando o primeiro é o de agora; senão o primeiro; para trás, o último", () => {
    expect(selecaoInicial(["a", "b", "c"], "a")).toBe(1);
    expect(selecaoInicial(["a", "b", "c"], "x")).toBe(0);
    expect(selecaoInicial(["a"], "a")).toBe(0);
    expect(selecaoInicial(["a", "b", "c"], "a", -1)).toBe(2);
    expect(selecaoInicial([], null)).toBe(0);
    expect(escolhida(abrir({ ...PROPS, passo: -1 }).render())).toEqual(["a1"]);
  });

  it("Tab e Shift+Tab (ações ligadas no contexto do seletor) e as setas andam, com volta", () => {
    const m = abrir();
    // ligadas uma vez por carga do módulo (o keymap é do app), só no contexto do seletor
    expect(LIGACOES).toEqual([
      { keystroke: "tab", action: "agentshift.trocar-seguinte", context: "AgentShiftTrocar" },
      { keystroke: "shift-tab", action: "agentshift.trocar-anterior", context: "AgentShiftTrocar" },
    ]);
    expect(estilo(achar(m.render(), "trocar"), "key_context")).toBe("AgentShiftTrocar");
    acao(m, "agentshift.trocar-seguinte");
    expect(escolhida(m.render())).toEqual(["a1"]);
    acao(m, "agentshift.trocar-seguinte");
    expect(escolhida(m.render())).toEqual(["a2"]);
    acao(m, "agentshift.trocar-anterior");
    expect(escolhida(m.render())).toEqual(["a1"]);
    expect(tecla(m, "up")).toBe(true);
    expect(escolhida(m.render())).toEqual(["b1"]);
    expect(tecla(m, "down")).toBe(true);
    expect(escolhida(m.render())).toEqual(["a1"]);
    expect(tecla(m, "tab", { shift: true })).toBe(true); // se a ligação faltar, o Tab cru ainda anda
    expect(escolhida(m.render())).toEqual(["b1"]);
    expect(tecla(m, "a")).toBe(false);
  });

  it("Enter confirma: fecha e foca o agente escolhido", () => {
    const m = abrir();
    expect(tecla(m, "enter")).toBe(true);
    expect(fx.fechados).toEqual(["ov7"]);
    expect(fx.chamadas.run).toEqual([{ nome: "agent.focus", args: { terminal: "b1" } }]);
    expect(seletorAberto()).toBeNull();
    tecla(m, "enter"); // já confirmado: nada mais
    expect(fx.chamadas.run).toHaveLength(1);
  });

  it("o clique numa linha confirma ela", () => {
    const m = abrir();
    clicar(m.render(), "trocar-a1", m.cx);
    expect(fx.chamadas.run).toEqual([{ nome: "agent.focus", args: { terminal: "a1" } }]);
    expect(fx.fechados).toEqual(["ov7"]);
  });

  it("Esc cancela: fecha sem focar nada", () => {
    const m = abrir();
    expect(tecla(m, "escape")).toBe(true);
    expect(fx.fechados).toEqual(["ov7"]);
    expect(fx.chamadas.run).toEqual([]);
  });

  it("soltar o Ctrl confirma; com o Shift ainda preso, espera", () => {
    const m = abrir();
    modificadores(m, { control: true, shift: true });
    modificadores(m, { shift: true });
    expect(fx.fechados).toEqual([]);
    modificadores(m, {});
    expect(fx.chamadas.run).toEqual([{ nome: "agent.focus", args: { terminal: "b1" } }]);
  });

  it("o Ctrl+Tab com o seletor aberto anda nele em vez de abrir outro", async () => {
    const m = abrir();
    await m.assentar();
    abrirTrocar(1);
    await m.assentar();
    expect(fx.overlays).toEqual([]);
    expect(escolhida(m.ultimo())).toEqual(["a1"]);
    abrirTrocar(-1);
    await m.assentar();
    expect(escolhida(m.ultimo())).toEqual(["b1"]);
    tecla(m, "escape");
    abrirTrocar(1);
    expect(fx.overlays.at(-1)).toMatchObject({ mod: "agentshift", kind: "dialog", width: 460, props: { view: "trocar", passo: 1 } });
    expect(fx.overlays.at(-1).height).toBe(14 + 34 * 3);
  });

  it("sem agente no escopo, diz isso", () => {
    fx.agentes = [];
    expect(texto(abrir().render())).toContain("Nenhum agente neste escopo");
  });

  it("fechar a cópia solta o seletor", async () => {
    const m = abrir();
    expect(seletorAberto()).not.toBeNull();
    await m.fechar();
    expect(seletorAberto()).toBeNull();
  });
});
