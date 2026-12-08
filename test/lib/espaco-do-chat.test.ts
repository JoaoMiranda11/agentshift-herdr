import { describe, expect, it } from "vitest";
import { argsDoRotulo, espacoDaPasta, idDeAba, ordemDosEspacos, pedidosProntos } from "../../mod/jsmd-herdr/lib/espaco-do-chat.js";

const info = (pares: [string, string | null][]) => new Map(pares.map(([id, pasta]) => [id, { pasta }]));

describe("espacoDaPasta", () => {
  it("é o espaço da pasta, o ativo primeiro; nunca um de outra pasta, mesmo à frente", () => {
    const espacos = [{ id: "s1" }, { id: "s2", active: true }, { id: "s3" }];
    expect(espacoDaPasta({ pasta: "p-a", espacos, info: info([["s1", "p-a"], ["s2", "p-b"], ["s3", "p-a"]]) })).toBe("s1");
    const comAtivo = [{ id: "s1" }, { id: "s3", active: true }];
    expect(espacoDaPasta({ pasta: "p-a", espacos: comAtivo, info: info([["s1", "p-a"], ["s3", "p-a"]]) })).toBe("s3");
  });

  it("null sem espaço aberto da pasta, sem pasta, ou só com espaço de outra máquina", () => {
    const espacos = [{ id: "s1", active: true }, { id: "m/s9", machine: "m" }];
    const i = info([["s1", "p-b"], ["m/s9", "p-a"]]);
    expect(espacoDaPasta({ pasta: "p-a", espacos, info: i })).toBeNull();
    expect(espacoDaPasta({ pasta: null, espacos, info: i })).toBeNull();
    expect(espacoDaPasta({ pasta: "p-a" })).toBeNull();
  });
});

describe("idDeAba e argsDoRotulo", () => {
  it("o id é nosso, curto e só com a-z0-9 (o herdr aceita um id desconhecido como aba nova, pesquisa 6.29)", () => {
    expect(idDeAba(1796658014385, "k3x9")).toBe(`tbjh${(1796658014385).toString(36)}k3x9`);
    expect(idDeAba(1, "a")).toMatch(/^tbjh[a-z0-9]+$/);
  });

  it("os rótulos que fazem o herdr adotar o terminal no espaço", () => {
    expect(argsDoRotulo("t7", "s1", "tbjh1")).toEqual(["label", "t7", "herdr.space=s1", "herdr.tab=tbjh1"]);
  });
});

describe("pedidosProntos", () => {
  const pedidos = () => new Map([
    ["tbjh1", { terminal: "t7", nome: "gestor-login", focar: true, desde: 1000 }],
    ["tbjh2", { terminal: "t8", nome: null, focar: false, desde: 1000 }],
  ]);

  it("pronto quando o terminal tem painel na aba pedida; o resto espera", () => {
    const r = pedidosProntos(pedidos(), [{ terminal: "t7", tab: "tbjh1" }, { terminal: "t8", tab: "outra" }], 2000, 60_000);
    expect(r.prontos).toEqual([{ aba: "tbjh1", terminal: "t7", nome: "gestor-login", focar: true }]);
    expect(r.vencidos).toEqual([]);
  });

  it("vence depois do prazo", () => {
    const r = pedidosProntos(pedidos(), [], 1000 + 60_001, 60_000);
    expect(r.prontos).toEqual([]);
    expect(r.vencidos.sort()).toEqual(["tbjh1", "tbjh2"]);
  });
});

describe("ordemDosEspacos", () => {
  it("os da pasta primeiro, depois os outros; sem o atual nem os de outra máquina", () => {
    const espacos = [{ id: "s1", name: "outra" }, { id: "s2", name: "loja" }, { id: "s3", name: "loja-2" }, { id: "m/s4", name: "longe", machine: "m" }];
    const i = info([["s1", "p-b"], ["s2", "p-a"], ["s3", "p-a"]]);
    expect(ordemDosEspacos({ pasta: "p-a", espacos, info: i })).toEqual([
      { id: "s2", nome: "loja", daPasta: true }, { id: "s3", nome: "loja-2", daPasta: true }, { id: "s1", nome: "outra", daPasta: false },
    ]);
    expect(ordemDosEspacos({ pasta: "p-a", espacos, info: i, atual: "s2" }).map((e) => e.id)).toEqual(["s3", "s1"]);
    expect(ordemDosEspacos({ espacos, info: i }).map((e) => e.id)).toEqual(["s1", "s2", "s3"]);
  });
});
