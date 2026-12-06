// O contrato do plugin embutido e o registro (lib/plugins.js, D81): sem plugin, só o Claude; com os nossos, cada um no
// seu lugar; o que não segue o contrato fica fora sem derrubar o núcleo. E cada plugin do repositório diz no
// `plugin.json` (que o instalador lê sem importar código) o mesmo que o `plugin.js` registra.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { IDS_DOS_PLUGINS_NOSSOS, gerarIndice, montarRegistro } from "../../mod/agentshift/lib/plugins.js";
import pets from "../../mod/agentshift/plugins/pets/plugin.js";
import { TODOS } from "../plugins.ts";

const PASTA = join(import.meta.dirname, "../../mod/agentshift/plugins");

describe("montarRegistro", () => {
  it("sem plugin: só o Claude, sem equipe extra, sem confiança nem esperas", () => {
    const r = montarRegistro([]);
    expect(r.provedores.map((p: any) => p.id)).toEqual(["claude"]);
    expect(r.provedores[0]).toMatchObject({ nome: "Claude", programa: "icons/claude.svg", leitor: true, plugin: null });
    expect(r).toMatchObject({ plugins: [], erros: [], equipe: [], confianca: [], esperas: null });
  });

  it("com os nossos: provedores na posição de cada um, equipe, a confiança do codex e as esperas", () => {
    const r = montarRegistro([...TODOS].reverse());
    expect(r.erros).toEqual([]);
    expect(r.provedores.map((p: any) => p.id)).toEqual(["claude", "codex", "agy", "kiro", "grok", "deepseek", "cursor", "fireworks"]);
    expect(r.provedores.filter((p: any) => p.leitor).map((p: any) => p.id).sort()).toEqual(["agy", "claude", "codex", "deepseek", "grok", "kiro"]);
    expect(r.provedores.find((p: any) => p.id === "deepseek")).toMatchObject({ saldo: true, chave: { arquivo: "deepseek.key" } });
    expect(r.equipe.map((e: any) => e.programa).sort()).toEqual(["agy", "codex", "cursor", "kiro"]);
    expect(r.confianca.map((c: any) => [c.programa, c.folga])).toEqual([["codex", 1]]);
    expect(r.esperas?.plugin).toBe("esperas");
  });

  it("ícone do provedor no próprio plugin (icone): vira o caminho na casa; nome torto ou com pasta fica fora; programa do herdr-app vence", () => {
    const r = montarRegistro([
      { id: "um", provedores: [{ id: "um", icone: "um.svg" }, { id: "dois", icone: "../fora.svg" }, { id: "tres", icone: "a/b.svg" }, { id: "quatro", icone: "x.svg", programa: "icons/x.svg" }] },
    ]);
    const de = (id: string) => r.provedores.find((p: any) => p.id === id)?.programa;
    expect(de("um")).toBe("mods/agentshift/plugins/um/um.svg");
    expect([de("dois"), de("tres")]).toEqual([null, null]);
    expect(de("quatro")).toBe("icons/x.svg");
    const ds = montarRegistro(TODOS).provedores.find((p: any) => p.id === "deepseek");
    expect(ds?.programa).toBe("mods/agentshift/plugins/deepseek/deepseek.svg");
    expect(readFileSync(join(PASTA, "deepseek", "deepseek.svg"), "utf8")).toMatch(/^<svg[^>]*viewBox="0 0 24 24"/);
    expect(readFileSync(join(PASTA, "fireworks", "fireworks.svg"), "utf8")).toMatch(/^<svg[^>]*viewBox="0 0 24 24"/);
  });

  it("fundo: só `true` passa (ícone escuro que pede fundo claro no tema escuro); Grok, Cursor e Fireworks pedem", () => {
    const r = montarRegistro([{ id: "um", provedores: [{ id: "a", fundo: true }, { id: "b", fundo: "sim" }, { id: "c" }] }]);
    expect(r.provedores.filter((p: any) => p.fundo).map((p: any) => p.id)).toEqual(["a"]);
    const comFundo = montarRegistro(TODOS).provedores.filter((p: any) => p.fundo).map((p: any) => p.id).sort();
    expect(comFundo).toEqual(["cursor", "fireworks", "grok"]);
  });

  it("tolerante: lixo, id repetido, provedor sem id ou que toma o Claude e equipe sem argv ficam fora, com o motivo", () => {
    const r = montarRegistro([
      null, 3, { id: "X maiúsculo" },
      { id: "um", provedores: [{ id: "um", nome: "Um" }, { nome: "sem id" }, { id: "claude" }], equipe: [{ programa: "um", padrao: {} }] },
      { id: "um", provedores: [{ id: "dois" }] },
      { default: { id: "tres", provedores: [{ id: "um" }, { id: "tres", posicao: -1 }] } },
    ]);
    expect(r.plugins.map((p: any) => p.id)).toEqual(["um", "tres"]);
    expect(r.provedores.map((p: any) => p.id)).toEqual(["claude", "tres", "um"]);
    expect(r.equipe).toEqual([]);
    expect(r.erros.length).toBeGreaterThanOrEqual(6);
  });
});

describe("gerarIndice", () => {
  it("um import estático por plugin, sem import() dinâmico (D46); vazio exporta a lista vazia; ids inválidos e repetidos saem", () => {
    expect(gerarIndice([])).toContain("export const PLUGINS = [];");
    const t = gerarIndice(["codex", "meu-plugin", "codex", "../fora", "X"]);
    expect(t).toContain('import p_codex from "./codex/plugin.js";');
    expect(t).toContain('import p_meu_plugin from "./meu-plugin/plugin.js";');
    expect(t).toContain("export const PLUGINS = [p_codex, p_meu_plugin];");
    expect(t).not.toContain("import(");
    expect(t).not.toContain("fora");
  });
});

describe("os plugins do repositório", () => {
  const pastas = readdirSync(PASTA, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();

  const doRepositorio = [...TODOS, pets];

  it("o catálogo inclui pets, que os testes da barra ligam só quando pedem", () => {
    expect(pastas).toEqual(["agy", "codex", "cursor", "deepseek", "esperas", "fireworks", "grok", "kiro", "pets", "portas"]);
    expect(doRepositorio.map((p) => p.id).sort()).toEqual(pastas);
    expect(TODOS.map((p) => p.id)).not.toContain("pets");
    expect([...IDS_DOS_PLUGINS_NOSSOS].sort()).toEqual(pastas.filter((p) => p !== "esperas" && p !== "portas" && p !== "pets"));
  });

  it.each(pastas)("%s: o plugin.json diz o mesmo que o plugin.js", (id) => {
    const m = JSON.parse(readFileSync(join(PASTA, id, "plugin.json"), "utf8"));
    const p: any = doRepositorio.find((x) => x.id === id);
    expect(m).toMatchObject({ id, nome: p.nome, forma: "embutido" });
    expect(typeof m.descricao).toBe("string");
    expect(m.provedores).toEqual((p.provedores ?? []).map((x: any) => x.id));
    expect(m.programas).toEqual((p.equipe ?? []).map((x: any) => x.programa));
    expect(m.delegate).toBe((p.provedores ?? []).some((x: any) => x.agente));
    // plugin com tela (MP-b): o bloco do layout e a tecla do plugin.json batem com as janelas do plugin.js
    expect((m.layout?.janelas ?? []).map((b: any) => b.id)).toEqual((p.janelas ?? []).map((j: any) => j.id));
    expect(m.teclas ?? {}).toEqual(Object.fromEntries((p.janelas ?? []).filter((j: any) => j.tecla).map((j: any) => [j.tecla, `agentshift.topo.janela:${j.id}`])));
  });

  it("plugin sem vista não importa a plataforma (só o que o contrato passa, ctx); só o arquivo de vista do plugin com tela importa", () => {
    for (const id of pastas) {
      const comTela = Boolean((doRepositorio.find((x) => x.id === id) as any)?.vistas);
      for (const f of readdirSync(join(PASTA, id)).filter((x) => x.endsWith(".js"))) {
        const texto = readFileSync(join(PASTA, id, f), "utf8");
        if (comTela && f === "vista.js") continue; // a exceção do AGENTS.md: a vista do plugin importa como qualquer vista
        if (id === "pets" && ["carta.js", "colecao-vista.js"].includes(f)) continue; // os dois overlays do plugin
        expect(texto, `${id}/${f}`).not.toMatch(/from "(herdr|gpui-kit|gpui-base)"/);
      }
    }
  });
});
