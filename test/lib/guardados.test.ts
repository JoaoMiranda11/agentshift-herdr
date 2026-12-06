import { describe, expect, it } from "vitest";
import { lerGuardados, normalizarGuardado, reconciliarGuardados, removerGuardado, snapshotDoEspaco } from "../../mod/agentshift/lib/guardados.js";
import { lerPastas } from "../../mod/agentshift/lib/pastas.js";

describe("guardados", () => {
  it("lerGuardados deduplica e normaliza", () => {
    const g = lerGuardados([
      { chave: '["a"]', nome: " Loja ", pasta: "/x", maquina: null, pastaId: "p-1" },
      { chave: '["a"]', nome: "dup" },
      { chave: "", nome: "x" },
    ]);
    expect(g).toEqual([{ chave: '["a"]', nome: "Loja", pasta: "/x", maquina: null, pastaId: "p-1" }]);
  });

  it("reconciliar: sumiu vira guardado; volta vivo some; fechado explícito não entra", () => {
    const ant = [normalizarGuardado({ chave: "k1", nome: "A", pasta: "/a", maquina: null, pastaId: null })];
    const ant2 = [normalizarGuardado({ chave: "k2", nome: "B", pasta: "/b", maquina: null, pastaId: null })];
    let g: ReturnType<typeof lerGuardados> = [];
    g = reconciliarGuardados(g, ant, new Set(), new Set());
    expect(g.map((x) => x.chave)).toEqual(["k1"]);
    g = reconciliarGuardados(g, [], new Set(["k1"]), new Set());
    expect(g).toEqual([]);
    g = reconciliarGuardados([], ant2, new Set(), new Set(["k2"]));
    expect(g).toEqual([]);
  });

  it("snapshotDoEspaco e removerGuardado", () => {
    const s = snapshotDoEspaco({ id: "s1", name: "Loja", folder: "/loja", machine: null }, { chave: "k", pasta: "p-1", caminho: "/loja" });
    expect(s?.nome).toBe("Loja");
    const e = lerPastas({ pastas: [], atribuicoes: {}, migrados: [], espacosDobrados: [], guardados: [s] });
    const d = removerGuardado(e, "k");
    expect(d.guardados).toEqual([]);
  });
});