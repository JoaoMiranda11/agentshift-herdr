import { describe, expect, it } from "vitest";
import {
  alternarSecao, arquivar, esquecer, lerArquivadas, listaNoEspaco, secaoAberta, visiveisNoEspaco, argvDeEntrada,
} from "../../mod/agentshift/lib/arquivadas.js";

describe("arquivadas", () => {
  const vazio = () => lerArquivadas(null);

  it("arquivar, esquecer e limite por espaço", () => {
    let e = vazio();
    e = arquivar(e, "k", { programa: "claude", id: "s1", titulo: "T1", pasta: "/a" }, 1000);
    e = arquivar(e, "k", { programa: "claude", id: "s2", titulo: "T2", pasta: "/a" }, 2000);
    expect(listaNoEspaco(e, "k").map((x: { id: string }) => x.id)).toEqual(["s2", "s1"]);
    e = esquecer(e, "k", "s2");
    expect(listaNoEspaco(e, "k").map((x: { id: string }) => x.id)).toEqual(["s1"]);
    expect(argvDeEntrada(listaNoEspaco(e, "k")[0])).toEqual(["claude", "--resume", "s1"]);
  });

  it("dobra e visíveis", () => {
    let e = vazio();
    for (let i = 0; i < 12; i++) e = arquivar(e, "k", { programa: "claude", id: `s${i}`, titulo: String(i), pasta: "/a" }, i);
    expect(visiveisNoEspaco(e, "k")).toHaveLength(10);
    expect(secaoAberta(e, "k", "arquivadas")).toBe(false);
    e = alternarSecao(e, "k", "arquivadas");
    expect(secaoAberta(e, "k", "arquivadas")).toBe(true);
  });
});