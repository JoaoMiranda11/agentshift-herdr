// Sessões fixadas (o pin nativo do herdr, `terminal.pin`): no topo vão para a esquerda só com ícone e marca de estado,
// expandem com o mouse em cima e o × pergunta antes; na barra, um selo de alfinete no ícone; Fixar/Desafixar nos menus.
import { beforeEach, describe, expect, it } from "vitest";
import JsmdHerdr from "../../mod/jsmd-herdr/main.js";
import { efeitoDoArrasto } from "../../mod/jsmd-herdr/lib/arrasto.js";
import { achar, apertar, clicar, clicarDireito, estilo, passar, soltar, texto, todos } from "../calco/gpui-kit.js";
import { fx, zerar } from "../calco/herdr.js";
import { montar } from "../calco/montar.ts";
import { aba, espaco } from "./cena.ts";

const claude = { key: "claude", name: "Claude Code", icon: null, tint: false, tile: null, color: null, shell: false, agent: true };
const ids = (el: any) => todos(el).map((e: any) => e.elId).filter(Boolean);
const painel = (tab: string, extra = {}) => ({ pane: `p-${tab}`, terminal: `term-${tab}`, tab, title: "", name: null, cwd: "/w/api", branch: null,
  status: null, app: null, program: claude, focused: false, zoomed: false, movable: false, ...extra });
const term = (tab: string, fixado = false) => ({ address: `term-${tab}`, state: "live", argv: ["claude"], program: claude, parent: null, name: null,
  labels: fixado ? { "herdr.pinned": "1" } : {}, foreground: { name: "claude", argv: ["claude"] } });
const agente = (tab: string, extra = {}) => ({ address: `term-${tab}`, pane: `p-${tab}`, space: "s1", space_name: "api", tab, tab_index: 1, tab_name: tab,
  status: "idle", app: null, program: claude, title: "", pane_name: null, seq: 1, pinned: false, focused: false, ...extra });

beforeEach(() => {
  zerar();
  fx.espacos = [espaco("s1", "api", { active: true, folder: "/w/api",
    tabs: [aba("t1", "servidor", { active: true }), aba("t2", "testes"), aba("t3", "docs")] })];
  fx.paineis = ["t1", "t2", "t3"].map((t) => painel(t));
  fx.terminais = [term("t1"), term("t2"), term("t3", true)];
  fx.agentes = [agente("t1"), agente("t2"), agente("t3", { pinned: true })];
});

describe("topo", () => {
  it("a aba fixada vai para a esquerda, só com o ícone e a marca de estado, e a dica diz que está fixada", () => {
    const a = montar(JsmdHerdr, { props: { view: "topo" } }).render();
    expect(ids(a).filter((id: string) => /^aba-t\d$/.test(id))).toEqual(["aba-t3", "aba-t1", "aba-t2"]);
    const fixada = achar(a, "aba-t3");
    expect(texto(fixada)).not.toContain("docs");
    expect(ids(fixada)).not.toContain("fechar-aba-t3");
    expect(estilo(fixada, "tooltip")).toBe("docs (Claude Code, fixada) — /w/api (arraste para reordenar)");
  });

  it("com o mouse em cima, a fixada expande: nome e ×", () => {
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    achar(m.render(), "aba-t3").tratadores.on_hover(true, m.cx);
    const a = m.render();
    expect(texto(achar(a, "aba-t3"))).toContain("docs");
    expect(ids(achar(a, "aba-t3"))).toContain("fechar-aba-t3");
  });

  it("o × da fixada sempre pergunta antes, mesmo com o agente parado", () => {
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    achar(m.render(), "aba-t3").tratadores.on_hover(true, m.cx);
    clicar(m.render(), "fechar-aba-t3", m.cx);
    expect(fx.chamadas.run).toEqual([]);
    expect(fx.overlays).toHaveLength(1);
    expect(fx.overlays[0].props).toMatchObject({ view: "confirmar", acao: "tab.close", args: { id: "t3", confirmed: true },
      texto: "\"docs\" está fixada. Fechar a aba? Isto encerra 1 agente." });
  });

  it("o × de uma aba não fixada segue fechando direto", () => {
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    clicar(m.render(), "fechar-aba-t1", m.cx);
    expect(fx.chamadas.run).toEqual([{ nome: "tab.close", args: { id: "t1" } }]);
  });

  it("arrastar só reordena dentro do grupo: fixada com fixada, normal com normal", () => {
    const cena = { aba: (id: string) => ({ t1: { index: 1, fixada: false }, t2: { index: 2, fixada: false }, t3: { index: 3, fixada: true }, t4: { index: 4, fixada: true } } as any)[id] ?? null };
    const arr = (id: string) => ({ tipo: "aba", id });
    expect(efeitoDoArrasto(arr("t1"), { tipo: "aba", id: "t3" }, cena)).toBeNull();
    expect(efeitoDoArrasto(arr("t3"), { tipo: "aba", id: "t2" }, cena)).toBeNull();
    expect(efeitoDoArrasto(arr("t4"), { tipo: "aba", id: "t3" }, cena)).toEqual({ acao: "moverAba", id: "t4", index: 3 });
    expect(efeitoDoArrasto(arr("t2"), { tipo: "aba", id: "t1" }, cena)).toEqual({ acao: "moverAba", id: "t2", index: 1 });
  });
});

describe("menus", () => {
  it("o menu da aba fixa o agente dela, e na fixada oferece Desafixar", () => {
    const m1 = montar(JsmdHerdr, { props: { view: "pasta", modo: "aba", overlay: "ov1", aba: { id: "t1", nome: "servidor", espaco: "s1", folder: "/w/api", machine: null } } });
    const a1 = m1.render();
    expect(texto(achar(a1, "fixar-aba"))).toContain("Fixar");
    expect(estilo(achar(a1, "fixar-aba"), "tooltip")).toBe("Fixar a aba à esquerda do topo, só com o ícone (o × pergunta antes de fechar)");
    clicar(a1, "fixar-aba", m1.cx);
    expect(fx.chamadas.run).toEqual([{ nome: "terminal.pin", args: { terminal: "term-t1", pinned: true } }]);
    expect(fx.fechados).toEqual(["ov1"]);

    fx.chamadas.run.length = 0;
    const m3 = montar(JsmdHerdr, { props: { view: "pasta", modo: "aba", overlay: "ov3", aba: { id: "t3", nome: "docs", espaco: "s1", folder: "/w/api", machine: null } } });
    const a3 = m3.render();
    expect(texto(achar(a3, "fixar-aba"))).toContain("Desafixar");
    clicar(a3, "fixar-aba", m3.cx);
    expect(fx.chamadas.run).toEqual([{ nome: "terminal.pin", args: { terminal: "term-t3", pinned: false } }]);
  });

  it("o menu do agente fixa e desafixa o terminal dele", () => {
    const menu = (tab: string) => montar(JsmdHerdr, { props: { view: "pasta", modo: "agente", overlay: "ov", agente: { address: `term-${tab}`, nome: tab, tab, espaco: "s1", folder: "/w/api", machine: null, programa: claude, estado: null } } });
    const m1 = menu("t1");
    expect(texto(achar(m1.render(), "fixar-agente"))).toContain("Fixar");
    clicar(m1.render(), "fixar-agente", m1.cx);
    const m3 = menu("t3");
    expect(texto(achar(m3.render(), "fixar-agente"))).toContain("Desafixar");
    clicar(m3.render(), "fixar-agente", m3.cx);
    expect(fx.chamadas.run).toEqual([
      { nome: "terminal.pin", args: { terminal: "term-t1", pinned: true } },
      { nome: "terminal.pin", args: { terminal: "term-t3", pinned: false } },
    ]);
  });
});

describe("barra", () => {
  it("o agente fixado ganha o selo de alfinete no ícone; os outros não", () => {
    const a = montar(JsmdHerdr, { props: { view: "barra" } }).render();
    expect(ids(achar(a, "agente-term-t3"))).toContain("fixado-term-t3");
    expect(ids(achar(a, "agente-term-t1"))).not.toContain("fixado-term-t1");
    expect(estilo(achar(a, "agente-term-t3"), "tooltip")).toBe("docs (Claude Code, fixado) — ir para o agente (arraste para reordenar ou para levá-lo a outro espaço)");
  });
});

// Achados da revisão do PR #5 (agy), confirmados no código.
describe("revisão do PR #5", () => {
  it("depois de arrastar uma fixada, ela não fica expandida: o hover passa à aba onde soltou", () => {
    fx.espacos[0].tabs = [aba("t1", "servidor", { active: true, index: 1 }), aba("t2", "testes", { index: 2 }), aba("t3", "docs", { index: 3 }), aba("t4", "notas", { index: 4 })];
    fx.paineis = ["t1", "t2", "t3", "t4"].map((t) => painel(t));
    fx.terminais = [term("t1"), term("t2"), term("t3", true), term("t4", true)];
    fx.agentes = [agente("t1"), agente("t2"), agente("t3", { pinned: true }), agente("t4", { pinned: true })];
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    achar(m.render(), "aba-t3").tratadores.on_hover(true, m.cx);
    const p0 = { position: { x: 2, y: 2 } };
    const p1 = { position: { x: 40, y: 2 } };
    apertar(m.render(), "aba-t3", m.cx, "left", p0);
    passar(m.render(), "aba-t4", m.cx, p1);
    soltar(m.render(), "aba-t4", m.cx, p1);
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "tab.move", args: { id: "t3", index: 4 } });
    const a = m.render();
    expect(texto(achar(a, "aba-t3"))).not.toContain("docs");
    expect(texto(achar(a, "aba-t4"))).toContain("notas");
  });

  it("o tab.move usa a posição do herdr, que conta as abas guardadas", () => {
    fx.espacos[0].tabs = [aba("t0", "guardada", { settled: true, index: 1 }), aba("t1", "servidor", { active: true, index: 2 }), aba("t2", "testes", { index: 3 })];
    fx.terminais = [term("t1"), term("t2")];
    const m = montar(JsmdHerdr, { props: { view: "topo" } });
    const p0 = { position: { x: 2, y: 2 } };
    const p1 = { position: { x: 40, y: 2 } };
    apertar(m.render(), "aba-t1", m.cx, "left", p0);
    passar(m.render(), "aba-t2", m.cx, p1);
    soltar(m.render(), "aba-t2", m.cx, p1);
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "tab.move", args: { id: "t1", index: 3 } });
  });

  it("o Remote Control numa aba guardada e na visão geral também se chama Remote Control", () => {
    const rc = { ...term("t2"), argv: ["/bin/bash"], foreground: { name: "claude", argv: ["claude", "rc"] } };
    fx.terminais = [term("t1"), rc, term("t3", true)];
    fx.agentes = [agente("t1"), agente("t3", { pinned: true })];
    fx.espacos[0].tabs = [aba("t1", "1", { active: true, named: false }), aba("t2", "2", { named: false }), aba("t3", "docs")];
    const geral = montar(JsmdHerdr, { props: { view: "geral" } }).render();
    expect(texto(achar(geral, "cartao-t2"))).toContain("Remote Control");
    fx.espacos[0].tabs[1].settled = true;
    const m = montar(JsmdHerdr, { props: { view: "barra" } });
    clicar(m.render(), "guardadas-s1", m.cx);
    expect(texto(achar(m.render(), "guardada-t2"))).toContain("Remote Control");
  });

  it("o menu da aba do Remote Control oferece Guardar aba e não Arquivar", () => {
    fx.terminais = [term("t1"), { ...term("t2"), foreground: { name: "claude", argv: ["claude", "rc"] } }, term("t3", true)];
    fx.agentes = [agente("t1"), agente("t3", { pinned: true })];
    const m = montar(JsmdHerdr, { props: { view: "pasta", modo: "aba", overlay: "ov", aba: { id: "t2", nome: "Remote Control", espaco: "s1", folder: "/w/api", machine: null } } });
    const el = m.render();
    expect(ids(el)).toContain("guardar");
    expect(ids(el)).not.toContain("arquivar");
  });

  it("aba sem terminal: Fixar fica apagado e a dica diz por quê", () => {
    fx.paineis = [painel("t1"), painel("t2"), painel("t3"), { pane: "m1", terminal: null, mod: "jsmd-herdr-editor", tab: "t4", title: "Editor", name: null, focused: false, zoomed: false }];
    fx.espacos[0].tabs.push(aba("t4", "Editor"));
    const m = montar(JsmdHerdr, { props: { view: "pasta", modo: "aba", overlay: "ov", aba: { id: "t4", nome: "Editor", espaco: "s1", folder: "/w/api", machine: null } } });
    expect(estilo(achar(m.render(), "fixar-aba"), "tooltip")).toBe("Esta aba não tem terminal para fixar");
  });

  it("com dois agentes na aba, Renomear… abre o diálogo do mod e grava o nome do painel (o herdr não pergunta sem nome)", () => {
    fx.paineis = [painel("t1"), { ...painel("t1"), pane: "p-t1b", terminal: "term-t1b" }, painel("t2"), painel("t3")];
    fx.agentes = [agente("t1"), agente("t1", { address: "term-t1b", pane: "p-t1b" }), agente("t2"), agente("t3", { pinned: true })];
    const menu = montar(JsmdHerdr, { props: { view: "pasta", modo: "agente", overlay: "ov", agente: { address: "term-t1b", nome: "API", tab: "t1", espaco: "s1", folder: "/w/api", machine: null, programa: claude, estado: null } } });
    clicar(menu.render(), "renomear-agente", menu.cx);
    expect(fx.chamadas.run).toEqual([]);
    const ov = fx.overlays.at(-1);
    expect(ov).toMatchObject({ kind: "dialog", props: { view: "pasta", modo: "nome-painel", painel: { pane: "p-t1b", nome: "API" } } });
    const d = montar(JsmdHerdr, { props: { ...ov.props, overlay: "ov2" } });
    const el = d.render();
    expect(texto(el)).toContain("Renomear API");
    expect(d.vista.vista.nome.value()).toBe("API");
    d.vista.vista.nome.digitar("Frontend", d.cx);
    clicar(d.render(), "salvar-nome", d.cx);
    expect(fx.chamadas.run).toEqual([{ nome: "pane.rename", args: { pane: "p-t1b", name: "Frontend" } }]);
    expect(fx.fechados).toContain("ov2");
  });

  it("o agente com chats filhos: o botão direito também tem Renomear… e Fixar", () => {
    const m = montar(JsmdHerdr, { props: { view: "pasta", modo: "filhos-pai", overlay: "ov", pai: { address: "term-t1", nome: "servidor", n: 2, tab: "t1" }, dobrado: false } });
    const el = m.render();
    expect(ids(el)).toEqual(expect.arrayContaining(["toggle-filhos", "renomear-agente", "fixar-agente"]));
    clicar(el, "renomear-agente", m.cx);
    expect(fx.chamadas.run).toEqual([{ nome: "tab.rename", args: { id: "t1" } }]);
  });
});
