// M6-e no instalador: o escritório é plugin de pasta própria (`mod/jsmd-herdr-escritorio/plugin.json`), fora da instalação
// padrão e da migração; instalar põe o bloco na pilha `centro`, a tecla ctrl-alt-o e o nome em `MODS` do índice (é por
// ali que o núcleo sabe que ele está instalado); remover devolve a casa e o layout byte a byte.
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FONTE, instalar, instalarPlugins, listarPlugins, planejarPlugins, pluginsDaFonte, removerPlugins } from "../instalar.ts";
import { montarLayout, validarTeclasDoPlugin } from "../mod/jsmd-herdr/lib/plugins.js";

const RAIZ = process.env.XDG_RUNTIME_DIR || tmpdir();
const LAYOUT = "layouts/jsmd-herdr-mod.json";
const INDICE = "mods/jsmd-herdr/plugins/indice.js";
const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");
let apagar: string[] = [];
const pasta = (nome: string) => {
  const p = mkdtempSync(join(RAIZ, `as-${nome}-`));
  apagar.push(p);
  return p;
};
const arvore = (base: string): string[] =>
  existsSync(base) ? readdirSync(base, { recursive: true, withFileTypes: true }).filter((d) => d.isFile()).map((d) => join(d.parentPath, d.name).slice(base.length + 1)).sort() : [];
const foto = (base: string) => Object.fromEntries(arvore(base).map((f) => [f, sha(readFileSync(join(base, f)))]));
const ler = (base: string, rel: string) => readFileSync(join(base, rel), "utf8");
const centro = (l: any) => {
  const achar = (n: any): any => (n?.id === "centro" ? n : (n?.children ?? []).map(achar).find(Boolean));
  return achar(l).children.map((c: any) => c.id);
};

let casa: string;
beforeEach(() => {
  casa = pasta("casa");
  delete process.env.AS_CHECK_FALHA;
});
afterEach(() => {
  for (const p of apagar) rmSync(p, { recursive: true, force: true });
  apagar = [];
});

describe("o escritório na fonte", () => {
  it("é plugin de pasta própria, com o bloco no centro e a tecla ctrl-alt-o que o topo do núcleo atende; nenhuma recusa", () => {
    const e = pluginsDaFonte(FONTE).get("escritorio");
    expect(e?.manifesto).toMatchObject({
      forma: "plugin", mod: "jsmd-herdr-escritorio",
      layout: { centro: [{ id: "escritorio", type: "block", content: { mod: "jsmd-herdr-escritorio", props: { modo: "centro" } } }] },
      teclas: { "ctrl-alt-o": "jsmd-herdr.topo.centro:escritorio" },
    });
    expect(e?.manifesto.recusas).toBeUndefined();
    // o que o herdr-app deixa na pasta (tipos do editor) não vai junto
    expect([...e!.arquivos!.keys()].some((k) => /\.d\.ts$|jsconfig\.json$/.test(k))).toBe(false);
  });

  it("o layout base não cita o escritório; no núcleo, só o topo cita o mod (o nome no MODS e o bloco no centro), sem tecla fixa", () => {
    expect(ler(FONTE, LAYOUT)).not.toContain("escritorio");
    const nucleo = arvore(join(FONTE, "mod/jsmd-herdr")).filter((r) => r.endsWith(".js"));
    const citam = nucleo.filter((r) => ler(join(FONTE, "mod/jsmd-herdr"), r).includes("jsmd-herdr-escritorio"));
    expect(citam).toEqual(["vistas/topo.js"]);
    // nem a tecla (vem do keys() do herdr), nem as chaves dele no shared
    expect(nucleo.filter((r) => ler(join(FONTE, "mod/jsmd-herdr"), r).includes("ctrl-alt-o"))).toEqual([]);
    expect(nucleo.filter((r) => ler(join(FONTE, "mod/jsmd-herdr"), r).includes("jsmd-herdr-escritorio."))).toEqual([]);
  });
});

describe("a tecla de um plugin de pasta própria (validarTeclasDoPlugin)", () => {
  const m = { forma: "plugin", mod: "jsmd-herdr-escritorio", layout: { centro: [{ id: "escritorio" }] } };
  it("aceita os comandos do próprio mod e o centro do próprio bloco; recusa o resto", () => {
    expect(validarTeclasDoPlugin({ ...m, teclas: { "ctrl-alt-o": "jsmd-herdr.topo.centro:escritorio", "ctrl-alt-p": "jsmd-herdr-escritorio.x" } })).toEqual([]);
    expect(validarTeclasDoPlugin({ ...m, teclas: { "ctrl-alt-o": "jsmd-herdr.topo.centro:main" } })).not.toEqual([]);
    expect(validarTeclasDoPlugin({ ...m, teclas: { "ctrl-alt-o": "jsmd-herdr.topo.config" } })).not.toEqual([]);
    expect(validarTeclasDoPlugin({ ...m, teclas: { "ctrl-alt-o": 3 } })).not.toEqual([]);
    expect(validarTeclasDoPlugin({ forma: "embutido", teclas: { "ctrl-alt-6": "jsmd-herdr.topo.janela:portas" } })).toEqual([]);
  });
  it("revisão 4: o bloco do centro como objeto único (não lista) vale para a tecla e para o layout, como no validarLayoutDoPlugin", () => {
    const bloco = { id: "escritorio", type: "block", content: { mod: "jsmd-herdr-escritorio" } };
    expect(validarTeclasDoPlugin({ forma: "plugin", mod: "jsmd-herdr-escritorio", layout: { centro: bloco }, teclas: { "ctrl-alt-o": "jsmd-herdr.topo.centro:escritorio" } })).toEqual([]);
    const base = { id: "root", children: [{ id: "centro", type: "stack", children: [{ id: "main" }] }] };
    expect(centro(montarLayout(base, [{ id: "escritorio", layout: { centro: bloco } }]))).toEqual(["main", "escritorio"]);
  });
});

describe("instalar e remover o escritório", () => {
  it("a instalação padrão não o traz, nem a reinstalação de uma casa que já tinha o mod (migração)", () => {
    instalar({ casa });
    expect(existsSync(join(casa, "mods/jsmd-herdr-escritorio"))).toBe(false);
    expect(ler(casa, INDICE)).toContain("export const MODS = [];");
    const r = instalar({ casa });
    expect(r.plugins.migrados ?? []).not.toContain("escritorio");
    expect(existsSync(join(casa, "mods/jsmd-herdr-escritorio"))).toBe(false);
    expect(listarPlugins({ casa, env: { PATH: "", HOME: pasta("home") } }).disponiveis.find((p: any) => p.id === "escritorio")).toMatchObject({ forma: "plugin", instalado: false });
  });

  it("o plano mostra os arquivos, o bloco no centro, a tecla e o índice; nada é gravado", () => {
    instalar({ casa });
    writeFileSync(join(casa, "keys.json"), JSON.stringify({ "layout:jsmd-herdr-mod": {} }) + "\n");
    const antes = foto(casa);
    const plano: any = planejarPlugins({ casa, acao: "instalar", nomes: ["escritorio"] });
    expect(JSON.stringify(plano)).toContain("mods/jsmd-herdr-escritorio/main.js");
    expect(JSON.stringify(plano)).toContain("ctrl-alt-o");
    expect(foto(casa)).toEqual(antes);
  });

  it("instalar põe o bloco no fim da pilha centro, o MODS do índice e a tecla; remover devolve a casa byte a byte", () => {
    instalar({ casa });
    writeFileSync(join(casa, "keys.json"), JSON.stringify({ "layout:jsmd-herdr-mod": { "ctrl-,": "jsmd-herdr.topo.config" } }, null, 2) + "\n");
    const antes = foto(casa);
    instalarPlugins({ casa, nomes: ["escritorio"] });
    expect(centro(JSON.parse(ler(casa, LAYOUT)))).toEqual(["main", "geral", "escritorio"]);
    expect(ler(casa, INDICE)).toContain('export const MODS = ["jsmd-herdr-escritorio"];');
    expect(JSON.parse(ler(casa, "keys.json"))["layout:jsmd-herdr-mod"]["ctrl-alt-o"]).toBe("jsmd-herdr.topo.centro:escritorio");
    expect(arvore(join(casa, "mods/jsmd-herdr-escritorio"))).toEqual(arvore(join(FONTE, "mod/jsmd-herdr-escritorio")).filter((r) => !/\.d\.ts$|jsconfig\.json$/.test(r)));
    // o herdr deixa os tipos na pasta do mod com vista (pesquisa 6.15.6)
    writeFileSync(join(casa, "mods/jsmd-herdr-escritorio/gpui-kit.d.ts"), "// tipos");
    removerPlugins({ casa, nomes: ["escritorio"] });
    expect(foto(casa)).toEqual(antes);
  });

  it("com Portas e o editor instalados, instalar e remover o escritório não mexe neles", () => {
    instalar({ casa });
    instalarPlugins({ casa, nomes: ["portas", "editor"] });
    const antes = foto(casa);
    instalarPlugins({ casa, nomes: ["escritorio"] });
    expect(ler(casa, INDICE)).toContain('export const MODS = ["jsmd-herdr-editor","jsmd-herdr-escritorio"];');
    removerPlugins({ casa, nomes: ["escritorio"] });
    expect(foto(casa)).toEqual(antes);
  });
});

