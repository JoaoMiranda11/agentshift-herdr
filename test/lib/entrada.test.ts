import { describe, expect, it } from "vitest";
import { FORA, acrescentar, apagar, arquivoDaPasta, editar, ler, marcarPromovido, mudar, normalizar, ordenados, pastaDoArquivo, serializar, tituloDoTexto } from "../../mod/jsmd-herdr/lib/entrada.js";

const vazio = () => normalizar(null);

describe("entrada: formato", () => {
  it("o arquivo é por pasta, com fora.json para fora de pasta", () => {
    expect(arquivoDaPasta("/c", "p-web")).toBe("/c/data/jsmd-herdr-mod/entrada/p-web.json");
    expect(arquivoDaPasta("/c", null)).toBe(`/c/data/jsmd-herdr-mod/entrada/${FORA}.json`);
    expect(() => arquivoDaPasta("/c", "../x")).toThrow(/inválido/);
    expect(pastaDoArquivo("/c/data/jsmd-herdr-mod/entrada/p-web.json")).toBe("p-web");
    expect(pastaDoArquivo("entrada/fora.json")).toBeNull();
    expect(pastaDoArquivo("entrada/x.txt")).toBeUndefined();
  });

  it("ida e volta: acrescentar, serializar e normalizar devolvem o mesmo", () => {
    let e = acrescentar(vazio(), "  comprar leite  ", { agora: 10, id: "a" });
    e = marcarPromovido(acrescentar(e, "outro", { agora: 20, id: "b" }), "b", { epico: "ep", ticket: "T1", em: 30 });
    const volta = normalizar(serializar(e));
    expect(volta).toEqual(e);
    expect(volta.itens[0]).toEqual({ id: "a", texto: "comprar leite", criado: 10, origem: "local" });
    expect((volta.itens[1] as any).promovido).toEqual({ epico: "ep", ticket: "T1", em: 30 });
  });

  it("é tolerante: lixo, itens sem texto e ids repetidos são ignorados", () => {
    expect(normalizar("{não é json")).toEqual({ v: 1, itens: [] });
    const e = normalizar({ itens: [null, { id: "a", texto: "x", criado: 1 }, { id: "a", texto: "y" }, { id: "b", texto: " " }, { texto: "sem id" }] });
    expect(e.itens.map((i: any) => i.id)).toEqual(["a"]);
  });

  it("editar, apagar, ordenar e título", () => {
    let e = acrescentar(acrescentar(vazio(), "um", { agora: 1, id: "a" }), "dois", { agora: 2, id: "b" });
    expect(ordenados(e).map((i: any) => i.id)).toEqual(["b", "a"]);
    e = editar(e, "a", "um editado");
    expect(e.itens[0].texto).toBe("um editado");
    expect(() => editar(e, "a", "  ")).toThrow(/vazio/);
    expect(apagar(e, "a").itens.map((i: any) => i.id)).toEqual(["b"]);
    expect(() => apagar(e, "zz")).toThrow(/não existe/);
    expect(() => acrescentar(e, "")).toThrow(/vazio/);
    const p = marcarPromovido(e, "a", { epico: "x", ticket: "T", em: 3 });
    expect(() => editar(p, "a", "novo")).toThrow(/já virou ticket/);
    expect(tituloDoTexto("\n\n  primeira linha \nsegunda")).toBe("primeira linha");
    expect(tituloDoTexto("x".repeat(200))).toHaveLength(80);
  });
});

describe("entrada: gravação com texto esperado", () => {
  function io(inicial: string | null, { recusarPrimeira = false } = {}) {
    const d = { arquivo: inicial, gravacoes: [] as any[], recusas: 0 };
    return Object.assign(d, {
      ler: async () => d.arquivo,
      gravar: async (_c: string, texto: string, esperado: string | null) => {
        d.gravacoes.push({ texto, esperado });
        if ((recusarPrimeira && d.recusas++ === 0) || (d.arquivo ?? null) !== esperado) throw new Error("stale snapshot");
        d.arquivo = texto;
      },
    });
  }

  it("grava com o texto lido como esperado (null quando o arquivo não existe)", async () => {
    const i = io(null);
    await mudar(i, "/c/e.json", (e: any) => acrescentar(e, "a", { id: "a", agora: 1 }));
    expect(i.gravacoes[0].esperado).toBeNull();
    const antes = i.arquivo;
    await mudar(i, "/c/e.json", (e: any) => acrescentar(e, "b", { id: "b", agora: 2 }));
    expect(i.gravacoes[1].esperado).toBe(antes);
    expect((await ler(i, "/c/e.json")).estado.itens).toHaveLength(2);
  });

  it("arquivo mudado por fora: recusa, relê e tenta de novo uma vez, sem perder o que mudou fora", async () => {
    const i = io(serializar(acrescentar(vazio(), "antigo", { id: "a", agora: 1 })));
    const lerOriginal = i.ler;
    let leituras = 0;
    i.ler = async () => {
      const r = await lerOriginal();
      // outra cópia grava entre a primeira leitura e a gravação
      if (leituras++ === 0) i.arquivo = serializar(acrescentar(normalizar(i.arquivo), "de outra cópia", { id: "o", agora: 2 }));
      return r;
    };
    const r = await mudar(i, "/c/e.json", (e: any) => acrescentar(e, "meu", { id: "m", agora: 3 }));
    expect(i.gravacoes).toHaveLength(2);
    expect(r.estado.itens.map((x: any) => x.id)).toEqual(["a", "o", "m"]);
  });

  it("recusado de novo na segunda vez: o erro sobe", async () => {
    const i = io(null);
    i.gravar = async () => {
      throw new Error("stale snapshot");
    };
    await expect(mudar(i, "/c/e.json", (e: any) => acrescentar(e, "a"))).rejects.toThrow(/stale/);
  });
});
