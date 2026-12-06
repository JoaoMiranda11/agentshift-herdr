import { describe, expect, it } from "vitest";
import { aplicarOrdemGravada, lerOrdem, limparOrdem, ordemNoEspaco, reordenar } from "../../mod/agentshift/lib/ordem.js";

describe("lerOrdem", () => {
  it("normaliza e recusa lixo", () => {
    expect(lerOrdem(null)).toEqual({ v: 1, porEspaco: {} });
    expect(lerOrdem({ v: 9, porEspaco: { k: ["a1", 2, "a2"], x: "não" } })).toEqual({
      v: 1, porEspaco: { k: ["a1", "a2"] },
    });
  });
});

describe("aplicarOrdemGravada", () => {
  it("mantém os novos no fim e remove mortos da gravada", () => {
    expect(aplicarOrdemGravada(["b", "a", "c"], ["a", "b", "z"])).toEqual(["a", "b", "c"]);
    expect(aplicarOrdemGravada(["x"], null)).toEqual(["x"]);
  });
});

describe("reordenar", () => {
  const L = ["a", "b", "c", "d"];
  it("desce: cai depois do alvo", () => {
    expect(reordenar(L, "a", "c")).toEqual(["b", "c", "a", "d"]);
  });
  it("sobe: cai antes do alvo", () => {
    expect(reordenar(L, "d", "b")).toEqual(["a", "d", "b", "c"]);
  });
  it("inválido dá null", () => {
    expect(reordenar(L, "a", "a")).toBeNull();
    expect(reordenar(L, "z", "a")).toBeNull();
  });
});

describe("limparOrdem", () => {
  const base = lerOrdem({ porEspaco: { k1: ["a", "b"], k2: ["c"] } });
  it("tira os endereços mortos e a chave que ficou vazia, sem mexer na entrada", () => {
    expect(limparOrdem(base, new Set(["a"]))).toEqual({ v: 1, porEspaco: { k1: ["a"] } });
    expect(base.porEspaco).toEqual({ k1: ["a", "b"], k2: ["c"] });
  });
  it("com todos vivos, fica igual", () => {
    expect(limparOrdem(base, new Set(["a", "b", "c"]))).toEqual(base);
  });
});

describe("ordemNoEspaco", () => {
  it("grava sem mutar a entrada", () => {
    const a = lerOrdem(null);
    const b = ordemNoEspaco(a, "ch", ["t1", "t2"]);
    expect(a.porEspaco).toEqual({});
    expect(b.porEspaco.ch).toEqual(["t1", "t2"]);
  });
});