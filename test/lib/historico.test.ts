import { describe, expect, it } from "vitest";
import {
  LIMITE, anterior, atual, irPara, lerHistorico, observar, pedirIda, porRecencia, seguinte, visitar,
} from "../../mod/jsmd-herdr/lib/historico.js";

const vazio = () => lerHistorico(undefined);
// Visita em ordem: o último é o de agora.
const visitas = (...ts: string[]) => ts.reduce((h, t) => visitar(h, t), vazio());

describe("lerHistorico", () => {
  it("saneia o que vem do shared: tira repetidos e lixo, põe o cursor dentro da lista", () => {
    expect(lerHistorico(null)).toEqual({ v: 1, lista: [], cursor: 0 });
    expect(lerHistorico({ lista: ["a", 3, "", "b", "a"], cursor: 9 })).toEqual({ v: 1, lista: ["a", "b"], cursor: 1 });
    expect(lerHistorico({ lista: ["a"], cursor: -2 }).cursor).toBe(0);
    expect(lerHistorico({ lista: Array.from({ length: 80 }, (_, i) => `t${i}`) }).lista).toHaveLength(LIMITE);
  });
});

describe("visitar", () => {
  it("do mais recente ao mais antigo, sem repetir", () => {
    const h = visitas("a", "b", "c", "a");
    expect(h.lista).toEqual(["a", "c", "b"]);
    expect(atual(h)).toBe("a");
  });

  it("o mesmo terminal de agora devolve o mesmo objeto (nada a publicar); null não muda nada", () => {
    const h = visitas("a", "b");
    expect(visitar(h, "b")).toBe(h);
    expect(visitar(h, null)).toBe(h);
  });

  it("guarda no máximo LIMITE terminais, perdendo os mais antigos", () => {
    const h = visitas(...Array.from({ length: LIMITE + 5 }, (_, i) => `t${i}`));
    expect(h.lista).toHaveLength(LIMITE);
    expect(h.lista[0]).toBe(`t${LIMITE + 4}`);
    expect(h.lista).not.toContain("t0");
  });
});

describe("voltar e avançar", () => {
  it("voltar vai ao mais antigo seguinte; avançar desfaz", () => {
    let h = visitas("a", "b", "c"); // [c, b, a]
    expect(seguinte(h)).toBeNull();
    expect(anterior(h)).toEqual({ indice: 1, terminal: "b" });
    h = irPara(h, 1);
    expect(atual(h)).toBe("b");
    expect(anterior(h)).toEqual({ indice: 2, terminal: "a" });
    expect(seguinte(h)).toEqual({ indice: 0, terminal: "c" });
    h = irPara(h, 2);
    expect(anterior(h)).toBeNull();
    expect(h.lista).toEqual(["c", "b", "a"]); // andar não mexe na lista
  });

  it("focar outro terminal depois de voltar corta o avançar", () => {
    let h = irPara(visitas("a", "b", "c"), 1); // em b, c à frente
    h = visitar(h, "d");
    expect(h.lista).toEqual(["d", "b", "a"]);
    expect(seguinte(h)).toBeNull();
    expect(anterior(h)?.terminal).toBe("b");
  });

  it("terminal que fechou é pulado nos dois sentidos", () => {
    const h = visitas("a", "b", "c", "d"); // [d, c, b, a]
    const vivo = (t: string) => t !== "c" && t !== "b";
    expect(anterior(h, vivo)).toEqual({ indice: 3, terminal: "a" });
    expect(seguinte(irPara(h, 3), vivo)).toEqual({ indice: 0, terminal: "d" });
    expect(anterior(h, () => false)).toBeNull();
  });
});

describe("uma ida a caminho (pedirIda + observar)", () => {
  it("o foco que ainda está no terminal de onde se saiu não é visita; ao chegar, só o cursor anda", () => {
    const h = visitas("a", "b", "c");
    const ida = pedirIda(h, -1)!;
    expect(ida).toEqual({ indice: 1, terminal: "b", passando: ["c"] });
    let r = observar(h, "c", ida); // o herdr ainda mostra c
    expect(r.historico).toBe(h);
    expect(r.indo).toBe(ida);
    r = observar(r.historico, "b", r.indo);
    expect(r.indo).toBeNull();
    expect(r.historico.lista).toEqual(["c", "b", "a"]);
    expect(atual(r.historico)).toBe("b");
  });

  it("dois voltar seguidos antes de o foco chegar andam dois", () => {
    const h = visitas("a", "b", "c");
    const um = pedirIda(h, -1)!;
    const dois = pedirIda(h, -1, () => true, um)!;
    expect(dois.terminal).toBe("a");
    expect(dois.passando).toEqual(["c", "b"]);
    expect(observar(h, "b", dois).historico).toBe(h); // passou por b: espera
    expect(atual(observar(h, "a", dois).historico)).toBe("a");
  });

  it("outro foco no meio desiste da ida e é visita", () => {
    const h = visitas("a", "b", "c");
    const r = observar(h, "x", pedirIda(h, -1));
    expect(r.indo).toBeNull();
    expect(r.historico.lista).toEqual(["x", "c", "b", "a"]);
  });

  it("sem para onde ir, nada", () => {
    expect(pedirIda(visitas("a"), -1)).toBeNull();
    expect(pedirIda(visitas("a", "b"), 1)).toBeNull();
  });
});

describe("porRecencia", () => {
  it("o de agora primeiro, os outros na ordem do histórico, os nunca focados por último na ordem em que vieram", () => {
    const h = irPara(visitas("a", "b", "c"), 1); // em b: [c, b, a]
    const ags = ["z", "a", "c", "y", "b"].map((address) => ({ address }));
    expect(porRecencia(ags, h).map((a) => a.address)).toEqual(["b", "c", "a", "z", "y"]);
    expect(porRecencia(ags, vazio()).map((a) => a.address)).toEqual(["z", "a", "c", "y", "b"]);
  });
});
