// A vista `branches` com os calços e um repositório de verdade (descartável, com remota local e uma worktree): o
// repositório é o do espaço à frente, leitura por evento (vigia) e só à mostra, dica em todo clicável.
import { execFileSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import AgentShift from "../../mod/agentshift/main.js";
import { achar, apertar, clicar, texto } from "../calco/gpui-kit.js";
import { contagem, dispararVigia, fx, recusarVigia, vigiasPendentes, zerar } from "../calco/herdr.js";
import { montar } from "../calco/montar.ts";
import { espaco } from "./cena.ts";

const DEZ_MINUTOS = 10 * 60_000;
const ENV = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null", GIT_AUTHOR_NAME: "T", GIT_AUTHOR_EMAIL: "t@example.invalid", GIT_COMMITTER_NAME: "T", GIT_COMMITTER_EMAIL: "t@example.invalid" };
const g = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", env: ENV, stdio: ["ignore", "pipe", "pipe"] });
let base: string, repo: string, remota: string, wt: string;

const leituras = () => fx.chamadas.exec.filter((c: any) => c.args.includes("--show-toplevel")).length;
const abertas: any[] = [];
const montada = (props: any = { view: "branches" }) => {
  const m = montar(AgentShift, { props });
  abertas.push(m);
  return m;
};
const doisCliques = (m: any, id: string) => achar(m.render(), id).tratadores.on_mouse_down_left({ click_count: 2 }, m.cx);
function semDica(el: any, achados: string[] = []): string[] {
  const clicavel = Object.keys(el.tratadores ?? {}).some((k) => /^on_(click|mouse_down)/.test(k));
  if (clicavel && !el.estilos.some(([n]: any) => n === "tooltip")) achados.push(el.elId ?? "(sem id)");
  for (const f of el.filhos ?? []) if (f && typeof f === "object") semDica(f, achados);
  return achados;
}
const gitDe = () => {
  fx.responder = (cmd: string, args: string[], opts: any) => {
    try { return { code: 0, stdout: execFileSync(cmd, args, { cwd: opts.cwd, encoding: "utf8", env: ENV, stdio: ["ignore", "pipe", "pipe"] }), stderr: "" }; }
    catch (e: any) { return { code: e.status, stdout: e.stdout || "", stderr: e.stderr || "" }; }
  };
};

beforeEach(() => {
  zerar();
  base = realpathSync(mkdtempSync(join(process.env.XDG_RUNTIME_DIR || tmpdir(), "as-br-")));
  remota = join(base, "remota.git"); repo = join(base, "repo"); wt = join(base, "wt");
  g(base, "init", "-q", "--bare", "-b", "main", remota);
  g(base, "init", "-q", "-b", "main", repo);
  writeFileSync(join(repo, "a.txt"), "a\n"); g(repo, "add", "."); g(repo, "commit", "-q", "-m", "inicial");
  g(repo, "remote", "add", "origin", remota); g(repo, "push", "-q", "-u", "origin", "main");
  g(repo, "switch", "-q", "-c", "so-remota"); g(repo, "push", "-q", "origin", "so-remota");
  g(repo, "switch", "-q", "main"); g(repo, "branch", "-q", "-D", "so-remota");
  g(repo, "branch", "mesclada");
  g(repo, "switch", "-q", "-c", "nova"); writeFileSync(join(repo, "b.txt"), "b\n"); g(repo, "add", "."); g(repo, "commit", "-q", "-m", "só na nova");
  g(repo, "switch", "-q", "main");
  g(repo, "worktree", "add", "-q", wt, "-b", "na-wt");
  writeFileSync(join(repo, "a.txt"), "a\nmais\n"); g(repo, "commit", "-q", "-am", "main anda");
  gitDe();
  fx.espacos = [espaco("s1", "repo", { active: true, folder: repo })];
});
afterEach(async () => {
  for (const m of abertas.splice(0)) await m.fechar();
  rmSync(base, { recursive: true, force: true });
});

describe("branches: o painel", () => {
  it("lista as seções; um clique seleciona, dois trocam; na worktree, abre uma aba lá", async () => {
    const m = montada();
    m.render();
    await m.assentar();
    await m.assentar();
    const el = m.render();
    expect(texto(achar(el, "br-l-main"))).toMatch(/^✓ main ↑1/);
    expect(texto(el)).toContain("Locais · 4");
    expect(texto(el)).toContain("Remotas · 1");
    achar(el, "br-l-nova").tratadores.on_mouse_down_left({ click_count: 1 }, m.cx);
    expect(fx.chamadas.run).toEqual([]);
    expect(g(repo, "branch", "--show-current").trim()).toBe("main");
    doisCliques(m, "br-l-nova");
    await m.assentar();
    await m.assentar();
    expect(g(repo, "branch", "--show-current").trim()).toBe("nova");
    expect(fx.compartilhado["agentshift.git.versao"]).toBeTypeOf("number");
    await m.assentar();
    expect(texto(achar(m.render(), "br-l-nova"))).toMatch(/^✓ nova/); // releu depois de trocar
    doisCliques(m, "br-l-na-wt");
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "tab.new", args: { space: "s1", folder: wt } });
  });

  it("o filtro esconde o que não casa", async () => {
    const m = montada();
    m.render();
    await m.assentar();
    await m.assentar();
    m.vista.vista.busca.digitar("mescl", m.cx);
    const el = m.render();
    expect(texto(el)).toContain("Locais · 1");
    expect(texto(el)).not.toContain("Remotas ·");
  });

  it("com agente trabalhando nesta pasta, trocar pede confirmação (e a troca só acontece no diálogo)", async () => {
    fx.agentes = [{ address: "t9", pane: "p9", space: "s1", space_name: "repo", status: "working", title: "✳ Revisar", program: { name: "Claude Code" } }];
    fx.paineis = [{ pane: "p9", tab: "t1", cwd: join(repo, "daemon"), terminal: "t9" }];
    const m = montada();
    m.render();
    await m.assentar();
    await m.assentar();
    doisCliques(m, "br-l-nova");
    await m.assentar();
    expect(g(repo, "branch", "--show-current").trim()).toBe("main");
    expect(fx.overlays[0]).toMatchObject({ mod: "agentshift", kind: "dialog", props: { view: "branches", role: "acao", acao: "trocar", agentes: ["Revisar (repo)"] } });
    const d = montada({ ...fx.overlays[0].props, overlay: "ov1" });
    const a = d.render();
    expect(texto(a)).toContain("• Revisar (repo)");
    clicar(a, "br-confirmar", d.cx);
    await d.assentar();
    expect(g(repo, "branch", "--show-current").trim()).toBe("nova");
    expect(fx.fechados).toEqual(["ov1"]);
  });

  it("clique direito abre o menu da branch; o menu age e fecha", async () => {
    const m = montada();
    m.render();
    await m.assentar();
    await m.assentar();
    apertar(m.render(), "br-l-nova", m.cx, "right");
    const ov = fx.overlays.at(-1);
    expect(ov).toMatchObject({ kind: "popup", props: { view: "branches", role: "menu" } });
    expect(ov.props.itens.map((i: any) => i.id)).toEqual(["trocar", "criar", "renomear", "apagar"]);
    const menu = montada({ ...ov.props, overlay: "ov9" });
    const a = menu.render();
    expect(semDica(a)).toEqual([]);
    clicar(a, "br-menu-criar", menu.cx);
    expect(fx.fechados).toEqual(["ov9"]);
    expect(fx.overlays.at(-1).props).toMatchObject({ role: "acao", acao: "criar", base: "nova" });
  });

  it("nova branch pelo botão abre o diálogo a partir da selecionada", async () => {
    const m = montada();
    m.render();
    await m.assentar();
    await m.assentar();
    achar(m.render(), "br-l-nova").tratadores.on_mouse_down_left({ click_count: 1 }, m.cx);
    clicar(m.render(), "br-nova", m.cx);
    expect(fx.overlays.at(-1).props).toMatchObject({ role: "acao", acao: "criar", base: "nova", ctx: { cwd: repo } });
  });
});

describe("branches: o diálogo de ação", () => {
  it("apagar mostra os commits que se perdem e só então usa -D", async () => {
    const nova = { nome: "nova", remota: false, upstream: null };
    const d = montada({ view: "branches", role: "acao", acao: "apagar", ctx: { cwd: repo, on: null }, branch: nova, overlay: "ov1" });
    d.render();
    await d.assentar();
    const el = d.render();
    expect(texto(el)).toContain("Estes commits só existem nela");
    expect(texto(achar(el, "br-perdidos"))).toContain("só na nova");
    expect(texto(achar(el, "br-confirmar"))).toBe("Apagar mesmo assim");
    expect(semDica(el)).toEqual([]);
    clicar(el, "br-confirmar", d.cx);
    await d.assentar();
    await d.assentar();
    expect(g(repo, "branch", "--list", "nova").trim()).toBe("");
    expect(fx.fechados).toEqual(["ov1"]);
  });

  it("criar e trocar; nome inválido mostra o erro e não fecha", async () => {
    const d = montada({ view: "branches", role: "acao", acao: "criar", ctx: { cwd: repo, on: null }, base: "main", overlay: "ov2" });
    d.render();
    d.vista.vista.entrada.digitar("nome inválido..", d.cx);
    clicar(d.render(), "br-confirmar", d.cx);
    await d.assentar();
    await d.assentar();
    expect(texto(d.render())).toContain("não é um nome de branch válido");
    expect(fx.fechados).toEqual([]);
    d.vista.vista.entrada.digitar("feita", d.cx);
    clicar(d.render(), "br-criar-trocar", d.cx);
    await d.assentar();
    await d.assentar();
    expect(g(repo, "branch", "--show-current").trim()).toBe("feita");
    expect(fx.fechados).toEqual(["ov2"]);
  });

  it("cancelar fecha sem fazer nada; renomear usa o nome atual como ponto de partida", async () => {
    const d = montada({ view: "branches", role: "acao", acao: "renomear", ctx: { cwd: repo, on: null }, branch: { nome: "nova" }, overlay: "ov3" });
    expect(d.vista.vista.entrada.value()).toBe("nova");
    clicar(d.render(), "br-cancelar", d.cx);
    expect(fx.fechados).toEqual(["ov3"]);
    expect(fx.chamadas.exec).toEqual([]);
  });
});

describe("branches: sem repositório, sem git, troca de espaço", () => {
  it("pasta que não é repositório vira mensagem", async () => {
    fx.espacos = [espaco("s1", "x", { active: true, folder: base })];
    const m = montada();
    m.render();
    await m.assentar();
    expect(texto(m.ultimo())).toContain("não está num repositório git");
    expect(semDica(m.ultimo())).toEqual([]);
  });

  it("git que não sobe vira mensagem; sem espaço, diz o que fazer e não lê", async () => {
    fx.responder = () => Promise.reject(new Error("spawn git ENOENT"));
    const m = montada();
    m.render();
    await m.assentar();
    expect(texto(m.ultimo())).toContain("O git não está disponível");
    zerar();
    fx.espacos = [];
    expect(texto(montada().render())).toContain("Nenhum espaço à frente");
    expect(contagem("exec")).toBe(0);
  });

  it("trocar de espaço lê o outro repositório e vigia as pastas dele", async () => {
    const outro = join(base, "outro");
    g(base, "init", "-q", "-b", "principal", outro);
    writeFileSync(join(outro, "x"), "x"); g(outro, "add", "."); g(outro, "commit", "-q", "-m", "x");
    const m = montada();
    m.render();
    await m.assentar();
    await m.assentar();
    expect(texto(m.render())).toContain("em main");
    expect(vigiasPendentes()).toEqual([repo, join(repo, ".git")]);
    fx.espacos = [espaco("s1", "repo", { folder: repo }), espaco("s2", "outro", { index: 2, folder: outro, active: true })];
    m.render();
    await m.assentar();
    await m.assentar();
    expect(texto(m.render())).toContain("em principal");
    expect(vigiasPendentes()).toEqual([outro, join(outro, ".git")]);
  });
});

describe("branches: orçamento (por evento)", () => {
  it("parada e escondida 10 minutos não faz exec depois da leitura inicial; ao voltar lê uma vez", async () => {
    const m = montada();
    m.render();
    await m.assentar();
    await m.assentar();
    const lidas = leituras();
    expect(lidas).toBe(1);
    const base0 = contagem("exec");
    await m.avancar(DEZ_MINUTOS);
    expect(contagem("exec")).toBe(base0);
    for (const como of ["painel", "aba", "janela"] as const) {
      const antes = contagem("exec");
      m.esconder(como);
      await m.avancar(DEZ_MINUTOS);
      expect(contagem("exec")).toBe(antes);
      expect(vigiasPendentes()).toEqual([]);
      m.mostrar();
      await m.assentar();
      await m.assentar();
      expect(fx.chamadas.exec.slice(antes).filter((c: any) => c.args.includes("--show-toplevel")).length).toBe(1);
      expect(vigiasPendentes()).toEqual([repo, join(repo, ".git")]);
      const depois = contagem("exec");
      await m.avancar(DEZ_MINUTOS);
      expect(contagem("exec")).toBe(depois);
    }
  });

  it("vigia disparada (a branch mudou por fora) relê na hora e mostra a nova", async () => {
    const m = montada();
    m.render();
    await m.assentar();
    await m.assentar();
    g(repo, "switch", "-q", "nova");
    expect(dispararVigia(join(repo, ".git"), [join(repo, ".git/HEAD")])).toBe(1);
    await m.assentar();
    await m.assentar();
    expect(texto(m.render())).toContain("em nova");
  });

  it("vigia recusada: o periódico de 5 s liga; escondida não lê", async () => {
    const m = montada();
    m.render();
    await m.assentar();
    await m.assentar();
    recusarVigia(repo);
    await m.assentar();
    await m.avancar(30_000); // a batida da presença (30 s) desenha e a vista nota o modo manual
    await m.assentar();
    const antes = leituras();
    await m.avancar(5000);
    await m.assentar();
    await m.avancar(5000);
    await m.assentar();
    expect(leituras()).toBe(antes + 2);
    expect(m.cx.timers.filter((t: any) => t.tipo === "every" && t.ms < 5000)).toEqual([]);
    const exec = contagem("exec");
    m.esconder();
    await m.avancar(DEZ_MINUTOS);
    expect(contagem("exec")).toBe(exec);
  });

  it("dica em todo clicável: painel cheio e botões do diálogo de trocar", async () => {
    const m = montada();
    m.render();
    await m.assentar();
    await m.assentar();
    expect(semDica(m.render())).toEqual([]);
    const d = montada({ view: "branches", role: "acao", acao: "trocar", ctx: { cwd: repo }, branch: { nome: "nova" }, agentes: ["A (x)"] });
    expect(semDica(d.render())).toEqual([]);
  });
});
