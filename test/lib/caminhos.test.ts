import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ARQUIVO_DO_NODE, DADOS, PASTAS_DE_DADOS, SCRIPT_DE_TICKETS, caminhosDe } from "../../mod/jsmd-herdr/lib/caminhos.js";
import { PASTAS_DE_DADOS as DO_INSTALADOR } from "../../instalar.ts";

describe("lib/caminhos.js", () => {
  it("deriva os caminhos da casa (com ou sem barra no fim)", () => {
    for (const casa of ["/c", "/c/"]) {
      const c = caminhosDe(casa);
      expect(c.dados).toBe(`/c/${DADOS}`);
      expect(c.epicosDaPasta("p1")).toBe("/c/data/jsmd-herdr-mod/epicos/p1");
      expect(c.epicosDaPasta(null)).toBe("/c/data/jsmd-herdr-mod/epicos");
      expect(c.entrada).toBe("/c/data/jsmd-herdr-mod/entrada");
      expect(c.orientacoesDaPasta("p1")).toBe("/c/data/jsmd-herdr-mod/orientacoes/p1");
      expect(c.relatos).toBe("/c/data/jsmd-herdr-mod/relatos");
      expect(c.tmp).toBe("/c/data/jsmd-herdr-mod/tmp");
      expect(c.node).toBe(`/c/${ARQUIVO_DO_NODE}`);
      expect(c.tickets).toBe(`/c/${SCRIPT_DE_TICKETS}`);
    }
  });
  it("o instalador cria as mesmas pastas de dados", () => {
    expect(DO_INSTALADOR).toEqual(PASTAS_DE_DADOS);
  });
  it("nenhum módulo do mod escreve a pasta de dados à mão (só caminhos.js a conhece)", () => {
    const mod = join(import.meta.dirname, "../../mod/jsmd-herdr");
    const arquivos = readdirSync(mod, { recursive: true, withFileTypes: true }).filter((d) => d.isFile() && /\.(m?js)$/.test(d.name));
    const acusados = arquivos
      .map((d) => join(d.parentPath, d.name))
      .filter((f) => !f.endsWith("lib/caminhos.js"))
      .filter((f) => readFileSync(f, "utf8").split("\n").some((l) => !/^\s*(\/\/|\*|\/\*\*)/.test(l) && /data\/jsmd-herdr-mod\b/.test(l)));
    expect(acusados.map((f) => f.slice(mod.length + 1))).toEqual([]);
  });
});
