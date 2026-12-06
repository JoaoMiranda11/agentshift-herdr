import { beforeEach, describe, expect, it } from "vitest";
import AgentShift from "../../mod/agentshift/main.js";
import { achar, clicar, estilo, texto } from "../calco/gpui-kit.js";
import { fx, zerar } from "../calco/herdr.js";
import { montar } from "../calco/montar.ts";

const PROPS = { view: "confirmar", overlay: "ov9", acao: "tab.close", args: { id: "t1", confirmed: true }, texto: 'Fechar a aba "x"? Isto encerra 1 agente.' };
const tecla = (m: any, key: string) => {
  let parou = false;
  achar(m.render(), "confirmar").tratadores.on_key_down({ key, keystroke: key, modifiers: {} }, { ...m.cx, stop_propagation: () => (parou = true) });
  return parou;
};

beforeEach(() => zerar());

describe("confirmar", () => {
  it("mostra o texto e os dois botões, com dica", () => {
    const a = montar(AgentShift, { props: PROPS }).render();
    expect(texto(a)).toContain("Isto encerra 1 agente");
    expect(texto(achar(a, "cancelar"))).toBe("Cancelar");
    expect(texto(achar(a, "fechar"))).toBe("Fechar");
    expect(estilo(achar(a, "cancelar"), "tooltip")).toContain("Esc");
    expect(estilo(achar(a, "fechar"), "tooltip")).toContain("Enter");
    expect(estilo(achar(a, "fechar"), "bg")).toBe(fx.tema.blocked);
  });

  it("clicar em Fechar roda a ação e fecha o diálogo", () => {
    const m = montar(AgentShift, { props: PROPS });
    clicar(m.render(), "fechar", m.cx);
    expect(fx.chamadas.run).toEqual([{ nome: "tab.close", args: { id: "t1", confirmed: true } }]);
    expect(fx.fechados).toEqual(["ov9"]);
  });

  it("rotulo e dica trocam o botão de confirmar (parar a árvore de um épico)", () => {
    const a = montar(AgentShift, { props: { ...PROPS, rotulo: "Parar", dica: "Parar a árvore (Enter)" } }).render();
    expect(texto(achar(a, "fechar"))).toBe("Parar");
    expect(estilo(achar(a, "fechar"), "tooltip")).toBe("Parar a árvore (Enter)");
  });

  it("clicar em Cancelar só fecha", () => {
    const m = montar(AgentShift, { props: PROPS });
    clicar(m.render(), "cancelar", m.cx);
    expect(fx.chamadas.run).toEqual([]);
    expect(fx.fechados).toEqual(["ov9"]);
  });

  it("Enter confirma e Esc cancela; outra tecla passa", () => {
    let m = montar(AgentShift, { props: PROPS });
    expect(tecla(m, "enter")).toBe(true);
    expect(fx.chamadas.run).toHaveLength(1);
    expect(fx.fechados).toEqual(["ov9"]);
    zerar();
    m = montar(AgentShift, { props: PROPS });
    expect(tecla(m, "escape")).toBe(true);
    expect(fx.chamadas.run).toEqual([]);
    expect(fx.fechados).toEqual(["ov9"]);
    expect(tecla(m, "a")).toBe(false);
    expect(fx.fechados).toEqual(["ov9"]);
  });

  it("sem props desenha algo sensato e confirmar não roda nada", () => {
    const m = montar(AgentShift, { props: { view: "confirmar" } });
    expect(texto(m.render())).toContain("Nada para confirmar");
    clicar(m.render(), "fechar", m.cx);
    expect(fx.chamadas.run).toEqual([]);
  });
});
