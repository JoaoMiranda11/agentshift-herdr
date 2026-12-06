// diff.js (do file-editor do Herdr Power Tools, que só testava as abas): as marcas do que mudou desde o commit.
import { describe, expect, it } from "vitest";
import { compare, next, range, say } from "../../mod/jsmd-herdr-editor/lib/diff.js";

describe("compare", () => {
  it("sem diferença, sem marca", () => {
    expect(compare("a\nb\n", "a\nb\n")).toEqual({ marks: [], lines: 3 });
  });
  it("linhas novas, mudadas e apagadas, na ordem do texto", () => {
    const { marks, lines } = compare("a\nb\nc\nd\ne", "a\nB\nc\ne\nf");
    expect(lines).toBe(5);
    expect(marks).toEqual([
      { kind: "changed", line: 1, count: 1, gone: 1 },
      { kind: "deleted", line: 3, count: 0, gone: 1 },
      { kind: "added", line: 4, count: 1, gone: 0 },
    ]);
  });
  it("fim de linha do Windows não conta como diferença", () => {
    expect(compare("a\r\nb\r\n", "a\nb\n").marks).toEqual([]);
  });
  it("só acréscimo no meio, e texto todo novo", () => {
    expect(compare("a\nc", "a\nb\nc").marks).toEqual([{ kind: "added", line: 1, count: 1, gone: 0 }]);
    expect(compare("", "x\ny").marks).toEqual([{ kind: "changed", line: 0, count: 2, gone: 1 }]);
  });
  it("edição demais vira uma marca só, do primeiro ao último ponto diferente", () => {
    const antes = Array.from({ length: 2000 }, (_, i) => `a${i}`).join("\n");
    const depois = Array.from({ length: 2000 }, (_, i) => `b${i}`).join("\n");
    const { marks } = compare(antes, depois);
    expect(marks).toEqual([{ kind: "changed", line: 0, count: 2000, gone: 2000 }]);
  });
});

describe("next, range e say", () => {
  const marks = [{ kind: "changed", line: 2, count: 1, gone: 1 }, { kind: "added", line: 8, count: 2, gone: 0 }];
  it("a próxima marca para baixo e para cima, dando a volta", () => {
    expect(next(marks, 0, 1)).toBe(marks[0]);
    expect(next(marks, 2, 1)).toBe(marks[1]);
    expect(next(marks, 9, 1)).toBe(marks[0]);
    expect(next(marks, 9, -1)).toBe(marks[1]);
    expect(next(marks, 1, -1)).toBe(marks[1]);
    expect(next([], 0, 1)).toBeNull();
  });
  it("onde as linhas de uma marca estão no texto", () => {
    const t = "l0\nl1\nl2\nl3";
    expect(range(t, { line: 1, count: 2 })).toEqual({ start: 3, end: 8 });
    expect(range(t, { line: 3, count: 1 })).toEqual({ start: 9, end: 11 });
    expect(range(t, { line: 9, count: 1 })).toEqual({ start: 11, end: 11 });
  });
  it("a marca em palavras", () => {
    expect(say({ kind: "changed", line: 11, count: 4, gone: 2 })).toBe("Linhas 12–15 mudaram");
    expect(say({ kind: "added", line: 0, count: 1, gone: 0 })).toBe("Linha 1 nova");
    expect(say({ kind: "deleted", line: 3, count: 0, gone: 2 })).toBe("2 linhas apagadas aqui");
  });
});
