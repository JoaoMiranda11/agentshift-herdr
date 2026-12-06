import { describe, expect, it } from "vitest";
import { argvDeRetomada, idade, lerSessoes, MAX_POR_PROGRAMA, tituloCurto } from "../../mod/agentshift/lib/sessoes.js";

const sessao = (id: string, quando: number, titulo = "t") => ({ id, titulo, quando });

describe("lerSessoes", () => {
  it("lê as listas, ordena pela mais recente e limita a 20 por programa", () => {
    const muitas = Array.from({ length: 30 }, (_, i) => sessao(`c${i}`, i));
    const r = lerSessoes(JSON.stringify({ claude: muitas, codex: [sessao("x1", 5), sessao("x2", 9)], cortado: true }));
    expect(r.estado).toBe("ok");
    expect(r.claude).toHaveLength(MAX_POR_PROGRAMA);
    expect(r.claude[0].id).toBe("c29");
    expect(r.codex.map((s) => s.id)).toEqual(["x2", "x1"]);
    expect(r.cortado).toBe(true);
  });
  it("vazio quando não há sessão", () => {
    expect(lerSessoes('{"claude":[],"codex":[],"cortado":false}').estado).toBe("vazio");
  });
  it("inválido: lixo, vazio, array, sem as listas", () => {
    for (const s of ["", "não é json", "[]", "{}", "null", '{"claude":"x"}', undefined]) expect(lerSessoes(s as any).estado).toBe("invalido");
  });
  it("ignora entradas sem id e corrige campos tortos", () => {
    const r = lerSessoes(JSON.stringify({ claude: [null, { titulo: "sem id" }, { id: "a", titulo: 5, quando: "x" }], codex: [] }));
    expect(r.claude).toEqual([{ id: "a", titulo: "", quando: 0 }]);
  });
});

describe("argvDeRetomada", () => {
  it("monta o comando de cada programa e recusa o que não serve", () => {
    expect(argvDeRetomada("claude", "abc-123")).toEqual(["claude", "--resume", "abc-123"]);
    expect(argvDeRetomada("codex", "0198_x")).toEqual(["codex", "resume", "0198_x"]);
    expect(argvDeRetomada("pi", "abc")).toBeNull();
    expect(argvDeRetomada("claude", "a b; rm")).toBeNull();
    expect(argvDeRetomada("claude", "")).toBeNull();
  });
});

describe("tituloCurto e idade", () => {
  it("corta com reticências e avisa o vazio", () => {
    expect(tituloCurto("  a   b ")).toBe("a b");
    expect(tituloCurto("x".repeat(100), 10)).toBe("xxxxxxxxx…");
    expect(tituloCurto("")).toBe("(sem título)");
  });
  it("idade em unidades curtas", () => {
    const a = 10_000_000_000;
    expect(idade(a - 5_000, a)).toBe("agora");
    expect(idade(a - 5 * 60_000, a)).toBe("5 min");
    expect(idade(a - 3 * 3600_000, a)).toBe("3 h");
    expect(idade(a - 2 * 86400_000, a)).toBe("2 d");
    expect(idade(a - 15 * 86400_000, a)).toBe("2 sem");
    expect(idade(a + 5000, a)).toBe("agora");
  });
});
