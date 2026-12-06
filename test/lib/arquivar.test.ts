import { describe, expect, it } from "vitest";
import { candidatas, idDoArgv, precisaEscolher, programaArquivavel } from "../../mod/jsmd-herdr/lib/arquivar.js";

describe("arquivar", () => {
  it("idDoArgv", () => {
    expect(idDoArgv(["claude", "--resume", "abc"])).toBe("abc");
    expect(idDoArgv(["codex", "resume", "xyz"])).toBe("xyz");
    expect(idDoArgv(["zsh"])).toBeNull();
  });

  it("programaArquivavel", () => {
    expect(programaArquivavel({ key: "claude" }, false)).toBe("claude");
    expect(programaArquivavel({ key: "codex" }, false)).toBe("codex");
    expect(programaArquivavel({ key: "claude" }, true)).toBeNull();
    expect(programaArquivavel({ key: "zsh" }, false)).toBeNull();
  });

  it("candidatas e precisaEscolher", () => {
    const lista = [{ id: "a", titulo: "Foo", quando: 1 }, { id: "b", titulo: "Foo", quando: 2 }, { id: "c", titulo: "Bar", quando: 3 }];
    expect(candidatas(lista, "Foo").map((x) => x.id)).toEqual(["b", "a"]);
    expect(precisaEscolher(candidatas(lista, "Foo"))).toBe(true);
    expect(precisaEscolher(candidatas(lista, "Bar"))).toBe(false);
  });
});