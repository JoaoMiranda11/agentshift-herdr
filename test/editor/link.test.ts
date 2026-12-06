// `arquivo:linha` clicado no terminal abre a aba certa: o editor já aberto no espaço recebe o pedido; sem editor,
// nasce uma aba nova com o arquivo nos props. Depois, o editor montado atende e vai à linha.
import { describe, expect, it } from "vitest";
import { fx } from "../calco/herdr.js";
import { handleLink } from "../../mod/jsmd-herdr-editor/link.js";
import { PEDIDO } from "../../mod/jsmd-herdr-editor/lib/links.js";
import { abrirEditor, assentarTudo, inicioDaLinha, linhas } from "./ajuda.ts";

const origem = { terminal: "term1", machine: null, cwd: "/r", pane: "p1", tab: "t1", space: "s1" };
const clique = (raw: string, path: string | null, line?: number) => ({ link: { kind: "file" as const, raw, path, ...(line ? { line } : {}) }, source: origem });

describe("handleLink", () => {
  it("editor no espaço: pedido em shared para a aba dele, e a aba é selecionada", async () => {
    fx.arquivos["/r/src/a.ts"] = linhas(40);
    fx.espacos = [{ id: "s1", tabs: [{ id: "t1", active: true }, { id: "t2", active: false }] }];
    fx.paineis = [{ pane: "p1", tab: "t1", mod: undefined }, { pane: "p9", tab: "t2", mod: "jsmd-herdr-editor" }];
    expect(await handleLink(clique("src/a.ts:30", "/r/src/a.ts", 30))).toBe("handled");
    expect(fx.compartilhado[PEDIDO]).toMatchObject({ tab: "t2", caminho: "/r/src/a.ts", linha: 30, maquina: null });
    expect(fx.chamadas.run).toEqual([{ nome: "tab.select", args: { id: "t2" } }]);

    // o editor da aba t2 aparece e atende; o pedido sai de shared
    fx.focado = { space: "s1", tab: "t2", pane: "p9" };
    const m = await abrirEditor({ id: "ed-link" });
    await m.avancar(500);
    await assentarTudo(m);
    await m.avancar(500);
    const d = m.vista.doc();
    expect(d.path).toBe("/r/src/a.ts");
    expect(d.state.selected_range().start).toBe(inicioDaLinha(linhas(40), 30));
    expect(fx.compartilhado[PEDIDO]).toBeNull();
  });

  it("o editor de outra aba não pega o pedido", async () => {
    fx.arquivos["/r/a.ts"] = "x\n";
    fx.compartilhado[PEDIDO] = { tab: "t2", caminho: "/r/a.ts", linha: 1, em: Date.now() };
    fx.focado = { space: "s1", tab: "t7", pane: "p7" };
    const m = await abrirEditor({ id: "ed-outro" });
    expect(m.vista.docs).toEqual([]);
    expect(fx.compartilhado[PEDIDO]).not.toBeNull();
  });

  it("sem editor no espaço: aba nova com id nosso e o arquivo nos props, que abre na linha", async () => {
    fx.arquivos["/r/b.ts"] = linhas(20);
    fx.espacos = [{ id: "s1", tabs: [{ id: "t1", active: true }] }];
    fx.paineis = [{ pane: "p1", tab: "t1" }];
    expect(await handleLink(clique("b.ts:7", "/r/b.ts", 7))).toBe("handled");
    const novo = fx.chamadas.run.find((c: any) => c.nome === "tab.new")!.args;
    expect(novo).toMatchObject({ mod: "jsmd-herdr-editor", name: "b.ts", space: "s1", props: { caminho: "/r/b.ts", linha: 7, maquina: null } });
    expect(novo.props.id).toMatch(/^ed-/);

    const m = await abrirEditor(novo.props);
    await m.avancar(500);
    expect(m.vista.doc().state.selected_range().start).toBe(inicioDaLinha(linhas(20), 7));
  });

  it("pasta, arquivo que não existe, binário e terminal fora de aba passam adiante", async () => {
    fx.espacos = [{ id: "s1", tabs: [{ id: "t1", active: true }] }];
    fx.paineis = [];
    expect(await handleLink(clique("nada.ts:3", "/r/nada.ts", 3))).toBe("pass");
    fx.arquivos["/r/x.zip"] = "z";
    expect(await handleLink(clique("x.zip", "/r/x.zip"))).toBe("pass");
    fx.arquivos["/r/a.ts"] = "a";
    expect(await handleLink({ link: { kind: "file", raw: "a.ts", path: "/r/a.ts" }, source: { ...origem, tab: null } })).toBe("pass");
    fx.responder = () => { throw new Error("máquina fora"); };
    expect(await handleLink(clique("a.ts", "/r/a.ts"))).toBe("pass");
    expect(fx.chamadas.run).toEqual([]);
  });
});
