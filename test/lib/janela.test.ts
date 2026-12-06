import { describe, expect, it } from "vitest";
import { JANELAS, filhoAtivo, janelaAtiva, noDoLayout, visivel, todasAsJanelas } from "../../mod/agentshift/lib/janela.js";

const arvore = { id: "root", children: [{ id: "work", children: [
  { id: "centro", type: "stack", active: "geral", children: [] },
  { id: "painel", hidden: true, children: [{ id: "janelas", type: "stack", active: "contas", children: [] }] },
] }] };

describe("janela do sistema", () => {
  it("ativa só com janela, ativa e visível; sem janela (check, init) não", () => {
    expect(janelaAtiva({ active: true, visible: true })).toBe(true);
    expect(janelaAtiva({ active: false, visible: true })).toBe(false);
    expect(janelaAtiva({ active: true, visible: false })).toBe(false);
    expect(janelaAtiva(null)).toBe(false);
    expect(janelaAtiva(undefined)).toBe(false);
  });
});

describe("layout", () => {
  it("acha o nó, o filho mostrado de um stack e se está à mostra", () => {
    expect(noDoLayout(arvore, "janelas")?.active).toBe("contas");
    expect(noDoLayout(arvore, "nada")).toBeNull();
    expect(noDoLayout(null, "x")).toBeNull();
    expect(filhoAtivo(arvore, "centro")).toBe("geral");
    expect(filhoAtivo(arvore, "janelas")).toBe("contas");
    expect(filhoAtivo(arvore, "nada")).toBeNull();
    expect(filhoAtivo(null, "centro")).toBeNull();
    expect(visivel(arvore, "painel")).toBe(false);
    expect(visivel(arvore, "work")).toBe(true);
    expect(visivel(arvore, "nada")).toBe(false);
  });

  it("JANELAS: as sete do núcleo, na ordem, com ícones distintos e tecla fixa (Portas é plugin, MP-b)", () => {
    expect(JANELAS.map((j) => j.id)).toEqual(["git", "branches", "worktrees", "arquivos", "contas", "entrada", "epicos"]);
    expect(new Set(JANELAS.map((j) => j.icone)).size).toBe(JANELAS.length);
    expect(JANELAS.map((j) => j.tecla)).toEqual(["ctrl-alt-1", "ctrl-alt-2", "ctrl-alt-3", "ctrl-alt-4", "ctrl-alt-5", "ctrl-alt-7", "ctrl-alt-8"]);
  });

  it("todasAsJanelas: as do núcleo e as dos plugins, pela posição", () => {
    const portas = { id: "portas", nome: "Portas", icone: "globe", vista: "portas", tecla: "ctrl-alt-6", posicao: 55, plugin: "portas" };
    expect(todasAsJanelas([portas]).map((j) => j.id)).toEqual(["git", "branches", "worktrees", "arquivos", "contas", "portas", "entrada", "epicos"]);
    expect(todasAsJanelas([]).map((j) => j.id)).toEqual(JANELAS.map((j) => j.id));
  });
});
