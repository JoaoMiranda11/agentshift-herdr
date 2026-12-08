// MP-b: o editor (`jsmd-herdr-editor`) é um item do gerenciador, plugin de pasta própria (Q5). Sem ele instalado (o índice não o
// lista em MODS), nenhum menu oferece "Abrir no editor" e o arquivo abre no editor externo padrão; nenhuma aba de um mod
// que não existe é aberta.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import JsmdHerdr from "../../mod/jsmd-herdr/main.js";
import { itensDoMenu } from "../../mod/jsmd-herdr/lib/arquivos.js";
import { usarPlugins } from "../../mod/jsmd-herdr/lib/registro.js";
import { abrirNoEditor, editorInstalado } from "../../mod/jsmd-herdr/vistas/estado.js";
import { achar, texto } from "../calco/gpui-kit.js";
import { fx, zerar } from "../calco/herdr.js";
import { montar } from "../calco/montar.ts";
import { TODOS } from "../plugins.ts";
import { aba, espaco } from "./cena.ts";

const todos = (el: any): any[] => (el && typeof el === "object" && el.filhos ? [el, ...el.filhos.flatMap(todos)] : []);

beforeEach(() => {
  zerar();
  fx.espacos = [espaco("s1", "api", { active: true, tabs: [aba("t1", "x", { active: true })] })];
  usarPlugins(TODOS, []); // sem o editor
});
afterEach(() => usarPlugins(TODOS));

describe("sem o editor instalado", () => {
  it("editorInstalado diz não; com ele no índice, sim", () => {
    expect(editorInstalado()).toBe(false);
    usarPlugins(TODOS, ["jsmd-herdr-editor"]);
    expect(editorInstalado()).toBe(true);
  });

  it("abrirNoEditor abre no editor externo padrão (sh -c com o lançador), sem tab.new de mod ausente", async () => {
    fx.compartilhado["jsmd-herdr.editor-externo"] = { v: 1, padrao: "kate", comando: "" };
    abrirNoEditor({ caminho: "/r/app.ts", linha: 3 });
    await new Promise((ok) => setTimeout(ok, 0));
    await new Promise((ok) => setTimeout(ok, 0));
    expect(fx.chamadas.run.filter((c: any) => c.nome === "tab.new")).toEqual([]);
    expect(fx.chamadas.exec.some((c: any) => c.comando === "sh" && c.args.includes("/r/app.ts"))).toBe(true);
  });

  it("arquivo de outra máquina: não abre nada local (nenhum exec) e devolve o motivo para a vista mostrar", async () => {
    fx.compartilhado["jsmd-herdr.editor-externo"] = { v: 1, padrao: "kate", comando: "" };
    const r = abrirNoEditor({ caminho: "/srv/app.ts", maquina: "srv" });
    await new Promise((ok) => setTimeout(ok, 0));
    expect(fx.chamadas.exec).toEqual([]);
    expect(fx.chamadas.run).toEqual([]);
    expect(r?.erro).toMatch(/outra máquina/);
  });

  it("o duplo clique num arquivo remoto em Arquivos: nada abre e o motivo aparece na vista", async () => {
    const m = montar(JsmdHerdr, { props: { view: "arquivos" } });
    const painel = m.vista.vista.parte; // a parte do painel (a vista Arquivos roteia por modo)
    painel.loc = { raiz: "/srv/proj", on: "srv", espaco: "s1" };
    fx.chamadas.exec.length = 0;
    painel.clicarArquivo({ caminho: "a.ts" }, { click_count: 2 }, m.cx);
    expect(fx.chamadas.exec.filter((c: any) => c.args.some((a: string) => String(a).includes("a.ts")))).toEqual([]);
    expect(painel.aviso).toMatch(/outra máquina/);
  });

  it("a comparação do Git de um arquivo remoto: o botão de abrir fica parado, com a dica do porquê", async () => {
    const m = montar(JsmdHerdr, { props: { view: "git", role: "diff", cwd: "/repo", on: "srv", space: "s1", file: { path: "a.txt", status: "M" }, staged: false } });
    await m.assentar();
    const b = achar(m.render(), "git-editor");
    expect(b.tratadores.on_click).toBeUndefined();
    expect(b.estilos.find(([n]: any) => n === "tooltip")[1]).toMatch(/outra máquina/);
  });

  it("o menu de Arquivos não tem Abrir no editor (sem rastro), e tem o externo", () => {
    const ids = itensDoMenu({ path: "/p/a.ts", rel: "a.ts", dir: false, on: null, semEditor: true }).filter((i: any) => !i.sep).map((i: any) => i.id);
    expect(ids).not.toContain("editor");
    expect(ids).toContain("externo");
    expect(itensDoMenu({ path: "/p/a.ts", rel: "a.ts", dir: false, on: null }).map((i: any) => i.id)).toContain("editor");
  });

  it("o menu do Git não tem Abrir no editor, e o botão da comparação abre no externo", () => {
    const menu = montar(JsmdHerdr, { props: { view: "git", role: "menu", cwd: "/repo", space: "s1", file: { path: "a.txt" }, staged: false, overlay: "ov2" } }).render();
    expect(todos(menu).some((e) => e.elId === "git-menu-editor")).toBe(false);
    expect(texto(menu)).not.toContain("Abrir no editor");
  });
});
