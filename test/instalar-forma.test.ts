// "Mod à parte" virou plugin de pasta própria (usuário, 2026-12-06): a forma gravada passa de "mod" a "plugin". O
// registro de uma casa instalada antes ainda diz "mod" e tem de ser lido como "plugin", sem perder o plugin.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { formaDoRegistro, lerRegistroDosPlugins } from "../instalar.ts";

const pastas: string[] = [];
afterEach(() => {
  for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true });
});

describe("formaDoRegistro", () => {
  it('"mod" (o nome antigo) e "plugin" são a mesma forma; "terceiro" fica; o resto é embutido', () => {
    expect(formaDoRegistro("mod")).toBe("plugin");
    expect(formaDoRegistro("plugin")).toBe("plugin");
    expect(formaDoRegistro("terceiro")).toBe("terceiro");
    expect(formaDoRegistro("embutido")).toBe("embutido");
    expect(formaDoRegistro(undefined)).toBe("embutido");
    expect(formaDoRegistro("outra")).toBe("embutido");
  });
});

describe("lerRegistroDosPlugins numa casa de antes da troca", () => {
  it('o editor gravado com forma "mod" volta como "plugin", com o mod e os arquivos dele', () => {
    const casa = mkdtempSync(join(tmpdir(), "as-forma-"));
    pastas.push(casa);
    mkdirSync(join(casa, "data/jsmd-herdr-mod"), { recursive: true });
    const hash = "a".repeat(64);
    writeFileSync(join(casa, "data/jsmd-herdr-mod/plugins.json"), JSON.stringify({
      versao: 1,
      plugins: { editor: { nome: "Editor", forma: "mod", mod: "jsmd-herdr-editor" } },
      arquivos: { "mods/jsmd-herdr-editor/main.js": { dono: "editor", hash } },
    }));
    const { registro, existe, ilegivel } = lerRegistroDosPlugins(casa);
    expect({ existe, ilegivel }).toEqual({ existe: true, ilegivel: false });
    expect(registro.plugins.editor).toMatchObject({ forma: "plugin", mod: "jsmd-herdr-editor" });
    expect(registro.arquivos["mods/jsmd-herdr-editor/main.js"]).toEqual({ dono: "editor", hash });
  });
});
