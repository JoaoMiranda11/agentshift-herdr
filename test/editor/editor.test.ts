// O editor montado com os calços: abre pelos props, rascunho que sobrevive a reinício, gravação com o esperado,
// releitura pela vigia só à mostra, aviso acima de 1 MiB, prévias (com e sem a ferramenta) e marcas do commit.
import { describe, expect, it } from "vitest";
import { comandar, contagem, dispararVigia, fx, vigiasPendentes } from "../calco/herdr.js";
import { achar, clicar, texto, todos } from "../calco/gpui-kit.js";
import { MAIOR } from "../../mod/jsmd-herdr-editor/main.js";
import { MENSAGENS } from "../../mod/jsmd-herdr-editor/lib/previa.js";
import { desserializar, serializar } from "../../mod/jsmd-herdr-editor/lib/estado.js";
import { abrirEditor, assentarTudo, estadoDe, ferramentas, linhas, inicioDaLinha, noHead } from "./ajuda.ts";

const MIN = 60_000;

describe("abrir", () => {
  it("abre o arquivo dos props na aba central, na linha pedida, e guarda as abas no arquivo do estado", async () => {
    fx.arquivos["/r/a.ts"] = linhas(30);
    const m = await abrirEditor({ id: "ed-1", caminho: "/r/a.ts", linha: 12 });
    const d = m.vista.doc();
    expect(d.path).toBe("/r/a.ts");
    expect(d.state.value()).toBe(linhas(30));
    await m.avancar(500); // o lugar é mostrado um instante depois (o texto precisa estar desenhado)
    expect(d.state.selected_range().start).toBe(inicioDaLinha(linhas(30), 12));
    expect(texto(m.render())).toContain("a.ts");
    const guardado = desserializar(fx.arquivos[estadoDe("ed-1")]);
    expect(guardado?.abas.map((a) => a.caminho)).toEqual(["/r/a.ts"]);
    expect(fx.chamadas.exec.some((c: any) => c.comando === "mkdir" && c.args.includes(`${"/casa/.config/herdr-app"}/data/jsmd-herdr-editor`))).toBe(true);
  });

  it("sem props (como no herdr-app check) desenha vazio, sem ler nada nem quebrar", async () => {
    const m = await abrirEditor({});
    expect(texto(m.render())).toContain("Editor sem id");
    expect(contagem("readTextFile")).toBe(0);
    expect(contagem("writeTextFile")).toBe(0);
  });

  it("a aba e o painel levam o nome do arquivo à mostra; nome que alguém deu fica", async () => {
    fx.arquivos["/r/a.ts"] = "x\n";
    fx.focado = { space: "s1", tab: "t2", pane: "p9" };
    fx.paineis = [{ pane: "p9", tab: "t2", mod: "jsmd-herdr-editor", name: null }];
    fx.espacos = [{ id: "s1", tabs: [{ id: "t2", name: "2", named: false }] }];
    const m = await abrirEditor({ id: "ed-n", caminho: "/r/a.ts" });
    expect(fx.chamadas.run).toEqual(expect.arrayContaining([
      { nome: "tab.rename", args: { id: "t2", name: "a.ts" } },
      { nome: "pane.rename", args: { pane: "p9", name: "a.ts" } },
    ]));
    // alguém deu outro nome à aba: o painel segue o arquivo, a aba fica com o nome dela
    fx.chamadas.run.length = 0;
    fx.espacos = [{ id: "s1", tabs: [{ id: "t2", name: "meu nome", named: true }] }];
    fx.paineis = [{ pane: "p9", tab: "t2", mod: "jsmd-herdr-editor", name: "a.ts" }];
    fx.arquivos["/r/b.ts"] = "y\n";
    m.vista.pedir({ caminho: "/r/b.ts" }, m.cx);
    await assentarTudo(m);
    expect(fx.chamadas.run).toEqual([{ nome: "pane.rename", args: { pane: "p9", name: "b.ts" } }]);
  });

  it("arquivo acima de 1 MiB vira aviso, sem ser lido", async () => {
    fx.arquivos["/r/grande.log"] = "x".repeat(MAIOR + 1);
    const m = await abrirEditor({ id: "ed-g", caminho: "/r/grande.log" });
    expect(texto(m.render())).toContain("o editor abre até 1 MiB");
    expect(fx.chamadas.readTextFile.some((c: any) => c.caminho === "/r/grande.log")).toBe(false);
    expect(m.vista.doc().state).toBeNull();
  });

  it("arquivo de outra máquina abre só para leitura", async () => {
    fx.responderLeitura = (c: string, o: any) => (o?.on === "box" && c === "/srv/x.py" ? "print(1)\n" : fx.arquivos[c] ?? null);
    const m = await abrirEditor({ id: "ed-r", caminho: "/srv/x.py", maquina: "box" });
    expect(m.vista.doc().readonly).toContain("só leitura");
    expect(fx.chamadas.readTextFile.find((c: any) => c.caminho === "/srv/x.py").opcoes).toEqual({ on: "box" });
    expect(vigiasPendentes()).toEqual([]); // sem vigia em outra máquina
  });
});

describe("rascunho", () => {
  it("o texto não salvo sobrevive a reinício (arquivo do estado), e o arquivo no disco fica como estava", async () => {
    fx.arquivos["/r/notas.md"] = "# título\n";
    const m = await abrirEditor({ id: "ed-2", caminho: "/r/notas.md" });
    m.vista.doc().state.digitar("# título\n\nnovo parágrafo\n", m.cx);
    await m.avancar(1000);
    expect(desserializar(fx.arquivos[estadoDe("ed-2")])?.abas[0]).toMatchObject({ rascunho: "# título\n\nnovo parágrafo\n", base: "# título\n" });
    expect(fx.arquivos["/r/notas.md"]).toBe("# título\n");

    // o app reinicia: a cópia nasce de novo, com os mesmos props, sem close() antes
    const n = await abrirEditor({ id: "ed-2", caminho: "/r/notas.md" });
    const d = n.vista.doc();
    expect(d.dirty).toBe(true);
    expect(d.state.value()).toBe("# título\n\nnovo parágrafo\n");
    expect(texto(n.render())).toContain("Não salvo");
    expect(fx.arquivos["/r/notas.md"]).toBe("# título\n");
  });

  it("rascunho cujo arquivo mudou no disco enquanto esperava vira pergunta", async () => {
    fx.arquivos["/r/a.txt"] = "de fora\n";
    fx.arquivos[estadoDe("ed-3")] = serializar({ ativo: null, abas: [{ caminho: "/r/a.txt", maquina: null, rascunho: "meu\n", base: "antigo\n" }] });
    const m = await abrirEditor({ id: "ed-3", caminho: "/r/a.txt" });
    const d = m.vista.doc();
    expect(d.state.value()).toBe("meu\n");
    expect(d.notice).toBe("changed");
    expect(texto(m.render())).toContain("O arquivo mudou no disco");
    clicar(m.render(), "ed-n-mine", m.cx);
    expect(d.base).toBe("de fora\n");
    expect(d.dirty).toBe(true);
  });

  it("estado gravado por outra cópia no meio: relê e grava de novo com o esperado certo", async () => {
    fx.conferirEsperado = true;
    fx.arquivos["/r/a.txt"] = "a\n";
    const m = await abrirEditor({ id: "ed-4", caminho: "/r/a.txt" });
    fx.arquivos[estadoDe("ed-4")] = "escrito por outra cópia";
    m.vista.doc().state.digitar("b\n", m.cx);
    await m.avancar(1000);
    expect(desserializar(fx.arquivos[estadoDe("ed-4")])?.abas[0].rascunho).toBe("b\n");
  });
});

describe("salvar", () => {
  it("grava com o texto lido como esperado; recusa (arquivo mudou) vira pergunta, nunca passa por cima", async () => {
    fx.conferirEsperado = true;
    fx.arquivos["/r/a.txt"] = "um\n";
    const m = await abrirEditor({ id: "ed-5", caminho: "/r/a.txt" });
    const d = m.vista.doc();
    d.state.digitar("dois\n", m.cx);
    comandar("salvar");
    await assentarTudo(m);
    expect(fx.arquivos["/r/a.txt"]).toBe("dois\n");
    expect(fx.chamadas.writeTextFile.find((c: any) => c.caminho === "/r/a.txt")).toMatchObject({ texto: "dois\n", esperado: "um\n" });
    expect(d.dirty).toBe(false);

    fx.arquivos["/r/a.txt"] = "de um agente\n";
    d.state.digitar("três\n", m.cx);
    comandar("salvar");
    await assentarTudo(m);
    expect(fx.arquivos["/r/a.txt"]).toBe("de um agente\n");
    expect(d.notice).toBe("changed");
  });
});

describe("orçamento: vigia só à mostra", () => {
  it("relê o arquivo quando a vigia da pasta avisa (no lugar do tique de 1 s)", async () => {
    fx.arquivos["/r/a.txt"] = "v1\n";
    const m = await abrirEditor({ id: "ed-6", caminho: "/r/a.txt" });
    expect(vigiasPendentes()).toEqual(["/r"]);
    const lidas = contagem("readTextFile");
    await m.avancar(65_000);
    expect(contagem("readTextFile")).toBe(lidas); // nada de leitura periódica
    fx.arquivos["/r/a.txt"] = "v2\n";
    dispararVigia("/r", ["/r/a.txt"]);
    await assentarTudo(m);
    expect(m.vista.doc().state.value()).toBe("v2\n");
    expect(vigiasPendentes()).toEqual(["/r"]); // rearmada
  });

  it("10 min escondida: zero leitura, zero processo e zero vigia; ao voltar relê e vigia de novo", async () => {
    fx.arquivos["/r/a.txt"] = "v1\n";
    const m = await abrirEditor({ id: "ed-7", caminho: "/r/a.txt" });
    m.esconder("aba");
    await m.avancar(65_000); // duas batidas da presença sem desenho: ela sabe que sumiu
    expect(vigiasPendentes()).toEqual([]);
    const antes = { ler: contagem("readTextFile"), exec: contagem("exec"), vigias: contagem("watchFolder") };
    fx.arquivos["/r/a.txt"] = "v2\n";
    await m.avancar(10 * MIN);
    expect({ ler: contagem("readTextFile"), exec: contagem("exec"), vigias: contagem("watchFolder") }).toEqual(antes);
    expect(vigiasPendentes()).toEqual([]);
    expect(m.renders()).toBeGreaterThan(0);

    m.mostrar();
    await assentarTudo(m);
    expect(m.vista.doc().state.value()).toBe("v2\n");
    expect(vigiasPendentes()).toEqual(["/r"]);
  });

  it("cópia que nasce escondida não lê nada até aparecer", async () => {
    fx.arquivos["/r/a.txt"] = "v1\n";
    const m = await abrirEditor({ id: "ed-8", caminho: "/r/a.txt" }, { aMostra: false });
    await m.avancar(10 * MIN);
    expect(contagem("readTextFile")).toBe(0);
    expect(contagem("exec")).toBe(0);
    expect(contagem("watchFolder")).toBe(0);
    m.mostrar();
    await assentarTudo(m);
    expect(m.vista.doc().state.value()).toBe("v1\n");
  });

  it("vigia recusada (árvore grande) vira modo manual, com o botão Reler", async () => {
    fx.arquivos["/r/a.txt"] = "v1\n";
    const m = await abrirEditor({ id: "ed-9", caminho: "/r/a.txt" });
    const { recusarVigia } = await import("../calco/herdr.js");
    recusarVigia("/r");
    await assentarTudo(m);
    const arvore = m.render();
    expect(texto(arvore)).toContain("Sem vigia");
    fx.arquivos["/r/a.txt"] = "v2\n";
    clicar(arvore, "ed-reload", m.cx);
    await assentarTudo(m);
    expect(m.vista.doc().state.value()).toBe("v2\n");
  });
});

describe("prévias", () => {
  it("PDF sem o Poppler: mensagem na vista, sem erro", async () => {
    fx.arquivos["/r/doc.pdf"] = "%PDF-1.7";
    const m = await abrirEditor({ id: "ed-p1", caminho: "/r/doc.pdf" });
    expect(texto(m.render())).toContain(MENSAGENS.semPoppler);
    expect(m.cx.erros).toEqual([]);
  });

  it("PDF com o Poppler: a página vira um PNG na casa e as setas trocam de página", async () => {
    ferramentas.add("pdfinfo").add("pdftoppm");
    fx.arquivos["/r/doc.pdf"] = "%PDF-1.7";
    const m = await abrirEditor({ id: "ed-p2", caminho: "/r/doc.pdf" });
    const img = () => todos(m.render()).find((e: any) => e.tipo === "image");
    expect(img().arg).toMatch(/^data\/jsmd-herdr-editor\/previa\/pdf-\d+-1\.png$/);
    expect(texto(m.render())).toContain("Página 1 de 3");
    clicar(m.render(), "ed-next-page", m.cx);
    await assentarTudo(m);
    expect(img().arg).toMatch(/-2\.png$/);
    expect(fx.chamadas.exec.some((c: any) => c.comando === "rm")).toBe(true); // a página velha sai
  });

  it("imagem que o app lê é copiada; a que precisa do ImageMagick sem ele vira mensagem", async () => {
    fx.arquivos["/r/a.png"] = "png";
    fx.arquivos["/r/b.tiff"] = "tiff";
    const m = await abrirEditor({ id: "ed-p3", caminho: "/r/a.png" });
    expect(todos(m.render()).find((e: any) => e.tipo === "image")?.arg).toMatch(/previa\/img-\d+\.png$/);
    comandar("abrir:/r/b.tiff");
    await assentarTudo(m);
    expect(texto(m.render())).toContain(MENSAGENS.semMagick);
  });

  it("Markdown e CSV: prévia desenhada aqui, sem programa de fora", async () => {
    fx.arquivos["/r/a.md"] = "# Oi\n\ntexto\n";
    fx.arquivos["/r/t.csv"] = "nome,idade\nana,3\n";
    const m = await abrirEditor({ id: "ed-p4", caminho: "/r/a.md" });
    comandar("previa");
    await assentarTudo(m);
    expect(achar(m.render(), `ed-md-${m.vista.doc().n}`)).toBeTruthy();
    comandar("abrir:/r/t.csv");
    await assentarTudo(m);
    comandar("previa");
    await assentarTudo(m);
    const t = texto(m.render());
    expect(t).toContain("ana");
    expect(t).toContain("Linhas 1–2 de 2");
    expect(fx.chamadas.exec.filter((c: any) => !["stat", "git", "mkdir"].includes(c.comando))).toEqual([]);
  });
});

describe("marcas do último commit", () => {
  it("as linhas que mudaram desde o HEAD ganham marca na faixa, e o botão vai à próxima", async () => {
    noHead["/r/a.txt"] = "a\nb\nc\n";
    fx.arquivos["/r/a.txt"] = "a\nB\nc\nd\n";
    const m = await abrirEditor({ id: "ed-d", caminho: "/r/a.txt" });
    const d = m.vista.doc();
    expect(d.diff.marks.map((x: any) => x.kind)).toEqual(["changed", "added"]);
    const arvore = m.render();
    expect(texto(arvore)).toContain("±2");
    expect(achar(arvore, `ed-mark-${d.n}-0`)).toBeTruthy();
    clicar(arvore, "ed-changes", m.cx);
    await m.avancar(500);
    expect(d.state.selected_range()).toEqual({ start: 2, end: 3 });
  });
});

describe("comandos de texto", () => {
  it("comentar, mover e duplicar linhas são uma edição cada (edit.js no estado do editor)", async () => {
    fx.arquivos["/r/a.ts"] = "um\ndois\n";
    const m = await abrirEditor({ id: "ed-c", caminho: "/r/a.ts" });
    const d = m.vista.doc();
    comandar("comentar");
    await m.assentar();
    expect(d.state.value()).toBe("// um\ndois\n");
    comandar("linha-abaixo");
    await m.assentar();
    expect(d.state.value()).toBe("dois\n// um\n");
    comandar("duplicar");
    await m.assentar();
    expect(d.state.value()).toBe("dois\n// um\n// um\n");
  });

  it("buscar e trocar todos", async () => {
    fx.arquivos["/r/a.txt"] = "gato gato cão\n";
    const m = await abrirEditor({ id: "ed-b", caminho: "/r/a.txt" });
    comandar("trocar");
    await m.assentar();
    m.vista.query.digitar("gato", m.cx);
    m.vista.to.set_value("rato");
    expect(texto(m.render())).toContain("1 de 2");
    clicar(m.render(), "ed-find-all", m.cx);
    expect(m.vista.doc().state.value()).toBe("rato rato cão\n");
  });

  it("instala as teclas nos dois contextos do mod", async () => {
    const { ligacoes } = await import("../../mod/jsmd-herdr-editor/lib/teclas.js");
    const l = ligacoes("jsmd-herdr-editor");
    expect(l).toContainEqual({ keystroke: "ctrl-s", action: "jsmd-herdr-editor.salvar", context: "mod == jsmd-herdr-editor > Input" });
    expect(l).toContainEqual({ keystroke: "escape", action: "jsmd-herdr-editor.esc", context: "mod == jsmd-herdr-editor" });
    expect(l.some((b: any) => b.keystroke === "escape" && b.context.endsWith("Input"))).toBe(false);
  });
});
