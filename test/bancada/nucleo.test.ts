import { readdirSync, readFileSync } from "node:fs";
import { afterAll, describe, expect, it } from "vitest";
import { nucleoIsolado, type NucleoIsolado } from "./nucleo.ts";

/** Os pids cujo ambiente tem esse HC_SESSION (o core, os terminais e o que ainda pendurar neles). */
export function pidsDaSessao(sessao: string): number[] {
  const achados: number[] = [];
  for (const d of readdirSync("/proc")) {
    if (!/^\d+$/.test(d)) continue;
    try {
      if (readFileSync(`/proc/${d}/environ`, "utf8").split("\0").includes(`HC_SESSION=${sessao}`)) achados.push(Number(d));
    } catch {
      // processo de outro usuário ou que acabou de sair
    }
  }
  return achados;
}

describe("core isolado", () => {
  let n: NucleoIsolado | undefined;
  afterAll(async () => n?.parar());

  it("sobe, roda um terminal nele, para e não deixa processo", async () => {
    n = await nucleoIsolado();
    expect(n.env.HC_SESSION).toMatch(/^as-/);
    expect(n.pasta).toContain("/as-hc-");
    expect(n.socket.startsWith(n.pasta)).toBe(true);
    expect(n.env.CLAUDECODE).toBeUndefined();

    const r = await n.hc(["run", "--json", "--no-parent", "--name", "eco", "echo", "olá-bancada"]);
    expect(r.code).toBe(0);
    const ls = JSON.parse((await n.hc(["ls", "--all", "--json"])).stdout);
    const lista = ls.terminals ?? ls;
    expect(lista.map((t: any) => t.name)).toContain("eco");
    const lido = await n.hc(["read", "eco"]);
    expect(lido.stdout).toContain("olá-bancada");

    expect(pidsDaSessao(n.env.HC_SESSION).length).toBeGreaterThan(0);
    const sessao = n.env.HC_SESSION;
    const pasta = n.pasta;
    await n.parar();
    n = undefined;
    expect(pidsDaSessao(sessao)).toEqual([]);
    expect(() => readdirSync(pasta)).toThrow();
  });
});
