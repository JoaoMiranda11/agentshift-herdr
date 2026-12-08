import { describe, expect, it } from "vitest";
import {
  agentesVisiveis, alternarDobrarFilhos, arvoreDeFilhos, espacoDoPai, estadoDoFilho, filhosQueEsperam, lerFilhos, limparFilhos, nomeDoFilho, origemDoFilho,
  promoverFilho, temPainel, tipoDoFilho, voltarAFilho,
} from "../../mod/jsmd-herdr/lib/filhos.js";
import { estadoNosso } from "../../mod/jsmd-herdr/lib/arvore.js";

const estadoVazio = () => ({ v: 1, promovidos: [], dobrados: [], comPainelNosso: [] });

const term = (address: string, extra: Record<string, unknown> = {}) => ({
  address, state: "live", parent: null as string | null, labels: {}, status: null, name: address, program: { name: "sh" }, ...extra,
});

const ag = (address: string, space = "s1") => ({ address, space, tab: "t1", status: "idle" });

describe("lerFilhos e limparFilhos", () => {
  it("corrige listas inválidas", () => {
    expect(lerFilhos({ v: 1, promovidos: ["a", 2], dobrados: null, comPainelNosso: ["b"] })).toEqual({
      v: 1, promovidos: ["a"], dobrados: [], comPainelNosso: ["b"],
    });
  });

  it("limparFilhos tira endereços mortos só ao gravar", () => {
    const e = { v: 1, promovidos: ["a", "x"], dobrados: ["p", "y"], comPainelNosso: ["b", "z"] };
    const vivos = new Set(["a", "b", "p"]);
    const limpo = limparFilhos(e, vivos);
    expect(limpo).toEqual({ v: 1, promovidos: ["a"], dobrados: ["p"], comPainelNosso: ["b"] });
    expect(limparFilhos(limpo, vivos)).toBe(limpo);
  });
});

describe("tipoDoFilho", () => {
  it("relato pelo rótulo jsmd-herdr.papel", () => {
    expect(tipoDoFilho(term("c", { labels: { "jsmd-herdr.papel": "relato" } }))).toBe("relato");
    expect(tipoDoFilho(term("c"))).toBe("sub");
  });
});

describe("arvoreDeFilhos", () => {
  const enderecos = (lista: any[] | undefined) => lista?.map((x) => x.term.address);

  it("filho sob o pai vivo, neto achatado sob o avô, na ordem de criação", () => {
    const terminais = [
      term("d", { parent: "a", created_ms: 40 }),
      term("a", { created_ms: 10 }),
      term("b", { parent: "a", created_ms: 20 }),
      term("c", { parent: "b", created_ms: 30 }),
    ];
    const { filhosPorPai, aninhados, paiDe } = arvoreDeFilhos(terminais, [ag("a")], estadoVazio());
    expect([...aninhados].sort()).toEqual(["b", "c", "d"]);
    expect(enderecos(filhosPorPai.get("a"))).toEqual(["b", "c", "d"]);
    expect(paiDe.get("c")).toBe("a");
  });

  it("pai morto: o filho vira principal", () => {
    const { aninhados, filhosPorPai } = arvoreDeFilhos([term("f", { parent: "morto" })], [ag("f")], estadoVazio());
    expect(aninhados.size).toBe(0);
    expect(filhosPorPai.size).toBe(0);
  });

  it("terminal encerrado não entra, e o filho dele sobe a principal", () => {
    const terminais = [term("a"), term("b", { parent: "a", state: "finished" }), term("c", { parent: "b" })];
    const { aninhados } = arvoreDeFilhos(terminais, [ag("a"), ag("c")], estadoVazio());
    expect(aninhados.size).toBe(0);
  });

  it("promovido com aba sai de baixo do pai, e os filhos dele ficam sob ele", () => {
    const terminais = [term("a"), term("b", { parent: "a" }), term("c", { parent: "b" })];
    const { aninhados, filhosPorPai } = arvoreDeFilhos(terminais, [ag("a"), ag("b")], promoverFilho(estadoVazio(), "b"));
    expect([...aninhados]).toEqual(["c"]);
    expect(enderecos(filhosPorPai.get("b"))).toEqual(["c"]);
    expect(agentesVisiveis([ag("a"), ag("b")], aninhados).map((a) => a.address)).toEqual(["a", "b"]);
  });

  it("promovido que ainda não ganhou aba continua sob o pai, marcado", () => {
    const terminais = [term("a"), term("b", { parent: "a" })];
    const { filhosPorPai } = arvoreDeFilhos(terminais, [ag("a")], promoverFilho(estadoVazio(), "b"));
    expect(filhosPorPai.get("a")).toEqual([{ term: terminais[1], promovido: true }]);
  });

  it("filho com aba própria, sem promoção, fica sob o pai e fora das linhas principais", () => {
    const terminais = [term("a"), term("b", { parent: "a" })];
    const { aninhados } = arvoreDeFilhos(terminais, [ag("a"), ag("b")], estadoVazio());
    expect(agentesVisiveis([ag("a"), ag("b")], aninhados).map((a) => a.address)).toEqual(["a"]);
  });

  it("pai que não é agente da barra: o filho fica como estava (fora da árvore)", () => {
    const { aninhados } = arvoreDeFilhos([term("shell"), term("b", { parent: "shell" })], [ag("b")], estadoVazio());
    expect(aninhados.size).toBe(0);
  });

  it("`parent` em círculo não prende", () => {
    const { aninhados } = arvoreDeFilhos([term("a", { parent: "b" }), term("b", { parent: "a" })], [ag("a")], estadoVazio());
    expect(aninhados.size).toBe(0);
  });
});

describe("filhosQueEsperam", () => {
  it("só o filho em segundo plano que espera, no espaço do pai", () => {
    const terminais = [
      term("a"), term("b", { parent: "a", status: "blocked" }), term("c", { parent: "a", status: "done" }),
      term("d", { parent: "a", status: "blocked" }),
    ];
    // o `d` já tem aba: vem em `agents()` e a fila o lê de lá
    expect(filhosQueEsperam(terminais, [ag("a", "s9"), ag("d", "s9")], estadoVazio())).toEqual([
      { address: "b", status: "blocked", space: "s9", fundo: true },
    ]);
  });
});

describe("o que a linha do filho mostra", () => {
  it("estado: com aba, o do agente; em segundo plano, o do terminal, e o done fica parado", () => {
    expect(estadoDoFilho(term("b", { status: "blocked" }), null, null, estadoNosso)).toBe("blocked");
    expect(estadoDoFilho(term("b", { status: "error" }), null, null, estadoNosso)).toBe("blocked");
    expect(estadoDoFilho(term("b", { status: "working" }), null, null, estadoNosso)).toBe("working");
    expect(estadoDoFilho(term("b", { status: "done" }), null, null, estadoNosso)).toBe(null);
    expect(estadoDoFilho(term("b"), { status: "working" }, null, estadoNosso)).toBe("working");
    expect(estadoDoFilho(term("b"), { status: "idle" }, { tipo: "pronto" }, estadoNosso)).toBe("done");
  });

  it("nome: o título útil, senão o nome dado no hc run, senão o programa", () => {
    const programa = { key: "claude", name: "Claude Code" };
    expect(nomeDoFilho(term("t2", { title: "Revisar o login", name: "sub-um", program: programa }))).toBe("Revisar o login");
    expect(nomeDoFilho(term("t2", { title: "Claude Code", name: "sub-um", program: programa }))).toBe("sub-um");
    expect(nomeDoFilho(term("t2", { title: "", name: null, program: programa }))).toBe("Claude Code");
    expect(nomeDoFilho(term("t2", { title: "x" }), { pane_name: "meu nome" })).toBe("meu nome");
  });

  it("origem em Notificações e painel", () => {
    expect(origemDoFilho(term("b"), "gestor", "loja")).toBe("subagente de gestor · loja");
    expect(origemDoFilho(term("b", { labels: { "jsmd-herdr.papel": "relato" } }), "gestor", "")).toBe("relato de gestor");
    expect(temPainel("b", [{ terminal: "b" }])).toBe(true);
    expect(temPainel("b", [{ terminal: "a" }])).toBe(false);
  });
});

describe("dobrar e promover", () => {
  it("alterna dobrados do pai", () => {
    let e = estadoVazio();
    e = alternarDobrarFilhos(e, "a");
    expect(e.dobrados).toEqual(["a"]);
    e = alternarDobrarFilhos(e, "a");
    expect(e.dobrados).toEqual([]);
  });

  it("voltar a filho tira dos promovidos", () => {
    const e = voltarAFilho(promoverFilho(estadoVazio(), "b"), "b");
    expect(e.promovidos).toEqual([]);
  });
});
describe("espacoDoPai (HERDR-115, decisão 9)", () => {
  it("é o espaço do ancestral que está na barra; o neto vai ao do avô", () => {
    const terms = [term("pai"), term("filho", { parent: "pai" }), term("neto", { parent: "filho" })];
    const agentes = [{ address: "pai", space: "s1" }];
    expect(espacoDoPai(terms, agentes, estadoVazio(), "filho")).toBe("s1");
    expect(espacoDoPai(terms, agentes, estadoVazio(), "neto")).toBe("s1");
  });

  it("null quando não está sob um agente da barra, ou o pai não tem espaço", () => {
    const terms = [term("pai"), term("filho", { parent: "pai" }), term("solto")];
    expect(espacoDoPai(terms, [{ address: "pai", space: "s1" }], estadoVazio(), "solto")).toBeNull();
    expect(espacoDoPai(terms, [{ address: "pai", space: null }], estadoVazio(), "filho")).toBeNull();
    expect(espacoDoPai(terms, [], estadoVazio(), "filho")).toBeNull();
  });
});
