// Pesquisa 6.10 e 6.22: na 0.1.19, uns 3 s depois de um toast fechar, o herdr-app "recarregava" e largava para sempre a
// chamada da plataforma que voava em outra cópia do mod ("a reload stranded script tasks"). Na 0.1.20 isso não se
// reproduz; este teste guarda a medida para a próxima versão: com um `git` lento voando no leitor de repositórios (um
// processo de 6 s por chamada), um agente falso bloqueia, o herdr avisa, o `toast` (a vista `aviso`) manda ao sistema e
// fecha, e a leitura do repositório ainda chega ao `shared`, sem nenhum "stranded" no log depois da subida.
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { instalar } from "../../instalar.ts";
import { abrirJanela, temBancadaDeJanela, type Janela } from "./app.ts";
import { nucleoIsolado, type NucleoIsolado } from "./nucleo.ts";

const GIT = execFileSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).trim();
const LARGADA = /reload stranded script tasks/;

it.skipIf(!temBancadaDeJanela())("um toast que fecha não larga a leitura que voa em outra cópia do mod", async () => {
  const raiz = mkdtempSync(join(process.env.XDG_RUNTIME_DIR || tmpdir(), "as-toast-"));
  let nucleo: NucleoIsolado | undefined;
  let j: Janela | undefined;
  try {
    nucleo = await nucleoIsolado({});
    j = await abrirJanela({ nucleo, preparar: (casa) => {
      instalar({ casa });
      const g = join(casa, "bin-falso/git");
      writeFileSync(g, `#!/bin/sh\nsleep 6\nexec ${GIT} "$@"\n`);
      chmodSync(g, 0o755);
    } });
    await j.fazer("layout.switch", { name: "jsmd-herdr-mod" });
    await expect.poll(async () => (await j!.status()).layout).toBe("jsmd-herdr-mod");
    await new Promise((ok) => setTimeout(ok, 3000)); // a recarga da subida (as cópias do layout) já passou
    const linhasAntes = j.log().split("\n").length;
    const pasta = join(raiz, "loja");
    mkdirSync(pasta);
    execFileSync(GIT, ["init", "-q", pasta]);
    // bloqueia 1 s depois de subir: o aviso abre e fecha com o primeiro `git` (6 s) voando
    const argv = ["sh", "-c", `sleep 1; printf '\\033]7501;state=blocked:kind=permission:app=claude-code\\007'; exec sleep 600`];
    await j.fazer("space.new", { name: "loja", folder: pasta, argv });
    await expect.poll(() => j!.avisosDoSistema().length, { timeout: 10_000 }).toBeGreaterThan(0);
    const repos = () => JSON.stringify(JSON.parse(readFileSync(join(j!.casa, "shared.json"), "utf8"))["jsmd-herdr.repos"] ?? {});
    await expect.poll(repos, { timeout: 40_000, interval: 500 }).toContain(pasta);
    expect(j.log().split("\n").slice(linhasAntes).filter((l) => LARGADA.test(l))).toEqual([]);
    expect((await j.status()).errors).toEqual([]);
  } finally {
    await j?.fechar();
    await nucleo?.parar();
    rmSync(raiz, { recursive: true, force: true });
  }
}, 90_000);
