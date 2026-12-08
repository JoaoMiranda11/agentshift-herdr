// O Remote Control (`claude rc`) na barra: não informa estado ao herdr (fica fora de `agents()`), mas aparece sob o
// espaço com o ícone do Claude e uma antena, sem marca de estado; o clique foca o terminal.
import { beforeEach, describe, expect, it } from "vitest";
import JsmdHerdr from "../../mod/jsmd-herdr/main.js";
import { achar, clicar, clicarDireito, estilo, texto, todos } from "../calco/gpui-kit.js";
import { fx, zerar } from "../calco/herdr.js";
import { montar } from "../calco/montar.ts";
import { aba, espaco } from "./cena.ts";

const claude = { key: "claude", name: "Claude Code", icon: null, tint: false, tile: null, color: null, shell: false, agent: true };
const ids = (el: any) => todos(el).map((e: any) => e.elId).filter(Boolean);
const rc = { address: "t19m", argv: ["/bin/bash"], state: "live", status: null, reported: false, title: "eu@maquina: ~", program: claude,
  foreground: { argv: ["claude", "rc"], cwd: "/w/casa", name: "claude", pid: 1 }, labels: {}, parent: null, name: null };

describe("Remote Control na barra", () => {
  beforeEach(() => {
    zerar();
    fx.espacos = [espaco("s1", "casa", { active: true, folder: "/w/casa", tabs: [aba("t1", "1", { active: true, named: false })] })];
    fx.agentes = [];
    fx.terminais = [rc];
    fx.paineis = [{ pane: "p1", terminal: "t19m", tab: "t1", title: "eu@maquina: ~", name: null, cwd: "/w/casa", focused: true, program: claude, status: null }];
  });

  it("aparece sob o espaço como Remote Control, com a antena e sem marca de estado; o clique foca o painel", () => {
    const m = montar(JsmdHerdr, { props: { view: "barra" } });
    const a = m.render();
    const linha = achar(a, "agente-t19m");
    expect(texto(linha)).toContain("Remote Control");
    expect(ids(linha)).toContain("remoto-t19m");
    expect(ids(linha)).not.toContain("estado-t19m");
    expect(estilo(linha, "tooltip")).toBe("Remote Control (Claude Code) — sessões do Claude comandadas do celular ou do claude.ai: ir ao terminal");
    clicar(a, "agente-t19m", m.cx);
    expect(fx.chamadas.run).toEqual([{ nome: "pane.focus", args: { terminal: "t19m" } }]);
  });

  it("o botão direito abre o menu do agente marcado como remoto: Ir foca o painel e não há Arquivar", () => {
    const m = montar(JsmdHerdr, { props: { view: "barra" } });
    clicarDireito(m.render(), "agente-t19m", m.cx, { stop_propagation() {} });
    const ov = fx.overlays.at(-1);
    expect(ov.props).toMatchObject({ view: "pasta", modo: "agente", agente: { address: "t19m", nome: "Remote Control", tab: "t1", remoto: true } });
    const menu = montar(JsmdHerdr, { props: { ...ov.props, overlay: "ov9" } });
    const el = menu.render();
    expect(ids(el)).not.toContain("arquivar");
    expect(ids(el)).toEqual(expect.arrayContaining(["focar-agente", "renomear-agente", "guardar-aba", "fechar-terminal"]));
    clicar(el, "focar-agente", menu.cx);
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "pane.focus", args: { terminal: "t19m" } });
  });

  it("o topo chama a aba de Remote Control", () => {
    const a = montar(JsmdHerdr, { props: { view: "topo" } }).render();
    expect(texto(achar(a, "aba-t1"))).toContain("Remote Control");
  });

  it("um claude rc que vira agente (informa estado) não aparece duas vezes", () => {
    fx.agentes = [{ address: "t19m", pane: "p1", space: "s1", space_name: "casa", tab: "t1", tab_index: 1, tab_name: "1", status: "idle", app: null,
      program: claude, title: "", pane_name: null, seq: 1, pinned: false, focused: false }];
    const a = montar(JsmdHerdr, { props: { view: "barra" } }).render();
    expect(ids(a).filter((id: string) => id === "agente-t19m")).toHaveLength(1);
    expect(ids(a)).not.toContain("remoto-t19m");
  });
});
