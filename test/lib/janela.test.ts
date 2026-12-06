import { describe, expect, it } from "vitest";
import { JANELAS, filhoAtivo, janelaAtiva, lerOrdemDasJanelas, noDoLayout, ordenarJanelas, visivel, todasAsJanelas } from "../../mod/jsmd-herdr/lib/janela.js";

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

  it("JANELAS: as sete do núcleo, na ordem padrão, com ícones distintos e tecla fixa (Portas é plugin, MP-b)", () => {
    expect(JANELAS.map((j) => j.id)).toEqual(["arquivos", "git", "worktrees", "branches", "epicos", "entrada", "contas"]);
    expect(new Set(JANELAS.map((j) => j.icone)).size).toBe(JANELAS.length);
    // a tecla não muda com a ordem: quem já usa ctrl-alt-1 para o Git continua
    expect(Object.fromEntries(JANELAS.map((j) => [j.id, j.tecla]))).toEqual({
      git: "ctrl-alt-1", branches: "ctrl-alt-2", worktrees: "ctrl-alt-3", arquivos: "ctrl-alt-4", contas: "ctrl-alt-5", entrada: "ctrl-alt-7", epicos: "ctrl-alt-8",
    });
  });

  it("os nomes à mostra: Contas é Agentes e Entrada é Tickets (o id fica)", () => {
    const nome = (id: string) => JANELAS.find((j) => j.id === id)?.nome;
    expect(nome("contas")).toBe("Agentes");
    expect(nome("entrada")).toBe("Tickets");
  });

  it("todasAsJanelas: as do núcleo e as dos plugins, pela posição", () => {
    const portas = { id: "portas", nome: "Portas", icone: "globe", vista: "portas", tecla: "ctrl-alt-6", posicao: 55, plugin: "portas" };
    expect(todasAsJanelas([portas]).map((j) => j.id)).toEqual(["arquivos", "git", "worktrees", "branches", "portas", "epicos", "entrada", "contas"]);
    expect(todasAsJanelas([]).map((j) => j.id)).toEqual(JANELAS.map((j) => j.id));
  });
});

describe("a ordem que o usuário escolheu (arrastando as abas)", () => {
  const lista = ["arquivos", "git", "worktrees", "branches", "portas"].map((id) => ({ id }));
  const ids = (l: { id: string }[]) => l.map((j) => j.id);

  it("as da ordem salva vêm primeiro, nessa ordem; as que ela não cita seguem na padrão, no fim", () => {
    expect(ids(ordenarJanelas(lista, ["portas", "git"]))).toEqual(["portas", "git", "arquivos", "worktrees", "branches"]);
  });

  it("id que não existe mais (plugin removido) é ignorado; sem ordem, a padrão", () => {
    expect(ids(ordenarJanelas(lista, ["sumiu", "branches"]))).toEqual(["branches", "arquivos", "git", "worktrees", "portas"]);
    expect(ids(ordenarJanelas(lista, []))).toEqual(ids(lista));
  });

  it("lerOrdemDasJanelas aceita só a forma gravada e tolera o resto", () => {
    expect(lerOrdemDasJanelas({ v: 1, ordem: ["git", "arquivos"] })).toEqual(["git", "arquivos"]);
    expect(lerOrdemDasJanelas({ v: 1, ordem: ["git", 3, "", "git"] })).toEqual(["git"]);
    for (const torto of [undefined, null, "git", ["git"], { v: 2, ordem: ["git"] }, { v: 1 }]) expect(lerOrdemDasJanelas(torto)).toEqual([]);
  });
});
