// Git de verdade: confere que a saída do comando que a ponte roda dá o que o módulo espera. Sem o calço do herdr.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { argsRaiz, argsRevParse, lerRaiz, lerRevParse } from "../../mod/agentshift/lib/repos.js";

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null" },
  });
const ler = (caminho: string) => lerRevParse(git(process.cwd(), ...argsRevParse(caminho)));

let base: string;
beforeAll(() => { base = realpathSync(mkdtempSync(join(process.env.XDG_RUNTIME_DIR || tmpdir(), "as-repos-"))); });
afterAll(() => { rmSync(base, { recursive: true, force: true }); });

function novoRepo(nome: string) {
  const dir = join(base, nome);
  mkdirSync(dir);
  git(dir, "init", "-q");
  writeFileSync(join(dir, "a.txt"), "a");
  git(dir, "add", ".");
  git(dir, "commit", "-q", "-m", "um");
  return dir;
}

describe("rev-parse de verdade", () => {
  it("worktrees do mesmo repositório dão o mesmo comum e topos diferentes", () => {
    const repo = novoRepo("r1");
    const wt = join(base, "r1-wt");
    git(repo, "worktree", "add", "-q", "-b", "outra", wt);
    const a = ler(repo)!;
    const b = ler(wt)!;
    expect(a.comum).toBe(join(repo, ".git"));
    expect(b.comum).toBe(a.comum);
    expect(a.topo).toBe(repo);
    expect(b.topo).toBe(wt);
    // de uma subpasta o topo continua o da worktree
    mkdirSync(join(wt, "sub"));
    expect(ler(join(wt, "sub"))).toEqual(b);
  });

  it("a raiz é a mesma nas worktrees e muda ao mover a pasta só o comum", () => {
    const repo = novoRepo("r2");
    const raiz = lerRaiz(git(process.cwd(), ...argsRaiz(repo)));
    expect(raiz).toMatch(/^[0-9a-f]{40,64}$/);
    const antes = ler(repo)!;
    const movido = join(base, "r2-movido");
    renameSync(repo, movido);
    const depois = ler(movido)!;
    expect(depois.comum).not.toBe(antes.comum);
    expect(depois.comum).toBe(join(movido, ".git"));
    expect(lerRaiz(git(process.cwd(), ...argsRaiz(movido)))).toBe(raiz);
  });

  it("fora de repositório o git falha (a ponte vira { nao: true })", () => {
    const solto = join(base, "solto");
    mkdirSync(solto);
    expect(() => git(process.cwd(), ...argsRevParse(solto))).toThrow();
  });
});
