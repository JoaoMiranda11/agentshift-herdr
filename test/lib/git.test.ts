// O git das vistas `git` e `branches` contra repositórios de verdade (descartáveis), sem calço do herdr: o `executar`
// é o `execFile`. Porte dos testes do `as-git` e do `as-branches` da `main`, mais a fila por repositório e os erros.
import { execFile, execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ErroGit, agentesNaPasta, chaveDoAlvo, criarGit, idade, itensDoMenu, linhasDoDiff, parseDirs, parseLog, parseRefs, parseStatus, parseWorktrees } from "../../mod/jsmd-herdr/lib/git.js";

const ENV = {
  ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null",
  GIT_AUTHOR_NAME: "Teste", GIT_AUTHOR_EMAIL: "t@example.invalid", GIT_COMMITTER_NAME: "Teste", GIT_COMMITTER_EMAIL: "t@example.invalid",
  GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "protocol.file.allow", GIT_CONFIG_VALUE_0: "always",
};
const g = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", env: ENV, stdio: ["ignore", "pipe", "pipe"] });

type Chamada = { comando: string; args: string[]; opcoes: any };
function novoGit(extra: { rejeitar?: boolean } = {}) {
  const chamadas: Chamada[] = [];
  let emVoo = 0, picoEmVoo = 0;
  const executar = (comando: string, args: string[], opcoes: any) => {
    chamadas.push({ comando, args, opcoes });
    if (extra.rejeitar) return Promise.reject(new Error("spawn git ENOENT"));
    emVoo++;
    picoEmVoo = Math.max(picoEmVoo, emVoo);
    return new Promise<any>((ok) => {
      execFile(comando, args, { cwd: opcoes.cwd, encoding: "utf8", env: ENV, maxBuffer: 8 << 20 }, (e: any, stdout, stderr) => {
        emVoo--;
        ok({ code: e ? (typeof e.code === "number" ? e.code : 1) : 0, stdout: stdout ?? "", stderr: stderr ?? "" });
      });
    });
  };
  const lerArquivo = async (caminho: string) => {
    try { return (await import("node:fs")).readFileSync(caminho, "utf8"); } catch { return null; }
  };
  return { git: criarGit({ executar: executar as any, lerArquivo }), chamadas, pico: () => picoEmVoo };
}

let base: string, repo: string;
beforeEach(() => { base = realpathSync(mkdtempSync(join(process.env.XDG_RUNTIME_DIR || tmpdir(), "as-git-"))); repo = join(base, "repo"); mkdirSync(repo); });
afterEach(() => rmSync(base, { recursive: true, force: true }));
const iniciar = () => { g(repo, "init", "-q", "-b", "main"); writeFileSync(join(repo, "a.txt"), "base\n"); g(repo, "add", "."); g(repo, "commit", "-q", "-m", "Inicial"); };

describe("estado e diff (porte do as-git)", () => {
  it("separa o índice e o disco, preservando nomes especiais e renomeações", async () => {
    iniciar();
    writeFileSync(join(repo, "a.txt"), "preparado\n"); g(repo, "add", "a.txt");
    writeFileSync(join(repo, "a.txt"), "disco\n");
    writeFileSync(join(repo, "novo\nç.txt"), "novo\n");
    const { git } = novoGit();
    const ctx = { cwd: repo, on: null };
    const s = await git.lerEstado(ctx);
    expect(s.branch).toBe("main");
    expect(s.upstream).toBe(null);
    expect(s.preparados.map((f: any) => f.path)).toEqual(["a.txt"]);
    expect(s.alteracoes.map((f: any) => f.path)).toEqual(["a.txt", "novo\nç.txt"]);
    expect(await git.lerDiff(ctx, s.preparados[0], true)).toContain("+preparado");
    expect(await git.lerDiff(ctx, s.alteracoes[0], false)).toContain("+disco");
    expect(await git.lerDiff(ctx, s.alteracoes[1], false)).toContain("+novo");
    await git.executar(ctx, "retirar", s.preparados[0]);
    expect((await git.lerEstado(ctx)).preparados).toEqual([]);
    g(repo, "mv", "a.txt", "renomeado.txt");
    const renomeado = (await git.lerEstado(ctx)).preparados[0];
    expect(renomeado).toMatchObject({ path: "renomeado.txt", original: "a.txt" });
    await git.executar(ctx, "retirar", renomeado);
    expect((await git.lerEstado(ctx)).preparados).toEqual([]);
  });

  it("primeiro commit: retirar do índice preserva arquivo novo; pathspec é literal", async () => {
    g(repo, "init", "-q", "-b", "main");
    writeFileSync(join(repo, "[a].txt"), "conteúdo\n"); writeFileSync(join(repo, "a.txt"), "outro\n");
    const { git } = novoGit();
    const ctx = { cwd: repo };
    await git.executar(ctx, "preparar", { path: "[a].txt" });
    expect((await git.lerEstado(ctx)).preparados.map((f: any) => f.path)).toEqual(["[a].txt"]);
    writeFileSync(join(repo, "[a].txt"), "mudou depois de preparar\n");
    await git.executar(ctx, "retirar", { path: "[a].txt" });
    const s = await git.lerEstado(ctx);
    expect(s.preparados).toEqual([]);
    expect(s.alteracoes).toHaveLength(2);
    expect(s.unborn).toBe(true);
  });

  it("conta commits a enviar e o commit não inclui alterações que ficaram no disco", async () => {
    iniciar();
    g(repo, "remote", "add", "origin", repo); g(repo, "update-ref", "refs/remotes/origin/main", "HEAD");
    g(repo, "config", "branch.main.remote", "origin"); g(repo, "config", "branch.main.merge", "refs/heads/main");
    writeFileSync(join(repo, "a.txt"), "índice\n"); g(repo, "add", "a.txt"); writeFileSync(join(repo, "a.txt"), "disco\n");
    const { git } = novoGit();
    await git.executar({ cwd: repo }, "commit", null, "Preparado");
    const s = await git.lerEstado({ cwd: repo });
    expect(s).toMatchObject({ upstream: "origin/main", ahead: 1, behind: 0, preparados: [] });
    expect(s.alteracoes).toHaveLength(1);
    expect(g(repo, "show", "HEAD:a.txt")).toBe("índice\n");
    expect(s.historico[0].subject).toBe("Preparado");
  });

  it("commit sem mensagem é recusado antes de chamar o git", async () => {
    iniciar();
    const { git, chamadas } = novoGit();
    await expect(git.executar({ cwd: repo }, "commit", null, "  ")).rejects.toThrow(/mensagem/);
    expect(chamadas).toEqual([]);
  });

  // Desempenho (2026-11-27): a leitura periódica não pode varrer não rastreados dentro de submódulos.
  it("submódulo: não rastreado dentro dele não é varrido; rastreado alterado aparece", async () => {
    const sub = join(base, "sub");
    mkdirSync(sub);
    g(sub, "init", "-q", "-b", "main"); writeFileSync(join(sub, "s.txt"), "s\n"); g(sub, "add", "."); g(sub, "commit", "-q", "-m", "s");
    iniciar();
    g(repo, "submodule", "add", "-q", sub, "vendor/sub"); g(repo, "commit", "-q", "-m", "sub");
    writeFileSync(join(repo, "vendor/sub/solto.txt"), "não rastreado\n");
    const { git } = novoGit();
    expect((await git.lerEstado({ cwd: repo })).alteracoes).toEqual([]);
    writeFileSync(join(repo, "vendor/sub/s.txt"), "mudou\n");
    expect((await git.lerEstado({ cwd: repo })).alteracoes.map((f: any) => f.path)).toEqual(["vendor/sub"]);
  });

  it("diff de commit e de arquivo novo (não rastreado, binário)", async () => {
    iniciar();
    writeFileSync(join(repo, "novo.txt"), "oi\n"); writeFileSync(join(repo, "bin.dat"), "a\0b");
    const { git } = novoGit();
    const ctx = { cwd: repo };
    const hash = (await git.lerEstado(ctx)).historico[0].hash;
    expect(await git.lerDiff(ctx, null, false, hash)).toContain("Inicial");
    expect(await git.lerDiff(ctx, { path: "novo.txt", untracked: true }, false)).toContain("+oi");
    expect(await git.lerDiff(ctx, { path: "bin.dat", untracked: true }, false)).toContain("binário");
    expect(await git.lerDiff(ctx, { path: "sumiu.txt", untracked: true }, false)).toContain("não encontrado");
  });

  it("lê o repositório a partir de uma subpasta e devolve a raiz e as pastas do git", async () => {
    iniciar();
    mkdirSync(join(repo, "sub"));
    const { git } = novoGit();
    const s = await git.lerEstado({ cwd: join(repo, "sub") });
    expect(s).toMatchObject({ root: repo, gitDir: join(repo, ".git"), comumDir: join(repo, ".git") });
  });
});

describe("branches (porte do as-branches)", () => {
  let remota: string, wt: string;
  beforeEach(() => {
    remota = join(base, "remota.git"); wt = join(base, "wt");
    g(base, "init", "-q", "--bare", "-b", "main", remota);
    iniciar();
    g(repo, "remote", "add", "origin", remota); g(repo, "push", "-q", "-u", "origin", "main");
    g(repo, "switch", "-q", "-c", "so-remota"); g(repo, "push", "-q", "origin", "so-remota");
    g(repo, "switch", "-q", "main"); g(repo, "branch", "-q", "-D", "so-remota");
    g(repo, "branch", "mesclada");
    g(repo, "switch", "-q", "-c", "nova"); writeFileSync(join(repo, "b.txt"), "b\n"); g(repo, "add", "."); g(repo, "commit", "-q", "-m", "só na nova");
    g(repo, "switch", "-q", "main");
    g(repo, "worktree", "add", "-q", wt, "-b", "na-wt");
    writeFileSync(join(repo, "a.txt"), "a\nmais\n"); g(repo, "commit", "-q", "-am", "main anda");
  });

  it("lê locais (atual, ahead/behind, worktree) e remotas sem local", async () => {
    const d = await novoGit().git.lerBranches({ cwd: repo, on: null });
    expect(d.root).toBe(repo);
    expect(d.atual).toBe("main");
    const por = Object.fromEntries(d.locais.map((b: any) => [b.nome, b]));
    expect(Object.keys(por).sort()).toEqual(["main", "mesclada", "na-wt", "nova"]);
    expect(por.main).toMatchObject({ atual: true, upstream: "origin/main", ahead: 1, behind: 0, worktree: null });
    expect(por["na-wt"].worktree).toBe(wt);
    expect(d.remotas.map((b: any) => b.nome)).toEqual(["origin/so-remota"]);
  });

  it("trocar para uma remota cria a local seguindo-a; criar, renomear e apagar", async () => {
    const { git } = novoGit();
    const ctx = { cwd: repo, on: null };
    let d = await git.lerBranches(ctx);
    await git.trocar(ctx, d.remotas[0]);
    d = await git.lerBranches(ctx);
    expect(d.atual).toBe("so-remota");
    expect(d.locais.find((b: any) => b.nome === "so-remota").upstream).toBe("origin/so-remota");
    await git.criar(ctx, "feita", "main", true);
    expect((await git.lerBranches(ctx)).atual).toBe("feita");
    await git.renomear(ctx, "feita", "renomeada");
    expect((await git.lerBranches(ctx)).atual).toBe("renomeada");
    await expect(git.criar(ctx, "nome inválido..", "main")).rejects.toThrow(/não é um nome de branch válido/);
    await expect(git.criar(ctx, "  ", "main")).rejects.toThrow(/Escreva um nome/);
    g(repo, "switch", "-q", "main");
    d = await git.lerBranches(ctx);
    const mesclada = d.locais.find((b: any) => b.nome === "mesclada");
    expect(await git.soNestaBranch(ctx, mesclada)).toEqual([]);
    await git.apagar(ctx, mesclada);
    const nova = d.locais.find((b: any) => b.nome === "nova");
    expect((await git.soNestaBranch(ctx, nova)).map((l: string) => l.split(" ").slice(1).join(" "))).toEqual(["só na nova"]);
    await expect(git.apagar(ctx, nova)).rejects.toThrow();
    await git.apagar(ctx, nova, true);
    expect(() => git.apagar(ctx, { remota: true, nome: "origin/x" })).toThrow(/remota/);
  });

  it("árvore suja: trocar devolve o erro do git e não faz stash", async () => {
    writeFileSync(join(repo, "a.txt"), "sujo\n");
    const { git } = novoGit();
    const ctx = { cwd: repo, on: null };
    const d = await git.lerBranches(ctx);
    await expect(git.trocar(ctx, d.locais.find((b: any) => b.nome === "nova"))).rejects.toThrow();
    expect(g(repo, "stash", "list")).toBe("");
    expect((await git.lerBranches(ctx)).atual).toBe("main");
  });
});

describe("a fila por repositório e os erros", () => {
  it("todo git roda com --no-optional-locks, sem fsmonitor e com pathspec literal", async () => {
    iniciar();
    const { git, chamadas } = novoGit();
    await git.lerEstado({ cwd: repo }); await git.lerBranches({ cwd: repo }); await git.executar({ cwd: repo }, "preparar", { path: "a.txt" });
    expect(chamadas.length).toBeGreaterThan(5);
    for (const c of chamadas) {
      expect(c.comando).toBe("git");
      expect(c.args.slice(0, 2)).toEqual(["--no-optional-locks", "--literal-pathspecs"]);
      expect(c.args).toContain("core.fsmonitor=false");
    }
  });

  it("uma operação por vez por repositório; leitura igual que espera é a mesma, sem repetir", async () => {
    iniciar();
    const { git, chamadas, pico } = novoGit();
    const ctx = { cwd: repo, on: null };
    const todas = [git.lerEstado(ctx), git.lerEstado(ctx), git.lerEstado(ctx), git.lerBranches(ctx), git.lerBranches(ctx)];
    const r = await Promise.all(todas);
    expect(r[0]).toBe(r[1]);
    expect(r[1]).toBe(r[2]); // ainda esperavam na fila: uma leitura só
    expect(chamadas.filter((c) => c.args.includes("status")).length).toBe(1);
    expect(chamadas.filter((c) => c.args.includes("for-each-ref")).length).toBe(1);
    // uma leitura que já começou não é reaproveitada (o que ela viu pode estar velho): a seguinte é nova, uma por vez
    const primeira = git.lerEstado(ctx);
    await new Promise((ok) => setTimeout(ok, 5));
    const segunda = git.lerEstado(ctx);
    await Promise.all([primeira, segunda]);
    expect(pico()).toBe(1);
    expect(chamadas.filter((c) => c.args.includes("status")).length).toBe(3);
  });

  it("pastas diferentes do mesmo repositório dividem a fila; repositórios diferentes andam juntos", async () => {
    iniciar();
    mkdirSync(join(repo, "sub"));
    const outro = join(base, "outro"); mkdirSync(outro); g(outro, "init", "-q", "-b", "main");
    const { git, pico } = novoGit();
    await git.lerEstado({ cwd: repo }); // aprende
    await git.lerEstado({ cwd: join(repo, "sub") });
    await Promise.all([git.lerEstado({ cwd: repo }), git.lerEstado({ cwd: join(repo, "sub") })]);
    expect(pico()).toBe(1);
    await Promise.all([git.lerEstado({ cwd: repo }), git.lerEstado({ cwd: outro })]);
    expect(pico()).toBe(2);
  });

  it("a mutação segura as leituras seguintes; `ocupado` diz que há uma na fila", async () => {
    iniciar();
    writeFileSync(join(repo, "b.txt"), "b\n");
    const { git } = novoGit();
    const ctx = { cwd: repo, on: null };
    await git.lerEstado(ctx);
    const acao = git.executar(ctx, "preparar", { path: "b.txt" });
    expect(git.ocupado(ctx)).toBe(true);
    const leitura = git.lerEstado(ctx);
    await acao;
    expect((await leitura).preparados.map((f: any) => f.path)).toEqual(["b.txt"]);
    expect(git.ocupado(ctx)).toBe(false);
  });

  it("pasta fora de repositório vira erro `sem-repo`; git que não sobe vira `sem-git`", async () => {
    const e1 = await novoGit().git.lerEstado({ cwd: base }).catch((e: any) => e);
    expect(e1).toBeInstanceOf(ErroGit);
    expect(e1.tipo).toBe("sem-repo");
    const e2 = await novoGit({ rejeitar: true }).git.lerBranches({ cwd: base }).catch((e: any) => e);
    expect(e2.tipo).toBe("sem-git");
    expect(e2.message).toMatch(/Não consegui rodar o git/);
  });
});

describe("peças puras", () => {
  it("parseStatus: ahead/behind, renomeação, conflito e não rastreado", () => {
    const s = parseStatus("# branch.oid abc\0# branch.head main\0# branch.upstream origin/main\0# branch.ab +3 -1\0" +
      "1 MM N... 100644 100644 100644 abc abc src/a.txt\0? novo.txt\0" +
      "2 R. N... 100644 100644 100644 abc abc R100 novo/nome.txt\0velho.txt\0u UU N... 1 2 3 4 abc abc abc c.txt\0");
    expect(s).toMatchObject({ branch: "main", upstream: "origin/main", ahead: 3, behind: 1, unborn: false });
    expect(s.preparados).toEqual([{ path: "src/a.txt", original: undefined, status: "M" }, { path: "novo/nome.txt", original: "velho.txt", status: "R" }]);
    expect(s.alteracoes.map((f: any) => f.path)).toEqual(["src/a.txt", "novo.txt"]);
    expect(s.conflitos.map((f: any) => f.path)).toEqual(["c.txt"]);
    expect(parseStatus("# branch.oid (initial)\0# branch.head main\0").unborn).toBe(true);
  });

  it("parseLog, parseDirs, parseWorktrees, parseRefs", () => {
    expect(parseLog("abc\0Um\0def\0Dois\0")).toEqual([{ hash: "abc", subject: "Um" }, { hash: "def", subject: "Dois" }]);
    expect(parseDirs("/r\n/r/.git\n/r/.git\n")).toEqual({ root: "/r", gitDir: "/r/.git", comumDir: "/r/.git" });
    expect(parseDirs("/r\n")).toBeNull();
    expect(parseWorktrees("worktree /r\nHEAD x\nbranch refs/heads/main\n\nworktree /w\nHEAD y\ndetached\n")).toEqual([{ path: "/r", branch: "main" }, { path: "/w", branch: null }]);
    const S = "\x1f";
    const refs = parseRefs(["refs/heads/main", "main", "origin/main", "ahead 2, behind 1", "1700000000", "oi", "*"].join(S) + "\n" +
      ["refs/remotes/origin/HEAD", "origin/HEAD", "", "", "1", "x", " "].join(S) + "\n" +
      ["refs/remotes/origin/x", "origin/x", "", "gone", "1700000000", "y", " "].join(S));
    expect(refs.map((r: any) => r.nome)).toEqual(["main", "origin/x"]);
    expect(refs[0]).toMatchObject({ atual: true, ahead: 2, behind: 1, remota: false });
    expect(refs[1]).toMatchObject({ remota: true, sumiu: true });
  });

  it("menu da branch: sem apagar a atual nem a da worktree; remota só troca e cria", () => {
    expect(itensDoMenu({ nome: "main", remota: false }, "main").map((i: any) => i.id)).toEqual(["criar", "renomear"]);
    expect(itensDoMenu({ nome: "na-wt", remota: false, worktree: "/x" }, "main").map((i: any) => i.id)).toEqual(["abrir-worktree", "criar", "renomear"]);
    expect(itensDoMenu({ nome: "nova", remota: false }, "main").map((i: any) => i.id)).toEqual(["trocar", "criar", "renomear", "apagar"]);
    expect(itensDoMenu({ nome: "origin/x", remota: true }, "main").map((i: any) => i.id)).toEqual(["trocar", "criar"]);
  });

  it("agentes na pasta: só trabalhando ou esperando, fora das worktrees aninhadas e na mesma máquina", () => {
    const ag = (pane: string, status: string, extra = {}) => ({ pane, status, space: "s1", space_name: "repo", title: "✳ Revisar", program: { name: "Claude" }, ...extra });
    const paineis = [{ pane: "p1", cwd: "/r/daemon" }, { pane: "p2", cwd: "/r/.wt/x/src" }, { pane: "p3", cwd: "/outro" }];
    const espacos = [{ id: "s1", machine: null }, { id: "s2", machine: "m2" }];
    const wts = ["/r", "/r/.wt/x"];
    expect(agentesNaPasta("/r", wts, [ag("p1", "working")], paineis, espacos)).toEqual(["Revisar (repo)"]);
    expect(agentesNaPasta("/r", wts, [ag("p1", "blocked")], paineis, espacos)).toEqual(["Revisar (repo)"]);
    expect(agentesNaPasta("/r", wts, [ag("p1", "idle"), ag("p1", "done")], paineis, espacos)).toEqual([]);
    expect(agentesNaPasta("/r", wts, [ag("p2", "working"), ag("p3", "working")], paineis, espacos)).toEqual([]);
    expect(agentesNaPasta("/r", wts, [ag("p1", "working", { space: "s2" })], paineis, espacos)).toEqual([]);
    expect(agentesNaPasta("/r", wts, [ag("p1", "working", { space: "s2" })], paineis, espacos, "m2")).toEqual(["Revisar (repo)"]);
  });

  it("idade, linhasDoDiff e chaveDoAlvo", () => {
    const h = 3_600_000;
    expect(idade(0)).toBe("");
    expect(idade(1000 - 5 * 60_000, 1000)).toBe("5 min");
    expect(idade(1000 - 3 * h, 1000)).toBe("3 h");
    expect(idade(1000 - 48 * h, 1000)).toBe("2 d");
    expect(linhasDoDiff("a\nb").linhas).toEqual(["a", "b"]);
    expect(linhasDoDiff("x".repeat(500_000)).linhas[1]).toContain("limitada");
    expect(chaveDoAlvo(null)).toBeNull();
    expect(chaveDoAlvo({ cwd: "/a", on: null, space: "s1" })).not.toBe(chaveDoAlvo({ cwd: "/a", on: "m2", space: "s1" }));
  });
});
