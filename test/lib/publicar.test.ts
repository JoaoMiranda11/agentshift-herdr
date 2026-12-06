import { describe, expect, it } from "vitest";
import { criarPublicador } from "../../mod/jsmd-herdr/lib/publicar.js";

function falso() {
  const guardado = new Map<string, unknown>();
  const gravacoes: [string, unknown][] = [];
  const publicar = criarPublicador({
    ler: (c: string) => guardado.get(c),
    gravar: (c: string, v: unknown) => { guardado.set(c, v); gravacoes.push([c, v]); },
  });
  return { publicar, gravacoes };
}

describe("criarPublicador", () => {
  it("grava na primeira vez e devolve true", () => {
    const { publicar, gravacoes } = falso();
    expect(publicar("x", { a: 1 })).toBe(true);
    expect(gravacoes).toEqual([["x", { a: 1 }]]);
  });
  it("não grava valor igual (chaves em outra ordem)", () => {
    const { publicar, gravacoes } = falso();
    publicar("x", { a: 1, b: 2 });
    expect(publicar("x", { b: 2, a: 1 })).toBe(false);
    expect(gravacoes).toHaveLength(1);
  });
  it("grava quando muda", () => {
    const { publicar, gravacoes } = falso();
    publicar("x", [1]);
    expect(publicar("x", [1, 2])).toBe(true);
    expect(gravacoes).toHaveLength(2);
  });
  it("chaves independentes", () => {
    const { publicar } = falso();
    publicar("x", 1);
    expect(publicar("y", 1)).toBe(true);
  });
});
