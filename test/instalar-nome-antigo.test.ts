// A casa instalada com o nome antigo (agentshift, até 2026-12-06) passa ao nome novo antes de qualquer instalação:
// pastas, registros e teclas mudam de nome sem perder o que é do usuário nem o que o instalador sabe ser dele.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { instalar, migrarNomeAntigo } from "../instalar.ts";

const sha = (t: string) => createHash("sha256").update(t).digest("hex");
const RAIZ = process.env.XDG_RUNTIME_DIR || tmpdir();
let apagar: string[] = [];
afterEach(() => {
  for (const p of apagar) rmSync(p, { recursive: true, force: true });
  apagar = [];
});
const pasta = (nome: string) => {
  const p = mkdtempSync(join(RAIZ, `as-${nome}-`));
  apagar.push(p);
  return p;
};
const escrever = (base: string, rel: string, texto: string) => {
  mkdirSync(dirname(join(base, rel)), { recursive: true });
  writeFileSync(join(base, rel), texto);
};
const ler = (base: string, rel: string) => readFileSync(join(base, rel), "utf8");
const json = (base: string, rel: string) => JSON.parse(ler(base, rel));

/** Uma casa como a do usuário antes do renome: o núcleo, o editor, o layout, os dados e as teclas com o nome antigo. */
function casaAntiga(): string {
  const casa = pasta("casa-antiga");
  escrever(casa, "mods/agentshift/main.js", "main antigo");
  escrever(casa, "mods/agentshift-editor/main.js", "editor antigo");
  escrever(casa, "layouts/agentshift-mod.json", '{"layout":"antigo"}');
  escrever(casa, "layouts/.state/agentshift-mod.json", JSON.stringify({ nodes: { janelas: { active: "contas" } }, file: { type: "block", content: { mod: "agentshift", props: { view: "barra" } } } }));
  escrever(casa, "data/agentshift-mod/instalado.json", JSON.stringify({ versao: 1, arquivos: { "mods/agentshift/main.js": sha("main antigo"), "layouts/agentshift-mod.json": sha('{"layout":"antigo"}') } }));
  escrever(casa, "data/agentshift-mod/plugins.json", JSON.stringify({
    versao: 1,
    plugins: { editor: { forma: "mod", mod: "agentshift-editor" } },
    arquivos: { "mods/agentshift-editor/main.js": { dono: "editor", hash: sha("editor antigo") } },
  }));
  escrever(casa, "data/agentshift-mod/epicos/p-1/e.md", "épico do usuário");
  escrever(casa, "data/agentshift/cliques/a", "clique");
  escrever(casa, "data/agentshift-editor/ed-1.json", "{}");
  escrever(casa, "keys.json", JSON.stringify({
    "layout:agentshift-mod": { "ctrl-k": "agentshift.topo.trocar", "ctrl-e": "agentshift-editor.salvar" },
    global: { "ctrl-q": "quit" },
  }));
  return casa;
}

describe("migrarNomeAntigo", () => {
  it("leva pastas, registros e teclas ao nome novo, com os hashes e os dados do usuário", () => {
    const casa = casaAntiga();
    const feito = migrarNomeAntigo(casa);

    expect(feito).toEqual(expect.arrayContaining(["mods/agentshift → mods/jsmd-herdr", "data/agentshift-mod → data/jsmd-herdr-mod", "keys.json"]));
    for (const velho of ["mods/agentshift", "mods/agentshift-editor", "layouts/agentshift-mod.json", "data/agentshift-mod", "data/agentshift", "data/agentshift-editor"])
      expect(existsSync(join(casa, velho)), velho).toBe(false);
    expect(ler(casa, "mods/jsmd-herdr/main.js")).toBe("main antigo");
    expect(ler(casa, "mods/jsmd-herdr-editor/main.js")).toBe("editor antigo");
    expect(ler(casa, "layouts/jsmd-herdr-mod.json")).toBe('{"layout":"antigo"}');
    expect(ler(casa, "data/jsmd-herdr-mod/epicos/p-1/e.md")).toBe("épico do usuário");
    expect(ler(casa, "data/jsmd-herdr/cliques/a")).toBe("clique");
    expect(ler(casa, "data/jsmd-herdr-editor/ed-1.json")).toBe("{}");
    expect(json(casa, "layouts/.state/jsmd-herdr-mod.json")).toEqual({ nodes: { janelas: { active: "contas" } }, file: { type: "block", content: { mod: "jsmd-herdr", props: { view: "barra" } } } });

    expect(json(casa, "data/jsmd-herdr-mod/instalado.json").arquivos).toEqual({
      "mods/jsmd-herdr/main.js": sha("main antigo"),
      "layouts/jsmd-herdr-mod.json": sha('{"layout":"antigo"}'),
    });
    const plugins = json(casa, "data/jsmd-herdr-mod/plugins.json");
    expect(plugins.plugins.editor.mod).toBe("jsmd-herdr-editor");
    expect(plugins.arquivos).toEqual({ "mods/jsmd-herdr-editor/main.js": { dono: "editor", hash: sha("editor antigo") } });

    expect(json(casa, "keys.json")).toEqual({
      "layout:jsmd-herdr-mod": { "ctrl-k": "jsmd-herdr.topo.trocar", "ctrl-e": "jsmd-herdr-editor.salvar" },
      global: { "ctrl-q": "quit" },
    });
  });

  it("rodar de novo não muda nada", () => {
    const casa = casaAntiga();
    migrarNomeAntigo(casa);
    const teclas = ler(casa, "keys.json");
    expect(migrarNomeAntigo(casa)).toEqual([]);
    expect(ler(casa, "keys.json")).toBe(teclas);
  });

  it("não sobrescreve o que já existe com o nome novo e avisa", () => {
    const casa = casaAntiga();
    escrever(casa, "mods/jsmd-herdr/main.js", "já novo");
    const feito = migrarNomeAntigo(casa);
    expect(ler(casa, "mods/jsmd-herdr/main.js")).toBe("já novo");
    expect(ler(casa, "mods/agentshift/main.js")).toBe("main antigo");
    expect(feito).toContain("mods/agentshift ficou: mods/jsmd-herdr já existe");
  });

  it("casa sem o nome antigo: nada a fazer", () => {
    const casa = pasta("casa-nova");
    escrever(casa, "keys.json", '{"global":{"ctrl-q":"quit"}}');
    expect(migrarNomeAntigo(casa)).toEqual([]);
    expect(ler(casa, "keys.json")).toBe('{"global":{"ctrl-q":"quit"}}');
  });

  it("depois da migração, a instalação atualiza o que era nosso e intacto (o registro segue valendo)", () => {
    const casa = casaAntiga();
    migrarNomeAntigo(casa);
    const fonte = pasta("fonte");
    escrever(fonte, "mod/jsmd-herdr/main.js", "main novo");
    escrever(fonte, "mod/jsmd-herdr/mod.json", '{"name":"jsmd-herdr"}');
    const r = instalar({ casa, fonte });
    expect(r.atualizados).toContain("mods/jsmd-herdr/main.js");
    expect(ler(casa, "mods/jsmd-herdr/main.js")).toBe("main novo");
  });

  it("o link_handlers que o herdr-app pôs com o nome antigo do editor vira o novo, sem repetir", () => {
    const casa = pasta("casa-links");
    const antigo = JSON.stringify({ layout: "antigo", link_handlers: ["agentshift-editor", "outro-mod"] });
    escrever(casa, "mods/agentshift/main.js", "main antigo");
    escrever(casa, "layouts/agentshift-mod.json", antigo);
    escrever(casa, "data/agentshift-mod/instalado.json", JSON.stringify({ versao: 1, arquivos: { "mods/agentshift/main.js": sha("main antigo"), "layouts/agentshift-mod.json": sha(antigo) } }));
    migrarNomeAntigo(casa);
    const fonte = pasta("fonte-links");
    escrever(fonte, "mod/jsmd-herdr/main.js", "main novo");
    escrever(fonte, "mod/jsmd-herdr/mod.json", '{"name":"jsmd-herdr"}');
    escrever(fonte, "layouts/jsmd-herdr-mod.json", JSON.stringify({ layout: "novo" }));
    instalar({ casa, fonte });
    expect(json(casa, "layouts/jsmd-herdr-mod.json").link_handlers).toEqual(["jsmd-herdr-editor", "outro-mod"]);
  });
});
