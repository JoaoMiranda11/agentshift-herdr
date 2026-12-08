import { describe, expect, it } from "vitest";
import { arvoreDoGrupo, ehPrincipal, estadoDaAba, estadoNosso, maisUrgente, nomeDaAba, nomeDoAgente } from "../../mod/jsmd-herdr/lib/arvore.js";

describe("nomeDaAba", () => {
  const nomeada = { id: "t1", name: "servidor", named: true };
  const semNome = (id: string) => ({ id, name: "2", named: false });
  const ag = (extra = {}) => ({ address: "a1", tab: "t2", status: "idle", pane_name: null, program: { name: "Claude Code" }, ...extra });
  const painel = (tab: string, extra = {}) => ({ pane: `p-${tab}`, terminal: `term-${tab}`, tab, title: "", focused: false, program: { name: "zsh" }, ...extra });
  it("a aba nomeada vale o nome dado, mesmo com agente de painel nomeado", () => {
    expect(nomeDaAba(nomeada, [], [ag({ tab: "t1", pane_name: "revisor" })])).toBe("servidor");
  });
  it("sem nome: o painel do agente, senão o programa do agente; nunca o número", () => {
    expect(nomeDaAba(semNome("t2"), [], [ag({ pane_name: "revisor" })])).toBe("revisor");
    expect(nomeDaAba(semNome("t2"), [painel("t2")], [ag()])).toBe("Claude Code");
    // o agente que fala pela aba é o que trabalha
    expect(nomeDaAba(semNome("t2"), [], [ag({ program: { name: "zsh" } }), ag({ address: "a2", status: "working", pane_name: "ocupado" })])).toBe("ocupado");
  });
  it("nome dado, painel nomeado, título do agente, título do painel focado e programa, nessa ordem", () => {
    const aba = semNome("t2");
    const agente = ag({ title: "✦ [JSMD-42] API" });
    const paineis = [painel("t2", { title: "segundo plano" }), painel("t2", { focused: true, title: "logs" })];
    expect(nomeDaAba({ ...aba, named: true, name: "manual" }, paineis, [agente])).toBe("manual");
    expect(nomeDaAba(aba, paineis, [{ ...agente, pane_name: "gestor" }])).toBe("gestor");
    expect(nomeDaAba(aba, paineis, [agente])).toBe("[JSMD-42] API");
    expect(nomeDaAba(aba, paineis, [ag({ title: "Claude Code" })])).toBe("logs");
    expect(nomeDaAba(aba, [painel("t2", { title: "~/dados" })], [ag({ title: "t7" })])).toBe("Claude Code");
  });
  it("o Remote Control (claude rc) se chama assim, a menos que a aba tenha nome dado", () => {
    const rc = ag({ remoto: true, title: "eu@maquina: ~", status: null });
    expect(nomeDaAba(semNome("t2"), [painel("t2", { title: "eu@maquina: ~" })], [rc])).toBe("Remote Control");
    expect(nomeDaAba({ id: "t2", name: "celular", named: true }, [], [rc])).toBe("celular");
  });
  it("sem agente: o programa do terminal da aba (o focado); um nvim é Neovim, nunca Terminal", () => {
    const nvim = painel("t3", { focused: true, program: { name: "Neovim" } });
    expect(nomeDaAba(semNome("t3"), [painel("t3"), nvim], [])).toBe("Neovim");
    expect(nomeDaAba(semNome("t3"), [painel("t3", { program: { name: "Neovim" } })], [])).toBe("Neovim");
  });
  it("aba de mod (o editor): o título do painel do mod; sem nada, Terminal", () => {
    const editor = { pane: "p-ed", terminal: null, mod: "jsmd-herdr-editor", tab: "t4", title: "main.js", focused: true };
    expect(nomeDaAba(semNome("t4"), [editor], [])).toBe("main.js");
    expect(nomeDaAba(semNome("t5"), [], [])).toBe("Terminal");
  });
});

describe("nomeDoAgente", () => {
  const abas = [{ id: "t1", name: "servidor", named: true }, { id: "t2", name: "2", named: false }];
  const ag = (address: string, extra = {}) => ({ address, tab: "t1", pane_name: null, program: { name: "Claude Code" }, ...extra });
  it("o título do Codex perde a pasta do painel: só a pasta vira o nome do programa", () => {
    const aba = { id: "t2", name: "2", named: false };
    const codex = (title: string) => ({ address: "a1", tab: "t2", status: "idle", pane_name: null, title, program: { name: "Codex", key: "codex" } });
    const paineis = (a: { address: string }) => [{ pane: "p1", terminal: a.address, tab: "t2", title: "", focused: true, cwd: "/disco/projeto", program: { name: "Codex", key: "codex" } }];
    const antes = codex("projeto");
    const depois = codex("[JSMD-7] login | projeto");
    expect(nomeDaAba(aba, paineis(antes), [antes])).toBe("Codex");
    expect(nomeDaAba(aba, paineis(depois), [depois])).toBe("[JSMD-7] login");
  });
  it("na aba dividida, usa o nome do painel ou título de cada agente antes do nome da aba", () => {
    const revisor = ag("t8", { title: "[ . ] Revisão" });
    const autor = ag("t9", { title: "API" });
    const agentes = [autor, revisor];
    expect(nomeDoAgente(revisor, abas, [], agentes)).toBe("Revisão");
    expect(nomeDoAgente(autor, abas, [], agentes)).toBe("API");
    expect(nomeDoAgente({ ...autor, pane_name: "autor" }, abas, [], agentes)).toBe("autor");
    expect(nomeDoAgente({ ...autor, title: "t9" }, abas, [], agentes)).toBe("servidor");
    const semNome = [{ id: "t1", named: false }];
    // Sem título próprio numa aba sem nome, a linha mostra o programa dele, e não a sessão do vizinho que trabalha.
    expect(nomeDoAgente({ ...autor, title: "" }, semNome, [], [{ ...autor, title: "" }, { ...revisor, status: "working" }])).toBe("Claude Code");
  });
  it("é o nome da aba (o do topo); só com dois agentes na aba o painel nomeado distingue", () => {
    const so = ag("a1", { pane_name: "revisor" });
    expect(nomeDoAgente(so, abas, [], [so])).toBe("servidor");
    const outro = ag("a2");
    expect(nomeDoAgente(so, abas, [], [so, outro])).toBe("revisor");
    expect(nomeDoAgente(outro, abas, [], [so, outro])).toBe("servidor");
    const t2 = ag("a3", { tab: "t2" });
    expect(nomeDoAgente(t2, abas, [], [t2])).toBe("Claude Code");
    expect(nomeDoAgente(ag("a4", { tab: "t2", program: null }), abas, [], [])).toBe("Terminal");
  });
});

describe("estadoDaAba", () => {
  it("o estado nosso mais urgente dos agentes da aba; o done do herdr não conta", () => {
    const ags = [
      { address: "a1", tab: "t1", status: "working" },
      { address: "a2", tab: "t1", status: "done" },
      { address: "a3", tab: "t2", status: "blocked" },
    ];
    expect(estadoDaAba({ id: "t1" }, ags)).toBe("working");
    expect(estadoDaAba({ id: "t1" }, ags, new Map([["a2", { tipo: "bloqueio" }]]))).toBe("blocked");
    expect(estadoDaAba({ id: "t2" }, ags)).toBeNull(); // blocked do herdr sem item da fila: o item manda
    expect(estadoDaAba({ id: "t9" }, ags)).toBeNull();
  });
});

describe("estadoNosso e maisUrgente", () => {
  it("o item da fila manda; sem item, só trabalhando conta", () => {
    expect(estadoNosso({ tipo: "bloqueio" }, { status: "working" })).toBe("blocked");
    expect(estadoNosso({ tipo: "erro" }, null)).toBe("blocked");
    expect(estadoNosso({ tipo: "confianca" }, null)).toBe("blocked"); // o codex no diálogo de confiança (D77)
    expect(estadoNosso({ tipo: "pronto" }, { status: "idle" })).toBe("done");
    expect(estadoNosso(undefined, { status: "working" })).toBe("working");
    expect(estadoNosso(undefined, { status: "done" })).toBeNull();
  });
  it("blocked > done > working", () => {
    expect(maisUrgente(["working", "done", null])).toBe("done");
    expect(maisUrgente(["working", "blocked", "done"])).toBe("blocked");
    expect(maisUrgente([null])).toBeNull();
  });
});

describe("worktrees", () => {
  it("principal é quem tem o .git dentro do topo", () => {
    expect(ehPrincipal("/r/app", "/r/app/.git")).toBe(true);
    expect(ehPrincipal("/r/app-wt", "/r/app/.git")).toBe(false);
    expect(ehPrincipal(null, "/r/app/.git")).toBe(false);
  });

  it("worktrees ficam sob o primeiro principal do mesmo repo; sem principal ou sem repo, soltos", () => {
    const s = (id: string) => ({ id });
    const repos: Record<string, any> = { a: { id: "r1", principal: true }, b: { id: "r1", principal: false }, c: null, d: { id: "r2", principal: false }, e: { id: "r1", principal: false } };
    const arv = arvoreDoGrupo(["b", "a", "c", "d", "e"].map(s), (x: any) => repos[x.id]);
    expect(arv.map((n: any) => [n.espaco.id, n.worktrees.map((w: any) => w.id)])).toEqual([["a", ["b", "e"]], ["c", []], ["d", []]]);
  });
});
