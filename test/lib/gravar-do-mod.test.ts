// O ajudante único de "gravar criando a pasta" (gestor-do-mod.js e a Entrada usam o mesmo), com o calço do herdr.
import { beforeEach, describe, expect, it } from "vitest";
import { fx, zerar } from "../calco/herdr.js";
import { gravarCriandoPasta } from "../../mod/jsmd-herdr/lib/gravar-do-mod.js";

beforeEach(() => zerar());

describe("gravarCriandoPasta", () => {
  it("arquivo novo numa pasta que falta: mkdir -p -- com prazo, e grava de novo", async () => {
    let falhou = false;
    const base = fx.chamadas.writeTextFile;
    fx.conferirEsperado = false;
    fx.gravar = async () => {
      if (!falhou) {
        falhou = true;
        throw new Error("No such file or directory");
      }
    };
    await gravarCriandoPasta("/c/data/x/y.md", "oi");
    expect(fx.chamadas.exec).toEqual([{ comando: "mkdir", args: ["-p", "--", "/c/data/x"], opcoes: { timeout: 5000 } }]);
    expect(base.map((w: any) => w.caminho)).toEqual(["/c/data/x/y.md", "/c/data/x/y.md"]);
  });
  it("gravação com esperado (arquivo que existe) que falha: o erro sobe, sem mkdir", async () => {
    fx.gravar = async () => {
      throw new Error("stale snapshot");
    };
    await expect(gravarCriandoPasta("/c/a.json", "x", "antes")).rejects.toThrow("stale");
    expect(fx.chamadas.exec).toEqual([]);
  });
  it("é o único lugar do mod que cria pasta para gravar", async () => {
    const { readFileSync, readdirSync } = await import("node:fs");
    const { join } = await import("node:path");
    const mod = join(import.meta.dirname, "../../mod/jsmd-herdr");
    const com = readdirSync(mod, { recursive: true, withFileTypes: true })
      .filter((d) => d.isFile() && d.name.endsWith(".js"))
      .map((d) => join(d.parentPath, d.name))
      .filter((f) => /exec\("mkdir"/.test(readFileSync(f, "utf8")))
      .map((f) => f.slice(mod.length + 1));
    expect(com).toEqual(["lib/gravar-do-mod.js"]);
  });
});
