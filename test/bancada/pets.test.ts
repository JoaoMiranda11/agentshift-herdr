// AS_CAPTURAS guarda a barra com três pets e o × da linha sob o ponteiro, a carta e a coleção.
// AS_M6_P=<json> ajusta os pontos depois de conferir a primeira captura no display virtual.
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { instalar, instalarPlugins, removerPlugins } from "../../instalar.ts";
import { ESPECIES } from "../../mod/agentshift/plugins/pets/arte.js";
import { caminhoDaFigura } from "../../mod/agentshift/plugins/pets/figuras.js";
import { abrirJanela, temBancadaDeJanela, type Janela } from "./app.ts";
import { nucleoIsolado, type NucleoIsolado } from "./nucleo.ts";

const P = { nomeX: 110, primeiroY: 162, petX: 52, segundoY: 189, colecaoX: 224, cabecalhoY: 22, ...JSON.parse(process.env.AS_M6_P ?? "{}") };
const titulos = ["Revisão da API", "Documentação", "Testes da loja"];
const preparar = (casa: string) => {
  instalar({ casa });
  expect(existsSync(join(casa, "mods/agentshift/plugins/pets"))).toBe(false);
  const herdrApp = execFileSync("sh", ["-c", "command -v herdr-app"], { encoding: "utf8" }).trim();
  instalarPlugins({ casa, nomes: ["pets"], herdrApp });
  expect(existsSync(join(casa, "data/agentshift-mod/pets/colecao.json"))).toBe(false);
  const sonda = join(casa, "mods/sonda-u0");
  mkdirSync(sonda);
  writeFileSync(join(sonda, "mod.json"), JSON.stringify({ place: "none", title: "Sonda" }));
  copyFileSync(join(import.meta.dirname, "../fixtures/u0/sonda.js"), join(sonda, "main.js"));
  for (const lib of ["publicar.js", "igual.js"]) copyFileSync(join(casa, "mods/agentshift/lib", lib), join(sonda, lib));
  const arquivo = join(casa, "layouts/agentshift-mod.json");
  const layout = JSON.parse(readFileSync(arquivo, "utf8"));
  layout.children.push({ id: "sonda-u0", type: "block", size: { px: 1 }, content: { mod: "sonda-u0" } });
  writeFileSync(arquivo, JSON.stringify(layout));
};

it.skipIf(!temBancadaDeJanela())("três pets na barra, carta sem mudar de agente e coleção no cabeçalho", async () => {
  const raiz = mkdtempSync(join(process.env.XDG_RUNTIME_DIR || tmpdir(), "as-pets-"));
  const capturas = process.env.AS_CAPTURAS || join(raiz, "capturas");
  mkdirSync(capturas, { recursive: true });
  let nucleo: NucleoIsolado | undefined;
  let j: Janela | undefined;
  try {
    nucleo = await nucleoIsolado({});
    j = await abrirJanela({ nucleo, preparar });
    const shared = () => JSON.parse(readFileSync(join(j!.casa, "shared.json"), "utf8"));
    const overlays = async () => (await j!.status()).overlays.length;
    await j.fazer("layout.switch", { name: "agentshift-mod" });
    await expect.poll(async () => (await j!.status()).layout).toBe("agentshift-mod");
    for (const [i, titulo] of titulos.entries()) {
      const argv = ["sh", "-c", "printf '\\033]2;%s\\007\\033]7501;state=working:app=claude-code\\007' \"$1\"; exec sleep 600", "falso", titulo];
      if (i === 0) await j.fazer("space.new", { name: "Loja", folder: raiz, argv });
      else await j.fazer("tab.new", { focus: false, argv });
    }
    for (const titulo of titulos) {
      await expect.poll(() => shared()["u0.titulos"], { timeout: 15_000 }).toContainEqual(expect.objectContaining({ agente: titulo, estado: "working" }));
    }
    const enderecos = titulos.map((titulo) => shared()["u0.titulos"].find((a: any) => a.agente === titulo).terminal);
    await expect.poll(() => Object.keys(shared()["agentshift.pets.elenco"] ?? {}), { timeout: 10_000 }).toEqual(expect.arrayContaining(enderecos));
    const colecao = join(j.casa, "data/agentshift-mod/pets/colecao.json");
    const elenco = shared()["agentshift.pets.elenco"];
    const encontrados = enderecos.map(endereco => elenco[endereco]);
    const temFigura = (p: any, sombra: boolean) => existsSync(join(j!.casa, caminhoDaFigura(p, sombra)));
    await expect.poll(() => encontrados.every(p => temFigura(p, false))).toBe(true);
    expect(JSON.parse(readFileSync(colecao, "utf8")).encontros.map((p: any) => p.endereco).sort()).toEqual(enderecos.slice().sort());

    await j.clicarEm(P.nomeX, P.primeiroY);
    const focado = (await j.status()).agent;
    expect(enderecos).toContain(focado);
    await j.captura(join(capturas, "m6-p-barra.png"));
    await j.clicarEm(P.petX, P.segundoY);
    await expect.poll(overlays).toBe(1);
    expect((await j.status()).agent).toBe(focado);
    await j.captura(join(capturas, "m6-p-carta.png"));
    await j.teclar("escape");
    await expect.poll(overlays).toBe(0);
    await j.clicarEm(P.colecaoX, P.cabecalhoY);
    await expect.poll(overlays).toBe(1);
    const sombras = ESPECIES.filter(e => !encontrados.some(p => p.especie === e.id));
    await expect.poll(() => sombras.every(e => temFigura({ especie: e.id }, true))).toBe(true);
    // o arquivo da figura existir não quer dizer que a vista já redesenhou com ele
    await new Promise((ok) => setTimeout(ok, 1000));
    await j.captura(join(capturas, "m6-p-colecao.png"));
    expect((await j.status()).errors).toEqual([]);
    await j.teclar("escape");
    await expect.poll(overlays).toBe(0);

    const encontros = readFileSync(colecao, "utf8");
    removerPlugins({ casa: j.casa, nomes: ["pets"] });
    expect(readFileSync(colecao, "utf8")).toBe(encontros);
    expect(readFileSync(join(j.casa, "mods/agentshift/plugins/indice.js"), "utf8")).not.toContain("./pets/plugin.js");
    expect((await j.conferirMod(join(j.casa, "mods/agentshift"))).code).toBe(0);
    expect((await j.status()).errors).toEqual([]);
  } finally {
    await j?.fechar();
    await nucleo?.parar();
    rmSync(raiz, { recursive: true, force: true });
  }
}, 120_000);
