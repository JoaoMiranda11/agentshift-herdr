import { describe, expect, it } from "vitest";
import { igual } from "../../mod/jsmd-herdr/lib/igual.js";

describe("igual", () => {
  it("primitivos", () => {
    expect(igual(1, 1)).toBe(true);
    expect(igual("a", "b")).toBe(false);
    expect(igual(null, null)).toBe(true);
    expect(igual(null, undefined)).toBe(false);
    expect(igual(0, "0")).toBe(false);
  });
  it("objetos ignoram a ordem das chaves", () => {
    expect(igual({ a: 1, b: { c: 2 } }, { b: { c: 2 }, a: 1 })).toBe(true);
    expect(igual({ a: 1 }, { a: 2 })).toBe(false);
    expect(igual({ a: 1 }, { a: 1, b: 2 })).toBe(false);
  });
  it("arrays respeitam a ordem", () => {
    expect(igual([1, 2], [1, 2])).toBe(true);
    expect(igual([1, 2], [2, 1])).toBe(false);
    expect(igual([1], [1, 2])).toBe(false);
    expect(igual([], {})).toBe(false);
  });
  it("undefined em propriedade é o mesmo que ausente", () => {
    expect(igual({ a: 1, b: undefined }, { a: 1 })).toBe(true);
    expect(igual({ a: 1 }, { a: 1, b: undefined })).toBe(true);
    expect(igual({ a: undefined }, { b: 1 })).toBe(false);
  });
  it("null não é objeto vazio", () => {
    expect(igual(null, {})).toBe(false);
    expect(igual({ a: null }, { a: {} })).toBe(false);
  });
});
