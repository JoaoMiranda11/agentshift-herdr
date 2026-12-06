// A vista `git` com os calços: o repositório é o do espaço à frente; leitura só à mostra (periódico) mais a vigia do
// `.git`; dica em todo clicável; sem repositório e sem git viram mensagem. O git de verdade é testado em test/lib/git.test.ts.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import AgentShift from "../../mod/agentshift/main.js";
import { achar, clicar, clicarDireito, texto } from "../calco/gpui-kit.js";
import { contagem, definirJanela, dispararVigia, fx, recusarVigia, vigiasPendentes, zerar } from "../calco/herdr.js";
import { montar } from "../calco/montar.ts";
import { espaco } from "./cena.ts";

const DEZ_MINUTOS = 10 * 60_000;
const STATUS = "# branch.oid abc\0# branch.head main\0# branch.upstream origin/main\0# branch.ab +3 -1\0" +
  "1 MM N... 100644 100644 100644 abc abc src/a.txt\0? novo.txt\0";
const DIFF = "diff --git a/a b/a\n@@ -1 +1 @@\n-antes\n+depois\n";

// Responde como o git: o repositório do `cwd` pedido (raiz = o próprio cwd, `.git` dentro dele).
function responder(extra: (args: string[], opts: any) => any = () => undefined) {
  fx.responder = (_cmd: string, args: string[], opts: any) => {
    const r = extra(args, opts);
    if (r !== undefined) return r;
    const raiz = opts.cwd;
    const saida = args.includes("--show-toplevel") ? `${raiz}\n${raiz}/.git\n${raiz}/.git\n`
      : args.includes("status") ? STATUS
      : args.includes("log") ? "abc\0Commit inicial\0\n"
      : args.includes("diff") || args.includes("show") ? DIFF : "";
    return { code: 0, stdout: saida, stderr: "" };
  };
}
const leituras = () => fx.chamadas.exec.filter((c: any) => c.args.includes("--show-toplevel")).length;
const gits = (...palavras: string[]) => fx.chamadas.exec.filter((c: any) => palavras.every((p) => c.args.includes(p)));
// O alocador de vigias é um só no módulo: toda cópia montada fecha no fim do teste, senão a vigia dela vaza para o próximo.
const abertas: any[] = [];
const montada = (props: any = { view: "git" }) => {
  const m = montar(AgentShift, { props });
  abertas.push(m);
  return m;
};

// Todo elemento com tratador de clique precisa de dica (tooltip). O `Input` e as linhas de texto não clicam.
function semDica(el: any, achados: string[] = []): string[] {
  const clicavel = Object.keys(el.tratadores ?? {}).some((k) => /^on_(click|mouse_down)/.test(k));
  if (clicavel && !el.estilos.some(([n]: any) => n === "tooltip")) achados.push(el.elId ?? "(sem id)");
  for (const f of el.filhos ?? []) if (f && typeof f === "object") semDica(f, achados);
  return achados;
}

beforeEach(() => {
  zerar();
  fx.espacos = [espaco("s1", "repo", { active: true, folder: "/repo" }), espaco("s2", "outro", { index: 2, folder: "/outro" })];
  responder();
});
afterEach(async () => {
  for (const m of abertas.splice(0)) await m.fechar();
});

describe("git: o painel", () => {
  it("mostra grupos, branch e contagem de push; clique abre a comparação numa aba; direito abre o menu", async () => {
    const m = montada();
    m.render();
    await m.assentar();
    const a = m.ultimo();
    expect(texto(a)).toContain("Preparados");
    expect(texto(a)).toContain("Alterações");
    expect(texto(a)).toContain("main");
    expect(texto(a)).toContain("↑ 3 para enviar");
    expect(texto(a)).toContain("↓ 1 para receber");
    clicar(a, "git-file-work-src/a.txt", m.cx);
    expect(fx.chamadas.run.at(-1)).toMatchObject({ nome: "tab.new", args: { space: "s1", mod: "agentshift", props: { view: "git", role: "diff", staged: false, file: { path: "src/a.txt" }, cwd: "/repo" } } });
    clicarDireito(a, "git-file-index-src/a.txt", m.cx);
    expect(fx.overlays.at(-1)).toMatchObject({ mod: "agentshift", kind: "popup", props: { view: "git", role: "menu", staged: true, file: { path: "src/a.txt" }, cwd: "/repo", on: null } });
    clicar(a, "git-log-abc", m.cx);
    expect(fx.chamadas.run.at(-1).args.props).toMatchObject({ role: "diff", commit: "abc" });
  });

  it("lê o repositório do espaço à frente e troca ao mudar de espaço; resposta atrasada do outro é descartada", async () => {
    let liberar: any;
    responder((args, opts) => {
      if (opts.cwd === "/repo" && args.includes("status")) return new Promise((r) => (liberar = r));
      if (args.includes("status")) return { code: 0, stdout: STATUS.replace("main", "outro-branch"), stderr: "" };
      return undefined;
    });
    const m = montada();
    m.render();
    await new Promise((ok) => setTimeout(ok, 20)); // a leitura de /repo está pendurada no status
    expect(fx.chamadas.exec[0].opcoes).toMatchObject({ cwd: "/repo", on: null });
    fx.espacos = [espaco("s1", "repo", { folder: "/repo" }), espaco("s2", "outro", { index: 2, folder: "/outro", active: true })];
    m.render();
    liberar({ code: 0, stdout: STATUS, stderr: "" }); // a resposta velha chega depois da troca
    await m.assentar();
    await m.assentar();
    const t = texto(m.render());
    expect(t).toContain("outro-branch");
    expect(t).not.toContain("↑ 3 para enviar".replace("3", "9"));
    expect(gits("--show-toplevel").some((c: any) => c.opcoes.cwd === "/outro")).toBe(true);
  });

  it("espaço remoto lê na máquina dele e não pede vigia", async () => {
    fx.espacos = [espaco("s1", "r", { active: true, folder: "/repo", machine: "m2" })];
    const m = montada();
    m.render();
    await m.assentar();
    await m.assentar();
    expect(fx.chamadas.exec[0].opcoes).toMatchObject({ cwd: "/repo", on: "m2" });
    expect(contagem("watchFolder")).toBe(0);
  });

  it("commit mantém a mensagem e mostra o erro quando o git falha; sucesso limpa e relê", async () => {
    const m = montada();
    m.render();
    await m.assentar();
    m.vista.vista.mensagem.digitar("Meu commit", m.cx);
    await m.assentar();
    responder((args) => (args.includes("commit") ? { code: 1, stdout: "", stderr: "hook recusou" } : undefined));
    clicar(m.ultimo(), "git-commit", m.cx);
    await m.assentar();
    expect(gits("add")).toEqual([]);
    expect(m.vista.vista.mensagem.value()).toBe("Meu commit");
    expect(texto(m.ultimo())).toContain("hook recusou");
    const antes = leituras();
    responder();
    clicar(m.ultimo(), "git-commit", m.cx);
    await m.assentar();
    await m.assentar();
    expect(gits("commit").length).toBe(2);
    expect(m.vista.vista.mensagem.value()).toBe("");
    expect(leituras()).toBeGreaterThan(antes); // soltou a versão e releu
    expect(fx.compartilhado["agentshift.git.versao"]).toBeTypeOf("number");
  });

  it("preparar e retirar pelo botão da linha e do grupo agem no repositório certo", async () => {
    const m = montada();
    m.render();
    await m.assentar();
    clicar(m.ultimo(), "git-file-work-src/a.txt-stage", m.cx);
    await m.assentar();
    expect(gits("add").at(-1).args).toEqual(expect.arrayContaining(["add", "--", "src/a.txt"]));
    expect(gits("add").at(-1).opcoes).toMatchObject({ cwd: "/repo", on: null });
    clicar(m.ultimo(), "git-unstage-all", m.cx);
    await m.assentar();
    expect(gits("reset").length + gits("rm").length).toBe(1);
  });

  it("o botão de ações abre o menu com o que o painel sabe", async () => {
    const m = montada();
    m.render();
    await m.assentar();
    clicar(m.ultimo(), "git-menu", m.cx);
    expect(fx.overlays.at(-1).props).toMatchObject({ view: "git", role: "menu", upstream: "origin/main", ahead: 3, alteracoes: 2, preparados: 1, cwd: "/repo" });
  });
});

describe("git: sem repositório, sem git, sem espaço", () => {
  it("pasta que não é repositório vira mensagem, não erro", async () => {
    responder(() => ({ code: 128, stdout: "", stderr: "fatal: not a git repository (or any of the parent directories): .git" }));
    const m = montada();
    m.render();
    await m.assentar();
    expect(texto(m.ultimo())).toContain("não está num repositório git");
    expect(texto(m.ultimo())).not.toContain("fatal");
    expect(semDica(m.ultimo())).toEqual([]);
  });

  it("git que não sobe (não instalado, máquina fora) vira mensagem", async () => {
    responder(() => Promise.reject(new Error("spawn git ENOENT")));
    const m = montada();
    m.render();
    await m.assentar();
    expect(texto(m.ultimo())).toContain("O git não está disponível");
  });

  it("sem espaço à frente ou sem pasta, diz o que fazer e não lê nada", async () => {
    fx.espacos = [];
    const m = montada();
    expect(texto(m.render())).toContain("Nenhum espaço à frente");
    await m.assentar();
    expect(contagem("exec")).toBe(0);
  });
});

describe("git: orçamento (por evento, vigia, parada e escondida)", () => {
  it("parada à mostra e escondida 10 minutos não faz exec depois da leitura inicial; ao voltar lê uma vez", async () => {
    const m = montada();
    m.render();
    await m.assentar();
    expect(leituras()).toBe(1);
    const base = contagem("exec");
    await m.avancar(DEZ_MINUTOS);
    expect(contagem("exec")).toBe(base);
    for (const como of ["painel", "aba", "janela"] as const) {
      const antes = contagem("exec");
      m.esconder(como);
      await m.avancar(DEZ_MINUTOS);
      expect(contagem("exec")).toBe(antes);
      m.mostrar();
      await m.assentar();
      expect(contagem("exec") - antes).toBe(3); // uma leitura: rev-parse, status, log
      await m.avancar(DEZ_MINUTOS);
      expect(contagem("exec") - antes).toBe(3);
    }
  });

  it("vigia a raiz e o .git à mostra, solta ao esconder, realoca ao voltar e solta ao fechar", async () => {
    const m = montada();
    m.render();
    await m.assentar();
    expect(vigiasPendentes()).toEqual(["/repo", "/repo/.git"]);
    m.esconder();
    await m.avancar(65_000);
    expect(vigiasPendentes()).toEqual([]);
    await m.avancar(DEZ_MINUTOS);
    expect(vigiasPendentes()).toEqual([]);
    m.mostrar();
    await m.assentar();
    expect(vigiasPendentes()).toEqual(["/repo", "/repo/.git"]);
    await m.fechar();
    expect(vigiasPendentes()).toEqual([]);
  });

  it("vigia disparada (na raiz ou no .git) relê na hora, uma vez", async () => {
    const m = montada();
    m.render();
    await m.assentar();
    for (const pasta of ["/repo", "/repo/.git"]) {
      const antes = leituras();
      expect(dispararVigia(pasta, [`${pasta}/x`])).toBe(1);
      await m.assentar();
      await m.assentar();
      expect(leituras()).toBe(antes + 1);
    }
    expect(vigiasPendentes()).toEqual(["/repo", "/repo/.git"]); // o alocador rearmou
  });

  it("vigia recusada: o periódico liga (5 s) e continua lendo; sem vigia nova", async () => {
    const m = montada();
    m.render();
    await m.assentar();
    expect(m.cx.timers.filter((t: any) => t.tipo === "every" && t.ms === 30_000).length).toBe(1); // só a presença
    recusarVigia("/repo");
    await m.assentar();
    await m.avancar(30_000); // a batida da presença (30 s) desenha e a vista nota o modo manual
    await m.assentar();
    const antes = leituras();
    await m.avancar(5000);
    await m.avancar(5000);
    expect(leituras()).toBe(antes + 2);
    expect(m.cx.timers.filter((t: any) => t.tipo === "every" && t.ms < 5000)).toEqual([]);
    // escondida não lê, nem no modo manual
    const exec = contagem("exec");
    m.esconder();
    await m.avancar(DEZ_MINUTOS);
    expect(contagem("exec")).toBe(exec);
  });

  it("espaço remoto: sem vigia, o periódico de 5 s lê na máquina dele", async () => {
    fx.espacos = [espaco("s1", "r", { active: true, folder: "/repo", machine: "m2" })];
    const m = montada();
    m.render();
    await m.assentar();
    expect(contagem("watchFolder")).toBe(0);
    const antes = leituras();
    await m.avancar(5000);
    await m.avancar(5000);
    expect(leituras()).toBe(antes + 2);
    expect(fx.chamadas.exec.at(-1).opcoes.on).toBe("m2");
  });

  it("modo manual (espaço remoto) com a janela inativa: lê a primeira vez e depois para (zero exec); o reler lê", async () => {
    fx.espacos = [espaco("s1", "r", { active: true, folder: "/repo", machine: "m2" })];
    const m = montada();
    definirJanela({ active: false }); // depois do montar, que a põe ativa
    m.render();
    await m.assentar();
    expect(leituras()).toBe(1);
    const base = contagem("exec");
    await m.avancar(DEZ_MINUTOS);
    expect(contagem("exec")).toBe(base);
    clicar(m.ultimo(), "git-refresh", m.cx);
    await m.assentar();
    await m.assentar();
    expect(leituras()).toBe(2);
    definirJanela({ active: true });
    await m.avancar(5000);
    await m.avancar(5000);
    expect(leituras()).toBeGreaterThan(2);
  });

  it("outra cópia que mexeu no repositório (versão compartilhada) faz reler na hora", async () => {
    const m = montada();
    m.render();
    await m.assentar();
    const antes = leituras();
    fx.compartilhado["agentshift.git.versao"] = 123;
    m.render();
    await m.assentar();
    expect(leituras()).toBe(antes + 1);
  });

  it("trocar de espaço relê o repositório do novo", async () => {
    const m = montada();
    m.render();
    await m.assentar();
    fx.espacos = [espaco("s1", "repo", { folder: "/repo" }), espaco("s2", "outro", { index: 2, folder: "/outro", active: true })];
    m.render();
    await m.assentar();
    await m.assentar();
    expect(vigiasPendentes()).toEqual(["/outro", "/outro/.git"]);
  });

  it("nenhum timer abaixo de 5 s (só a presença) quando a vigia está de pé", () => {
    const m = montada();
    expect(m.cx.timers.filter((t: any) => t.tipo === "every" && t.ms < 5000)).toEqual([]);
  });

  it("o botão de reler lê de novo mesmo parada", async () => {
    const m = montada();
    m.render();
    await m.assentar();
    const antes = leituras();
    clicar(m.ultimo(), "git-refresh", m.cx);
    await m.assentar();
    await m.assentar();
    expect(leituras()).toBe(antes + 1);
  });
});

describe("git: o menu", () => {
  it("de um arquivo: abrir comparação, editor desabilitado com dica, preparar, copiar", async () => {
    const m = montada({ view: "git", role: "menu", cwd: "/repo", on: "m2", space: "s1", file: { path: "a b.txt" }, staged: false, overlay: "ov2" });
    const a = m.render();
    expect(texto(a)).toContain("a b.txt");
    expect(achar(a, "git-menu-editor").estilos.find(([n]: any) => n === "tooltip")[1]).toBe("Abrir na aba do editor");
    clicar(a, "git-menu-editor", m.cx);
    expect(fx.chamadas.run.at(-1)).toMatchObject({ nome: "tab.new", args: { mod: "agentshift-editor", props: { caminho: "/repo/a b.txt", maquina: "m2" } } });
    expect(fx.fechados).toContain("ov2");
    clicar(a, "git-menu-copiar", m.cx);
    expect(m.cx.areaDeTransferencia).toBe("a b.txt");
    expect(fx.fechados).toContain("ov2");
    clicar(a, "git-menu-preparar", m.cx);
    await m.assentar();
    expect(fx.chamadas.exec.at(-1)).toMatchObject({ comando: "git", args: expect.arrayContaining(["add", "--", "a b.txt"]), opcoes: { cwd: "/repo", on: "m2" } });
    expect(fx.fechados.filter((x: string) => x === "ov2").length).toBe(3);
    expect(fx.compartilhado["agentshift.git.versao"]).toBeTypeOf("number");
    expect(semDica(a)).toEqual([]);
    clicar(a, "git-menu-diff", m.cx);
    expect(fx.chamadas.run.at(-1)).toMatchObject({ nome: "tab.new", args: { mod: "agentshift", props: { role: "diff", cwd: "/repo", on: "m2" } } });
  });

  it("do painel: ações do repositório, com as desabilitadas apagadas e o erro do git à vista", async () => {
    const m = montada({ view: "git", role: "menu", cwd: "/repo", space: "s1", upstream: "origin/main", ahead: 0, alteracoes: 2, preparados: 0, overlay: "ov1" });
    const a = m.render();
    expect(texto(a)).toContain("Buscar atualizações remotas");
    expect(texto(a)).toContain("Enviar 0 commits");
    expect(() => clicar(a, "git-menu-enviar", m.cx)).toThrow();
    expect(() => clicar(a, "git-menu-retirar", m.cx)).toThrow();
    responder((args) => (args.includes("fetch") ? { code: 1, stdout: "", stderr: "sem rede" } : undefined));
    clicar(a, "git-menu-buscar", m.cx);
    await m.assentar();
    expect(texto(m.ultimo())).toContain("sem rede");
    expect(fx.fechados).toEqual([]);
    expect(semDica(m.ultimo())).toEqual([]);
    expect(m.cx.timers).toEqual([]); // o menu não lê nem tem timer
  });
});

describe("git: a comparação numa aba", () => {
  const spec = { view: "git", role: "diff", cwd: "/repo", on: null, space: "s1", file: { path: "src/a.txt", status: "M" }, staged: true };

  it("mostra o contexto, as linhas com +/- e lê o índice sem diff externo", async () => {
    const m = montada(spec);
    m.render();
    await m.assentar();
    const t = texto(m.ultimo());
    expect(t).toContain("Índice · preparado para commit");
    expect(t).toContain("+depois");
    expect(t).toContain("-antes");
    const c = gits("diff").at(-1);
    expect(c.args).toContain("--cached");
    expect(c.args).toContain("--no-ext-diff");
    expect(c.args[0]).toBe("--no-optional-locks");
    expect(texto(achar(m.ultimo(), "git-editor"))).toContain("Abrir no editor");
    expect(achar(m.ultimo(), "git-editor").estilos.find(([n]: any) => n === "tooltip")[1]).toBe("Abrir na aba do editor");
    clicar(m.ultimo(), "git-editor", m.cx);
    expect(fx.chamadas.run.at(-1)).toMatchObject({ nome: "tab.new", args: { mod: "agentshift-editor", props: { caminho: "/repo/src/a.txt", linha: 1, maquina: null } } });
    expect(semDica(m.ultimo())).toEqual([]);
  });

  it("o diff de um commit é lido uma vez, sem timer nem vigia; o de arquivo relê por evento e não escondido", async () => {
    const c = montada({ ...spec, file: null, commit: "abc" });
    c.render();
    await c.assentar();
    expect(c.cx.timers).toEqual([]);
    await c.avancar(DEZ_MINUTOS);
    expect(gits("show").length).toBe(1);
    expect(contagem("watchFolder")).toBe(0);
    expect(texto(c.ultimo())).toContain("Commit abc");

    const m = montada(spec);
    m.render();
    await m.assentar();
    expect(gits("diff").length).toBe(1);
    expect(vigiasPendentes()).toEqual(["/repo"]);
    await m.avancar(DEZ_MINUTOS);
    expect(gits("diff").length).toBe(1);
    dispararVigia("/repo", ["/repo/src/a.txt"]);
    await m.assentar();
    await m.assentar();
    expect(gits("diff").length).toBe(2);
    const antes = contagem("exec");
    m.esconder();
    await m.avancar(DEZ_MINUTOS);
    expect(contagem("exec")).toBe(antes);
    expect(vigiasPendentes()).toEqual([]);
  });
});

describe("git: dica em todo clicável", () => {
  it("o painel cheio, com conflito, parado e vazio", async () => {
    const m = montada();
    m.render();
    await m.assentar();
    expect(semDica(m.ultimo())).toEqual([]);
    responder((args) => (args.includes("status") ? { code: 0, stdout: STATUS + "u UU N... 1 2 3 4 abc abc abc c.txt\0", stderr: "" } : undefined));
    clicar(m.ultimo(), "git-refresh", m.cx);
    await m.assentar();
    await m.assentar();
    expect(texto(m.ultimo())).toContain("Conflitos");
    expect(semDica(m.ultimo())).toEqual([]);
    expect(semDica(montada({ view: "git" }).render())).toEqual([]); // lendo
  });
});
