import { beforeEach, describe, expect, it } from "vitest";
import AgentShift from "../../mod/agentshift/main.js";
import { achar, clicar, clicarDireito, entrar, estilo, texto, todos } from "../calco/gpui-kit.js";
import { fx, zerar } from "../calco/herdr.js";
import { montar } from "../calco/montar.ts";
import { chaveDoEspaco } from "../../mod/agentshift/lib/pastas.js";
import { aba, espaco } from "./cena.ts";

const programa = { key: "claude", name: "Claude Code", icon: null, tint: false, tile: null, color: null, shell: false, agent: true };
const agente = (address: string, space: string, tab: string, extra = {}) => ({
  address, pane: `p-${address}`, space, space_name: space, tab, tab_index: 1, tab_name: tab, status: "idle", app: null, program: programa,
  title: "", pane_name: null, seq: 1, pinned: false, focused: false, ...extra,
});
const ids = (el: any) => todos(el).map((e: any) => e.elId).filter(Boolean);
const chaveApi = chaveDoEspaco({ folder: "/w/api", machine: null });

describe("U4 na barra", () => {
  beforeEach(() => zerar());

  it("sem espaço vivo nenhum, o guardado aparece em Fora de pasta como \"vazio\"; o clique o reabre e tira da lista", () => {
    fx.espacos = [];
    fx.compartilhado["agentshift.pastas"] = { v: 1, pastas: [], atribuicoes: {}, migrados: [], espacosDobrados: [],
      guardados: [{ chave: chaveApi, nome: "api", pasta: "/w/api", maquina: null, pastaId: null }] };
    const m = montar(AgentShift, { props: { view: "barra" } });
    const a = m.render();
    const linha = achar(a, `guardado-${chaveApi}`);
    expect(texto(linha)).toBe("A api vazio");
    expect(estilo(linha, "tooltip")).toBe("/w/api — sem chat aberto; clique para reabrir este espaço");
    clicar(a, `guardado-${chaveApi}`, m.cx);
    expect(fx.chamadas.run).toEqual([{ nome: "space.new", args: { name: "api", folder: "/w/api", machine: undefined } }]);
    expect(fx.compartilhado["agentshift.pastas"].guardados).toEqual([]);
  });

  it("a aba guardada sai das linhas do espaço e do topo, e volta por \"Guardadas (n)\"", () => {
    fx.espacos = [espaco("s1", "loja", { active: true, folder: "/w/loja", tabs: [aba("t1", "um", { active: true }), aba("t2", "dois", { settled: true })] })];
    fx.agentes = [agente("a1", "s1", "t1", { title: "Um" }), agente("a2", "s1", "t2", { title: "Dois" })];
    const topo = montar(AgentShift, { props: { view: "topo" } }).render();
    expect(ids(topo)).toContain("aba-t1");
    expect(ids(topo)).not.toContain("aba-t2");
    const m = montar(AgentShift, { props: { view: "barra" } });
    let a = m.render();
    expect(ids(a)).toContain("agente-a1");
    expect(ids(a)).not.toContain("agente-a2");
    expect(texto(achar(a, "guardadas-s1"))).toContain("Guardadas (1)");
    clicar(a, "guardadas-s1", m.cx);
    a = m.render();
    expect(estilo(achar(a, "guardada-t2"), "tooltip")).toBe("dois (Claude Code) — clique para voltar a mostrar a aba"); // a aba tem nome dado
    clicar(a, "guardada-t2", m.cx);
    expect(fx.chamadas.run).toEqual([{ nome: "tab.unsettle", args: { id: "t2" } }, { nome: "tab.select", args: { id: "t2" } }]);
  });

  it("a sessão arquivada se retoma numa aba nova do espaço e sai da lista", () => {
    const chave = chaveDoEspaco({ folder: "/w/loja", machine: null });
    fx.espacos = [espaco("s1", "loja", { active: true, folder: "/w/loja", tabs: [aba("t1", "um", { active: true })] })];
    fx.agentes = [agente("a1", "s1", "t1")];
    fx.compartilhado["agentshift.arquivadas"] = { v: 1, porEspaco: { [chave]: [{ programa: "claude", id: "abc-1", titulo: "Revisar login", pasta: "/w/loja", quando: Date.now() }] },
      abertas: { [chave]: { arquivadas: true, guardadas: false } } };
    const m = montar(AgentShift, { props: { view: "barra" } });
    const a = m.render();
    const id = `arq-${chave}-abc-1`;
    expect(estilo(achar(a, id), "tooltip")).toMatch(/^Revisar login \(Claude Code\) — arquivada há /);
    entrar(a, id, m.cx);
    expect(ids(m.render())).toContain(`retomar-${id}`);
    clicar(m.render(), id, m.cx);
    expect(fx.chamadas.run).toEqual([{ nome: "tab.new", args: { space: "s1", folder: "/w/loja", argv: ["claude", "--resume", "abc-1"] } }]);
    expect(fx.compartilhado["agentshift.arquivadas"].porEspaco).toEqual({});
  });

  it("arquivar sem histórico salvo deixa o terminal vivo e diz por quê no próprio menu", async () => {
    fx.espacos = [espaco("s1", "loja", { active: true, folder: "/w/loja", tabs: [aba("t1", "um", { active: true })] })];
    fx.agentes = [agente("a1", "s1", "t1")];
    fx.terminais = [{ address: "a1", state: "live", cwd: "/w/loja", argv: ["claude"], program: programa, name: null, title: "Um", parent: null, labels: {} }];
    fx.responder = async () => ({ code: 0, stdout: JSON.stringify({ claude: [], codex: [] }), stderr: "" });
    const m = montar(AgentShift, { props: { view: "pasta", modo: "agente", agente: { address: "a1", nome: "Um", tab: "t1", espaco: "s1", folder: "/w/loja", machine: null, programa, estado: null } } });
    clicar(m.render(), "arquivar", m.cx);
    expect(texto(achar(m.render(), "arquivar"))).toContain("Arquivando…");
    await m.assentar();
    expect(texto(achar(m.render(), "erro-arquivar"))).toBe("Sem histórico salvo desta sessão para arquivar.");
    expect(fx.chamadas.run.some((c: any) => c.nome === "terminal.kill")).toBe(false);
  });
});
