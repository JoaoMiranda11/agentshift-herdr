import { afterEach, beforeEach, describe, expect, it } from "vitest";
import AgentShift from "../../mod/agentshift/main.js";
import { achar, clicar, clicarDireito, texto } from "../calco/gpui-kit.js";
import { contagem, definirChecando, definirJanela, dispararVigia, fx, recusarVigia, vigiasPendentes, zerar } from "../calco/herdr.js";
import { montar } from "../calco/montar.ts";
import { aba, espaco } from "./cena.ts";

const z = (entradas: string[][]) => entradas.map((f) => f.join("\0")).join("\0\0") + "\0\0";
const ok = (stdout = "") => ({ code: 0, stdout, stderr: "" });
const DEZ_MIN = 10 * 60_000;

function git(extra: (a: string[], cwd?: string) => any = () => null) {
  fx.responder = (cmd: string, args: string[], op: { cwd?: string } = {}) => {
    const r = cmd === "git" ? extra(args, op.cwd) : null;
    if (r) return r;
    if (cmd !== "git") return ok();
    if (args.includes("--show-toplevel")) return ok("/w/loja");
    if (args.includes("--git-common-dir")) return ok("/w/loja/.git");
    if (args.includes("list")) {
      return ok(z([
        ["worktree /w/loja", "HEAD 1111111", "branch refs/heads/main"],
        ["worktree /w/loja/.worktrees/ana", "HEAD 2222222", "branch refs/heads/ana/login"],
        ["worktree /w/loja/.worktrees/velha", "HEAD 3333333", "branch refs/heads/velha", "prunable sumiu"],
      ]));
    }
    if (args.includes("status")) return ok(op.cwd?.endsWith("ana") ? " M a\0?? b\0" : "");
    return ok();
  };
}
const folga = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r)); }; // assentar espera a chamada presa
const gits = () => fx.chamadas.exec.filter((c: any) => c.comando === "git");
const abertas: any[] = [];
const ligar = () => { const m = montar(AgentShift, { props: { view: "worktrees" } }); abertas.push(m); return m; };
const todos = (el: any): any[] => [el, ...(el.filhos ?? []).flatMap((f: any) => (f && typeof f === "object" ? todos(f) : []))];

afterEach(async () => { for (const m of abertas.splice(0)) await m.fechar(); }); // solta as vigias do alocador
beforeEach(() => {
  zerar();
  fx.espacos = [
    espaco("s1", "loja", { active: true, folder: "/w/loja", tabs: [aba("t1", "main", { active: true })] }),
    espaco("s2", "ana", { index: 2, folder: "/w/loja/.worktrees/ana", tabs: [aba("t2", "x")] }),
  ];
  fx.paineis = [{ pane: "p1", tab: "t1", cwd: "/w/loja" }, { pane: "p2", tab: "t2", cwd: "/w/loja/.worktrees/ana" }];
  fx.agentes = [{ address: "a1", pane: "p2", space: "s2", tab_name: "ana-tab", status: "blocked", program: { name: "Claude", icon: null, tint: true } }];
  git();
});

describe("worktrees", () => {
  it("lista as worktrees com principal, mudanças, espaço aberto, agente que precisa de você e registro sumido", async () => {
    const m = ligar();
    m.render();
    await m.assentar();
    const a = m.ultimo();
    const t = texto(a);
    for (const s of ["loja", "main", "principal", "ana/login", "2 alt.", "velha", "sumiu", "ana-tab", "espera você"]) expect(t).toContain(s);
    expect(gits().every((c: any) => c.args[0] === "--no-optional-locks")).toBe(true);
    expect(fx.chamadas.exec.some((c: any) => c.comando !== "git")).toBe(false);
  });

  it("clicar vai ao espaço aberto, ou abre um espaço novo; registro sumido não abre", async () => {
    const m = ligar();
    m.render();
    await m.assentar();
    const a = m.ultimo();
    clicar(a, "wt-linha-0-1", m.cx);
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "space.select", args: { id: "s2" } });
    fx.espacos = fx.espacos.slice(0, 1);
    const b = m.render();
    clicar(b, "wt-linha-0-1", m.cx);
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "space.new", args: { folder: "/w/loja/.worktrees/ana", machine: "" } });
    expect(() => clicar(b, "wt-linha-0-2", m.cx)).toThrow();
  });

  it("o menu (botão ou direito): copiar, nova aba, remover pelo diálogo do herdr; sem 'abrir no editor'", async () => {
    const m = ligar();
    m.render();
    await m.assentar();
    clicar(m.ultimo(), "wt-menu-0-1", m.cx);
    let a = m.render();
    expect(texto(a)).not.toMatch(/editor/i);
    clicar(a, "wt-acao-copiar-caminho-0-1", m.cx);
    expect(m.cx.areaDeTransferencia).toBe("/w/loja/.worktrees/ana");
    clicarDireito(m.render(), "wt-linha-0-1", m.cx);
    a = m.render();
    clicar(a, "wt-acao-abrir-aba-0-1", m.cx);
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "tab.new", args: { space: "s1", folder: "/w/loja/.worktrees/ana" } });
    clicar(m.render(), "wt-menu-0-1", m.cx);
    clicar(m.render(), "wt-acao-remover-0-1", m.cx);
    expect(fx.overlays.at(-1)).toMatchObject({ mod: "worktree", kind: "dialog", props: { folder: "/w/loja/.worktrees/ana", space: "s2", action: "remove" } });
  });

  it("criar usa o overlay nativo worktree", async () => {
    const m = ligar();
    m.render();
    await m.assentar();
    clicar(m.ultimo(), "wt-nova", m.cx);
    expect(fx.overlays.at(-1)).toMatchObject({ mod: "worktree", kind: "dialog", props: { space: "s1", folder: "/w/loja", action: "new" } });
  });

  it("limpar registros roda git worktree prune e relê", async () => {
    const m = ligar();
    m.render();
    await m.assentar();
    clicar(m.ultimo(), "wt-prune-0", m.cx);
    await m.assentar();
    expect(gits().some((c: any) => c.args.join(" ") === "worktree prune")).toBe(true);
    expect(fx.chamadas.notify.at(-1)).toMatchObject({ title: "Worktrees limpas" });
    const antes = gits().filter((c: any) => c.args.includes("list")).length;
    await m.assentar();
    expect(gits().filter((c: any) => c.args.includes("list")).length).toBeGreaterThan(antes - 1);
  });

  it("Todos lista os repositórios de todos os espaços sem repetir o mesmo", async () => {
    const m = ligar();
    m.render();
    await m.assentar();
    clicar(m.ultimo(), "wt-escopo-todos", m.cx);
    await m.assentar();
    await m.assentar();
    const a = m.ultimo();
    expect(todos(a).filter((e) => e.elId?.startsWith("wt-repo-"))).toHaveLength(1);
  });

  it("fora de repositório diz isso e oferece ver todos", async () => {
    git((a) => (a.includes("rev-parse") ? { code: 128, stdout: "", stderr: "x" } : null));
    const m = ligar();
    m.render();
    await m.assentar();
    expect(texto(m.ultimo())).toContain("não é um repositório Git");
    expect(achar(m.ultimo(), "wt-ver-todos")).toBeTruthy();
  });

  it("git ausente vira mensagem na vista, não erro", async () => {
    fx.responder = async () => { throw new Error("spawn git ENOENT"); };
    const m = ligar();
    m.render();
    await m.assentar();
    expect(texto(m.ultimo())).toContain("Não consegui rodar o git (spawn git ENOENT)");
    expect(m.cx.erros).toEqual([]);
  });

  it("resposta atrasada é descartada ao trocar de pasta e só uma leitura roda por vez", async () => {
    let soltar: () => void = () => {};
    let n = 0;
    const base = fx.responder;
    fx.responder = (cmd: string, args: string[], op: any) => {
      if (args.includes("--show-toplevel") && n++ === 0) return new Promise((r) => { soltar = () => r(base(cmd, args, op)); });
      return base(cmd, args, op);
    };
    const m = ligar();
    m.render();
    await folga();
    const lidas = () => gits().filter((c: any) => c.args.includes("--show-toplevel")).length;
    expect(lidas()).toBe(1);
    fx.espacos = [espaco("s9", "outra", { active: true, folder: "/o/outra", tabs: [] })];
    fx.paineis = [];
    m.render();
    m.render();
    expect(lidas()).toBe(1); // a leitura velha ainda voa: nada em paralelo
    soltar();
    await m.assentar();
    expect(lidas()).toBe(2);
    expect(m.cx.erros).toEqual([]);
  });

  it("com a vigia ativa, parada não lê nada; o evento do .git relê uma vez", async () => {
    const m = ligar();
    m.render();
    await m.assentar();
    expect(vigiasPendentes()).toEqual(["/w/loja/.git", "/w/loja/.git/worktrees"]);
    const base = contagem("exec");
    await m.avancar(DEZ_MIN);
    expect(contagem("exec")).toBe(base);
    expect(m.cx.timers.filter((t: any) => t.ms === 15_000)).toEqual([]); // o periódico nem foi armado
    dispararVigia("/w/loja/.git", ["/w/loja/.git/index"]);
    await m.assentar();
    await m.assentar();
    expect(contagem("exec")).toBeGreaterThan(base);
    const depois = contagem("exec");
    await m.avancar(60_000);
    expect(contagem("exec")).toBe(depois);
  });

  it("10 minutos escondida: zero exec e zero vigia; ao voltar: uma leitura e a vigia de volta", async () => {
    const m = ligar();
    m.render();
    await m.assentar();
    const base = contagem("exec");
    m.esconder();
    await m.avancar(DEZ_MIN);
    expect(contagem("exec")).toBe(base);
    expect(vigiasPendentes()).toEqual([]);
    m.mostrar();
    await m.assentar();
    const depois = contagem("exec");
    expect(depois).toBeGreaterThan(base);
    expect(vigiasPendentes()).toHaveLength(2);
    await m.assentar();
    expect(contagem("exec")).toBe(depois);
  });

  it("vigia recusada depois da primeira leitura: a vista nota o modo manual na hora, sem esperar a batida de 30 s (pesquisa 7.5)", async () => {
    const m = ligar();
    m.render();
    await m.assentar();
    const renders = m.renders();
    recusarVigia("/w/loja/.git");
    await m.assentar(); // a recusa chega ao alocador, que acorda a vista: ela desenha e liga o periódico
    expect(m.renders()).toBeGreaterThan(renders);
    const base = contagem("exec");
    await m.avancar(16_000); // a leitura manual de 15 s, antes de qualquer batida da presença
    await m.assentar();
    expect(contagem("exec")).toBeGreaterThan(base);
  });

  it("vigia recusada: modo manual, relê a cada 15 s à mostra e nada escondida", async () => {
    const m = ligar();
    m.render();
    await m.assentar();
    recusarVigia("/w/loja/.git");
    recusarVigia("/w/loja/.git/worktrees");
    await m.assentar(); // a recusa chega ao alocador
    await m.avancar(30_000); // a batida da presença (30 s) desenha, a vista nota o modo manual e liga o periódico
    await m.assentar();
    const base = contagem("exec");
    await m.avancar(20_000);
    await m.assentar();
    expect(contagem("exec")).toBeGreaterThan(base);
    const lido = contagem("exec");
    m.esconder();
    await m.avancar(DEZ_MIN);
    expect(contagem("exec")).toBe(lido);
  });

  it("janela inativa: lê ao aparecer (evento) e depois fica parada; checando não lê", async () => {
    const m = ligar();
    definirJanela({ active: false });
    m.render();
    await m.assentar();
    const aoAparecer = contagem("exec");
    expect(aoAparecer).toBeGreaterThan(0);
    await m.avancar(10 * 60_000);
    expect(contagem("exec")).toBe(aoAparecer);
    definirChecando(true);
    const n = ligar();
    definirJanela({ active: true });
    n.render();
    await n.assentar();
    expect(contagem("exec")).toBe(aoAparecer);
  });

  it("todo clicável tem dica", async () => {
    const m = ligar();
    m.render();
    await m.assentar();
    clicar(m.ultimo(), "wt-menu-0-1", m.cx);
    const sem = todos(m.render()).filter((e) => e.tratadores?.on_click && !e.estilos.some(([n]: any) => n === "tooltip"));
    expect(sem.map((e) => e.elId)).toEqual([]);
  });
});
