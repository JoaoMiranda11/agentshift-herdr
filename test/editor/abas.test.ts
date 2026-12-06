// As abas de arquivos: porte dos testes do `tabs.test.mjs` do file-editor do Herdr Power Tools (Apache-2.0, commit
// 8e61753), no editor montado com os calços em vez do `view()` deles; mais fechar com e sem texto não salvo.
import { describe, expect, it } from "vitest";
import { fx } from "../calco/herdr.js";
import { clicar, texto } from "../calco/gpui-kit.js";
import { tabLabels } from "../../mod/agentshift-editor/lib/edit.js";
import { desserializar, serializar } from "../../mod/agentshift-editor/lib/estado.js";
import { abrirEditor, assentarTudo, estadoDe } from "./ajuda.ts";

describe("rótulos das abas", () => {
  it("põem só o pedaço do caminho que distingue, e a máquina quando o caminho é o mesmo", () => {
    const paths = ["/x/a/src/index.js", "/x/b/src/index.js", "/lib/index.js", "/lib/index.js", "/x/unique.md"];
    const docs = paths.map((path, id) => ({ path, id, name: path.split("/").pop(), on: id === 3 ? "host" : null }));
    const labels = tabLabels(docs);
    expect([...labels.values()]).toEqual(["a/src/index.js", "b/src/index.js", "este computador: lib/index.js", "host: lib/index.js"]);
    expect(tabLabels([docs[0], docs[4]]).size).toBe(0);
  });
});

// O editor sem ler nada: só a faixa de abas.
async function abas() {
  const m = await abrirEditor({ id: "ed-abas" });
  const editor = m.vista;
  editor.carregar = () => {};
  editor.look = () => {};
  editor.head = () => {};
  const open = (path: string, temporary = false, on: string | null = null) => editor.load({ path, temporary, on }, m.cx);
  return { m, editor, open };
}

describe("abas temporárias e permanentes", () => {
  it("um clique simples reusa o lugar da temporária, e um pedido permanente mantém a mesma aba", async () => {
    const { editor, open } = await abas();
    const first = open("/first", true);
    const permanent = open("/permanent");
    expect(open("/permanent", true)).toBe(permanent);
    expect(permanent.temporary).toBe(false);
    const second = open("/first", true, "remote");
    expect([...editor.docs]).toEqual([second, permanent]);
    expect(editor.docs.includes(first)).toBe(false);
    expect(open("/first", false, "remote")).toBe(second);
    expect(second.temporary).toBe(false);
    expect(second.pinned).toBe(false);
    const third = open("/third", true);
    expect([...editor.docs]).toEqual([second, permanent, third]);
  });

  it("editar torna a aba permanente, mesmo depois de desfazer ou quando o clique seguinte chega antes do change", async () => {
    const { editor, m, open } = await abas();
    const first = open("/first", true);
    let value = "typed";
    first.base = first.text = "";
    first.state = { value: () => value };
    editor.changed(first, m.cx);
    expect(first.temporary).toBe(false);
    value = "";
    editor.changed(first, m.cx);
    expect(first.dirty).toBe(false);
    const next = open("/next", true);
    next.state = { value: () => "pending edit" };
    const last = open("/last", true);
    expect([...editor.docs]).toEqual([first, next, last]);
    expect(next.text).toBe("pending edit");
    expect(next.temporary).toBe(false);
  });

  it("restaurar mantém permanentes as abas antigas e os rascunhos, e fixar tira a aba de temporária", async () => {
    fx.arquivos[estadoDe("ed-rest")] = serializar({ ativo: null, abas: [
      { caminho: "/legacy" }, { caminho: "/draft", rascunho: "edited", base: "", temporaria: true },
      { caminho: "/preview", temporaria: true },
    ] as any });
    const m = await abrirEditor({ id: "ed-rest" });
    const editor = m.vista;
    const [legacy, draft, preview] = editor.docs;
    expect(legacy.temporary).toBe(false);
    expect(draft.temporary).toBe(false);
    expect(draft.dirty).toBe(true);
    expect(preview.temporary).toBe(true);
    editor.tabAction("fixar", preview);
    editor.tabAction("fixar", preview);
    expect(preview.temporary).toBe(false);
    editor.carregar = () => {};
    editor.load({ path: "/another", temporary: true }, m.cx);
    await assentarTudo(m);
    const kept = desserializar(fx.arquivos[estadoDe("ed-rest")])!.abas;
    expect(kept.filter((f) => f.temporaria).map((f) => f.caminho)).toEqual(["/another"]);
    expect(kept.find((f) => f.caminho === "/draft")?.rascunho).toBe("edited");
    expect(kept).toHaveLength(4);
  });

  it("as fixas ficam à esquerda e o fechar em massa não as leva", async () => {
    const { editor, open } = await abas();
    const a = open("/a"), b = open("/b"), c = open("/c");
    editor.tabAction("fixar", c);
    expect(editor.docs).toEqual([c, a, b]);
    editor.tabAction("fechar-todas", a);
    expect(editor.docs).toEqual([c]);
  });
});

describe("fechar", () => {
  it("aba limpa fecha na hora; com texto não salvo pergunta, e Cancelar a mantém", async () => {
    fx.arquivos["/r/a.txt"] = "a\n";
    fx.arquivos["/r/b.txt"] = "b\n";
    const m = await abrirEditor({ id: "ed-f", caminho: "/r/a.txt" });
    m.vista.pedir({ caminho: "/r/b.txt" }, m.cx);
    await assentarTudo(m);
    const [a, b] = m.vista.docs;
    b.state.digitar("mudei\n", m.cx);
    m.vista.tabAction("fechar", b);
    expect(texto(m.render())).toContain("“b.txt” tem mudanças não salvas.");
    clicar(m.render(), "ed-n-cancel", m.cx);
    expect(m.vista.docs).toEqual([a, b]);
    m.vista.tabAction("fechar", a);
    expect(m.vista.docs).toEqual([b]);
  });
});
