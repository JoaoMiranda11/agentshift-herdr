import { afterEach, beforeEach, describe, expect, it } from "vitest";
import AgentShift from "../../mod/agentshift/main.js";
import { achar, clicar, estilo, texto, todos } from "../calco/gpui-kit.js";
import { comandar, dispararVigia, fx, vigiasPendentes, zerar } from "../calco/herdr.js";
import { montar } from "../calco/montar.ts";
import { acrescentar, normalizar, serializar } from "../../mod/agentshift/lib/entrada.js";
import { espaco } from "./cena.ts";
import { readFileSync } from "node:fs";

const CASA = "/casa/.config/herdr-app";
const DIR = `${CASA}/data/agentshift-mod/entrada`;
const ARQ = (id: string) => `${DIR}/${id}.json`;
const pasta = (id: string, nome: string, caminho: string) => ({ id, nome, cor: "ansi4", regras: [{ tipo: "caminho", caminho, maquina: null }] });
const guardar = (id: string, lista: [string, string, number][]) => {
  let e = normalizar(null);
  for (const [i, t, c] of lista) e = acrescentar(e, t, { id: i, agora: c });
  fx.arquivos[ARQ(id)] = serializar(e);
};
const itens = (id: string) => JSON.parse(fx.arquivos[ARQ(id)]).itens;
const ticketsChamados = () => fx.chamadas.exec.filter((e: any) => e.args?.[0]?.endsWith("scripts/tickets.mjs")).map((e: any) => e.args.slice(1));
let epicos: any[];
let aoCriarTicket: (() => void) | null;
const montadas: any[] = [];
const abrir = async () => {
  const m = montar(AgentShift, { props: { view: "entrada" } });
  montadas.push(m);
  m.render();
  await m.assentar();
  return m;
};
const ids = (a: any, p: string) => todos(a).map((e: any) => e.elId).filter((i: any) => typeof i === "string" && i.startsWith(p));

beforeEach(() => {
  zerar();
  epicos = [{ id: "ep-1", titulo: "Site novo", pasta: "p-web", tickets: [] }];
  aoCriarTicket = null;
  fx.espacos = [espaco("s1", "api", { active: true, folder: "/w/api" }), espaco("s2", "cli", { index: 2, folder: "/f/cli" })];
  fx.compartilhado["agentshift.pastas"] = { v: 1, pastas: [pasta("p-web", "Web", "/w"), pasta("p-ferr", "Ferramentas", "/f")], atribuicoes: {}, migrados: [] };
  fx.compartilhado["agentshift.escopo"] = { v: 1, escopo: "p-web", ultimo: {} };
  fx.responder = (cmd: string, args: string[]) => {
    if (cmd !== "node") return { code: 0, stdout: "", stderr: "" };
    const sub = args[1];
    const ok = (o: any) => ({ code: 0, stdout: JSON.stringify(o), stderr: "" });
    if (sub === "listar") return ok({ ok: true, epicos });
    if (sub === "epico-novo") {
      epicos.push({ id: "ep-novo", titulo: args[args.indexOf("--titulo") + 1], pasta: "p-web", tickets: [] });
      return ok({ epico: { id: "ep-novo" } });
    }
    if (sub === "ticket-novo") {
      aoCriarTicket?.();
      return ok({ epico: args[args.indexOf("--epico") + 1], ticket: { id: "T-7" } });
    }
    return { code: 0, stdout: "", stderr: "" };
  };
  guardar("p-web", [["a", "primeiro item da web", 1000], ["b", "segundo item\ncom duas linhas", 5000]]);
  guardar("p-ferr", [["f", "item das ferramentas", 3000]]);
  fx.compartilhado["agentshift.escopo"] = { v: 1, escopo: "p-web", ultimo: {} };
});
afterEach(async () => {
  for (const m of montadas.splice(0)) await m.fechar();
});

describe("entrada: o que aparece", () => {
  it("só a pasta em foco: não lê nem mostra o arquivo das outras", async () => {
    const m = await abrir();
    const a = m.ultimo();
    expect(texto(a)).toContain("primeiro item da web");
    expect(texto(a)).not.toContain("item das ferramentas");
    const lidos = fx.chamadas.readTextFile.map((c: any) => c.caminho).filter((c: string) => c.startsWith(DIR));
    expect(lidos).toEqual([ARQ("p-web")]);
  });

  it("mais novo em cima, com idade", async () => {
    const m = await abrir();
    expect(ids(m.ultimo(), "item-")).toEqual(["item-p-web-b", "item-p-web-a"]);
    expect(texto(achar(m.ultimo(), "item-p-web-a"))).toMatch(/\d+ (sem|d|h|min)|agora/);
  });

  it("em Todas, agrupa por pasta (e lê os arquivos de todas)", async () => {
    fx.compartilhado["agentshift.escopo"] = { v: 1, escopo: null, ultimo: {} };
    const m = await abrir();
    const a = m.ultimo();
    expect(ids(a, "entrada-pasta-")).toEqual(["entrada-pasta-p-web", "entrada-pasta-p-ferr"]);
    expect(texto(a)).toContain("item das ferramentas");
  });

  it("trocar de escopo lê o arquivo da nova pasta", async () => {
    const m = await abrir();
    fx.compartilhado["agentshift.escopo"] = { v: 1, escopo: "p-ferr", ultimo: {} };
    m.render();
    await m.assentar();
    expect(texto(m.ultimo())).toContain("item das ferramentas");
    expect(texto(m.ultimo())).not.toContain("primeiro item da web");
  });

  it("sem itens mostra como anotar", async () => {
    fx.arquivos = {};
    const m = await abrir();
    expect(texto(m.ultimo())).toContain("ctrl-alt-e");
  });

  it("a cara é a própria (bandeja), sem monograma nem ícone de programa", async () => {
    const m = await abrir();
    const c = achar(m.ultimo(), "item-p-web-a");
    expect(todos(c).some((e: any) => e.tipo === "svg" && e.arg.endsWith("/bandeja.svg"))).toBe(true);
    expect(todos(c).some((e: any) => e.tipo === "image")).toBe(false);
  });

  it("toda coisa clicável tem dica, também na tela de virar ticket", async () => {
    const m = await abrir();
    const sem = (a: any) => todos(a).filter((e: any) => (e.tratadores.on_click || e.tratadores.on_mouse_down_left) && !e.estilos.some(([n, v]: any[]) => n === "tooltip" && v)).map((e: any) => e.elId);
    expect(sem(m.ultimo())).toEqual([]);
    clicar(m.ultimo(), "virar-p-web-a", m.cx);
    await m.assentar();
    expect(sem(m.render())).toEqual([]);
  });
});

describe("entrada: vigia e leitura", () => {
  it("vigia a pasta entrada/ e a captura de outra cópia aparece na hora", async () => {
    const m = await abrir();
    expect(vigiasPendentes()).toEqual([DIR]);
    guardar("p-web", [["a", "primeiro item da web", 1000], ["n", "capturado em outra cópia", 9000]]);
    dispararVigia(DIR, [ARQ("p-web")]);
    await m.assentar();
    expect(texto(m.ultimo())).toContain("capturado em outra cópia");
  });

  it("mudança em arquivo de outra pasta não custa leitura", async () => {
    const m = await abrir();
    const antes = fx.chamadas.readTextFile.length;
    dispararVigia(DIR, [ARQ("p-ferr")]);
    await m.assentar();
    expect(fx.chamadas.readTextFile.length).toBe(antes);
  });

  it("parada: nenhuma leitura entre os desenhos; escondida, solta a vigia", async () => {
    const m = await abrir();
    const antes = fx.chamadas.readTextFile.length;
    await m.avancar(60_000);
    expect(fx.chamadas.readTextFile.length).toBe(antes);
    m.esconder();
    await m.avancar(90_000);
    expect(vigiasPendentes()).toEqual([]);
    expect(fx.chamadas.readTextFile.length).toBe(antes);
  });
});

describe("entrada: editar e apagar", () => {
  it("editar grava o texto novo com o texto lido como esperado", async () => {
    const m = await abrir();
    const antes = fx.arquivos[ARQ("p-web")];
    clicar(m.ultimo(), "editar-p-web-a", m.cx);
    const campo = m.vista.vista.edicao.campo;
    expect(campo.valor).toBe("primeiro item da web");
    campo.digitar("primeiro, corrigido", m.cx);
    clicar(m.render(), "salvar-p-web-a", m.cx);
    await m.assentar();
    expect(itens("p-web").find((i: any) => i.id === "a").texto).toBe("primeiro, corrigido");
    expect(fx.chamadas.writeTextFile.at(-1).esperado).toBe(antes);
    expect(texto(m.render())).toContain("primeiro, corrigido");
  });

  it("apagar abre a confirmação e só o comando confirmado apaga", async () => {
    const m = await abrir();
    clicar(m.ultimo(), "apagar-p-web-a", m.cx);
    expect(fx.overlays).toHaveLength(1);
    expect(fx.overlays[0].props.view).toBe("confirmar");
    expect(fx.overlays[0].props.acao).toBe("agentshift.entrada.apagar:p-web|a");
    expect(itens("p-web")).toHaveLength(2);
    comandar("entrada.apagar:p-web|a");
    await m.assentar();
    expect(itens("p-web").map((i: any) => i.id)).toEqual(["b"]);
    expect(texto(m.ultimo())).not.toContain("primeiro item da web");
  });

  it("arquivo mudado por fora durante a edição: relê e não perde o que o outro gravou", async () => {
    const m = await abrir();
    fx.conferirEsperado = true;
    const lerOriginal = fx.responderLeitura;
    let primeira = true;
    fx.responderLeitura = (c: string) => {
      const v = fx.arquivos[c] ?? null;
      if (primeira && c === ARQ("p-web")) {
        primeira = false;
        // a leitura devolve o que havia; logo depois outra cópia grava
        const velho = v;
        queueMicrotask(() => guardar("p-web", [["a", "primeiro item da web", 1000], ["b", "segundo item\ncom duas linhas", 5000], ["o", "de fora", 6000]]));
        return velho;
      }
      return lerOriginal ? lerOriginal(c) : v;
    };
    comandar("entrada.apagar:p-web|a");
    await m.assentar();
    expect(itens("p-web").map((i: any) => i.id).sort()).toEqual(["b", "o"]);
  });
});

describe("entrada: vigia caída", () => {
  it("modo manual (a vigia caiu depois): o aviso e o botão Reler, que relê", async () => {
    const { recusarVigia } = await import("../calco/herdr.js");
    const m = await abrir();
    expect(() => achar(m.render(), "entrada-manual")).toThrow();
    recusarVigia(DIR);
    await m.assentar();
    const a = m.render();
    expect(texto(achar(a, "entrada-manual"))).toContain("não está sendo vigiada");
    const antes = fx.chamadas.readTextFile.length;
    clicar(a, "entrada-manual-reler", m.cx);
    await m.assentar();
    expect(fx.chamadas.readTextFile.length).toBeGreaterThan(antes);
  });
});

describe("entrada: virar ticket", () => {
  it("Virar ticket só mostra o texto inteiro e os épicos: nenhum ticket-novo antes da confirmação", async () => {
    const m = await abrir();
    clicar(m.ultimo(), "virar-p-web-b", m.cx);
    await m.assentar();
    const a = m.render();
    expect(texto(achar(a, "promocao-texto"))).toBe("segundo item\ncom duas linhas");
    expect(texto(a)).toContain("Site novo");
    expect(ticketsChamados().map((c: string[]) => c[0])).toEqual(["listar"]);
    expect(ticketsChamados()[0]).toEqual(expect.arrayContaining(["--pasta", "p-web"]));
    expect(itens("p-web").some((i: any) => i.promovido)).toBe(false);
    clicar(a, "promocao-cancelar", m.cx);
    await m.assentar();
    expect(ticketsChamados().map((c: string[]) => c[0])).toEqual(["listar"]);
    expect(texto(m.render())).toContain("primeiro item da web");
  });

  it("confirmar cria o ticket com a descrição num arquivo temporário e marca o item promovido", async () => {
    const m = await abrir();
    clicar(m.ultimo(), "virar-p-web-b", m.cx);
    await m.assentar();
    clicar(m.render(), "promocao-criar", m.cx);
    await m.assentar();
    const t = ticketsChamados().find((c: string[]) => c[0] === "ticket-novo")!;
    expect(t).toEqual(expect.arrayContaining(["--epico", "ep-1", "--origem", "entrada", "--titulo", "segundo item"]));
    const tmp = t[t.indexOf("--descricao-arquivo") + 1];
    expect(tmp).toMatch(new RegExp(`^${CASA}/data/agentshift-mod/tmp/descricao-.+\\.md$`));
    expect(fx.arquivos[tmp]).toBe("segundo item\ncom duas linhas\n");
    // o temporário é apagado depois do ticket-novo (pelo mesmo novoTicket da janela Épicos)
    const rm = fx.chamadas.exec.find((e: any) => e.comando === "rm");
    expect(rm?.args).toEqual(["-f", "--", tmp]);
    expect(fx.chamadas.exec.indexOf(rm)).toBeGreaterThan(fx.chamadas.exec.findIndex((e: any) => e.args?.[1] === "ticket-novo"));
    expect(itens("p-web").find((i: any) => i.id === "b").promovido).toMatchObject({ epico: "ep-1", ticket: "T-7" });
    const a = m.render();
    expect(texto(a)).toContain("segundo item");
    const c = achar(a, "item-p-web-b");
    expect(texto(achar(a, "ver-p-web-b"))).toBe("ver no épico");
    expect(todos(c).some((e: any) => e.estilos.some(([n]: any) => n === "line_through"))).toBe(true);
    expect(ids(a, "editar-")).toEqual(["editar-p-web-a"]);
    clicar(a, "ver-p-web-b", m.cx);
    expect(fx.chamadas.run.map((r: any) => r.nome)).toEqual(["layout.show", "layout.select"]);
    expect(fx.chamadas.run[1].args).toEqual({ stack: "janelas", child: "epicos" });
  });

  it("sem épico na pasta, oferece criar um (epico-novo) e só então o ticket", async () => {
    epicos = [];
    const m = await abrir();
    clicar(m.ultimo(), "virar-p-web-a", m.cx);
    await m.assentar();
    let a = m.render();
    expect(texto(a)).toContain("Criar um épico");
    // sem título do épico, não cria nada
    clicar(a, "promocao-criar", m.cx);
    await m.assentar();
    expect(ticketsChamados().map((c: string[]) => c[0])).toEqual(["listar"]);
    expect(texto(m.render())).toContain("Dê um título ao épico");
    m.vista.vista.promocao.titulo.digitar("Onboarding", m.cx);
    clicar(m.render(), "promocao-criar", m.cx);
    await m.assentar();
    expect(ticketsChamados().map((c: string[]) => c[0])).toEqual(["listar", "epico-novo", "ticket-novo"]);
    expect(ticketsChamados()[1]).toEqual(expect.arrayContaining(["--pasta", "p-web", "--titulo", "Onboarding"]));
    expect(ticketsChamados()[2]).toEqual(expect.arrayContaining(["--epico", "ep-novo"]));
    expect(itens("p-web").find((i: any) => i.id === "a").promovido.epico).toBe("ep-novo");
  });

  it("erro do programa de tickets não marca o item e mostra o motivo", async () => {
    const m = await abrir();
    const base = fx.responder;
    fx.responder = (c: string, a: string[]) => (a?.[1] === "ticket-novo" ? { code: 1, stdout: JSON.stringify({ ok: false, erro: "épico trancado" }), stderr: "" } : base(c, a));
    clicar(m.ultimo(), "virar-p-web-a", m.cx);
    await m.assentar();
    clicar(m.render(), "promocao-criar", m.cx);
    await m.assentar();
    expect(texto(m.render())).toContain("épico trancado");
    expect(itens("p-web").some((i: any) => i.promovido)).toBe(false);
  });

  it("item fora de pasta não vira ticket (botão apagado)", async () => {
    fx.compartilhado["agentshift.escopo"] = { v: 1, escopo: null, ultimo: {} };
    guardar("fora", [["z", "solto por aí", 100]]);
    const m = await abrir();
    const b = achar(m.ultimo(), "virar-fora-z");
    expect(estilo(b, "tooltip")).toContain("fora de pasta");
    expect(b.tratadores.on_click).toBeUndefined();
  });

  it("o código só cria ticket dentro da confirmação, pelas funções de lib/gestor-do-mod.js (sem duplicar o programa)", () => {
    const fonte = readFileSync("mod/agentshift/vistas/entrada.js", "utf8");
    expect(fonte).not.toMatch(/\[\s*"(ticket-novo|epico-novo)"/);
    expect(fonte.match(/novoTicket\(/g)).toHaveLength(1);
    expect(fonte.indexOf("novoTicket(")).toBeGreaterThan(fonte.indexOf("confirmarPromocao(cx) {"));
  });

  it("o clique não espera: gravar e promover correm numa tarefa (o cx do clique morre no primeiro await)", () => {
    const fonte = readFileSync("mod/agentshift/vistas/entrada.js", "utf8");
    expect(fonte).not.toMatch(/async (aplicar|salvarEdicao|confirmarPromocao)\(/);
  });
});
