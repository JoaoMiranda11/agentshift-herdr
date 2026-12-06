import { afterEach, beforeEach, describe, expect, it } from "vitest";
import AgentShift from "../../mod/agentshift/main.js";
import { achar, clicar, clicarDireito, texto } from "../calco/gpui-kit.js";
import { comandar, contagem, definirChecando, definirJanela, dispararVigia, fx, recusarVigia, vigiasPendentes, zerar } from "../calco/herdr.js";
import { montar } from "../calco/montar.ts";
import { CHAVE_ATUALIZAR } from "../../mod/agentshift/vistas/arquivos.js";
import { espaco } from "./cena.ts";

const DEZ_MINUTOS = 10 * 60_000;
const ESCONDERIJOS = ["painel", "aba", "janela"] as const;

const elementos = (el: any): any[] => (el && typeof el === "object" && el.filhos ? [el, ...el.filhos.flatMap(elementos)] : []);
const clicavel = (e: any) => Boolean(e.tratadores.on_click || e.tratadores.on_mouse_down_left);
const temDica = (e: any) => e.estilos.some(([n, v]: any[]) => n === "tooltip" && typeof v === "string" && v.length > 3);
const semDica = (arv: any) => elementos(arv).filter((e) => clicavel(e) && !temDica(e)).map((e) => e.elId ?? "?");

const find = (...nomes: string[]) => nomes.map((n) => (n.endsWith("/") ? `d\0d\0${n.slice(0, -1)}\0` : `f\0f\0${n}\0`)).join("");
const execs = (cmd: string) => fx.chamadas.exec.filter((e: any) => e.comando === cmd);
const finds = () => execs("find").map((e: any) => e.args[0]);

let arvore: Record<string, string>;
let marcas: string;
function cena(extra = {}) {
  fx.espacos = [espaco("s1", "api", { active: true, folder: "/proj", ...extra })];
  arvore = { "/proj": find("src/", "Makefile", "README.md"), "/proj/src": find("main.py", "util.ts") };
  marcas = " M README.md\0";
  fx.responder = (cmd: string, args: string[]) => {
    if (cmd === "find" && args.includes("-printf") && args[args.indexOf("-printf") + 1] === "%s") return { code: 0, stdout: "100", stderr: "" };
    if (cmd === "find") return arvore[args[0]] !== undefined ? { code: 0, stdout: arvore[args[0]], stderr: "" } : { code: 1, stdout: "", stderr: "sumiu" };
    if (cmd === "git" && args[0] === "rev-parse") return { code: 0, stdout: "/proj\n", stderr: "" };
    if (cmd === "git") return { code: 0, stdout: marcas, stderr: "" };
    return { code: 0, stdout: "", stderr: "" };
  };
}
// O alocador é do módulo: cópia que um teste deixa aberta seguraria a vigia do teste seguinte.
const montadas: any[] = [];
const painel = () => {
  const m = montar(AgentShift, { props: { view: "arquivos" } });
  montadas.push(m);
  return m;
};
const abrir = async () => {
  const m = painel();
  m.render();
  await m.assentar();
  return m;
};

beforeEach(() => {
  zerar();
  cena();
});
afterEach(async () => {
  for (const m of montadas.splice(0)) await m.fechar();
});

describe("arquivos: árvore", () => {
  it("lista a pasta do espaço à frente com ícone e marca do git; só uma leitura de pasta e uma de git", async () => {
    const m = await abrir();
    const a = m.ultimo();
    expect(texto(a)).toContain("src");
    expect(texto(a)).toContain("Makefile");
    expect(texto(a)).toContain("README.md M");
    expect(achar(a, "arq-Makefile").filhos.some((f: any) => f.tipo === "image" && f.arg === "mods/agentshift/icones/arquivos/make.svg")).toBe(true);
    expect(achar(a, "arq-src").filhos.some((f: any) => f.tipo === "svg" && f.arg.endsWith("/folder.svg"))).toBe(true);
    expect(finds()).toEqual(["/proj"]);
    expect(execs("git").filter((e: any) => e.args[0] !== "-C")).toHaveLength(2); // fora a leitura do repositório (cache)
    expect(vigiasPendentes()).toEqual(["/proj"]);
  });

  it("pasta: um clique abre (lê só ela, sem git) e outro fecha; arquivo: um clique seleciona", async () => {
    const m = await abrir();
    const git = execs("git").length;
    clicar(m.ultimo(), "arq-src", m.cx);
    await m.assentar();
    expect(finds()).toEqual(["/proj", "/proj/src"]);
    expect(execs("git")).toHaveLength(git);
    expect(texto(m.ultimo())).toContain("main.py");
    clicar(m.render(), "arq-src", m.cx);
    expect(texto(m.render())).not.toContain("main.py");
    achar(m.render(), "arq-Makefile").tratadores.on_mouse_down_left({ click_count: 1 }, m.cx);
    expect(achar(m.render(), "arq-Makefile").estilos.some(([n]: any) => n === "bg")).toBe(true);
    expect(contagem("readTextFile")).toBe(0);
  });

  it("duplo clique abre o arquivo no editor (aba nova com o caminho absoluto)", async () => {
    const m = await abrir();
    achar(m.render(), "arq-Makefile").tratadores.on_mouse_down_left({ click_count: 2 }, m.cx);
    expect(fx.chamadas.run.at(-1)).toMatchObject({ nome: "tab.new", args: { mod: "agentshift-editor", props: { caminho: "/proj/Makefile", maquina: null } } });
    expect(fx.chamadas.readTextFile).toHaveLength(0);
  });

  it("duplo clique com editor já no espaço pede a ele pelo shared", async () => {
    fx.paineis = [{ pane: "p7", terminal: null, mod: "agentshift-editor", tab: "t7" }];
    fx.espacos = fx.espacos.map((e: any) => (e.active ? { ...e, tabs: [...(e.tabs ?? []), { id: "t7", name: "ed" }] } : e));
    const m = await abrir();
    achar(m.render(), "arq-Makefile").tratadores.on_mouse_down_left({ click_count: 2 }, m.cx);
    expect(fx.compartilhado["agentshift-editor.pedido"]).toMatchObject({ tab: "t7", caminho: "/proj/Makefile", maquina: null });
  });

  it("a prévia só de leitura vem do item Ver prévia; voltar fecha", async () => {
    fx.arquivos["/proj/Makefile"] = "all:\n\techo oi\n";
    const m = await abrir();
    comandar("arquivos.previa:Makefile");
    await m.assentar();
    const a = m.ultimo();
    expect(fx.chamadas.readTextFile).toHaveLength(1);
    const ed = elementos(a).find((e) => e.estado?.opcoes);
    expect(ed.estado.opcoes).toMatchObject({ readonly: true, language: "bash", value: "all:\n\techo oi\n" });
    clicar(a, "arq-voltar", m.cx);
    expect(texto(m.render())).toContain("README.md");
    expect(ed.estado.liberado).toBe(true);
  });

  it("arquivo maior que 1 MiB, binário e sumido viram aviso na prévia, não erro", async () => {
    const m = await abrir();
    const antes = fx.responder;
    fx.responder = (c: string, a: string[]) => (c === "find" && a.at(-1) === "%s" ? { code: 0, stdout: String(2 * 1024 * 1024), stderr: "" } : antes(c, a));
    comandar("arquivos.previa:Makefile");
    await m.assentar();
    expect(texto(m.ultimo())).toContain("maior que 1 MiB");
    expect(contagem("readTextFile")).toBe(0);
    clicar(m.ultimo(), "arq-voltar", m.cx);
    fx.responder = antes;
    fx.arquivos["/proj/Makefile"] = "a\0b";
    comandar("arquivos.previa:Makefile");
    await m.assentar();
    expect(texto(m.ultimo())).toContain("binário");
    clicar(m.ultimo(), "arq-voltar", m.cx);
    delete fx.arquivos["/proj/Makefile"];
    comandar("arquivos.previa:Makefile");
    await m.assentar();
    expect(texto(m.ultimo())).toContain("não existe mais");
  });

  it("pasta com mais de 500 itens mostra o aviso de limite", async () => {
    arvore["/proj"] = find(...Array.from({ length: 600 }, (_, i) => `f${i}.txt`));
    const m = await abrir();
    expect(texto(m.ultimo())).toContain("limitada a 500");
    expect(elementos(m.ultimo()).filter((e) => e.elId?.startsWith("arq-f"))).toHaveLength(500);
  });

  it("sem pasta, pasta vazia e pasta ilegível viram aviso", async () => {
    fx.espacos = [];
    expect(texto((await abrir()).ultimo())).toContain("Nenhuma pasta");
    cena();
    arvore["/proj"] = "";
    expect(texto((await abrir()).ultimo())).toContain("Pasta vazia");
    cena();
    delete arvore["/proj"];
    const m = await abrir();
    expect(texto(m.ultimo())).toContain("Não foi possível ler a pasta: sumiu");
  });

  it("trocar de espaço lê a outra pasta e volta com as pastas abertas de antes", async () => {
    const m = await abrir();
    clicar(m.ultimo(), "arq-src", m.cx);
    await m.assentar();
    fx.espacos = [espaco("s1", "api", { folder: "/proj" }), espaco("s2", "outro", { active: true, folder: "/outro" })];
    arvore["/outro"] = find("o.md");
    m.render();
    await m.assentar();
    expect(texto(m.ultimo())).toContain("o.md");
    expect(vigiasPendentes()).toEqual(["/outro"]);
    fx.espacos = [espaco("s1", "api", { active: true, folder: "/proj" }), espaco("s2", "outro", { folder: "/outro" })];
    m.render();
    await m.assentar();
    expect(texto(m.ultimo())).toContain("main.py");
  });

  it("durante o herdr-app check não lê nem vigia", () => {
    definirChecando(true);
    const m = painel();
    m.render();
    expect(contagem("exec") + contagem("watchFolder")).toBe(0);
  });
});

describe("arquivos: presença e vigia", () => {
  it("10 min escondida em cada esconderijo: zero leitura e zero vigia; ao voltar aloca e relê", async () => {
    const m = await abrir();
    for (const como of ESCONDERIJOS) {
      m.esconder(como);
      await m.avancar(65_000);
      expect(vigiasPendentes()).toEqual([]);
      const lidas = contagem("exec");
      await m.avancar(DEZ_MINUTOS);
      expect(contagem("exec")).toBe(lidas);
      expect(contagem("readTextFile")).toBe(0);
      expect(vigiasPendentes()).toEqual([]);
      m.mostrar();
      expect(vigiasPendentes()).toEqual(["/proj"]);
      await m.assentar();
      expect(contagem("exec")).toBeGreaterThan(lidas);
    }
    expect(contagem("watchFolder")).toBe(4);
    await m.fechar();
    expect(vigiasPendentes()).toEqual([]);
  });

  it("parada à mostra por 10 minutos não lê de novo", async () => {
    const m = await abrir();
    const lidas = contagem("exec");
    await m.avancar(DEZ_MINUTOS);
    expect(contagem("exec")).toBe(lidas);
    expect(m.cx.timers.filter((t: any) => t.ms < 1000)).toEqual([]);
  });

  it("vigia dispara numa pasta aberta: relê só ela e o git, não a raiz", async () => {
    const m = await abrir();
    clicar(m.ultimo(), "arq-src", m.cx);
    await m.assentar();
    fx.chamadas.exec.length = 0;
    arvore["/proj/src"] = find("main.py", "util.ts", "novo.rs");
    expect(dispararVigia("/proj", ["/proj/src/novo.rs"])).toBe(1);
    await m.assentar();
    expect(finds()).toEqual(["/proj/src"]);
    expect(execs("git").length).toBe(2);
    expect(texto(m.ultimo())).toContain("novo.rs");
    expect(vigiasPendentes()).toEqual(["/proj"]); // rearmada
  });

  it("lote com a raiz relê tudo; lote só no .git só mexe nas marcas", async () => {
    const m = await abrir();
    clicar(m.ultimo(), "arq-src", m.cx);
    await m.assentar();
    fx.chamadas.exec.length = 0;
    marcas = " M README.md\0 M Makefile\0";
    dispararVigia("/proj", ["/proj/.git/index"]);
    await m.assentar();
    expect(finds()).toEqual([]);
    expect(texto(m.ultimo())).toContain("Makefile M");
    dispararVigia("/proj", ["/proj"]);
    await m.assentar();
    expect(finds().sort()).toEqual(["/proj", "/proj/src"]);
  });

  it("pasta aberta que sumiu sai da árvore sem erro", async () => {
    const m = await abrir();
    clicar(m.ultimo(), "arq-src", m.cx);
    await m.assentar();
    arvore["/proj"] = find("Makefile");
    delete arvore["/proj/src"];
    dispararVigia("/proj", ["/proj"]);
    await m.assentar();
    expect(texto(m.ultimo())).not.toContain("src");
    expect(texto(m.ultimo())).not.toContain("Não foi possível");
  });

  it("vigia recusada: modo manual com Atualizar e leitura a cada 5 s, só à mostra", async () => {
    const m = await abrir();
    expect(() => achar(m.ultimo(), "arq-atualizar")).toThrow();
    recusarVigia("/proj");
    await m.assentar();
    m.render();
    await m.assentar();
    expect(texto(m.ultimo())).toContain("atualiza a cada 5 s");
    achar(m.ultimo(), "arq-atualizar");
    // lê ao entrar no modo manual e depois uma vez por intervalo
    const base = finds().length;
    await m.avancar(5000);
    await m.avancar(5000);
    expect(finds().length).toBe(base + 2);
    arvore["/proj"] = find("src/", "Makefile", "README.md", "novo.md");
    clicar(m.ultimo(), "arq-atualizar", m.cx);
    await m.assentar(); // desenha e começa a leitura
    await m.assentar(); // a leitura acaba
    expect(texto(m.ultimo())).toContain("novo.md");
    // escondida: nada
    m.esconder();
    await m.avancar(65_000);
    const lidas = contagem("exec");
    await m.avancar(DEZ_MINUTOS);
    expect(contagem("exec")).toBe(lidas);
    expect(vigiasPendentes()).toEqual([]);
  });

  it("modo manual com a janela inativa: lê ao entrar nele (evento) e depois para (zero exec); o Atualizar lê; ativa, volta a repetir", async () => {
    const m = await abrir();
    definirJanela({ active: false }); // depois do montar, que a põe ativa
    recusarVigia("/proj");
    await m.assentar();
    m.render(); // a vista nota o modo manual: entrar nele é evento e lê
    await m.assentar();
    expect(texto(m.ultimo())).toContain("atualiza a cada 5 s");
    const base = contagem("exec");
    await m.avancar(DEZ_MINUTOS);
    expect(contagem("exec")).toBe(base);
    clicar(m.ultimo(), "arq-atualizar", m.cx);
    await m.assentar();
    await m.assentar();
    const clicado = contagem("exec");
    expect(clicado).toBeGreaterThan(base);
    definirJanela({ active: true });
    await m.avancar(5000);
    await m.avancar(5000);
    expect(contagem("exec")).toBeGreaterThan(clicado);
  });

  it("no herdr-app check não arma timer nem lê", async () => {
    definirChecando(true);
    const m = painel();
    expect(m.cx.timers).toEqual([]);
    m.render();
    await m.avancar(DEZ_MINUTOS);
    expect(contagem("exec")).toBe(0);
  });

  it("espaço em outra máquina: sem vigia, modo manual e leituras com `on`", async () => {
    cena({ machine: "srv", folder: "/rem" });
    arvore["/rem"] = find("a.md");
    const m = await abrir();
    expect(contagem("watchFolder")).toBe(0);
    expect(texto(m.ultimo())).toContain("outra máquina");
    expect(execs("find")[0].opcoes.on).toBe("srv");
    expect(() => achar(m.ultimo(), "arq-novo-arquivo")).toThrow(); // não se escreve lá
  });

  it("o teto do alocador (vigia não concedida) cai para manual sem erro", async () => {
    const { vigias } = await import("../../mod/agentshift/lib/vigias-do-mod.js");
    const donos = Array.from({ length: 16 }, (_, i) => ({ i }));
    donos.forEach((d, i) => vigias.alocar(d, `/outra${i}`, () => {}));
    const m = await abrir();
    expect(texto(m.ultimo())).toContain("Pasta grande demais");
    donos.forEach((d) => vigias.soltarDe(d));
  });

  it("o diálogo publica e o painel relê a pasta mexida, mesmo em modo manual", async () => {
    const m = await abrir();
    arvore["/proj"] = find("src/", "Makefile", "README.md", "criado.md");
    fx.compartilhado[CHAVE_ATUALIZAR] = { n: 1, pasta: "/proj", on: null };
    m.render();
    await m.assentar();
    expect(texto(m.ultimo())).toContain("criado.md");
    // de outra máquina não mexe
    fx.chamadas.exec.length = 0;
    fx.compartilhado[CHAVE_ATUALIZAR] = { n: 2, pasta: "/proj", on: "srv" };
    m.render();
    await m.assentar();
    expect(finds()).toEqual([]);
  });
});

describe("arquivos: menu e ações", () => {
  it("botão direito abre o menu certo; o item Ver prévia vira comando que o painel atende", async () => {
    fx.arquivos["/proj/Makefile"] = "x";
    const m = await abrir();
    clicarDireito(m.ultimo(), "arq-Makefile", m.cx);
    expect(fx.overlays[0]).toMatchObject({ mod: "agentshift", kind: "popup", props: { view: "arquivos", modo: "menu", path: "/proj/Makefile", rel: "Makefile", dir: false, on: null, espaco: "s1", padrao: null } });
    const menu = montar(AgentShift, { props: { ...fx.overlays[0].props, overlay: "ov1" } });
    const a = menu.render();
    expect(texto(a)).toContain("Copiar caminho relativo");
    expect(texto(a)).not.toMatch(/Zed|Cursor/i);
    expect(texto(a).indexOf("Abrir no editor")).toBeLessThan(texto(a).indexOf("Ver prévia"));
    expect(achar(a, "menu-editor").estilos.find(([n]: any) => n === "tooltip")?.[1]).toBe("Abrir na aba do editor");
    clicar(a, "menu-editor", menu.cx);
    expect(fx.fechados).toContain("ov1");
    expect(fx.chamadas.run.at(-1)).toMatchObject({ nome: "tab.new", args: { mod: "agentshift-editor", props: { caminho: "/proj/Makefile", maquina: null } } });
    clicar(a, "menu-previa", menu.cx);
    expect(fx.fechados).toContain("ov1");
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "agentshift.arquivos.previa:Makefile", args: undefined });
    // o painel recebe o comando
    comandar("arquivos.previa:Makefile");
    await m.assentar();
    expect(fx.chamadas.readTextFile).toHaveLength(1);
  });

  it("botão direito na pasta e na raiz; copiar caminho; novo terminal na pasta", async () => {
    const m = await abrir();
    clicarDireito(m.ultimo(), "arq-src", m.cx);
    const menu = montar(AgentShift, { props: { ...fx.overlays[0].props, overlay: "ov1" } });
    clicar(menu.render(), "menu-copiar-abs", menu.cx);
    expect(menu.cx.areaDeTransferencia).toBe("/proj/src");
    clicar(menu.render(), "menu-terminal", menu.cx);
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "tab.new", args: { space: "s1", folder: "/proj/src" } });
    clicarDireito(m.ultimo(), "arq-titulo", m.cx);
    expect(fx.overlays[1].props).toMatchObject({ path: "/proj", dir: true, raiz: true });
    const raiz = montar(AgentShift, { props: { ...fx.overlays[1].props, overlay: "ov2" } });
    expect(texto(raiz.render())).not.toContain("Excluir");
  });

  it("gerenciador e app padrão passam pelo xdg-open", async () => {
    const m = await abrir();
    clicarDireito(m.ultimo(), "arq-src", m.cx);
    const menu = montar(AgentShift, { props: { ...fx.overlays[0].props, overlay: "ov1" } });
    clicar(menu.render(), "menu-abrir-gerenciador", menu.cx);
    await menu.assentar();
    expect(execs("xdg-open")[0].args).toEqual(["/proj/src"]);
  });

  it("Enter e setas no menu", async () => {
    const m = await abrir();
    clicarDireito(m.ultimo(), "arq-Makefile", m.cx);
    const menu = montar(AgentShift, { props: { ...fx.overlays[0].props, overlay: "ov1" } });
    const a = menu.render();
    const tecla = (key: string) => achar(a, "arq-menu").tratadores.on_key_down({ key }, menu.cx);
    for (let i = 0; i < 4; i++) tecla("down");
    tecla("enter"); // quinto item (editor, editor externo, abrir com…, prévia, app padrão): abrir com o app padrão
    await menu.assentar();
    expect(execs("xdg-open")).toHaveLength(1);
    tecla("escape");
  });

  const dialogo = (extra: any) => montar(AgentShift, { props: { view: "arquivos", modo: "acao", overlay: "ov9", ...extra } });

  it("novo arquivo, nova pasta e renomear gravam, publicam e fecham", async () => {
    let d = dialogo({ acao: "novo-arquivo", pasta: "/proj", on: null });
    d.vista.vista.parte.entrada.digitar("notas.md", d.cx);
    clicar(d.render(), "arq-confirmar", d.cx);
    await d.assentar();
    expect(fx.arquivos["/proj/notas.md"]).toBe("");
    expect(fx.chamadas.run.at(-1)).toMatchObject({ nome: "tab.new", args: { mod: "agentshift-editor", props: { caminho: "/proj/notas.md" } } });
    expect(fx.compartilhado[CHAVE_ATUALIZAR]).toMatchObject({ pasta: "/proj", on: null });
    expect(fx.fechados).toContain("ov9");

    d = dialogo({ acao: "nova-pasta", pasta: "/proj", on: null });
    d.vista.vista.parte.entrada.digitar("docs", d.cx);
    clicar(d.render(), "arq-confirmar", d.cx);
    await d.assentar();
    expect(execs("mkdir")[0].args).toEqual(["--", "/proj/docs"]);

    d = dialogo({ acao: "renomear", path: "/proj/src/main.py", on: null });
    expect(d.vista.vista.parte.entrada.value()).toBe("main.py");
    d.vista.vista.parte.entrada.digitar("app.py", d.cx);
    fx.responder = (c: string) => ({ code: c === "test" ? 1 : 0, stdout: "", stderr: "" });
    clicar(d.render(), "arq-confirmar", d.cx);
    await d.assentar();
    expect(execs("mv")[0].args).toEqual(["-n", "--", "/proj/src/main.py", "/proj/src/app.py"]);
    expect(fx.compartilhado[CHAVE_ATUALIZAR].pasta).toBe("/proj/src");
  });

  it("erro do diálogo aparece nele e não fecha; nome inválido também", async () => {
    const d = dialogo({ acao: "nova-pasta", pasta: "/proj", on: null });
    d.vista.vista.parte.entrada.digitar("a/b", d.cx);
    clicar(d.render(), "arq-confirmar", d.cx);
    await d.assentar();
    expect(texto(d.render())).toContain("Nome de pasta inválido");
    expect(fx.fechados).toEqual([]);
    clicar(d.render(), "arq-cancelar", d.cx);
    expect(fx.fechados).toEqual(["ov9"]);
  });

  it("excluir pede confirmação, usa a lixeira e avisa", async () => {
    const d = dialogo({ acao: "excluir", path: "/proj/Makefile", dir: false, on: null });
    expect(texto(d.render())).toContain("Excluir arquivo?");
    expect(execs("gio")).toHaveLength(0);
    clicar(d.render(), "arq-confirmar", d.cx);
    await d.assentar();
    expect(execs("gio")[0].args).toEqual(["trash", "--", "/proj/Makefile"]);
    expect(fx.chamadas.notify.at(-1)).toMatchObject({ title: "Movido para a lixeira", body: "Makefile" });
    expect(fx.fechados).toContain("ov9");
  });

  it("excluir a casa é recusado com a mensagem no diálogo", async () => {
    const d = dialogo({ acao: "excluir", path: "/casa", dir: true, on: null });
    clicar(d.render(), "arq-confirmar", d.cx);
    await d.assentar();
    expect(texto(d.render())).toContain("Operação recusada");
    expect(execs("rm")).toHaveLength(0);
  });

  it("os botões do cabeçalho abrem o diálogo na raiz", async () => {
    const m = await abrir();
    clicar(m.ultimo(), "arq-novo-arquivo", m.cx);
    clicar(m.ultimo(), "arq-nova-pasta", m.cx);
    expect(fx.overlays.map((o: any) => o.props.acao)).toEqual(["novo-arquivo", "nova-pasta"]);
    expect(fx.overlays[0].props).toMatchObject({ pasta: "/proj", view: "arquivos", modo: "acao" });
  });
});

describe("arquivos: dica em tudo que clica", () => {
  it("árvore, manual, prévia, menus e diálogos", async () => {
    fx.arquivos["/proj/Makefile"] = "x";
    const m = await abrir();
    clicar(m.ultimo(), "arq-src", m.cx);
    await m.assentar();
    expect(semDica(m.ultimo())).toEqual([]);
    expect(elementos(m.ultimo()).filter(clicavel).length).toBeGreaterThan(6);
    recusarVigia("/proj");
    await m.assentar();
    m.render();
    expect(semDica(m.render())).toEqual([]);
    comandar("arquivos.previa:Makefile");
    await m.assentar();
    expect(semDica(m.ultimo())).toEqual([]);
    expect(elementos(m.ultimo()).filter((e) => e.elId === "arq-voltar")).toHaveLength(1);

    for (const alvo of [{ path: "/proj/a", rel: "a", dir: false, on: null }, { path: "/proj", rel: "", dir: true, on: null, raiz: true }, { path: "/p/s", rel: "s", dir: true, on: "srv" }]) {
      const menu = montar(AgentShift, { props: { view: "arquivos", modo: "menu", ...alvo, espaco: "s1", overlay: "o" } });
      expect(semDica(menu.render())).toEqual([]);
    }
    for (const p of [{ acao: "novo-arquivo", pasta: "/p" }, { acao: "renomear", path: "/p/a" }, { acao: "excluir", path: "/p/a", dir: true }]) {
      const d = montar(AgentShift, { props: { view: "arquivos", modo: "acao", overlay: "o", on: null, ...p } });
      expect(semDica(d.render())).toEqual([]);
    }
  });

  it("os botões de ícone usam as peças de ui.js: todos com tooltip", async () => {
    const m = await abrir();
    for (const id of ["arq-novo-arquivo", "arq-nova-pasta"]) expect(temDica(achar(m.ultimo(), id))).toBe(true);
  });
});
