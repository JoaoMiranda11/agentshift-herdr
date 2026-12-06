// A ordem de gravação dos plugins (pesquisa 6.13.2): um import de arquivo que ainda não existe derruba a recarga do
// mod. Espia o `renameSync` (cada gravação atômica termina nele) e o `rmSync` do instalador.
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const eventos: string[] = [];
let falharNoRm: string | null = null;
vi.mock("node:fs", async (original) => {
  const real: any = await original();
  return {
    ...real,
    renameSync: (de: string, para: string) => (eventos.push(`grava ${para}`), real.renameSync(de, para)),
    rmSync: (c: string, o?: any) => {
      if (falharNoRm && String(c).endsWith(falharNoRm)) {
        falharNoRm = null;
        throw new Error("queda simulada");
      }
      eventos.push(`apaga ${c}`);
      return real.rmSync(c, o);
    },
  };
});

const { desinstalar, instalar, instalarPlugins, removerPlugins } = await import("../instalar.ts");
const { gerarIndice } = await import("../mod/agentshift/lib/plugins.js");

const sha = (b: string) => createHash("sha256").update(b).digest("hex");
const RAIZ = process.env.XDG_RUNTIME_DIR || tmpdir();
let apagar: string[] = [];
const pasta = (n: string) => {
  const p = fs.mkdtempSync(join(RAIZ, `as-${n}-`));
  apagar.push(p);
  return p;
};
const escrever = (base: string, rel: string, t: string) => {
  fs.mkdirSync(dirname(join(base, rel)), { recursive: true });
  fs.writeFileSync(join(base, rel), t);
};
const INDICE = "mods/agentshift/plugins/indice.js";
const manifesto = (id: string) => JSON.stringify({ id, nome: id, descricao: "", forma: "embutido", provedores: [id], programas: [], delegate: false });

let fonte: string, casa: string;
beforeEach(() => {
  fonte = pasta("fonte");
  casa = pasta("casa");
  escrever(fonte, "mod/agentshift/main.js", "main v1");
  escrever(fonte, "mod/agentshift/lib/registro.js", "import './../plugins/indice.js';");
  for (const id of ["alfa", "beta"]) {
    escrever(fonte, `mod/agentshift/plugins/${id}/plugin.json`, manifesto(id));
    escrever(fonte, `mod/agentshift/plugins/${id}/plugin.js`, "import './uso.js';");
    escrever(fonte, `mod/agentshift/plugins/${id}/uso.js`, "export {};");
    escrever(fonte, `mod/agentshift/plugins/${id}/zeta.js`, "export {};"); // depois de plugin.js na ordem alfabética
  }
  eventos.length = 0;
});
afterEach(() => {
  for (const p of apagar) fs.rmSync(p, { recursive: true, force: true });
  apagar = [];
});

const pos = (f: (e: string) => boolean) => eventos.findIndex(f);
const ultima = (f: (e: string) => boolean) => eventos.length - 1 - [...eventos].reverse().findIndex(f);
const doIndice = (e: string) => e === `grava ${join(casa, INDICE)}`;
const gravaPlugin = (e: string) => e.startsWith(`grava ${join(casa, "mods/agentshift/plugins/")}`) && !e.endsWith("indice.js");
const apagaPlugin = (e: string) => e.startsWith(`apaga ${join(casa, "mods/agentshift/plugins/")}`) && !e.endsWith("indice.js");

describe("ordem de gravação", () => {
  it("instalar: o plugin.js de cada plugin por último entre os dele, e o índice depois do último arquivo de plugin", () => {
    instalar({ casa, fonte });
    eventos.length = 0;
    instalarPlugins({ casa, nomes: ["alfa", "beta"], fonte });
    for (const id of ["alfa", "beta"]) {
      const dele = eventos.filter((e) => e.includes(`/plugins/${id}/`));
      expect(dele.at(-1), id).toBe(`grava ${join(casa, `mods/agentshift/plugins/${id}/plugin.js`)}`);
    }
    expect(pos(doIndice)).toBeGreaterThan(ultima(gravaPlugin));
  });

  it("remover e desinstalar: o índice é regravado antes do primeiro arquivo de plugin apagado", () => {
    instalar({ casa, fonte });
    instalarPlugins({ casa, nomes: ["alfa", "beta"], fonte });
    eventos.length = 0;
    removerPlugins({ casa, nomes: ["alfa"] });
    expect(pos(doIndice)).toBeGreaterThanOrEqual(0);
    expect(pos(doIndice)).toBeLessThan(pos(apagaPlugin));
    eventos.length = 0;
    desinstalar({ casa });
    expect(pos((e) => e === `apaga ${join(casa, INDICE)}`)).toBeLessThan(pos(apagaPlugin));
  });

  it("migração: o índice existe antes de o lib/registro.js novo (que o importa) chegar", () => {
    escrever(casa, "mods/agentshift/main.js", "main v0");
    escrever(casa, "data/agentshift-mod/instalado.json", JSON.stringify({ versao: 1, arquivos: { "mods/agentshift/main.js": sha("main v0") } }));
    eventos.length = 0;
    instalar({ casa, fonte });
    expect(pos(doIndice)).toBeGreaterThanOrEqual(0);
    expect(pos(doIndice)).toBeLessThan(pos((e) => e === `grava ${join(casa, "mods/agentshift/lib/registro.js")}`));
    expect(fs.readFileSync(join(casa, INDICE), "utf8")).toBe(gerarIndice(["alfa", "beta"]));
  });

  it("4: queda no meio da remoção (um rm falha): repetir o --remover-plugins termina o serviço", () => {
    instalar({ casa, fonte });
    instalarPlugins({ casa, nomes: ["alfa"], fonte });
    falharNoRm = "alfa/uso.js";
    expect(() => removerPlugins({ casa, nomes: ["alfa"] })).toThrow(/queda/);
    removerPlugins({ casa, nomes: ["alfa"] });
    expect(fs.existsSync(join(casa, "mods/agentshift/plugins/alfa"))).toBe(false);
    expect(fs.readFileSync(join(casa, INDICE), "utf8")).toBe(gerarIndice([]));
  });
});
