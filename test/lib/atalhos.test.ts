// Porte dos testes do `atalhos.js` do `as-atalhos` (main), adaptados à seção `layout:agentshift-mod` e aos comandos
// `agentshift.topo.*` derivados de `TECLAS`.
import { describe, expect, it } from "vitest";
import * as lib from "../../mod/agentshift/lib/atalhos.js";
import { ACOES, SECAO, TECLAS } from "../../mod/agentshift/lib/teclas.js";

const ORIGINAL = {
  global: { "alt-left": "pane.go:left", "ctrl-shift-n": "space.new" },
  terminal: { "ctrl-shift-c": "terminal.copy", "ctrl-left": "send:\u001bb" },
  "mod:editor": { "ctrl-s": "editor.save" },
};

describe("atalhos.js", () => {
  it("tecla legível, ação em texto e de volta, seções em ordem com as fixas", () => {
    expect(lib.teclaLegivel("ctrl-shift-k")).toBe("Ctrl+Shift+K");
    expect(lib.teclaLegivel("alt-left")).toBe("Alt+←");
    expect(lib.teclaLegivel("ctrl--")).toBe("Ctrl+-");
    expect(lib.teclaLegivel("ctrl-,")).toBe("Ctrl+,");
    expect(lib.teclaLegivel("ctrl-k ctrl-s")).toBe("Ctrl+K Ctrl+S");
    expect(lib.lerAcao(' {"command": "layout.toggle", "args": {"id": "panel"}} ')).toEqual({ command: "layout.toggle", args: { id: "panel" } });
    expect(lib.lerAcao("{ruim")).toBeNull();
    expect(lib.lerAcao(lib.acaoTexto("send:\u001bb"))).toBe("send:\u001bb"); // ida e volta do ESC
    expect(lib.lerAcao("")).toBeNull();
    expect(lib.normalizarTecla(" Ctrl-Shift-K ")).toBe("ctrl-shift-K");
    expect(lib.secoes(ORIGINAL).map((s: any) => s.secao)).toEqual([SECAO, "global", "terminal", "mod:editor"]);
    expect(lib.lerKeys("[]").ok).toBe(false);
    expect(lib.lerKeys(null)).toEqual({ ok: true, keys: {} });
    expect(lib.nomeDaSecao(SECAO)).toContain("agentshift-mod");
  });

  it("definir troca no lugar, substitui a tecla repetida e não mexe nas outras seções", () => {
    const k = lib.definir(ORIGINAL, "global", "alt-left", "alt-h", "agentshift.topo.geral");
    expect(Object.keys(k.global)).toEqual(["alt-h", "ctrl-shift-n"]);
    expect(k.terminal).toBe(ORIGINAL.terminal);
    const dup = lib.definir(ORIGINAL, "global", null, "ctrl-shift-n", "tab.new");
    expect(dup.global).toEqual({ "alt-left": "pane.go:left", "ctrl-shift-n": "tab.new" });
    expect(lib.definir({}, SECAO, null, "ctrl-space", "agentshift.topo.precisa")).toEqual({ [SECAO]: { "ctrl-space": "agentshift.topo.precisa" } });
    expect(lib.remover({ a: { x: "1" } }, "a", "x")).toEqual({});
  });

  it("avisa tecla repetida, Ctrl + letra do terminal e comando desconhecido", () => {
    const cmds = [{ name: "space.new" }];
    expect(lib.avisos(ORIGINAL, "global", null, "ctrl-shift-n", "space.new", cmds)).toEqual(["substitui Ctrl+Shift+N → space.new"]);
    expect(lib.avisos(ORIGINAL, "global", null, "ctrl-r", "space.new", cmds)).toEqual(["Ctrl+R deixa de chegar aos programas do terminal"]);
    expect(lib.avisos(ORIGINAL, "global", null, "f5", "sumiu", cmds)).toEqual(["comando desconhecido: sumiu"]);
    expect(lib.avisos(ORIGINAL, "global", null, "f5", "agentshift.topo.geral", cmds)).toEqual([]);
    expect(lib.avisos(ORIGINAL, "global", "ctrl-shift-n", "ctrl-shift-n", "space.new", cmds)).toEqual([]);
  });

  it("filtra por tecla, ação e seção; sugere por nome antes de descrição", () => {
    expect(lib.filtrar(lib.secoes(ORIGINAL), "editor.save").map((s: any) => s.secao)).toEqual(["mod:editor"]);
    expect(lib.filtrar(lib.secoes(ORIGINAL), "")).toHaveLength(4);
    expect(lib.filtrar(lib.secoes(ORIGINAL), "space.new")[0].linhas).toHaveLength(1);
    const s = lib.sugestoes("agentshift.topo.nov", [{ name: "x", about: "agentshift.topo.nov" }]);
    expect(s[0].name).toBe("agentshift.topo.novo-espaco");
    expect(lib.sugestoes("", [])).toEqual([]);
  });
});

describe("comandos do mod", () => {
  it("todo comando de TECLAS tem frase própria e vira comando conhecido", () => {
    for (const acao of ACOES) expect((lib.SOBRE_DAS_ACOES as Record<string, string>)[acao], acao).toBeTruthy();
    const nomes = lib.COMANDOS_DO_MOD.map((c: any) => c.name);
    for (const c of Object.values(TECLAS)) expect(nomes).toContain(String(c).split(":")[0]);
    expect(lib.COMANDOS_DO_MOD.every((c: any) => c.about)).toBe(true);
    expect(lib.sobre("agentshift.topo.espaco:3")).toContain("espaço");
    expect(lib.sobre("send:x")).toContain("Digita");
    expect(lib.avisos({}, SECAO, null, "f5", "agentshift.topo.painel", [])).toEqual([]);
  });
});
