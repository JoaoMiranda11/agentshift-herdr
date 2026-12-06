import { beforeEach, describe, expect, it } from "vitest";
import AgentShift from "../../mod/agentshift/main.js";
import { abrirMenuNovo } from "../../mod/agentshift/vistas/novo.js";
import { esquecerNode } from "../../mod/agentshift/lib/node-do-mod.js";
import { achar, clicar, estilo, texto, todos } from "../calco/gpui-kit.js";
import { contagem, fx, zerar } from "../calco/herdr.js";
import { montar } from "../calco/montar.ts";
import { espaco } from "./cena.ts";

const ESPACO: any = { id: "s1", folder: "/w/loja", machine: null };
const PROPS: any = { view: "novo", overlay: "ov9", espaco: ESPACO };
const SCRIPT = "/casa/.config/herdr-app/mods/agentshift/scripts/sessoes.mjs";
const agente = (key: string, name: string, extra = {}) => ({ key, name, icon: `icons/${key}.svg`, tint: false, tile: null, color: null, shell: false, agent: true, run: [key], installed: true, ...extra });
const sessoes = (extra = {}) => JSON.stringify({
  claude: [{ id: "c-1", titulo: "Corrigir o login", quando: Date.now() - 5 * 60_000 }, { id: "c-0", titulo: "Antiga", quando: Date.now() - 3 * 86400_000 }],
  codex: [{ id: "x-1", titulo: "Rodar migração", quando: Date.now() - 2 * 3600_000 }],
  cortado: false, ...extra,
});
const nos = (m: any) => m.render();
const tecla = (m: any, key: string, modifiers = {}) => {
  let parou = false;
  achar(m.render(), "novo").tratadores.on_key_down({ key, keystroke: key, modifiers }, { ...m.cx, stop_propagation: () => (parou = true) });
  return parou;
};
const abrir = async (props = PROPS) => {
  const m = montar(AgentShift, { props });
  await m.assentar();
  return m;
};
const abrirSessoes = async (m: any) => {
  clicar(m.render(), "retomar", m.cx);
  await m.assentar();
};
const scripts = () => fx.chamadas.exec.filter((c: any) => c.args?.[0] === SCRIPT);

beforeEach(() => {
  zerar();
  esquecerNode();
  fx.espacos = [espaco("s1", "loja", { active: true, folder: "/w/loja" })];
  fx.agentesConhecidos = [agente("claude", "Claude Code"), agente("codex", "Codex"), agente("pi", "Pi", { installed: false })];
  fx.responder = (cmd: string, args: string[]) => (cmd === "node" && args[0] === SCRIPT ? { code: 0, stdout: sessoes(), stderr: "" } : { code: 0, stdout: "", stderr: "" });
});

describe("abrirMenuNovo", () => {
  it("abre o popup 340x520 da vista novo com o espaço", () => {
    abrirMenuNovo({ id: "s1", folder: "/w/loja", machine: null, extra: 1 } as any);
    expect(fx.overlays).toEqual([{ mod: "agentshift", kind: "popup", width: 340, height: 520, props: { view: "novo", espaco: ESPACO } }]);
  });
});

describe("menu", () => {
  it("lista os itens na ordem, só agentes instalados, e todo clicável tem dica", async () => {
    const m = await abrir();
    const a = nos(m);
    const ids = ["terminal", "agente-claude", "agente-codex", "retomar", "worktree-novo", "worktree-abrir", "novo-espaco"];
    for (const id of ids) expect(estilo(achar(a, id), "tooltip"), id).toBeTruthy();
    expect(todos(a).some((e: any) => e.elId === "agente-pi")).toBe(false);
    expect(texto(achar(a, "agente-claude"))).toContain("1");
    expect(texto(a)).not.toContain("Pi");
    const ordem = todos(a).map((e: any) => e.elId).filter((i: any) => ids.includes(i));
    expect(ordem).toEqual(ids);
  });

  it("Terminal aqui abre aba no espaço e na pasta e fecha o menu", async () => {
    const m = await abrir();
    clicar(nos(m), "terminal", m.cx);
    expect(fx.chamadas.run).toEqual([{ nome: "tab.new", args: { space: "s1", folder: "/w/loja" } }]);
    expect(fx.fechados).toEqual(["ov9"]);
  });

  it("Terminal aqui abre na pasta do terminal em foco quando ele é do mesmo espaço", async () => {
    fx.focado = { space: "s1", tab: "t1", pane: "p", terminal: "x1", agent: null, cwd: "/w/loja/pacotes/web" };
    const m = await abrir();
    clicar(nos(m), "terminal", m.cx);
    expect(fx.chamadas.run).toEqual([{ nome: "tab.new", args: { space: "s1", folder: "/w/loja/pacotes/web" } }]);
  });

  it("Terminal aqui usa a pasta do espaço quando o foco é de outro espaço ou sem cwd", async () => {
    fx.focado = { space: "s9", tab: "t1", pane: "p", terminal: "x1", agent: null, cwd: "/outro" };
    let m = await abrir();
    clicar(nos(m), "terminal", m.cx);
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "tab.new", args: { space: "s1", folder: "/w/loja" } });
    fx.focado = { space: "s1", tab: "t1", pane: "p", terminal: "x1", agent: null, cwd: null };
    m = await abrir();
    clicar(nos(m), "terminal", m.cx);
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "tab.new", args: { space: "s1", folder: "/w/loja" } });
  });

  it("cada agente abre aba com o seu run", async () => {
    const m = await abrir();
    clicar(nos(m), "agente-codex", m.cx);
    expect(fx.chamadas.run).toEqual([{ nome: "tab.new", args: { space: "s1", folder: "/w/loja", argv: ["codex"] } }]);
  });

  it("worktrees abrem o diálogo nativo", async () => {
    const m = await abrir();
    clicar(nos(m), "worktree-novo", m.cx);
    clicar(nos(m), "worktree-abrir", m.cx);
    expect(fx.overlays).toEqual([
      { mod: "worktree", kind: "dialog", width: 460, height: 280, props: { space: "s1", folder: "/w/loja", action: "new" } },
      { mod: "worktree", kind: "dialog", width: 560, height: 480, props: { space: "s1", folder: "/w/loja", action: "open" } },
    ]);
  });

  it("Novo espaço pede space.new", async () => {
    const m = await abrir();
    clicar(nos(m), "novo-espaco", m.cx);
    expect(fx.chamadas.run.map((r: any) => r.nome)).toEqual(["space.new"]);
    expect(fx.fechados).toEqual(["ov9"]);
  });

  it("mostra o aviso enquanto verifica e quando a checagem falha ou nada está instalado", async () => {
    fx.agentesConhecidos = [];
    let m = await abrir();
    expect(texto(nos(m))).toContain("Nenhum agente instalado");
    zerar();
    const t = montar(AgentShift, { props: PROPS });
    expect(texto(t.render())).toContain("Verificando agentes");
    await t.assentar();
  });
});

describe("teclas", () => {
  it("1-9 iniciam o agente do número; fora da lista não faz nada", async () => {
    const m = await abrir();
    expect(tecla(m, "2")).toBe(true);
    expect(fx.chamadas.run).toEqual([{ nome: "tab.new", args: { space: "s1", folder: "/w/loja", argv: ["codex"] } }]);
    expect(tecla(m, "7")).toBe(false);
    expect(tecla(m, "a")).toBe(false);
    expect(tecla(m, "1", { control: true })).toBe(false);
  });

  it("setas e Enter escolhem; Esc fecha", async () => {
    const m = await abrir();
    tecla(m, "down");
    tecla(m, "down");
    tecla(m, "up");
    tecla(m, "enter");
    expect(fx.chamadas.run[0].args.argv).toEqual(["claude"]);
    zerar();
    const n = await abrir();
    tecla(n, "escape");
    expect(fx.fechados).toEqual(["ov9"]);
  });

  it("a linha escolhida pelas setas fica destacada", async () => {
    const m = await abrir();
    tecla(m, "down");
    expect(estilo(achar(m.render(), "agente-claude"), "bg")).toBe(fx.tema.selected);
    expect(estilo(achar(m.render(), "terminal"), "bg")).toBeUndefined();
  });
});

describe("retomar sessão", () => {
  it("o script não roda ao montar nem ao desenhar, só ao abrir a sublista, e uma vez", async () => {
    const m = await abrir();
    nos(m);
    expect(scripts()).toHaveLength(0);
    await abrirSessoes(m);
    expect(scripts()).toHaveLength(1);
    expect(scripts()[0]).toMatchObject({ comando: "node", args: [SCRIPT, "/w/loja", "--max", "20"] });
    clicar(m.render(), "voltar", m.cx);
    await abrirSessoes(m);
    expect(scripts()).toHaveLength(1);
  });

  it("mostra título e idade, Claude e Codex, mais recentes primeiro", async () => {
    const m = await abrir();
    await abrirSessoes(m);
    const a = m.render();
    expect(texto(a)).toContain("Claude");
    expect(texto(a)).toContain("Codex");
    expect(texto(achar(a, "sessao-claude-c-1"))).toContain("Corrigir o login");
    expect(texto(achar(a, "sessao-claude-c-1"))).toContain("5 min");
    expect(texto(achar(a, "sessao-codex-x-1"))).toContain("2 h");
    const ordem = todos(a).map((e: any) => e.elId).filter((i: any) => String(i).startsWith("sessao-"));
    expect(ordem).toEqual(["sessao-claude-c-1", "sessao-claude-c-0", "sessao-codex-x-1"]);
    for (const id of [...ordem, "voltar"]) expect(estilo(achar(a, id), "tooltip"), id).toBeTruthy();
  });

  it("retomar roda tab.new com o comando de cada programa", async () => {
    const m = await abrir();
    await abrirSessoes(m);
    clicar(m.render(), "sessao-claude-c-1", m.cx);
    clicar(m.render(), "sessao-codex-x-1", m.cx);
    expect(fx.chamadas.run).toEqual([
      { nome: "tab.new", args: { space: "s1", folder: "/w/loja", argv: ["claude", "--resume", "c-1"] } },
      { nome: "tab.new", args: { space: "s1", folder: "/w/loja", argv: ["codex", "resume", "x-1"] } },
    ]);
  });

  it("Esc volta ao menu; outro Esc fecha; Enter no Voltar volta", async () => {
    const m = await abrir();
    await abrirSessoes(m);
    tecla(m, "escape");
    expect(fx.fechados).toEqual([]);
    expect(achar(m.render(), "terminal")).toBeTruthy();
    await abrirSessoes(m);
    tecla(m, "enter");
    expect(achar(m.render(), "terminal")).toBeTruthy();
    tecla(m, "escape");
    expect(fx.fechados).toEqual(["ov9"]);
  });

  it("enquanto o script roda mostra que procura", async () => {
    let solta: (v: any) => void = () => {};
    fx.responder = () => new Promise((ok) => (solta = ok));
    const m = await abrir();
    clicar(m.render(), "retomar", m.cx);
    expect(texto(m.render())).toContain("Procurando sessões");
    for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r)); // o exec só chega ao responder depois de alguns ticks
    solta({ code: 0, stdout: sessoes(), stderr: "" });
    await m.assentar();
    expect(texto(m.render())).toContain("Corrigir o login");
  });

  it("avisa quando cortou", async () => {
    fx.responder = () => ({ code: 0, stdout: sessoes({ cortado: true }), stderr: "" });
    const m = await abrir();
    await abrirSessoes(m);
    expect(texto(m.render())).toContain("20 mais recentes");
  });

  it("usa o Node que o instalador gravou (o app não herda o PATH do nvm)", async () => {
    fx.arquivos["/casa/.config/herdr-app/data/agentshift-mod/node"] = "/casa/.nvm/versions/node/v22/bin/node\n";
    const nvm = "/casa/.nvm/versions/node/v22/bin/node";
    fx.responder = (cmd: string, args: string[]) => (cmd === nvm && args[0] === SCRIPT ? { code: 0, stdout: sessoes(), stderr: "" } : { code: 127, stdout: "", stderr: "" });
    const m = await abrir();
    await abrirSessoes(m);
    expect(fx.chamadas.exec.filter((c: any) => c.comando === nvm && c.args[0] === SCRIPT)).toHaveLength(1);
    expect(texto(m.render())).toContain("Corrigir o login");
  });

  const casos: [string, () => void, string][] = [
    ["vazia", () => (fx.responder = () => ({ code: 0, stdout: '{"claude":[],"codex":[],"cortado":false}', stderr: "" })), "Nenhuma sessão"],
    ["inválida", () => (fx.responder = () => ({ code: 0, stdout: "lixo", stderr: "" })), "Não consegui ler"],
    ["com falha do script", () => (fx.responder = () => ({ code: 1, stdout: "", stderr: "x" })), "Não consegui ler"],
    ["sem node (não inicia)", () => (fx.responder = () => { throw new Error("spawn node ENOENT"); }), "Node.js"],
    ["sem node (127)", () => (fx.responder = () => ({ code: 127, stdout: "", stderr: "" })), "Node.js"],
  ];
  for (const [nome, preparar, esperado] of casos) {
    it(`saída ${nome}: mensagem clara, sem erro e a vista segue viva`, async () => {
      preparar();
      const m = await abrir();
      await abrirSessoes(m);
      expect(texto(m.render())).toContain(esperado);
      expect(achar(m.render(), "voltar")).toBeTruthy();
      expect(m.cx.erros).toEqual([]);
    });
  }

  it("espaço em outra máquina: não roda o script e explica", async () => {
    const m = await abrir({ ...PROPS, espaco: { ...ESPACO, machine: "work" } });
    await abrirSessoes(m);
    expect(scripts()).toHaveLength(0);
    expect(texto(m.render())).toContain("só funciona em espaço desta máquina");
  });

  it("espaço sem pasta: lista vazia, sem rodar o script", async () => {
    fx.espacos = [];
    const m = await abrir({ ...PROPS, espaco: { id: "s1", folder: null, machine: null } });
    await abrirSessoes(m);
    expect(scripts()).toHaveLength(0);
    expect(texto(m.render())).toContain("Nenhuma sessão");
  });

  it("id de sessão estranho não vira linha", async () => {
    fx.responder = () => ({ code: 0, stdout: JSON.stringify({ claude: [{ id: "a b; rm -rf", titulo: "x", quando: 1 }], codex: [] }), stderr: "" });
    const m = await abrir();
    await abrirSessoes(m);
    expect(todos(m.render()).some((e: any) => String(e.elId).startsWith("sessao-"))).toBe(false);
  });
});

describe("em verificação do app", () => {
  it("não lê agentes nem roda o script", async () => {
    fx.checando = true;
    const m = montar(AgentShift, { props: PROPS });
    await m.assentar();
    expect(contagem("exec")).toBe(0);
    expect(texto(m.render())).toContain("Terminal aqui");
  });
});
