import { afterEach, beforeEach, describe, expect, it } from "vitest";
import AgentShift from "../../mod/agentshift/main.js";
import { achar, clicar, estilo, texto, todos } from "../calco/gpui-kit.js";
import { contagem, definirChecando, fx, zerar } from "../calco/herdr.js";
import { montar } from "../calco/montar.ts";
import { LANCAR } from "../../mod/agentshift/vistas/abrir-com.js";
import { espaco } from "./cena.ts";

const CHAVE = "agentshift.editor-externo";
// O lançamento é `sh -c LANCAR <programa> <args...>` (solto, sem esperar a saída); a busca é `sh -c 'command -v "$1"' sh <bin>`.
const lancou = (e: any) => e.comando === "sh" && e.args[1] === LANCAR;
const instaladosSao = (...bins: string[]) => {
  fx.responder = (cmd: string, args: string[]) => {
    if (cmd === "sh" && args[1] === LANCAR) return { code: 0, stdout: "", stderr: "" };
    if (cmd === "sh") return { code: bins.includes(args.at(-1)!) ? 0 : 1, stdout: "", stderr: "" };
    return { code: 0, stdout: "", stderr: "" };
  };
};
const buscas = () => fx.chamadas.exec.filter((e: any) => e.comando === "sh" && !lancou(e));
/** O que foi lançado, como `{ comando, args, opcoes }` do programa de verdade (sem o `sh -c` em volta). */
const abertos = () => fx.chamadas.exec.filter((e: any) => e.comando !== "sh" || lancou(e))
  .map((e: any) => (lancou(e) ? { comando: e.args[2], args: e.args.slice(3), opcoes: e.opcoes } : e));
const LANCADO = { timeout: 5000 };
const montadas: any[] = [];
const abrir = (props: any) => {
  const m = montar(AgentShift, { props });
  montadas.push(m);
  return m;
};
const MENU_ARQ = { view: "arquivos", modo: "menu", path: "/proj/a.ts", rel: "a.ts", dir: false, on: null, espaco: "s1", overlay: "ov1" };
const MENU_GIT = { view: "git", role: "menu", cwd: "/repo", space: "s1", file: { path: "src/a.ts", status: "M" }, staged: false, overlay: "ov2" };

beforeEach(() => {
  zerar();
  fx.espacos = [espaco("s1", "api", { active: true, folder: "/proj" })];
  instaladosSao();
});
afterEach(async () => {
  for (const m of montadas.splice(0)) await m.fechar();
});

describe("menu Arquivos", () => {
  it("tem Abrir com <padrão> e Abrir com…, além do Abrir no editor; sem consultar o PATH ao desenhar", () => {
    fx.compartilhado[CHAVE] = { v: 1, padrao: "zed", comando: "" };
    const m = abrir({ ...MENU_ARQ, padrao: "Zed" });
    const a = m.render();
    expect(texto(a)).toContain("Abrir no editor");
    expect(achar(a, "menu-externo")).toBeTruthy();
    expect(texto(achar(a, "menu-externo"))).toContain("Abrir com Zed");
    expect(texto(achar(a, "menu-abrir-com"))).toContain("Abrir com…");
    expect(contagem("exec")).toBe(0);
  });

  it("sem padrão escolhido o rótulo não escolhe um nome; em outra máquina os itens somem", () => {
    expect(texto(abrir(MENU_ARQ).render())).toContain("Abrir com o editor externo");
    const remoto = abrir({ ...MENU_ARQ, on: "srv" }).render();
    expect(texto(remoto)).not.toContain("Abrir com");
  });

  it("clicar no padrão lança o programa solto (script fixo, programa e argumentos posicionais, com prazo) e fecha o menu", async () => {
    fx.compartilhado[CHAVE] = { v: 1, padrao: "code", comando: "" };
    const m = abrir(MENU_ARQ);
    clicar(m.render(), "menu-externo", m.cx);
    await m.assentar();
    expect(fx.fechados).toContain("ov1");
    expect(abertos()).toEqual([{ comando: "code", args: ["/proj/a.ts"], opcoes: LANCADO }]);
    expect(buscas()).toHaveLength(0);
  });

  it("padrão automático procura o PATH na hora do clique e usa o primeiro instalado", async () => {
    instaladosSao("subl");
    const m = abrir(MENU_ARQ);
    clicar(m.render(), "menu-externo", m.cx);
    await m.assentar();
    expect(abertos()).toEqual([{ comando: "subl", args: ["/proj/a.ts"], opcoes: LANCADO }]);
  });

  it("programa que falta vira aviso, não exceção", async () => {
    fx.compartilhado[CHAVE] = { v: 1, padrao: "zed", comando: "" };
    // fora do PATH: o lançador sai com 127 antes de soltar
    fx.responder = (cmd: string, args: string[]) => ({ code: cmd === "sh" && args[1] === LANCAR && args[2] === "zed" ? 127 : 0, stdout: "", stderr: "" });
    const m = abrir(MENU_ARQ);
    clicar(m.render(), "menu-externo", m.cx);
    await m.assentar();
    expect(fx.chamadas.notify.at(-1)).toMatchObject({ level: "error", body: expect.stringContaining("Zed") });
    instaladosSao();
    fx.compartilhado[CHAVE] = { v: 1, padrao: null, comando: "" };
    clicar(m.render(), "menu-externo", m.cx);
    await m.assentar();
    expect(fx.chamadas.notify.at(-1).body).toMatch(/Nenhum editor/);
  });

  it("Abrir com… abre o popup", () => {
    const m = abrir(MENU_ARQ);
    clicar(m.render(), "menu-abrir-com", m.cx);
    expect(fx.overlays.at(-1)).toMatchObject({ kind: "popup", props: { view: "arquivos", modo: "abrir-com", caminho: "/proj/a.ts" } });
  });
});

describe("popup Abrir com…", () => {
  it("só ao abrir procura os instalados (um exec por programa) e lista só eles", async () => {
    instaladosSao("zed", "code");
    const m = abrir({ view: "arquivos", modo: "abrir-com", caminho: "/proj/a.ts", overlay: "ov3" });
    expect(texto(m.render())).toContain("Procurando");
    await m.assentar();
    expect(buscas().length).toBe(8);
    const a = m.render();
    expect(achar(a, "abrir-com-code")).toBeTruthy();
    expect(achar(a, "abrir-com-zed")).toBeTruthy();
    expect(() => achar(a, "abrir-com-subl")).toThrow();
    await m.avancar(10 * 60_000);
    expect(buscas().length).toBe(8); // parado, nada roda
  });

  it("popup não rola (AGENTS.md): nenhum contêiner com overflow_y_scroll*", async () => {
    instaladosSao("zed", "code");
    const m = abrir({ view: "arquivos", modo: "abrir-com", caminho: "/proj/a.ts", overlay: "ov3" });
    await m.assentar();
    const a = m.render();
    expect(achar(a, "abrir-com-code")).toBeTruthy();
    for (const el of todos(a)) for (const n of ["overflow_y_scrollbar", "overflow_y_scroll"]) expect(estilo(el, n), `${el.id} ${n}`).toBeUndefined();
  });

  it("não procura nada durante a checagem do herdr-app", async () => {
    definirChecando(true);
    const m = abrir({ view: "arquivos", modo: "abrir-com", caminho: "/x", overlay: "ov3" });
    await m.assentar();
    expect(contagem("exec")).toBe(0);
  });

  it("clicar abre naquele programa com a linha certa e fecha; falha fica no popup", async () => {
    instaladosSao("code", "zed");
    const m = abrir({ view: "git", role: "abrir-com", caminho: "/repo/a.ts", linha: 12, overlay: "ov3" });
    await m.assentar();
    clicar(m.render(), "abrir-com-code", m.cx);
    await m.assentar();
    expect(abertos()).toEqual([{ comando: "code", args: ["-g", "/repo/a.ts:12"], opcoes: LANCADO }]);
    expect(fx.fechados).toContain("ov3");
    fx.responder = (cmd: string, args: string[]) => (cmd === "sh" && args[1] !== LANCAR ? { code: 0, stdout: "", stderr: "" } : { code: 2, stdout: "", stderr: "boom" });
    fx.fechados.length = 0;
    clicar(m.render(), "abrir-com-zed", m.cx);
    await m.assentar();
    expect(fx.fechados).toEqual([]);
    expect(texto(m.render())).toContain("boom");
  });

  it("nenhum instalado: explica; comando personalizado aparece quando há", async () => {
    const m = abrir({ view: "arquivos", modo: "abrir-com", caminho: "/proj/a.ts", overlay: "ov3" });
    await m.assentar();
    expect(texto(m.render())).toContain("Nenhum editor da lista");
    fx.compartilhado[CHAVE] = { v: 1, padrao: "personalizado", comando: "/opt/ed {file}" };
    const a = m.render();
    clicar(a, "abrir-com-personalizado", m.cx);
    await m.assentar();
    expect(abertos()).toEqual([{ comando: "/opt/ed", args: ["/proj/a.ts"], opcoes: LANCADO }]);
  });
});

describe("lançador do editor externo", () => {
  it("o script é fixo e não espera o editor: nohup em segundo plano; texto de fora só como posicional", async () => {
    expect(LANCAR).toBe('command -v "$0" >/dev/null 2>&1 || exit 127; nohup "$0" "$@" >/dev/null 2>&1 &');
    // o caminho com aspa e $() vai como argumento, nunca no script
    instaladosSao();
    fx.compartilhado[CHAVE] = { v: 1, padrao: "code", comando: "" };
    const m = abrir({ ...MENU_ARQ, path: "/proj/a'$(x).ts" });
    clicar(m.render(), "menu-externo", m.cx);
    await m.assentar();
    const e = fx.chamadas.exec.find(lancou);
    expect(e.args).toEqual(["-c", LANCAR, "code", "/proj/a'$(x).ts"]);
    expect(e.opcoes).toEqual({ timeout: 5000 });
  });
  it("de verdade, num sh: volta logo mesmo com um programa que demora, e 127 para programa que falta", async () => {
    const { execFileSync, spawnSync } = await import("node:child_process");
    const inicio = Date.now();
    execFileSync("sh", ["-c", LANCAR, "sleep", "5"], { timeout: 4000 });
    expect(Date.now() - inicio).toBeLessThan(2000);
    expect(spawnSync("sh", ["-c", LANCAR, "programa-que-nao-existe-as"]).status).toBe(127);
  });
});

describe("menu Git", () => {
  it("de um arquivo tem os dois itens; o padrão abre o caminho absoluto; arquivo apagado ou remoto não", async () => {
    fx.compartilhado[CHAVE] = { v: 1, padrao: "cursor", comando: "" };
    const m = abrir(MENU_GIT);
    const a = m.render();
    expect(texto(achar(a, "git-menu-externo"))).toContain("Abrir com Cursor");
    clicar(a, "git-menu-externo", m.cx);
    await m.assentar();
    expect(abertos()).toEqual([{ comando: "cursor", args: ["/repo/src/a.ts"], opcoes: LANCADO }]);
    clicar(a, "git-menu-abrir-com", m.cx);
    expect(fx.overlays.at(-1)).toMatchObject({ props: { view: "git", role: "abrir-com", caminho: "/repo/src/a.ts" } });
    expect(() => achar(abrir({ ...MENU_GIT, file: { path: "x", status: "D" } }).render(), "git-menu-externo")).toThrow();
    expect(() => achar(abrir({ ...MENU_GIT, on: "srv" }).render(), "git-menu-externo")).toThrow();
  });
});

describe("configurações: Editor externo", () => {
  const cfg = (props = {}) => abrir({ view: "config", overlay: "o1", secao: "editor", ...props });

  it("escolher o padrão publica em agentshift.editor-externo; salvar grava o comando", () => {
    const m = cfg();
    clicar(m.render(), "editor-zed", m.cx);
    expect(fx.compartilhado[CHAVE]).toEqual({ v: 1, padrao: "zed", comando: "" });
    expect(texto(achar(m.render(), "editor-zed"))).toContain("padrão");
    m.vista.vista.editorExt.comando.digitar("/opt/ed {file}", m.cx);
    clicar(m.render(), "editor-salvar", m.cx);
    expect(fx.compartilhado[CHAVE]).toEqual({ v: 1, padrao: "zed", comando: "/opt/ed {file}" });
    clicar(m.render(), "editor-personalizado", m.cx);
    expect(fx.compartilhado[CHAVE].padrao).toBe("personalizado");
    clicar(m.render(), "editor-auto", m.cx);
    expect(fx.compartilhado[CHAVE].padrao).toBeNull();
  });

  it("Testar só roda ao clicar e diz o resultado; comando fora da lista é recusado", async () => {
    instaladosSao("zed");
    fx.compartilhado[CHAVE] = { v: 1, padrao: "zed", comando: "" };
    const m = cfg();
    await m.assentar();
    expect(contagem("exec")).toBe(0);
    clicar(m.render(), "editor-testar", m.cx);
    await m.assentar();
    expect(texto(achar(m.render(), "editor-resultado"))).toContain("Zed está instalado");
    clicar(m.render(), "editor-personalizado", m.cx);
    m.vista.vista.editorExt.comando.digitar("rm -rf {file}", m.cx);
    clicar(m.render(), "editor-testar", m.cx);
    await m.assentar();
    expect(texto(achar(m.render(), "editor-resultado"))).toContain("lista de editores permitidos");
  });

  it("parada e na checagem não roda nada", async () => {
    definirChecando(true);
    const m = cfg();
    expect(texto(m.render())).toContain("Indisponível");
    await m.avancar(10 * 60_000);
    expect(contagem("exec") + contagem("setShared")).toBe(0);
  });
});
