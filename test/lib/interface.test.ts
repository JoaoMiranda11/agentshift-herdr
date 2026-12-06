import { describe, expect, it } from "vitest";
import { lerUi, tetoNotificacoesPx, tetoPadrao } from "../../mod/agentshift/lib/interface.js";

describe("lerUi", () => {
  it("aceita fração e px válidos", () => {
    expect(lerUi({ v: 1, tetoNotificacoes: { fracao: 0.5 } })).toEqual({ v: 1, tetoNotificacoes: { fracao: 0.5 } });
    expect(lerUi({ tetoNotificacoes: { px: 120 } }).tetoNotificacoes).toEqual({ px: 120 });
    expect(lerUi({ tetoNotificacoes: { px: 10 } }).tetoNotificacoes).toBeNull();
  });
});

describe("tetoNotificacoesPx", () => {
  it("sem altura da barra usa 40%", () => {
    expect(tetoNotificacoesPx(0, null).maxH).toBe("40%");
  });
  it("respeita mínimo e máximo em px", () => {
    const { maxH, px } = tetoNotificacoesPx(800, tetoPadrao());
    expect(px).toBe(320);
    expect(maxH).toBe(320);
    const baixo = tetoNotificacoesPx(160, { px: 200 });
    expect(baixo.px).toBe(84);
  });
});