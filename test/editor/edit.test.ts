// edit.js (do file-editor do Herdr Power Tools, que só testava as abas): o que cada comando faz ao texto.
import { describe, expect, it } from "vitest";
import * as edit from "../../mod/jsmd-herdr-editor/lib/edit.js";

// Aplica uma edição como o main.js aplica: troca `range` por `insert` e devolve o texto e a seleção.
function aplicar(texto: string, r: any) {
  if (!r) return null;
  const novo = r.range ? texto.slice(0, r.range.start) + r.insert + texto.slice(r.range.end) : texto;
  return { texto: novo, sel: r.select };
}
const sel = (start: number, end = start) => ({ start, end });

describe("comentários", () => {
  it("o comentário de linha pela extensão ou pelo nome", () => {
    expect(edit.commentOf("a.ts")).toBe("//");
    expect(edit.commentOf("a.py")).toBe("#");
    expect(edit.commentOf("q.sql")).toBe("--");
    expect(edit.commentOf("Makefile")).toBe("#");
    expect(edit.commentOf("a.html")).toEqual(["<!--", "-->"]);
    expect(edit.commentOf("sem-extensao")).toBeNull();
  });
  it("comenta as linhas da seleção na menor indentação e descomenta quando todas já são comentário", () => {
    const t = "  a\n    b\n\n  c\n";
    const r = aplicar(t, edit.comment(t, sel(0, t.length - 1), "#"))!;
    expect(r.texto).toBe("  # a\n  #   b\n\n  # c\n");
    expect(aplicar(r.texto, edit.comment(r.texto, sel(0, r.texto.length - 1), "#"))!.texto).toBe(t);
  });
  it("par em volta de cada linha, e CRLF preservado", () => {
    const t = "x\r\ny\r\n";
    expect(aplicar(t, edit.comment(t, sel(0, 4), ["<!--", "-->"]))!.texto).toBe("<!-- x -->\r\n<!-- y -->\r\n");
  });
  it("sem token, nada", () => expect(edit.comment("a", sel(0), null)).toBeNull());
});

describe("mover e duplicar linhas", () => {
  it("move a linha do cursor para cima e para baixo, levando a seleção", () => {
    const t = "um\ndois\ntrês";
    const baixo = aplicar(t, edit.move(t, sel(1), 1))!;
    expect(baixo.texto).toBe("dois\num\ntrês");
    expect(baixo.sel).toEqual(sel(6));
    const cima = aplicar(baixo.texto, edit.move(baixo.texto, baixo.sel, -1))!;
    expect(cima.texto).toBe(t);
    expect(edit.move(t, sel(0), -1)).toBeNull();
    expect(edit.move(t, sel(t.length), 1)).toBeNull();
  });
  it("move um bloco de várias linhas", () => {
    const t = "a\nb\nc\nd";
    expect(aplicar(t, edit.move(t, sel(2, 5), 1))!.texto).toBe("a\nd\nb\nc");
  });
  it("duplica as linhas da seleção abaixo delas, com a seleção na cópia", () => {
    const t = "a\nb\n";
    const r = aplicar(t, edit.duplicate(t, sel(0)))!;
    expect(r.texto).toBe("a\na\nb\n");
    expect(r.sel).toEqual(sel(2));
  });
});

describe("vários cursores e próxima igual", () => {
  it("sem seleção pega a palavra; com seleção vai à próxima ocorrência, dando a volta", () => {
    const t = "foo bar foo baz foo";
    expect(edit.nextSame(t, sel(1))).toEqual({ select: sel(0, 3) });
    expect(edit.nextSame(t, sel(0, 3))).toEqual({ select: sel(8, 11) });
    expect(edit.nextSame(t, sel(16, 19))).toEqual({ select: sel(0, 3) });
    expect(edit.nextSame("só um", sel(0, 2))).toBeNull();
  });
});

describe("Markdown", () => {
  it("negrito põe e tira o par; sem seleção, na palavra", () => {
    const t = "oi mundo";
    const r = aplicar(t, edit.wrap(t, sel(4), "**"))!;
    expect(r.texto).toBe("oi **mundo**");
    expect(aplicar(r.texto, edit.wrap(r.texto, r.sel, "**"))!.texto).toBe(t);
  });
  it("caractere de par digitado sobre a seleção a envolve", () => {
    expect(edit.surround("abc", sel(0, 3), "(", false)).toEqual({ range: sel(0, 3), insert: "(abc)", select: sel(1, 4) });
    expect(edit.surround("abc", sel(0, 3), "*", false)).toBeNull();
    expect(edit.surround("abc", sel(0, 3), "*", true)?.insert).toBe("*abc*");
    expect(edit.surround("abc", sel(1), "(", false)).toBeNull();
  });
  it("link a partir do texto ou do endereço", () => {
    expect(edit.link("ver site", sel(4, 8))).toEqual({ range: sel(4, 8), insert: "[site](url)", select: sel(11, 14) });
    expect(edit.link("https://x.dev", sel(0, 13))?.insert).toBe("[](https://x.dev)");
  });
  it("listas: marcadores, números e tarefas, e de novo volta ao texto", () => {
    const t = "a\nb";
    const b = aplicar(t, edit.list(t, sel(0, 3), "bullet"))!.texto;
    expect(b).toBe("- a\n- b");
    expect(aplicar(b, edit.list(b, sel(0, b.length), "bullet"))!.texto).toBe(t);
    expect(aplicar(t, edit.list(t, sel(0, 3), "number"))!.texto).toBe("1. a\n2. b");
    const k = aplicar(t, edit.list(t, sel(0, 3), "task"))!.texto;
    expect(k).toBe("- [ ] a\n- [ ] b");
    expect(aplicar(k, edit.list(k, sel(0, k.length), "task"))!.texto).toBe("- [x] a\n- [x] b");
  });
  it("Enter numa lista continua a lista e renumera as de baixo; num item vazio, termina", () => {
    const antes = "1. a\n2. b";
    const depois = "1. a\n\n2. b"; // Enter no fim do item 1
    const r = aplicar(depois, edit.continued(antes, depois, 5))!;
    expect(r.texto).toBe("1. a\n2. \n3. b");
    const vazio = "- a\n- "; // Enter num item vazio, no fim: a lista acaba e a marca sai
    expect(aplicar(vazio + "\n", edit.continued(vazio, vazio + "\n", vazio.length + 1))!.texto).toBe("- a\n");
    expect(edit.continued("texto", "texto\n", 6)).toBeNull();
  });
  it("autolinks na prévia: só os endereços soltos, com o mapa de volta à fonte", () => {
    const t = "veja https://a.dev e `https://b.dev` e [c](https://c.dev)";
    const m = edit.markdownLinks(t)!;
    expect(m.text).toBe("veja <https://a.dev> e `https://b.dev` e [c](https://c.dev)");
    expect(m.source(m.text.indexOf("e `"))).toBe(t.indexOf("e `"));
    expect(edit.markdownLinks("sem link")).toBeNull();
  });
});

describe("busca e troca", () => {
  it("acha sem diferenciar maiúsculas, com regex e com erro de padrão", () => {
    expect(edit.find("Ab ab AB", "ab", { cs: false, regex: false }).matches).toHaveLength(3);
    expect(edit.find("Ab ab AB", "ab", { cs: true, regex: false }).matches).toEqual([sel(3, 5)]);
    expect(edit.find("a1 b22", "\\d+", { cs: false, regex: true }).matches).toEqual([sel(1, 2), sel(4, 6)]);
    expect(edit.find("x", "(", { cs: false, regex: true }).error).toBeTruthy();
    expect(edit.find("a.b", ".", { cs: false, regex: false }).matches).toEqual([sel(1, 2)]);
  });
  it("troca todos, com grupos só em regex", () => {
    expect(edit.replaceAll("a1 b2", "(\\w)(\\d)", { cs: false, regex: true }, "$2$1")).toEqual({ text: "1a 2b", count: 2 });
    expect(edit.replaceAll("a$1", "a", { cs: false, regex: false }, "$1")).toEqual({ text: "$1$1", count: 1 });
  });
});

describe("indentação, posição e links", () => {
  it("descobre a indentação do arquivo", () => {
    expect(edit.indent("a\n\tb\n\tc\n", "x.go")).toEqual({ size: 4, hard: true });
    expect(edit.indent("a\n    b\n        c\n", "x.py")).toEqual({ size: 4, hard: false });
    expect(edit.indent("x", "Makefile")).toEqual({ size: 4, hard: true });
    expect(edit.indent("sem indentação", "x.txt")).toEqual({ size: 2, hard: false });
  });
  it("posição do cursor em linha e coluna, de 1", () => {
    expect(edit.position("ab\ncd", 4)).toEqual({ line: 2, column: 2 });
  });
  it("endereço da web no cursor, sem pontuação final nem parêntese de fora", () => {
    const t = "(veja https://a.dev/x).";
    expect(edit.urlAt(t, sel(10))).toBe("https://a.dev/x");
    expect(edit.urlAt(t, sel(1))).toBeNull();
    expect(edit.firstUrl("nada aqui")).toBeNull();
  });
});
