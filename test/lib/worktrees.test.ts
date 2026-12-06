import { describe, expect, it } from "vitest";
import {
  agentesNaWorktree, contarMudancasPorcelain, espacoDaWorktree, itensDoMenu, lerWorktrees, limparPrunable, localizacaoAtual,
  parseWorktreesPorcelain, pastaCurta, pastasDosEspacos, repoDe,
} from "../../mod/jsmd-herdr/lib/worktrees.js";

const z = (entradas: string[][]) => entradas.map((f) => f.join("\0")).join("\0\0") + "\0\0";
const ok = (stdout = "") => ({ code: 0, stdout, stderr: "" });

describe("parseWorktreesPorcelain e contarMudancasPorcelain", () => {
  it("interpreta -z com main, detached, locked, prunable e ignora bare", () => {
    const lista = parseWorktreesPorcelain(z([
      ["worktree /casa/w/app", "HEAD 1111111", "branch refs/heads/main"],
      ["worktree /casa/w/app/.worktrees/feat", "HEAD 2222222", "branch refs/heads/feat/ui", "locked em uso"],
      ["worktree /casa/w/app/.worktrees/det", "HEAD 3333333", "detached"],
      ["worktree /casa/w/app/.worktrees/sumiu", "HEAD 4444444", "branch refs/heads/velha", "prunable gitdir apagado"],
    ]));
    expect(lista).toHaveLength(4);
    expect(lista[0]).toMatchObject({ branch: "main", main: true });
    expect(lista[1]).toMatchObject({ branch: "feat/ui", main: false, locked: true, lockReason: "em uso" });
    expect(lista[2]).toMatchObject({ branch: null, detached: true, head: "3333333" });
    expect(lista[3]).toMatchObject({ branch: "velha", prunable: true });
    const bare = parseWorktreesPorcelain(z([["worktree /x.bare", "bare"], ["worktree /x-main", "HEAD 1", "branch refs/heads/main"]]));
    expect(bare).toHaveLength(1);
    expect(bare[0]).toMatchObject({ path: "/x-main", main: false });
  });

  it("conta mudanças com -z sem duplicar renomeação", () => {
    expect(contarMudancasPorcelain(" M a.ts\0?? novo.ts\0R  novo-nome.ts\0antigo-nome.ts\0")).toBe(3);
    expect(contarMudancasPorcelain("")).toBe(0);
  });
});

describe("ligação com espaços e agentes", () => {
  const todas = [{ path: "/casa/w/loja" }, { path: "/casa/w/loja/.worktrees/ana" }];
  const espacos = [
    { id: "s1", name: "loja", folder: "/casa/w/loja", machine: null, tabs: [{ id: "t1" }] },
    { id: "s2", name: "ana", folder: "/casa/w/loja/.worktrees/ana", machine: null, tabs: [{ id: "t2" }] },
    { id: "s3", name: "remoto", folder: "/casa/w/loja", machine: "m2", tabs: [] },
    { id: "s4", name: "sem-painel", folder: "/casa/w/loja", machine: null, tabs: [] },
  ];

  it("o espaço é o da worktree mais profunda e da mesma máquina", () => {
    expect(espacoDaWorktree("/casa/w/loja", todas, null, espacos, [])?.id).toBe("s1");
    expect(espacoDaWorktree("/casa/w/loja/.worktrees/ana", todas, null, espacos, [])?.id).toBe("s2");
    expect(espacoDaWorktree("/casa/w/loja", todas, "m2", espacos, [])?.id).toBe("s3");
  });

  it("os agentes vêm do cwd do painel, senão da pasta do espaço, só da mesma máquina", () => {
    const paineis = [{ pane: "p1", tab: "t1", cwd: "/casa/w/loja/.worktrees/ana" }];
    const agentes = [{ address: "a1", pane: "p1", space: "s1" }, { address: "a2", pane: "p9", space: "s4" }, { address: "a3", pane: "p3", space: "s3" }];
    expect(agentesNaWorktree("/casa/w/loja/.worktrees/ana", todas, null, agentes, paineis, espacos).map((a: any) => a.address)).toEqual(["a1"]);
    expect(agentesNaWorktree("/casa/w/loja", todas, null, agentes, paineis, espacos).map((a: any) => a.address)).toEqual(["a2"]);
  });

  it("pastasDosEspacos põe o foco primeiro e não repete", () => {
    const l = pastasDosEspacos(espacos.map((s, i) => ({ ...s, active: i === 1 })), [], null);
    expect(l.map((x: any) => `${x.on ?? ""}:${x.folder}:${x.ativo}`)).toEqual([":/casa/w/loja/.worktrees/ana:true", ":/casa/w/loja:false", "m2:/casa/w/loja:false"]);
  });

  it("localizacaoAtual usa o painel em foco", () => {
    const loc = (localizacaoAtual as any)({ espacos: [{ ...espacos[0], active: true }], paineis: [{ pane: "p1", cwd: "/z/y" }], foco: { pane: "p1", terminal: "t", cwd: null } });
    expect(loc).toEqual({ cwd: "/z/y", on: null, space: "s1" });
  });

  it("pastaCurta", () => {
    expect(pastaCurta("/casa", "/casa")).toBe("~");
    expect(pastaCurta("/casa/w/loja/", "/casa")).toBe("~/w/loja");
    expect(pastaCurta("/casa/a/b/c", "/casa")).toBe("…/b/c");
    expect(pastaCurta("/casado/x", "/casa")).toBe("/casado/x");
    expect(pastaCurta(null, "/casa")).toBeNull();
  });
});

describe("leituras", () => {
  const repo = { top: "/r", common: "/r/.git" };
  const falso = (extra: (a: string[]) => any = () => null) => {
    const chamadas: string[][] = [];
    const exec = async (cmd: string, args: string[]) => {
      chamadas.push([cmd, ...args]);
      const r = extra(args);
      if (r) return r;
      if (args.includes("--show-toplevel")) return ok(repo.top);
      if (args.includes("--git-common-dir")) return ok(repo.common);
      if (args.includes("list")) return ok(z([["worktree /r", "HEAD 1", "branch refs/heads/main"], ["worktree /r/.worktrees/a", "HEAD 2", "branch refs/heads/a"]]));
      if (args.includes("status")) return ok(" M x\0");
      return ok();
    };
    return { exec, chamadas };
  };

  it("todo git roda com --no-optional-locks, menos o prune", async () => {
    const { exec, chamadas } = falso();
    const r = await lerWorktrees(exec, [{ folder: "/r", on: null, ativo: true }]);
    expect(r.grupos[0].worktrees.map((w: any) => [w.branch, w.dirty])).toEqual([["main", 1], ["a", 1]]);
    expect(chamadas.every((c) => c[1] === "--no-optional-locks")).toBe(true);
  });

  it("dois candidatos do mesmo repositório viram um grupo; fora do git vira semGit", async () => {
    const { exec } = falso();
    expect((await lerWorktrees(exec, [{ folder: "/r", on: null, ativo: true }, { folder: "/r/sub", on: null, ativo: false }])).grupos).toHaveLength(1);
    const fora = await lerWorktrees(falso((a) => (a.includes("rev-parse") ? { code: 128, stdout: "", stderr: "x" } : null)).exec, [{ folder: "/n", on: null, ativo: true }]);
    expect(fora).toEqual({ grupos: [], semGit: true });
  });

  it("git que não sobe vira mensagem clara; prunable não roda status", async () => {
    const sem = async () => { throw new Error("spawn git ENOENT"); };
    await expect(lerWorktrees(sem, [{ folder: "/r", on: null, ativo: true }])).rejects.toThrow(/Não consegui rodar o git \(spawn git ENOENT\)/);
    const r = await limparPrunable(sem, "/r");
    expect(r.ok).toBe(false);
    expect(r.erro).toMatch(/git/);
    const { exec, chamadas } = falso((a) => (a.includes("list") ? ok(z([["worktree /r", "HEAD 1", "branch refs/heads/main"], ["worktree /r/x", "HEAD 2", "prunable sumiu"]])) : null));
    await lerWorktrees(exec, [{ folder: "/r", on: null, ativo: true }]);
    expect(chamadas.filter((c) => c.includes("status"))).toHaveLength(1);
  });

  it("repoDe acha o nome do repositório bare", async () => {
    const exec = async (_c: string, a: string[]) => ok(a.includes("--show-toplevel") ? "/b/app-main" : "/b/app/.bare");
    expect(await repoDe(exec, "/b/app-main")).toMatchObject({ name: "app", linked: true });
  });

  it("o menu muda com a worktree", () => {
    const ids = (a: any) => itensDoMenu(a).map((i: any) => i.id);
    expect(ids({ espacoId: null, prunable: false, main: false, branch: "a" })).toEqual(["abrir-espaco", "abrir-aba", "copiar-caminho", "copiar-branch", "remover"]);
    expect(ids({ espacoId: "s1", prunable: false, main: true, branch: null })).toEqual(["abrir-espaco", "abrir-aba", "copiar-caminho"]);
    expect(ids({ prunable: true, main: false, branch: "v" })).toEqual(["copiar-caminho", "copiar-branch", "prune"]);
  });
});
