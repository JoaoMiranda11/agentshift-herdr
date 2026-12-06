import { existsSync, readdirSync, readFileSync, rmSync, statSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { abrirJanela, temBancadaDeJanela, type Janela } from "./app.ts";
import { nucleoIsolado, type NucleoIsolado } from "./nucleo.ts";

/** Os pids cujo ambiente tem HERDR_APP_HOME=<casa> (o herdr-app, o xvfb-run e o Xvfb não têm; só o app e filhos). */
function pidsDaCasa(casa: string): number[] {
  const achados: number[] = [];
  for (const d of readdirSync("/proc")) {
    if (!/^\d+$/.test(d)) continue;
    try {
      if (readFileSync(`/proc/${d}/environ`, "utf8").split("\0").includes(`HERDR_APP_HOME=${casa}`)) achados.push(Number(d));
    } catch {
      // outro usuário ou já saiu
    }
  }
  return achados;
}

describe.skipIf(!temBancadaDeJanela())("janela isolada", () => {
  let nucleo: NucleoIsolado;
  let sobras: Janela | undefined;
  beforeAll(async () => void (nucleo = await nucleoIsolado()));
  afterAll(async () => {
    await sobras?.fechar();
    await nucleo?.parar();
  });

  it("abre, cria um terminal visível no app e no core isolado, tira uma captura e fecha sem sobras", async () => {
    let casaNoPreparar = "";
    const j = (sobras = await abrirJanela({ nucleo, preparar: (casa) => void (casaNoPreparar = casa) }));
    expect(casaNoPreparar).toBe(j.casa);
    expect(j.casa).toContain("/as-casa-");
    expect(j.casa).not.toContain(".config");

    const st = await j.status();
    expect(st.errors).toEqual([]);
    expect(st.overlays).toEqual([]); // sem as boas-vindas por cima

    const criado = JSON.parse(await j.fazer("space.new", { name: "bancada", folder: j.casa }));
    expect(criado.terminal).toMatch(/^t\d+$/);
    const terminaisDoApp = (await j.ls()).spaces.flatMap((s: any) => s.tabs.flatMap((t: any) => t.terminals.map((x: any) => x.terminal)));
    expect(terminaisDoApp).toContain(criado.terminal);
    const doCore = JSON.parse((await nucleo.hc(["ls", "--json"])).stdout).terminals.map((t: any) => t.address);
    expect(doCore).toContain(criado.terminal);

    const pasta = mkdtempSync(join(tmpdir(), "as-shot-"));
    try {
      const png = await j.captura(join(pasta, "janela.png"));
      expect(png).toBe(join(pasta, "janela.png"));
      expect(readFileSync(png).subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
      expect(statSync(png).size).toBeGreaterThan(1000);
    } finally {
      rmSync(pasta, { recursive: true, force: true });
    }

    const casa = j.casa;
    expect(pidsDaCasa(casa).length).toBeGreaterThan(0);
    await j.fechar();
    sobras = undefined;
    expect(existsSync(casa)).toBe(false);
    expect(pidsDaCasa(casa)).toEqual([]);
  });

  it("conferirMod devolve o código e a mensagem do herdr-app check", async () => {
    const mod = mkdtempSync(join(tmpdir(), "as-mod-"));
    const j = (sobras = await abrirJanela({ nucleo }));
    try {
      const r = await j.conferirMod(mod); // pasta sem mod.json
      expect(r.code).not.toBe(0);
    } finally {
      rmSync(mod, { recursive: true, force: true });
      await j.fechar();
      sobras = undefined;
    }
  });
});
