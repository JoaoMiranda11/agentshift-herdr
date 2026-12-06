import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { JANELAS } from "../../mod/agentshift/lib/janela.js";
import { ACOES } from "../../mod/agentshift/lib/teclas.js";

const mod = JSON.parse(readFileSync(new URL("../../mod/agentshift/mod.json", import.meta.url), "utf8"));
const entradas: { title: string; command: string; args?: unknown; group?: string; words?: string }[] = mod.palette;

// Comandos do app aceitos com `args` (guia do herdr-app, seção de comandos); hoje a paleta não usa nenhum.
const DO_APP = new Set(["mod.open", "tab.new", "app.settings", "layout.select"]);

describe("mod.json: paleta", () => {
  it("é JSON válido com entradas bem formadas e sem repetir", () => {
    expect(Array.isArray(entradas)).toBe(true);
    const pares = entradas.map((e) => `${e.command}|${JSON.stringify(e.args ?? null)}`);
    expect(new Set(pares).size).toBe(pares.length);
    expect(new Set(entradas.map((e) => e.title)).size).toBe(entradas.length);
    for (const e of entradas) {
      expect(e.title.trim().length).toBeGreaterThan(3);
      expect(e.group).not.toBe("Recent"); // reservado pelo herdr
      expect(typeof (e.words ?? "")).toBe("string");
    }
  });

  it("cada entrada chama um comando que existe: o nosso (ACOES) ou um do app com argumentos", () => {
    for (const e of entradas) {
      if (e.command.startsWith("agentshift.")) {
        expect(e.args, `${e.command}: comando do mod não leva args`).toBeUndefined();
        const acao = e.command.replace(/^agentshift\.topo\./, "").split(":")[0];
        expect(e.command.startsWith("agentshift.topo."), e.command).toBe(true);
        expect(ACOES, e.command).toContain(acao);
      } else expect(DO_APP.has(e.command), e.command).toBe(true);
    }
  });

  it("tem as ações pedidas: configurações, visão geral, novo espaço, todas, próximo escopo, voltar, avançar, trocar, nova pasta e cada janela", () => {
    const comandos = entradas.map((e) => e.command);
    for (const c of ["config", "geral", "novo-espaco", "todas", "escopo-seguinte", "voltar", "avancar", "trocar", "nova-pasta"]) expect(comandos).toContain(`agentshift.topo.${c}`);
    for (const j of JANELAS) expect(comandos).toContain(`agentshift.topo.janela:${j.id}`);
  });
});
