import { describe, expect, it } from "vitest";
import {
  LIMITES, alturaDoMenu, caminhoCurto, caminhoDoIcone, criarFs, ehIgnorado, iconeDoArquivo, itensDoMenu, juntarPedidos, lerListagem,
  lerStatus, linguagemDe, linhasDaArvore, ordenarEntradas, pastaDe, pastasAfetadas, pedidoVale, pedidoVazio, validarNomeItem,
} from "../../mod/jsmd-herdr/lib/arquivos.js";

describe("nomes", () => {
  it("valida nome de item", () => {
    for (const ruim of ["", " ", ".", "..", "a/b", "a\\b", "a\0b", null]) expect(validarNomeItem(ruim)).toBeNull();
    expect(validarNomeItem("  notas.md ")).toBe("notas.md");
  });
  it("pasta de e caminho curto", () => {
    expect(pastaDe("/a/b/c.txt")).toBe("/a/b");
    expect(pastaDe("/c")).toBe("/");
    expect(caminhoCurto("/casa/x/y", "/casa")).toBe("~/x/y");
    expect(caminhoCurto("/casa", "/casa/")).toBe("~");
    expect(caminhoCurto("/outra/x", "/casa")).toBe("/outra/x");
  });
});

describe("ícone por nome", () => {
  it("linguagens, nomes especiais, travas e o genérico", () => {
    expect(iconeDoArquivo("main.py")).toBe("python");
    expect(iconeDoArquivo("App.TSX")).toBe("typescript");
    expect(iconeDoArquivo("Cargo.toml")).toBe("rust");
    expect(iconeDoArquivo("Makefile")).toBe("make");
    expect(iconeDoArquivo(".env.local")).toBe("env");
    expect(iconeDoArquivo("package-lock.json")).toBe("lock");
    expect(iconeDoArquivo("tsconfig.app.json")).toBe("typescript");
    expect(iconeDoArquivo("notas.txt")).toBeNull();
    expect(iconeDoArquivo("semextensao")).toBeNull();
    expect(caminhoDoIcone("python")).toBe("mods/jsmd-herdr/icones/arquivos/python.svg");
  });
  it("linguagem da prévia", () => {
    expect(linguagemDe("/a/x.ts")).toBe("js");
    expect(linguagemDe("Makefile")).toBe("bash");
    expect(linguagemDe("a.zzz")).toBe("zzz");
    expect(linguagemDe("semext")).toBe("txt");
  });
});

describe("leitura", () => {
  it("parseia o find, sem .git", () => {
    const saida = ["d", "d", "src", "f", "f", "a b.md", "l", "d", "atalho", "d", "d", ".git", ""].join("\0");
    expect(lerListagem(saida)).toEqual([
      { name: "src", dir: true, link: false }, { name: "a b.md", dir: false, link: false }, { name: "atalho", dir: true, link: true },
    ]);
  });
  it("ordena pastas primeiro e corta no limite", () => {
    const es = [{ name: "b", dir: false }, { name: "a", dir: false }, { name: "z", dir: true }];
    expect(ordenarEntradas(es).lista.map((e: any) => e.name)).toEqual(["z", "a", "b"]);
    const r = ordenarEntradas(es, LIMITES.total - 2);
    expect(r.lista).toHaveLength(2);
    expect(r.cortou).toBe(true);
    expect(ordenarEntradas(es).cortou).toBe(false);
  });
  it("marcas do git e ignorados", () => {
    const s = lerStatus([" M a.ts", "?? novo/", "A  b.ts", " D c.ts", "UU d.ts", "!! build/", "!! x.log", ""].join("\0"), "/r");
    expect(s.marcas).toEqual({ "/r/a.ts": "M", "/r/novo": "A", "/r/b.ts": "A", "/r/c.ts": "D", "/r/d.ts": "U" });
    expect([...s.ignorados].sort()).toEqual(["/r/build", "/r/x.log"]);
    expect(ehIgnorado(s.ignorados, "/r", "build/fundo/y.o")).toBe(true);
    expect(ehIgnorado(s.ignorados, "/r", "src/a.ts")).toBe(false);
    expect(Object.keys(lerStatus([" M a", " M b", " M c"].join("\0"), "/r", 2).marcas)).toHaveLength(2);
  });
});

describe("pastasAfetadas", () => {
  const abertas = new Set(["src", "src/lib"]);
  it("lote com a raiz vale por tudo", () => {
    expect(pastasAfetadas("/r", ["/r/src/a.ts", "/r"], abertas).tudo).toBe(true);
    expect(pastasAfetadas("/r/", ["/r/"], abertas).tudo).toBe(true);
  });
  it("lote enorme vale por tudo", () => {
    const lote = Array.from({ length: LIMITES.lote + 1 }, (_, i) => `/r/f${i}`);
    expect(pastasAfetadas("/r", lote, abertas).tudo).toBe(true);
  });
  it("só relê a pasta visível onde mudou", () => {
    const a = pastasAfetadas("/r", ["/r/src/a.ts", "/r/src/lib/b.ts", "/r/top.md", "/r/fechada/x"], abertas);
    expect(a.tudo).toBe(false);
    expect([...a.pastas].sort()).toEqual(["", "src", "src/lib"]);
    expect(a.git).toBe(true);
  });
  it(".git só pede o git; fora da raiz é ignorado", () => {
    const a = pastasAfetadas("/r", ["/r/.git/index", "/outra/x"], abertas);
    expect(a.pastas.size).toBe(0);
    expect(a.git).toBe(true);
    expect(pastasAfetadas("/r", ["/outra/x"], abertas).git).toBe(false);
  });
  it("pedidos se juntam", () => {
    const j = juntarPedidos({ tudo: false, pastas: new Set(["a"]), git: false }, { tudo: false, pastas: new Set(["b"]), git: true });
    expect(j).toEqual({ tudo: false, pastas: new Set(["a", "b"]), git: true });
    expect(pedidoVale(pedidoVazio())).toBe(false);
    expect(pedidoVale(j)).toBe(true);
  });
});

describe("linhasDaArvore", () => {
  it("desce nas abertas, leva marca e ignorada, e para no total", () => {
    const entradas = new Map<string, any[]>([
      ["", [{ name: "src", dir: true }, { name: "a.md", dir: false }]],
      ["src", [{ name: "x.ts", dir: false }]],
    ]);
    const l = linhasDaArvore({ entradas, abertas: new Set(["src"]), marcas: { "/r/src/x.ts": "M" }, ignorados: new Set(["/r/a.md"]), raiz: "/r" });
    expect(l.map((x: any) => [x.caminho, x.fundo, x.marca, x.ignorada, x.aberta])).toEqual([
      ["src", 0, null, false, true], ["src/x.ts", 1, "M", false, false], ["a.md", 0, null, true, false],
    ]);
    expect(linhasDaArvore({ entradas, abertas: new Set(["src"]), marcas: {}, ignorados: new Set(), raiz: "/r" }, { ...LIMITES, total: 2 })).toHaveLength(2);
  });
});

describe("itensDoMenu", () => {
  const ids = (a: any) => itensDoMenu(a).filter((i: any) => !i.sep).map((i: any) => i.id);
  it("pasta, arquivo, raiz e outra máquina; arquivo abre no editor primeiro", () => {
    expect(ids({ dir: true, rel: "src", on: null })).toEqual(["terminal", "abrir-gerenciador", "copiar-abs", "copiar-rel", "novo-arquivo", "nova-pasta", "renomear", "excluir"]);
    expect(ids({ dir: true, rel: "", raiz: true })).not.toContain("excluir");
    expect(ids({ dir: false, rel: "a", on: null })).toEqual(["editor", "externo", "abrir-com", "previa", "abrir-padrao", "mostrar-pasta", "copiar-abs", "copiar-rel", "novo-arquivo", "renomear", "excluir"]);
    const remoto = ids({ dir: true, rel: "src", on: "srv" });
    expect(remoto).not.toContain("abrir-gerenciador");
    expect(remoto).not.toContain("novo-arquivo");
    for (const i of itensDoMenu({ dir: false, rel: "a", on: null }).filter((x: any) => !x.sep)) expect(i.dica?.length).toBeGreaterThan(3);
    expect(alturaDoMenu(itensDoMenu({ dir: false, rel: "a" }))).toBeGreaterThan(100);
  });
});

describe("criarFs", () => {
  function bancada(responder: (c: string, a: string[], o?: any) => any = () => ({ code: 0, stdout: "", stderr: "" })) {
    const chamadas: any[] = [];
    const exec = async (comando: string, args: string[], opcoes: any) => (chamadas.push({ comando, args, opcoes }), responder(comando, args, opcoes));
    const gravados: any[] = [];
    const escrever = async (c: string, t: string, e: any) => void gravados.push([c, t, e]);
    return { chamadas, gravados, fs: criarFs({ exec, escrever, casa: () => "/casa" }) };
  }
  it("cria arquivo só se novo (esperado null) e pasta", async () => {
    const b = bancada();
    expect(await b.fs.criarArquivo("/p/", "a.md")).toBe("/p/a.md");
    expect(b.gravados).toEqual([["/p/a.md", "", null]]);
    await expect(b.fs.criarArquivo("/p", "a/b")).rejects.toThrow("inválido");
    expect(await b.fs.criarPasta("/p", "d", "srv")).toBe("/p/d");
    expect(b.chamadas[0]).toMatchObject({ comando: "mkdir", args: ["--", "/p/d"], opcoes: { on: "srv" } });
  });
  it("renomear recusa nome que existe", async () => {
    const b = bancada((c) => (c === "test" ? { code: 0, stdout: "", stderr: "" } : { code: 0, stdout: "", stderr: "" }));
    await expect(b.fs.renomearItem("/p/a", "b")).rejects.toThrow('Já existe "b"');
    const c = bancada((cmd) => ({ code: cmd === "test" ? 1 : 0, stdout: "", stderr: "" }));
    expect(await c.fs.renomearItem("/p/a", "b")).toBe("/p/b");
    expect(c.chamadas.at(-1).args).toEqual(["-n", "--", "/p/a", "/p/b"]);
    expect(await c.fs.renomearItem("/p/a", "a")).toBe("/p/a");
  });
  it("excluir: lixeira, senão rm; nunca a casa nem a raiz", async () => {
    const b = bancada();
    expect(await b.fs.excluirItem("/p/a", null)).toEqual({ lixeira: true });
    const c = bancada((cmd) => ({ code: cmd === "gio" ? 1 : 0, stdout: "", stderr: "" }));
    expect(await c.fs.excluirItem("/p/a", null)).toEqual({ lixeira: false });
    expect(c.chamadas.at(-1)).toMatchObject({ comando: "rm", args: ["-rf", "--", "/p/a"] });
    const d = bancada();
    expect(await d.fs.excluirItem("/p/a", "srv")).toEqual({ lixeira: false }); // outra máquina: sem gio
    expect(d.chamadas.map((x: any) => x.comando)).toEqual(["rm"]);
    await expect(b.fs.excluirItem("/casa/")).rejects.toThrow("recusada");
    await expect(b.fs.excluirItem("/")).rejects.toThrow("recusada");
  });
  it("statusGit: sem git vira vazio; tamanho lê o find", async () => {
    const b = bancada((c, a) => (a[0] === "rev-parse" ? { code: 128, stdout: "", stderr: "x" } : { code: 0, stdout: "123", stderr: "" }));
    expect((await b.fs.statusGit("/p", null)).marcas).toEqual({});
    expect(await b.fs.tamanho("/p/a", null)).toBe(123);
    const c = bancada(() => ({ code: 1, stdout: "", stderr: "" }));
    expect(await c.fs.tamanho("/p/a", null)).toBeNull();
    await expect(c.fs.listarPasta("/p", null)).rejects.toThrow("Não foi possível listar");
  });
});
