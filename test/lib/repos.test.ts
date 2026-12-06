import { describe, expect, it } from "vitest";
import {
  chaveDaPasta, criarLeitorDeRepos, esquecerPasta, faltaLer, lerRepos, lerRevParse, reassociar, recusarSugestao, registrar, repoDaPasta,
} from "../../mod/jsmd-herdr/lib/repos.js";

const seq = () => { let n = 0; return () => `id${String(++n).padStart(6, "0")}`; };
const vivo = () => true;
const morto = () => false;
const L = (comum: string, topo: string, raiz = "aaa") => ({ comum, topo, raiz });

describe("lerRevParse", () => {
  it("saída boa", () => {
    expect(lerRevParse("/r/.git\n/r\n")).toEqual({ comum: "/r/.git", topo: "/r" });
    expect(lerRevParse("/r/.git\r\n/r\r\n")).toEqual({ comum: "/r/.git", topo: "/r" });
  });
  it("vazia, uma linha, lixo e mais de duas", () => {
    expect(lerRevParse("")).toBeNull();
    expect(lerRevParse("\n\n")).toBeNull();
    expect(lerRevParse("/r/.git\n")).toBeNull();
    expect(lerRevParse("a\nb\nc\n")).toBeNull();
    expect(lerRevParse(undefined as any)).toBeNull();
    expect(lerRevParse(42 as any)).toBeNull();
  });
});

describe("cache", () => {
  it("pasta conhecida não pede leitura, desconhecida pede", () => {
    const g = seq();
    let c = lerRepos(null);
    expect(faltaLer(c, null, "/r")).toBe(true);
    expect(repoDaPasta(c, null, "/r")).toBeNull();
    c = registrar(c, null, "/r", L("/r/.git", "/r"), vivo, g);
    expect(faltaLer(c, null, "/r")).toBe(false);
    expect(faltaLer(c, null, "/r/")).toBe(false); // barra final não conta
    expect(faltaLer(c, "m1", "/r")).toBe(true); // outra máquina
    expect(repoDaPasta(c, null, "/r")).toEqual({ id: "r-id000001", topo: "/r" });
    expect(c.repos["r-id000001"]).toEqual({ nome: "r", comum: "/r/.git", maquina: null, raiz: "aaa" });
  });

  it("pasta sem repositório fica conhecida e sem repo", () => {
    const c = registrar(lerRepos(null), null, "/x", null, vivo, seq());
    expect(c.pastas[chaveDaPasta(null, "/x")]).toEqual({ nao: true });
    expect(faltaLer(c, null, "/x")).toBe(false);
    expect(repoDaPasta(c, null, "/x")).toBeNull();
  });

  it("duas worktrees do mesmo repositório: mesmo id, cada uma o seu topo", () => {
    let c = registrar(lerRepos(null), null, "/r", L("/r/.git", "/r"), vivo, seq());
    c = registrar(c, null, "/wt", L("/r/.git", "/wt"), vivo, seq());
    expect(Object.keys(c.repos)).toHaveLength(1);
    const a = repoDaPasta(c, null, "/r")!;
    const b = repoDaPasta(c, null, "/wt")!;
    expect(a.id).toBe(b.id);
    expect([a.topo, b.topo]).toEqual(["/r", "/wt"]);
  });

  it("mesmo comum em outra máquina é outro repositório", () => {
    let c = registrar(lerRepos(null), null, "/r", L("/r/.git", "/r"), vivo, seq());
    c = registrar(c, "m1", "/r", L("/r/.git", "/r"), vivo, seq());
    expect(Object.keys(c.repos)).toHaveLength(2);
  });

  it("repositório movido: sugere e não casa até reassociar", () => {
    const g = seq();
    let c = registrar(lerRepos(null), null, "/velho", L("/velho/.git", "/velho"), vivo, g);
    const id = repoDaPasta(c, null, "/velho")!.id;
    c = registrar(c, null, "/novo", L("/novo/.git", "/novo"), (comum: string) => comum !== "/velho/.git", g);
    expect(c.sugestoes).toEqual({ "/novo/.git": id });
    expect(Object.keys(c.repos)).toEqual([id]);
    expect(repoDaPasta(c, null, "/novo")).toBeNull();
    // ler de novo não cria nada nem repete a sugestão
    const c2 = registrar(c, null, "/novo/sub", L("/novo/.git", "/novo/sub"), (comum: string) => comum !== "/velho/.git", g);
    expect(Object.keys(c2.repos)).toEqual([id]);
    expect(c2.sugestoes).toEqual({ "/novo/.git": id });
  });

  it("reassociar faz a regra antiga voltar a casar", () => {
    const g = seq();
    let c = registrar(lerRepos(null), null, "/velho", L("/velho/.git", "/velho"), vivo, g);
    const id = repoDaPasta(c, null, "/velho")!.id;
    c = registrar(c, null, "/novo", L("/novo/.git", "/novo"), morto, g);
    const antes = JSON.stringify(c);
    c = reassociar(c, "/novo/.git");
    expect(repoDaPasta(c, null, "/novo")).toEqual({ id, topo: "/novo" });
    expect(c.sugestoes).toEqual({});
    expect(c.repos[id]).toMatchObject({ comum: "/novo/.git", nome: "novo" });
    expect(JSON.stringify(reassociar(c, "/nada/.git"))).toBe(JSON.stringify(c));
    expect(antes).toContain("sugestoes"); // não mutou o recebido: antes ainda tinha a sugestão
  });

  it("recusarSugestao cria id novo", () => {
    const g = seq();
    let c = registrar(lerRepos(null), null, "/velho", L("/velho/.git", "/velho"), vivo, g);
    const velho = repoDaPasta(c, null, "/velho")!.id;
    c = registrar(c, null, "/novo", L("/novo/.git", "/novo"), morto, g);
    c = recusarSugestao(c, "/novo/.git", g);
    const novo = repoDaPasta(c, null, "/novo")!;
    expect(novo.id).not.toBe(velho);
    expect(c.sugestoes).toEqual({});
    expect(c.repos[velho].comum).toBe("/velho/.git");
    expect(c.repos[novo.id]).toEqual({ nome: "novo", comum: "/novo/.git", maquina: null, raiz: "aaa" });
  });

  it("clone (mesma raiz, comum antigo existe) ganha id novo sem sugestão", () => {
    const g = seq();
    let c = registrar(lerRepos(null), null, "/a", L("/a/.git", "/a"), vivo, g);
    c = registrar(c, null, "/b", L("/b/.git", "/b"), vivo, g);
    expect(Object.keys(c.repos)).toHaveLength(2);
    expect(c.sugestoes).toEqual({});
    expect(repoDaPasta(c, null, "/a")!.id).not.toBe(repoDaPasta(c, null, "/b")!.id);
  });

  it("repositório sem commit (raiz vazia) não vira sugestão", () => {
    const g = seq();
    let c = registrar(lerRepos(null), null, "/a", L("/a/.git", "/a", ""), vivo, g);
    c = registrar(c, null, "/b", L("/b/.git", "/b", ""), morto, g);
    expect(Object.keys(c.repos)).toHaveLength(2);
    expect(c.sugestoes).toEqual({});
  });

  it("não muta o cache recebido e normaliza lixo", () => {
    const c0 = lerRepos(null);
    const copia = JSON.stringify(c0);
    registrar(c0, null, "/r", L("/r/.git", "/r"), vivo, seq());
    expect(JSON.stringify(c0)).toBe(copia);
    expect(lerRepos("x")).toEqual(c0);
    expect(lerRepos({ repos: { a: 1 }, pastas: { k: { comum: "" } }, sugestoes: { c: "naoexiste" } })).toEqual(c0);
  });
});

// leitor: `executar` e `existe` controlados pelo teste
function bancada(opcoes: { existe?: (m: any, c: string) => Promise<boolean> } = {}) {
  let cache: any = lerRepos(null);
  const pendentes: { maquina: any; caminho: string; res(v: any): void; rej(e: any): void }[] = [];
  const executar = (maquina: any, caminho: string) => new Promise<any>((res, rej) => pendentes.push({ maquina, caminho, res, rej }));
  const gravacoes: any[] = [];
  const leitor = criarLeitorDeRepos({
    executar,
    existe: opcoes.existe ?? (async () => true),
    lerCache: () => cache,
    gravarCache: (c: any) => { cache = c; gravacoes.push(c); },
    gerarId: seq(),
  });
  return { leitor, pendentes, gravacoes, get cache() { return cache; }, set cache(v) { cache = v; } };
}
const cedo = () => new Promise((r) => setImmediate(r));

describe("criarLeitorDeRepos", () => {
  it("pedir repetido não repete executar e roda um por vez", async () => {
    const b = bancada();
    b.leitor.pedir(null, "/a");
    b.leitor.pedir(null, "/a");
    b.leitor.pedir(null, "/b");
    b.leitor.pedir(null, "/b");
    await cedo();
    expect(b.pendentes).toHaveLength(1);
    expect(b.leitor.ocupado()).toBe(true);
    b.leitor.pedir(null, "/a"); // em voo
    b.pendentes[0].res(L("/a/.git", "/a"));
    await cedo();
    expect(b.pendentes).toHaveLength(2);
    expect(b.pendentes[1].caminho).toBe("/b");
    b.pendentes[1].res(L("/b/.git", "/b", "bbb"));
    await b.leitor.ocioso();
    expect(b.leitor.ocupado()).toBe(false);
    expect(b.gravacoes).toHaveLength(2);
    b.leitor.pedir(null, "/a"); // já conhecida
    expect(b.pendentes).toHaveLength(2);
    expect(b.leitor.ocupado()).toBe(false);
  });

  it("resposta depois de descartar é ignorada e a fila vai embora", async () => {
    const b = bancada();
    b.leitor.pedir(null, "/a");
    b.leitor.pedir(null, "/b");
    await cedo();
    b.leitor.descartar();
    b.pendentes[0].res(L("/a/.git", "/a"));
    await b.leitor.ocioso();
    expect(b.gravacoes).toHaveLength(0);
    expect(b.pendentes).toHaveLength(1); // /b nunca foi executado
    expect(faltaLer(b.cache, null, "/a")).toBe(true);
    // depois de descartar, pede de novo e funciona
    b.leitor.pedir(null, "/a");
    await cedo();
    b.pendentes[1].res(L("/a/.git", "/a"));
    await b.leitor.ocioso();
    expect(b.gravacoes).toHaveLength(1);
  });

  it("executar que lança vira { nao: true } e executar que devolve null também", async () => {
    const b = bancada();
    b.leitor.pedir(null, "/a");
    b.leitor.pedir("m1", "/b");
    await cedo();
    b.pendentes[0].rej(new Error("sem git"));
    await cedo();
    b.pendentes[1].res(null);
    await b.leitor.ocioso();
    expect(b.cache.pastas[chaveDaPasta(null, "/a")]).toEqual({ nao: true });
    expect(b.cache.pastas[chaveDaPasta("m1", "/b")]).toEqual({ nao: true });
  });

  it("grava sobre o cache de agora, não o de quando pediu", async () => {
    const b = bancada();
    b.leitor.pedir(null, "/a");
    await cedo();
    // outra escrita enquanto o git roda
    b.cache = registrar(b.cache, null, "/outra", L("/outra/.git", "/outra", "ooo"), vivo, seq());
    b.pendentes[0].res(L("/a/.git", "/a", "aaa"));
    await b.leitor.ocioso();
    expect(Object.keys(b.cache.pastas).sort()).toEqual([chaveDaPasta(null, "/a"), chaveDaPasta(null, "/outra")].sort());
    expect(Object.keys(b.cache.repos)).toHaveLength(2);
  });

  it("detecta repositório movido consultando o disco", async () => {
    const consultados: string[] = [];
    const b = bancada({ existe: async (_m, comum) => { consultados.push(comum); return false; } });
    b.cache = registrar(b.cache, null, "/velho", L("/velho/.git", "/velho"), vivo, seq());
    const id = Object.keys(b.cache.repos)[0];
    b.leitor.pedir(null, "/novo");
    await cedo();
    b.pendentes[0].res(L("/novo/.git", "/novo"));
    await b.leitor.ocioso();
    expect(consultados).toEqual(["/velho/.git"]);
    expect(b.cache.sugestoes).toEqual({ "/novo/.git": id });
  });

  it("existe que falha não gera sugestão", async () => {
    const b = bancada({ existe: async () => { throw new Error("máquina fora"); } });
    b.cache = registrar(b.cache, null, "/velho", L("/velho/.git", "/velho"), vivo, seq());
    b.leitor.pedir(null, "/novo");
    await cedo();
    b.pendentes[0].res(L("/novo/.git", "/novo"));
    await b.leitor.ocioso();
    expect(b.cache.sugestoes).toEqual({});
    expect(Object.keys(b.cache.repos)).toHaveLength(2);
  });
});

describe("esquecerPasta (Reler repositório)", () => {
  it("tira só a leitura da pasta; os repositórios e as outras pastas ficam; sem leitura, devolve igual", () => {
    let c = registrar(null, null, "/a", null, vivo, seq());
    c = registrar(c, null, "/r", L("/r/.git", "/r"), vivo, seq());
    const sem = esquecerPasta(c, null, "/a");
    expect(faltaLer(sem, null, "/a")).toBe(true);
    expect(faltaLer(sem, null, "/r")).toBe(false);
    expect(sem.repos).toEqual(c.repos);
    expect(esquecerPasta(sem, null, "/a")).toEqual(sem);
    expect(faltaLer(esquecerPasta(c, "nuvem", "/a"), null, "/a")).toBe(false); // outra máquina, outra pasta
  });
});
