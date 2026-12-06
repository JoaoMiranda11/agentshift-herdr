import { describe, expect, it } from "vitest";
import { criarAlocador } from "../../mod/agentshift/lib/vigias.js";

// vigia falsa: uma promessa por chamada, com disparar(lote) e cancel() que resolve []
function bancada(opcoes: { rejeitar?: boolean } = {}) {
  const vigias: { pasta: string; cancelada: boolean; disparar(l: string[]): void; promessa: any }[] = [];
  const vigiar = (pasta: string) => {
    if (opcoes.rejeitar) return Promise.reject(new Error("árvore grande"));
    let res!: (v: string[]) => void;
    const promessa: any = new Promise<string[]>((r) => { res = r; });
    const v = { pasta, cancelada: false, disparar: (l: string[]) => res(l), promessa };
    promessa.cancel = () => { v.cancelada = true; res([]); };
    vigias.push(v);
    return promessa;
  };
  const ultima = (pasta: string) => [...vigias].reverse().find((v) => v.pasta === pasta)!;
  return { vigiar, vigias, ultima };
}
const cedo = () => new Promise((r) => setImmediate(r));

describe("criarAlocador", () => {
  it("donos da mesma pasta dividem uma vigia e todos recebem o lote", async () => {
    const b = bancada();
    const a = criarAlocador({ vigiar: b.vigiar });
    const r1: string[][] = [], r2: string[][] = [];
    expect(a.alocar("v1", "/p", (c: string[]) => r1.push(c)).modo).toBe("vigia");
    expect(a.alocar("v2", "/p", (c: string[]) => r2.push(c)).modo).toBe("vigia");
    expect(b.vigias).toHaveLength(1);
    expect(a.contagem()).toEqual({ pastas: 1, donos: 2 });
    b.ultima("/p").disparar(["/p/x"]);
    await cedo();
    expect(r1).toEqual([["/p/x"]]);
    expect(r2).toEqual([["/p/x"]]);
  });

  it("rearma depois de cada lote", async () => {
    const b = bancada();
    const a = criarAlocador({ vigiar: b.vigiar });
    const r: string[][] = [];
    a.alocar("v1", "/p", (c: string[]) => r.push(c));
    b.vigias[0].disparar(["1"]);
    await cedo();
    expect(b.vigias).toHaveLength(2);
    expect(a.pendentes()).toBe(1);
    b.vigias[1].disparar(["2"]);
    await cedo();
    expect(r).toEqual([["1"], ["2"]]);
    expect(b.vigias).toHaveLength(3);
  });

  it("teto: a 17ª pasta distinta vira manual; vaga liberada volta a servir", () => {
    const b = bancada();
    const a = criarAlocador({ vigiar: b.vigiar });
    const hs = [];
    for (let i = 0; i < 16; i++) hs.push(a.alocar("v", `/p${i}`, () => {}));
    expect(hs.every((h) => h.modo === "vigia")).toBe(true);
    const extra = a.alocar("v", "/p16", () => {});
    expect(extra.modo).toBe("manual");
    expect(a.contagem().pastas).toBe(16);
    // pasta já vigiada não gasta vaga
    expect(a.alocar("w", "/p0", () => {}).modo).toBe("vigia");
    hs[3].soltar();
    expect(a.alocar("v", "/p16", () => {}).modo).toBe("vigia");
    expect(a.contagem().pastas).toBe(16);
  });

  it("teto configurável", () => {
    const b = bancada();
    const a = criarAlocador({ vigiar: b.vigiar, teto: 1 });
    expect(a.alocar("v", "/a", () => {}).modo).toBe("vigia");
    expect(a.alocar("v", "/b", () => {}).modo).toBe("manual");
  });

  it("vigiar que rejeita vira manual e nada fica pendente", async () => {
    const b = bancada({ rejeitar: true });
    const a = criarAlocador({ vigiar: b.vigiar });
    const h = a.alocar("v", "/grande", () => {});
    await cedo();
    // a rejeição chega depois da alocação: o handle passa a dizer manual e a pasta sai da conta
    expect(h.modo).toBe("manual");
    expect(a.pendentes()).toBe(0);
    expect(a.contagem()).toEqual({ pastas: 0, donos: 0 });
    h.soltar();
  });

  it("vigiar que lança na hora vira manual", () => {
    const a = criarAlocador({ vigiar: () => { throw new Error("x"); } });
    const h = a.alocar("v", "/p", () => {});
    expect(h.modo).toBe("manual");
    expect(a.contagem()).toEqual({ pastas: 0, donos: 0 });
    expect(a.pendentes()).toBe(0);
  });

  it("rearme que falha vira manual e libera a vaga", async () => {
    let chamadas = 0;
    let res!: (v: string[]) => void;
    const vigiar = (_pasta: string) => {
      if (++chamadas > 1) throw new Error("sem vaga");
      return new Promise<string[]>((r) => { res = r; });
    };
    const a = criarAlocador({ vigiar });
    const h = a.alocar("v1", "/p", () => {});
    expect(h.modo).toBe("vigia");
    res(["/p/x"]);
    await cedo();
    expect(h.modo).toBe("manual");
    expect(a.contagem().pastas).toBe(0);
    expect(a.pendentes()).toBe(0);
  });

  it("soltarDe cancela a vigia quando o último dono sai", async () => {
    const b = bancada();
    const a = criarAlocador({ vigiar: b.vigiar });
    a.alocar("v1", "/p", () => {});
    a.alocar("v2", "/p", () => {});
    a.soltarDe("v1");
    expect(b.vigias[0].cancelada).toBe(false);
    a.soltarDe("v2");
    expect(b.vigias[0].cancelada).toBe(true);
    await cedo();
    expect(a.pendentes()).toBe(0);
    expect(a.contagem()).toEqual({ pastas: 0, donos: 0 });
    expect(b.vigias).toHaveLength(1); // lote vazio do cancel não rearma
  });

  it("soltar() do handle também cancela no último", () => {
    const b = bancada();
    const a = criarAlocador({ vigiar: b.vigiar });
    const h = a.alocar("v1", "/p", () => {});
    h.soltar();
    h.soltar();
    expect(b.vigias[0].cancelada).toBe(true);
    expect(a.pendentes()).toBe(0);
  });

  it("vigia que acaba sozinha (lote vazio que ninguém pediu) vira manual e libera a vaga", async () => {
    const b = bancada();
    const a = criarAlocador({ vigiar: b.vigiar });
    let n = 0;
    const h = a.alocar("v", "/p", () => n++);
    b.vigias[0].disparar([]);
    await cedo();
    expect(n).toBe(0);
    expect(b.vigias).toHaveLength(1); // não rearma às cegas: um lote vazio atrás do outro viraria laço
    expect(h.modo).toBe("manual");
    expect(a.contagem().pastas).toBe(0);
  });

  it("a queda avisa quem alocou (aoCair), uma vez por alocação: rejeição, lote vazio sozinho e rearme que falha", async () => {
    const b = bancada({ rejeitar: true });
    const caidos: string[] = [];
    criarAlocador({ vigiar: b.vigiar }).alocar("v", "/grande", () => {}, () => caidos.push("rejeitou"));
    const b2 = bancada();
    const a2 = criarAlocador({ vigiar: b2.vigiar });
    a2.alocar("v1", "/p", () => {}, () => caidos.push("v1"));
    a2.alocar("v2", "/p", () => {}, () => { throw new Error("um dono com defeito não atrapalha"); });
    a2.alocar("v3", "/p", () => {}, () => caidos.push("v3"));
    b2.vigias[0].disparar([]);
    let chamadas = 0;
    let res!: (v: string[]) => void;
    criarAlocador({ vigiar: () => { if (++chamadas > 1) throw new Error("sem vaga"); return new Promise<string[]>((r) => { res = r; }); } })
      .alocar("v", "/q", () => {}, () => caidos.push("rearme"));
    res(["/q/x"]);
    await cedo();
    expect(caidos.sort()).toEqual(["rearme", "rejeitou", "v1", "v3"]);
    // soltar (o cancel) não é queda
    const b3 = bancada();
    const a3 = criarAlocador({ vigiar: b3.vigiar });
    const h = a3.alocar("v", "/p", () => {}, () => caidos.push("soltou"));
    h.soltar();
    await cedo();
    expect(caidos).not.toContain("soltou");
  });

  it("o mesmo dono com a mesma função duas vezes: cada alocação se solta sozinha", async () => {
    const b = bancada();
    const a = criarAlocador({ vigiar: b.vigiar });
    const r: string[][] = [];
    const f = (c: string[]) => r.push(c);
    const h1 = a.alocar("v", "/p", f);
    a.alocar("v", "/p", f);
    h1.soltar();
    expect(b.vigias[0].cancelada).toBe(false); // a segunda alocação continua valendo
    b.ultima("/p").disparar(["/p/x"]);
    await cedo();
    expect(r).toEqual([["/p/x"]]);
  });

  it("erro em um aoMudar não impede os outros nem o rearme", async () => {
    const b = bancada();
    const a = criarAlocador({ vigiar: b.vigiar });
    let ok = 0;
    a.alocar("v1", "/p", () => { throw new Error("boom"); });
    a.alocar("v2", "/p", () => ok++);
    b.vigias[0].disparar(["x"]);
    await cedo();
    expect(ok).toBe(1);
    expect(b.vigias).toHaveLength(2);
  });

  it("depois de soltar tudo, nada pendente", async () => {
    const b = bancada();
    const a = criarAlocador({ vigiar: b.vigiar });
    for (let i = 0; i < 5; i++) a.alocar(`v${i % 2}`, `/p${i}`, () => {});
    expect(a.pendentes()).toBe(5);
    a.soltarDe("v0");
    a.soltarDe("v1");
    await cedo();
    expect(a.pendentes()).toBe(0);
    expect(a.contagem()).toEqual({ pastas: 0, donos: 0 });
    expect(b.vigias.every((v) => v.cancelada)).toBe(true);
  });
});
