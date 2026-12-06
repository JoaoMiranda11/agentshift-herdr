import { beforeEach, describe, expect, it } from "vitest";
import { CHAVES_ANTIGAS, migrarChavesAntigas } from "../../mod/jsmd-herdr/lib/nome-antigo.js";
import JsmdHerdr from "../../mod/jsmd-herdr/main.js";
import { definirChecando, fx, zerar } from "../calco/herdr.js";
import { montar } from "../calco/montar.ts";

const memoria = (inicial: Record<string, unknown>) => {
  const m: Record<string, unknown> = { ...inicial };
  return { m, ler: (k: string) => m[k], publicar: (k: string, v: unknown) => void (m[k] = v) };
};

describe("migrarChavesAntigas", () => {
  it("leva o estado do nome antigo ao novo e apaga o antigo", () => {
    const s = memoria({ "agentshift.pastas": { v: 1, itens: ["a"] }, "agentshift-escritorio.assentos": { desk: [] }, "agentshift.estado": "do daemon" });
    expect(migrarChavesAntigas(s)).toEqual(["jsmd-herdr.pastas"]);
    expect(s.m["jsmd-herdr.pastas"]).toEqual({ v: 1, itens: ["a"] });
    expect(s.m["agentshift-escritorio.assentos"]).toEqual({ desk: [] }); // do escritório: ele mesmo leva
    expect(s.m["agentshift.pastas"]).toBeNull();
    expect(s.m["agentshift.estado"]).toBe("do daemon"); // não é do mod (é do daemon antigo)
  });

  it("o que já existe com o nome novo ganha, e rodar de novo não faz nada", () => {
    const s = memoria({ "agentshift.repos": ["velho"], "jsmd-herdr.repos": ["novo"] });
    expect(migrarChavesAntigas(s)).toEqual([]);
    expect(s.m["jsmd-herdr.repos"]).toEqual(["novo"]);
    expect(s.m["agentshift.repos"]).toBeNull();
    expect(migrarChavesAntigas(s)).toEqual([]);
  });

  it("só chaves de estado: nada de sinal de atualizar nem comando", () => {
    for (const [velha] of CHAVES_ANTIGAS) expect(velha).not.toMatch(/atualizar|topo\.|trocar-/);
  });
});

describe("o mod ao subir", () => {
  beforeEach(() => zerar());

  it("migra o shared antes de a vista ler", () => {
    fx.compartilhado["agentshift.escopo"] = { v: 1, tipo: "todas" };
    montar(JsmdHerdr, { props: { view: "geral" } });
    expect(fx.compartilhado["jsmd-herdr.escopo"]).toEqual({ v: 1, tipo: "todas" });
    expect(fx.compartilhado["agentshift.escopo"]).toBeNull();
  });

  it("no herdr-app check não grava nada", () => {
    definirChecando(true);
    fx.compartilhado["agentshift.escopo"] = { v: 1, tipo: "todas" };
    montar(JsmdHerdr, { props: { view: "geral" } });
    expect(fx.compartilhado["jsmd-herdr.escopo"]).toBeUndefined();
  });
});
