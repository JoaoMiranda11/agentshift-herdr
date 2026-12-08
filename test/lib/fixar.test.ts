import { describe, expect, it } from "vitest";
import { estaFixado, fixadasPrimeiro, fixadosDe, pinsDaAba } from "../../mod/jsmd-herdr/lib/fixar.js";

// Medido em 2026-12-07 na bancada: `terminal.pin {terminal, pinned: true}` vale para qualquer terminal (agente ou não),
// grava a etiqueta `herdr.pinned: "1"` (vista em `terminals()` e no `hc get`) e o `agents()` passa a trazer
// `pinned: true`; `pinned: false` tira a etiqueta.
const term = (address: string, fixado = false) => ({ address, labels: fixado ? { "herdr.pinned": "1", where: "x" } : { where: "x" } });

describe("fixar", () => {
  it("fixado é o terminal com a etiqueta herdr.pinned", () => {
    expect(estaFixado(term("t1", true))).toBe(true);
    expect(estaFixado(term("t1"))).toBe(false);
    expect(estaFixado({ address: "t1", labels: { "herdr.pinned": "0" } })).toBe(false);
    expect(estaFixado(null)).toBe(false);
    expect([...fixadosDe([term("t1", true), term("t2"), term("t3", true)])]).toEqual(["t1", "t3"]);
    expect(fixadosDe(undefined).size).toBe(0);
  });

  it("as abas fixadas vêm primeiro, cada grupo na ordem do herdr", () => {
    const abas = [{ id: "a" }, { id: "p1", fixada: true }, { id: "b" }, { id: "p2", fixada: true }];
    expect(fixadasPrimeiro(abas).map((a) => a.id)).toEqual(["p1", "p2", "a", "b"]);
  });

  it("Fixar a aba fixa o agente dela (senão o terminal focado); Desafixar solta todos os fixados da aba", () => {
    const paineis = [
      { pane: "p1", terminal: "t1", tab: "tb1", focused: false },
      { pane: "p2", terminal: "t2", tab: "tb1", focused: true },
      { pane: "p3", terminal: "t3", tab: "tb2", focused: true },
      { pane: "m1", terminal: null, tab: "tb1", focused: false },
    ];
    const agentes = [{ address: "t1", tab: "tb1", status: "idle" }];
    expect(pinsDaAba({ id: "tb1" }, paineis, agentes, new Set())).toEqual([{ terminal: "t1", pinned: true }]);
    expect(pinsDaAba({ id: "tb2" }, paineis, agentes, new Set())).toEqual([{ terminal: "t3", pinned: true }]);
    expect(pinsDaAba({ id: "tb1" }, paineis, agentes, new Set(["t2", "t3"]))).toEqual([{ terminal: "t2", pinned: false }]);
    expect(pinsDaAba({ id: "vazia" }, paineis, agentes, new Set())).toEqual([]);
  });
});
