// As peças comuns de ui.js: toda peça clicável recusa montar sem dica; a pasta tem uma cara só.
import { describe, expect, it } from "vitest";
import { amostraDeCor, blocoDePasta, botao, botaoDeTexto, itemDeMenu, marcaDeEstado, translucida } from "../../mod/agentshift/vistas/ui.js";
import { estilo, texto, todos } from "../calco/gpui-kit.js";
import { fx, zerar } from "../calco/herdr.js";

describe("ui.js", () => {
  it("botão, botão de texto e item de menu sem dica não montam", () => {
    zerar();
    const t = fx.tema;
    expect(() => botao(t, { id: "a", icone: "plus", dica: "" } as any)).toThrow(/sem dica/);
    expect(() => botaoDeTexto(t, { id: "b", rotulo: "B" } as any)).toThrow(/sem dica/);
    expect(() => itemDeMenu(t, { id: "c", rotulo: "C", dica: "  " } as any)).toThrow(/sem dica/);
    expect(estilo(botaoDeTexto(t, { id: "d", rotulo: "D", dica: "Faz D" }), "tooltip")).toBe("Faz D");
  });

  it("botão de texto parado: sem clique, apagado, a dica fica", () => {
    const b: any = botaoDeTexto(fx.tema, { id: "p", rotulo: "↑", dica: "Subir", ativo: false, aoClicar: () => {} });
    expect(b.tratadores.on_click).toBeUndefined();
    expect(estilo(b, "opacity")).toBe(0.45);
    expect(estilo(b, "tooltip")).toBe("Subir");
  });

  it("item de menu: marcado leva o ✓; perigo usa a cor de alerta", () => {
    const i: any = itemDeMenu(fx.tema, { id: "m", rotulo: "Casa", dica: "Ir", marcado: true });
    expect(texto(i)).toContain("✓ Casa");
    expect(estilo(itemDeMenu(fx.tema, { id: "x", rotulo: "Fechar", dica: "Fecha", perigo: true }), "text_color")).toBe(fx.tema.blocked);
  });

  it("a pasta: fundo na cor dela (chave ou cor pronta) e o ícone folder na cor do fundo; sem cor, neutra", () => {
    const t = fx.tema;
    const a: any = blocoDePasta(t, "ansi2");
    expect(estilo(a, "bg")).toBe(t.ansi2);
    const s = todos(a).find((e: any) => e.tipo === "svg");
    expect(s.arg).toMatch(/\/folder\.svg$/);
    expect(estilo(s, "text_color")).toBe(t.background);
    expect(estilo(blocoDePasta(t, t.ansi5), "bg")).toBe(t.ansi5);
    expect(estilo(blocoDePasta(t, null), "bg")).toBe(t.raised);
  });

  it("amostra de cor diz o nome; translúcida só com #rrggbb", () => {
    expect(estilo(amostraDeCor(fx.tema, { id: "c", cor: "ansi13" }), "tooltip")).toBe("Cor rosa");
    expect(translucida("#aabbcc", "26", "x")).toBe("#aabbcc26");
    expect(translucida("rgb(1,2,3)", "26", "x")).toBe("x");
  });

  it("a marca de \"trabalhando\" gira (escolha do usuário em 2026-12-05, sabendo do custo medido na pesquisa 6.24); as outras são paradas", () => {
    const t = fx.tema;
    for (const estado of ["blocked", "done", null]) {
      const animadas = todos(marcaDeEstado(t, estado)).filter((e: any) => e.estilos.some(([n]: [string]) => ["spin", "loop", "frames", "transition"].includes(n)));
      expect(animadas, String(estado)).toEqual([]);
    }
    const m: any = marcaDeEstado(t, "working");
    expect(m.tipo).toBe("svg");
    expect(m.arg).toMatch(/\/spinner\.svg$/);
    expect(estilo(m, "text_color")).toBe(t.working);
    expect(estilo(m, "spin")).toBe(900);
  });
});
