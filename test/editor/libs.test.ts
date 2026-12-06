// Os módulos puros do editor: prévias (com exec falso), estado em arquivo e a leitura dos links.
import { describe, expect, it } from "vitest";
import * as previa from "../../mod/agentshift-editor/lib/previa.js";
import { criarGuarda, desserializar, nomeDoArquivo, serializar } from "../../mod/agentshift-editor/lib/estado.js";
import { escolherEditor, lerAbrir, lerClique, lugar, novoId, onde, pedidoPara } from "../../mod/agentshift-editor/lib/links.js";
import { criarAlocador } from "../../mod/agentshift-editor/lib/vigias.js";

describe("prévia: classificação, CSV e contagens", () => {
  it("tipo pelo nome", () => {
    expect(["a.png", "a.SVG", "a.heic", "a.pdf", "a.csv", "a.tsv", "a.md", "a.ts"].map(previa.tipo))
      .toEqual(["imagem", "imagem", "imagem", "pdf", "csv", "csv", "markdown", null]);
    expect(previa.binario("pdf") && previa.binario("imagem") && !previa.binario("csv")).toBe(true);
  });
  it("CSV: separador, aspas com quebra de linha, BOM e linhas desiguais", () => {
    const r = previa.csv('﻿a;b\n"x\ny";2\n3\n', 0);
    expect(r.separator).toBe(";");
    expect(r.rowCount).toBe(3);
    expect(r.columns).toBe(2);
    expect(r.rows[1].cells.map((c: any) => c.display)).toEqual(["x\ny", "2"]);
    expect(previa.csv('a,"b', 0).unclosed).toBe(true);
  });
  it("CSV paginado: só a página pedida guarda células", () => {
    const t = Array.from({ length: 120 }, (_, i) => `${i},x`).join("\n");
    const r = previa.csv(t, 2);
    expect(r.rowCount).toBe(120);
    expect(r.rows).toHaveLength(20);
    expect(r.rows[0].cells[0].display).toBe("100");
  });
  it("contagens e tamanho", () => {
    expect(previa.textInfo("a\r\nb\r\n")).toEqual({ lines: 3, chars: 6, eol: "CRLF" });
    expect(previa.textInfo("a\nb\r\n").eol).toBe("Fins de linha misturados");
    expect(previa.fileSize(512)).toBe("512 B");
    expect(previa.fileSize(1536)).toBe("1,5 KiB");
    expect(previa.tamanhoDoPng("137 80 78 71 13 10 26 10 0 0 0 13 73 72 68 82 0 0 1 0 0 0 0 200")).toEqual({ width: 256, height: 200 });
    expect(previa.tamanhoDoPng("1 2 3")).toBeNull();
  });
});

describe("prévia: programas de fora só se existirem", () => {
  // exec falso: `instalados` existem; os outros rejeitam como o herdr quando o programa falta.
  function fabrica(instalados: string[], { bytes = 10 } = {}) {
    const chamadas: string[][] = [];
    const exec = async (cmd: string, args: string[]) => {
      chamadas.push([cmd, ...args]);
      if (["pdfinfo", "pdftoppm", "magick"].includes(cmd) && !instalados.includes(cmd)) throw new Error("ENOENT");
      if (cmd === "sh") return { code: instalados.includes(args.at(-1)!) ? 0 : 1, stdout: "", stderr: "" };
      if (cmd === "stat") return { code: 0, stdout: `${bytes}\n`, stderr: "" };
      if (cmd === "pdfinfo") return { code: 0, stdout: "Pages: 2\n", stderr: "" };
      if (cmd === "od") return { code: 0, stdout: "137 80 78 71 13 10 26 10 0 0 0 13 73 72 68 82 0 0 0 10 0 0 0 20", stderr: "" };
      return { code: 0, stdout: "", stderr: "" };
    };
    return { p: previa.criarPrevias({ exec, casa: () => "/casa" }), chamadas };
  }
  it("PDF sem Poppler: mensagem, nenhum pdfinfo rodado", async () => {
    const { p, chamadas } = fabrica([]);
    expect(await p.ler("/r/a.pdf", { tipo: "pdf" })).toEqual({ mensagem: previa.MENSAGENS.semPoppler });
    expect(chamadas.some((c) => c[0] === "pdfinfo")).toBe(false);
  });
  it("PDF com Poppler: uma página em PNG, com páginas e tamanho; página fora do limite é corrigida", async () => {
    const { p, chamadas } = fabrica(["pdfinfo", "pdftoppm"]);
    const r: any = await p.ler("/r/a.pdf", { tipo: "pdf", pagina: 9 });
    expect(r).toMatchObject({ pages: 2, page: 2, width: 10, height: 20 });
    expect(r.asset).toMatch(/^data\/agentshift-editor\/previa\/pdf-1-2\.png$/);
    expect(chamadas.find((c) => c[0] === "pdftoppm")).toEqual(["pdftoppm", "-f", "2", "-l", "2", "-scale-to", "1600", "-singlefile", "-png", "/r/a.pdf", "/casa/data/agentshift-editor/previa/pdf-1-2"]);
  });
  it("imagem nativa é copiada; TIFF sem magick é mensagem; com magick é convertida", async () => {
    const sem = fabrica([]);
    expect(((await sem.p.ler("/r/a.jpg", { tipo: "imagem" })) as any).asset).toMatch(/img-1\.jpg$/);
    expect(sem.chamadas.some((c) => c[0] === "cp")).toBe(true);
    expect(await sem.p.ler("/r/a.tiff", { tipo: "imagem" })).toEqual({ mensagem: previa.MENSAGENS.semMagick });
    const com = fabrica(["magick"]);
    expect(((await com.p.ler("/r/a.tiff", { tipo: "imagem" })) as any).width).toBe(10);
    expect(com.chamadas.find((c) => c[0] === "magick")?.[1]).toBe("/r/a.tiff[0]");
  });
  it("arquivo de outra máquina ou acima de 50 MiB: mensagem, sem processo de prévia", async () => {
    const { p, chamadas } = fabrica(["pdfinfo", "pdftoppm"], { bytes: 60 * 1024 * 1024 });
    expect(await p.ler("/r/a.pdf", { tipo: "pdf", maquina: "box" })).toEqual({ mensagem: previa.MENSAGENS.remota });
    expect(await p.ler("/r/a.pdf", { tipo: "pdf" })).toEqual({ mensagem: previa.MENSAGENS.grande });
    expect(chamadas.map((c) => c[0])).toEqual(["stat"]);
  });
});

describe("estado em arquivo", () => {
  it("nome do arquivo pelo id, sem barra nem ponto", () => {
    expect(nomeDoArquivo("ed-1")).toBe("ed-1.json");
    expect(nomeDoArquivo("../x/y")).toBe("___x_y.json");
    expect(nomeDoArquivo(undefined)).toBeNull();
    expect(nomeDoArquivo("")).toBeNull();
  });
  it("ida e volta; arquivo estragado ou de outra versão vira nada", () => {
    const t = serializar({ ativo: "x", abas: [{ caminho: "/a", maquina: null, previa: true, quebra: false, fixa: true, temporaria: false, rascunho: "r", base: null }] });
    expect(desserializar(t)).toEqual({ ativo: "x", abas: [{ caminho: "/a", maquina: null, previa: true, quebra: false, fixa: true, temporaria: false, rascunho: "r", base: null }] });
    expect(desserializar("{")).toBeNull();
    expect(desserializar('{"versao":9,"abas":[]}')).toBeNull();
    expect(desserializar(JSON.stringify({ versao: 1, abas: [{ caminho: "relativo" }, { caminho: "/ok" }] }))?.abas.map((a) => a.caminho)).toEqual(["/ok"]);
  });
  it("guarda: cria a pasta uma vez, grava com o esperado, não regrava o mesmo e junta pedidos em voo", async () => {
    const disco: Record<string, string> = {};
    const gravacoes: [string, string | null][] = [];
    let preparos = 0;
    const g = criarGuarda({
      caminho: "/e.json",
      ler: async (c: string) => disco[c] ?? null,
      escrever: async (c: string, t: string, esperado: string | null) => {
        if ((disco[c] ?? null) !== esperado) throw new Error("stale");
        gravacoes.push([t, esperado]);
        disco[c] = t;
      },
      preparar: async () => void preparos++,
    });
    expect(await g.carregar()).toBeNull();
    await g.guardar("a");
    await g.guardar("a");
    g.guardar("b");
    await g.guardar("c");
    expect(gravacoes).toEqual([["a", null], ["b", "a"], ["c", "b"]]);
    expect(preparos).toBe(1);
    disco["/e.json"] = "de outra cópia";
    await g.guardar("d");
    expect(disco["/e.json"]).toBe("d");
  });
});

describe("links do terminal", () => {
  it("lugar: linha e coluna de cada forma de sufixo", () => {
    expect(lugar("src/a.ts:12")).toEqual({ linha: 12, coluna: null, resto: "src/a.ts" });
    expect(lugar("src/a.ts:12:5.")).toEqual({ linha: 12, coluna: 5, resto: "src/a.ts" });
    expect(lugar("src/a.ts(12,5)")).toEqual({ linha: 12, coluna: 5, resto: "src/a.ts" });
    expect(lugar("src/a.ts#L5-L12")).toEqual({ linha: 5, coluna: null, resto: "src/a.ts" });
    expect(lugar("src/a.ts:5-12")).toEqual({ linha: 5, coluna: null, resto: "src/a.ts" });
    expect(lugar("src/a.ts")).toEqual({ linha: null, coluna: null, resto: "src/a.ts" });
  });
  it("onde: o caminho do herdr, ou o de outra máquina pela pasta do terminal", () => {
    expect(onde({ path: "/r/a" }, { machine: null }, "a")).toBe("/r/a");
    expect(onde({ path: null }, { machine: "box", cwd: "/srv/app/" }, "./src/a.ts")).toBe("/srv/app/src/a.ts");
    expect(onde({ path: null }, { machine: "box", cwd: "/x" }, "~/a")).toBeNull();
    expect(onde({ path: null }, { machine: null }, "a")).toBeNull();
  });
  it("lerClique: usa a linha do herdr quando há; binário e URL passam", () => {
    const source = { terminal: "t", machine: null, cwd: "/r", pane: "p", tab: "t1", space: "s1" };
    expect(lerClique({ link: { kind: "file", raw: "a.ts:3:2", path: "/r/a.ts", line: 3, column: 2 }, source }))
      .toEqual({ caminho: "/r/a.ts", linha: 3, coluna: 2, maquina: null });
    expect(lerClique({ link: { kind: "file", raw: "x.zip", path: "/r/x.zip" }, source })).toBeNull();
    expect(lerClique({ link: { kind: "url", raw: "https://a", url: "https://a" }, source } as any)).toBeNull();
  });
  it("escolherEditor: o do espaço do terminal, de preferência o da aba à mostra", () => {
    const espacos = [{ id: "s1", tabs: [{ id: "t1", active: false }, { id: "t2", active: false }, { id: "t3", active: true }] }, { id: "s2", tabs: [{ id: "t9", active: true }] }];
    const ed = (tab: string) => ({ pane: `p-${tab}`, tab, mod: "agentshift-editor" });
    expect(escolherEditor([ed("t2"), ed("t9")], espacos, "s1")).toBe("t2");
    expect(escolherEditor([ed("t2"), ed("t3")], espacos, "s1")).toBe("t3");
    expect(escolherEditor([ed("t9"), { pane: "x", tab: "t1", mod: "outro" }], espacos, "s1")).toBeNull();
    expect(escolherEditor([ed("t2")], espacos, "s-que-nao-existe")).toBeNull();
  });
  it("pedidoPara: fresco, não visto, para a aba em foco ou para o id", () => {
    const p = { tab: "t2", caminho: "/a", em: 1000 };
    expect(pedidoPara(p, { id: "x", abaEmFoco: "t2", visto: undefined, agora: 2000 })).toBe(true);
    expect(pedidoPara(p, { id: "x", abaEmFoco: "t1", visto: undefined, agora: 2000 })).toBe(false);
    expect(pedidoPara(p, { id: "x", abaEmFoco: "t2", visto: 1000, agora: 2000 })).toBe(false);
    expect(pedidoPara(p, { id: "x", abaEmFoco: "t2", visto: undefined, agora: 20_000 })).toBe(false);
    expect(pedidoPara({ id: "ed-9", caminho: "/a", em: 1 }, { id: "ed-9", abaEmFoco: null, visto: undefined, agora: 2 })).toBe(true);
    expect(pedidoPara(null, { id: "x", abaEmFoco: "t2", visto: undefined })).toBe(false);
  });
  it("lerAbrir e novoId", () => {
    expect(lerAbrir("/r/a.ts:42")).toEqual({ caminho: "/r/a.ts", linha: 42 });
    expect(lerAbrir("/r/a.ts")).toEqual({ caminho: "/r/a.ts", linha: null });
    expect(lerAbrir("relativo.ts")).toBeNull();
    expect(novoId(36 ** 3, () => 0)).toBe("ed-1000-000000");
  });
});

describe("alocador do editor", () => {
  it("teto 4 por padrão: a quinta pasta cai para manual", () => {
    const a = criarAlocador({ vigiar: () => Object.assign(new Promise(() => {}), { cancel() {} }) });
    const modos = ["/1", "/2", "/3", "/4", "/5"].map((p) => a.alocar("v", p, () => {}).modo);
    expect(modos).toEqual(["vigia", "vigia", "vigia", "vigia", "manual"]);
  });
});
