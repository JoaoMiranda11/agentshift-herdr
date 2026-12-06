// Fumaça do mod de verdade: instala numa casa isolada pelo instalador, passa pelo `herdr-app check`, abre a janela
// no layout `jsmd-herdr` (display virtual, core isolado) e confere que os terminais funcionam e que nada deu erro.
// AS_CAPTURA=<arquivo.png> guarda a captura da janela.
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { instalar } from "../../instalar.ts";
import { abrirJanela, temBancadaDeJanela, type Janela } from "./app.ts";
import { nucleoIsolado, type NucleoIsolado } from "./nucleo.ts";

const ate = async (f: () => Promise<boolean>, ms = 10_000) => {
  const limite = Date.now() + ms;
  while (!(await f())) {
    if (Date.now() > limite) throw new Error("a condição não chegou a tempo");
    await new Promise((ok) => setTimeout(ok, 100));
  }
};

describe.skipIf(!temBancadaDeJanela())("o mod na janela isolada", () => {
  let nucleo: NucleoIsolado;
  let j: Janela;
  const temp = mkdtempSync(join(tmpdir(), "as-mod-"));
  beforeAll(async () => {
    nucleo = await nucleoIsolado();
    j = await abrirJanela({ nucleo, preparar: (casa) => void instalar({ casa }) });
  });
  afterAll(async () => {
    await j?.fechar();
    await nucleo?.parar();
    rmSync(temp, { recursive: true, force: true });
  });

  it("passa no herdr-app check", async () => {
    const r = await j.conferirMod(join(j.casa, "mods", "jsmd-herdr"));
    expect(r.stdout + r.stderr).toContain("check passed");
    expect(r.code).toBe(0);
  });

  it("abre no layout jsmd-herdr com terminal vivo e sem erro", async () => {
    await j.fazer("layout.switch", { name: "jsmd-herdr-mod" });
    const criado = JSON.parse(await j.fazer("space.new", { name: "fumaça", folder: temp }));
    await ate(async () => (await j.status()).layout === "jsmd-herdr-mod");
    const st = await j.status();
    expect(st.errors).toEqual([]);
    expect(st.overlays).toEqual([]);

    const espacos = (await j.ls()).spaces;
    expect(espacos.map((e: any) => e.name)).toContain("fumaça");
    const doCore = JSON.parse((await nucleo.hc(["ls", "--json"])).stdout).terminals.find((t: any) => t.address === criado.terminal);
    expect(doCore?.state).toBe("live");

    // o terminal funciona: o que se manda aparece na tela dele
    await nucleo.hc(["send", criado.terminal, "echo as-$((40+2))"]);
    await ate(async () => (await nucleo.hc(["read", criado.terminal, "--lines", "20"])).stdout.includes("as-42"));
  });

  it("esconde e mostra a barra lateral sem erro, e a captura sai", async () => {
    await j.fazer("layout.toggle", { id: "sidebar" });
    await j.fazer("layout.toggle", { id: "sidebar" });
    await j.fazer("tab.new");
    expect((await j.status()).errors).toEqual([]);
    const png = await j.captura(process.env.AS_CAPTURA || join(temp, "janela.png"));
    expect(readFileSync(png).subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  });
});
