import { beforeEach, describe, expect, it } from "vitest";
import AgentShift from "../../mod/agentshift/main.js";
import { achar, clicar, entrar, estilo, texto, todos } from "../calco/gpui-kit.js";
import { fx, zerar } from "../calco/herdr.js";
import { montar } from "../calco/montar.ts";
import { nomeComPrograma } from "../../mod/agentshift/lib/nome.js";
import { aba, espaco } from "./cena.ts";

const agente = (address: string, space: string, extra = {}) => ({
  address, pane: `p-${address}`, space, space_name: space, tab: "t1", tab_index: 1, tab_name: "servidor", status: "idle", app: null,
  program: { key: "claude", name: "Claude Code", icon: null, tint: false, tile: null, color: null, shell: false, agent: true },
  title: "", pane_name: null, seq: 1, pinned: false, focused: false, ...extra,
});

const terminal = (address: string, parent: string | null, extra: Record<string, unknown> = {}) => ({
  address, parent, state: "live", labels: {}, status: null, name: address, title: "",
  program: { key: "claude", name: "Claude Code", icon: null, tint: false, tile: null, color: null, shell: false, agent: true },
  ...extra,
});

describe("chats filhos na barra", () => {
  beforeEach(() => {
    zerar();
    fx.espacos = [espaco("s1", "api", { active: true, tabs: [aba("t1", "servidor", { active: true })] })];
    fx.agentes = [agente("pai", "s1", { pane_name: "gestor" })];
    fx.terminais = [
      terminal("pai", null),
      terminal("filho", "pai", { labels: { "agentshift.papel": "relato" }, title: "relato um" }),
    ];
    fx.compartilhado["agentshift.filhos"] = { v: 1, promovidos: [], dobrados: [], comPainelNosso: [] };
  });

  it("filho aninhado com selo relato e dica com nome inteiro", () => {
    const a = montar(AgentShift, { props: { view: "barra" } }).render();
    expect(achar(a, "filho-filho")).toBeTruthy();
    expect(texto(achar(a, "filho-filho"))).toContain("relato");
    const nomePai = "gestor";
    expect(estilo(achar(a, "filho-filho"), "tooltip")).toBe(`${nomeComPrograma("relato um", fx.terminais[1].program)} — focar este chat filho`);
    expect(estilo(achar(a, "dobrar-filhos-pai"), "tooltip")).toBe("Recolher chats filhos (1)");
    expect(estilo(achar(a, "agente-pai"), "pl")).toBe(8 + 28);
    expect(estilo(achar(a, "agente-pai"), "pr")).toBe(4); // com filhos
  });

  it("chevron dobra os filhos e mostra chip", () => {
    const m = montar(AgentShift, { props: { view: "barra" } });
    const antes = m.render();
    clicar(antes, "dobrar-filhos-pai", m.cx);
    const depois = m.render();
    expect(todos(depois).some((e: any) => e.elId === "filho-filho")).toBe(false);
    expect(achar(depois, "chip-filhos-pai")).toBeTruthy();
    expect(fx.compartilhado["agentshift.filhos"].dobrados).toEqual(["pai"]);
  });

  it("promover pelo botão: quem roda sem painel ganha aba e fica anotado como painel nosso; o menu desfaz", () => {
    const m = montar(AgentShift, { props: { view: "barra" } });
    entrar(m.render(), "filho-filho", m.cx);
    clicar(m.render(), "promover-filho", m.cx);
    expect(fx.chamadas.run).toContainEqual({ nome: "terminal.keep", args: { terminal: "filho", place: "tab" } });
    expect(fx.compartilhado["agentshift.filhos"]).toMatchObject({ promovidos: ["filho"], comPainelNosso: ["filho"] });
    // sem a aba ainda, segue sob o pai, sem o botão de promover
    entrar(m.render(), "filho-filho", m.cx);
    expect(todos(m.render()).map((e: any) => e.elId)).not.toContain("promover-filho");
    // a aba chegou: vira linha de agente; voltar devolve ao segundo plano
    fx.agentes = [...fx.agentes, agente("filho", "s1", { title: "relato um" })];
    fx.paineis = [...(fx.paineis ?? []), { id: "p-filho", terminal: "filho", tab: "t1" }];
    const depois = m.render();
    expect(achar(depois, "agente-filho")).toBeTruthy();
    expect(todos(depois).some((e: any) => e.elId === "filho-filho")).toBe(false);
    const menu = montar(AgentShift, { props: { view: "pasta", modo: "filho", filho: { address: "filho", nome: "relato um" }, nomePai: "gestor", promovido: true } });
    clicar(menu.render(), "voltar-filho", menu.cx);
    expect(fx.chamadas.run).toContainEqual({ nome: "terminal.park", args: { terminal: "filho" } });
    expect(fx.compartilhado["agentshift.filhos"]).toMatchObject({ promovidos: [], comPainelNosso: [] });
  });

  it("o filho em segundo plano que espera entra em Notificações dizendo de quem é, e o clique o espia", () => {
    fx.terminais = [terminal("pai", null), terminal("filho", "pai", { title: "relato um", status: "blocked", labels: { "agentshift.papel": "relato" } })];
    montar(AgentShift, { props: { view: "topo" } }).render(); // quem reconcilia a fila é o topo
    expect(fx.compartilhado["agentshift.fila"].itens).toMatchObject([{ terminal: "filho", espaco: "s1", tipo: "bloqueio", fundo: true }]);
    const m = montar(AgentShift, { props: { view: "barra" } });
    const a = m.render();
    expect(texto(achar(a, "precisa-filho"))).toContain("relato de servidor · api"); // o pai leva o nome da aba dele
    clicar(a, "precisa-filho", m.cx);
    expect(fx.chamadas.run).toContainEqual({ nome: "terminal.peek", args: { terminal: "filho" } });
  });

  it("agente sem filhos mantém a linha de antes (pr 6, gap 8)", () => {
    fx.terminais = [terminal("pai", null)];
    const linha = achar(montar(AgentShift, { props: { view: "barra" } }).render(), "agente-pai");
    expect(estilo(linha, "pr")).toBe(6);
    expect(todos(linha).map((e: any) => e.elId).filter(Boolean)).not.toContain("dobrar-filhos-pai");
  });
});