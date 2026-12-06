// A seção "Gestor e equipe" das configurações, com os calços: a equipe vai ao `shared` por `publicar`, as instruções do
// épico pelo programa de tickets, e a prévia mostra o texto que o próximo gestor recebe.
import { beforeEach, describe, expect, it } from "vitest";
import AgentShift from "../../mod/agentshift/main.js";
import { achar, clicar, texto } from "../calco/gpui-kit.js";
import { fx, zerar } from "../calco/herdr.js";
import { montar } from "../calco/montar.ts";

const CASA = "/casa/.config/herdr-app";
const EQUIPE = "agentshift.equipe";
const ok = (dado: unknown) => ({ code: 0, stdout: JSON.stringify({ ok: true, ...(dado as object) }), stderr: "" });
let chamadas: string[][] = [];

beforeEach(() => {
  zerar();
  chamadas = [];
  fx.compartilhado["agentshift.pastas"] = {
    v: 1, atribuicoes: {},
    pastas: [
      { id: "p-loja", nome: "Loja", cor: "ansi2", dobrada: false, regras: [] },
      { id: "p-trab", nome: "Trabalho", cor: "ansi4", dobrada: false, regras: [] },
    ],
  };
  fx.compartilhado["agentshift.escopo"] = { v: 1, escopo: "p-loja", ultimo: {} };
  fx.responder = (cmd: string, args: string[]) => {
    if (cmd !== "node") return { code: 0, stdout: "", stderr: "" };
    const a = args.slice(1);
    chamadas.push(a);
    if (a[0] === "listar" && a.includes("--epico")) return ok({ epicos: [{ id: "login", titulo: "Login novo", pasta: "p-loja", instrucoes: "Use TDD.", tickets: [] }] });
    if (a[0] === "listar") return ok({ epicos: a.includes("p-loja") ? [{ id: "login", titulo: "Login novo", pasta: "p-loja", tickets: [] }] : [] });
    return ok({ mudou: true });
  };
});

async function abrir() {
  const m = montar(AgentShift, { props: { view: "config", overlay: "o1", secao: "gestor" } });
  await m.assentar();
  return m;
}
const equipe = () => fx.compartilhado[EQUIPE]?.pastas?.["p-loja"];
const previa = (m: any) => texto(achar(m.render(), "gestor-previa"));
const clicarE = async (m: any, id: string) => {
  clicar(m.render(), id, m.cx);
  await m.assentar();
};

describe("config: Gestor e equipe", () => {
  it("pasta nova: só o Claude, os padrões do D76 e a prévia que o próximo gestor recebe", async () => {
    const m = await abrir();
    const a = m.render();
    expect(texto(a)).toContain("AgentShift: Gestor e equipe");
    expect(texto(achar(a, "gestor-prov-claude"))).toBe("✓ Claude");
    expect(achar(a, "gestor-prov-claude").tratadores.on_click).toBeUndefined(); // o único não sai
    expect(texto(achar(a, "gestor-prov-codex"))).toBe("Codex");
    expect(texto(achar(a, "gestor-membro-gestor"))).toContain("Claude · sonnet · esforço medium");
    expect(texto(achar(a, "gestor-simultaneos"))).toBe("2");
    expect(texto(achar(a, "gestor-teto"))).toBe("80%");
    const p = previa(m);
    expect(p).toContain("claude --model sonnet --effort medium");
    expect(p).toContain(`${CASA}/mods/agentshift/scripts/uso.mjs claude`);
    expect(p).not.toMatch(/codex|kiro-cli|cursor-agent/);
    expect(texto(a)).toContain(`${CASA}/data/agentshift-mod/orientacoes/p-loja/gestor.md`);
    expect(chamadas).toEqual([["listar", "--pasta", "p-loja", "--casa", CASA]]);
    expect(fx.chamadas.setShared).toEqual([]);
    clicar(a, "gestor-previa-trabalhador", m.cx);
    expect(previa(m)).toContain("Orientações do trabalhador");
  });

  it("liberar o Codex e acrescentá-lo muda a prévia; bloquear o tira da equipe", async () => {
    const m = await abrir();
    await clicarE(m, "gestor-prov-codex");
    expect(equipe().provedores).toEqual(["claude", "codex"]);
    expect(previa(m)).not.toContain("codex --no-daemon"); // liberado não é membro
    await clicarE(m, "gestor-mais-codex");
    expect(equipe().trabalhadores.map((x: any) => x.programa)).toEqual(["claude", "codex"]);
    expect(previa(m)).toContain("codex --no-daemon");
    await clicarE(m, "gestor-prov-codex");
    expect(equipe().provedores).toEqual(["claude"]);
    expect(previa(m)).not.toContain("codex");
  });

  it("editar o gestor (programa, modelo, esforço) e um trabalhador ('quando usar')", async () => {
    const m = await abrir();
    clicar(m.render(), "gestor-editar-gestor", m.cx);
    let a = m.render();
    achar(a, "gestor-campo-modelo").estado.digitar("opus", m.cx);
    clicar(a, "gestor-form-esforco-high", m.cx);
    await clicarE(m, "gestor-form-salvar");
    expect(equipe().gestor).toMatchObject({ programa: "claude", modelo: "opus", esforco: "high" });
    clicar(m.render(), "gestor-editar-0", m.cx);
    a = m.render();
    achar(a, "gestor-campo-quando").estado.digitar("Só testes e docs.", m.cx);
    await clicarE(m, "gestor-form-salvar");
    expect(equipe().trabalhadores[0].quandoUsar).toBe("Só testes e docs.");
    expect(previa(m)).toContain("Só testes e docs.");
    expect(achar(m.render(), "gestor-remover-0").tratadores.on_click).toBeUndefined(); // o único trabalhador fica
  });

  it("limites: simultâneos, worktree, PR e teto vão à equipe e à prévia", async () => {
    const m = await abrir();
    await clicarE(m, "gestor-simultaneos-mais");
    await clicarE(m, "gestor-worktree-mesma");
    await clicarE(m, "gestor-pr-nunca");
    await clicarE(m, "gestor-teto-menos");
    expect(equipe()).toMatchObject({ simultaneos: 3, worktree: "mesma", pr: "nunca", tetoUso5h: 75 });
    const p = previa(m);
    expect(p).toMatch(/No máximo 3 trabalhadores/);
    expect(p).toContain("75%");
    expect(p).toMatch(/mesma pasta/i);
    expect(p).toMatch(/Nunca abra PR/);
  });

  it("os dois textos da pasta (gestor e trabalhadores) vão à equipe e à prévia de cada papel; os do épico, ao épico", async () => {
    const m = await abrir();
    achar(m.render(), "gestor-para-gestor").estado.digitar("Responda em português.", m.cx);
    achar(m.render(), "gestor-para-trabalhadores").estado.digitar("Rode os testes antes do relato.", m.cx);
    await clicarE(m, "gestor-instrucoes-salvar");
    expect(equipe()).toMatchObject({ paraGestor: "Responda em português.", paraTrabalhadores: "Rode os testes antes do relato." });
    expect(previa(m)).toContain("Responda em português.");
    expect(previa(m)).not.toContain("Rode os testes antes do relato.");
    clicar(m.render(), "gestor-previa-trabalhador", m.cx);
    expect(previa(m)).toContain("Rode os testes antes do relato.");
    expect(previa(m)).not.toContain("Responda em português.");
    await clicarE(m, "gestor-epico-login");
    expect(chamadas.at(-1)).toEqual(["listar", "--pasta", "p-loja", "--epico", "login", "--casa", CASA]);
    const campo = achar(m.render(), "gestor-instrucoes-epico").estado;
    expect(campo.value()).toBe("Use TDD.");
    campo.digitar("Use TDD. Sem dependência nova.", m.cx);
    await clicarE(m, "gestor-epico-salvar");
    const w = fx.chamadas.writeTextFile.at(-1);
    expect(w.texto).toBe("Use TDD. Sem dependência nova.");
    expect(chamadas.at(-1)).toEqual(["instrucoes", "--epico", "login", "--pasta", "p-loja", "--arquivo", w.caminho, "--casa", CASA]);
    expect(texto(achar(m.render(), "gestor-aviso"))).toBe("Instruções do épico gravadas.");
  });

  it("o texto para o planejador (M7) vai à equipe e só à prévia do planejador, que diz o que ele pode e não pode", async () => {
    const m = await abrir();
    achar(m.render(), "gestor-para-planejador").estado.digitar("Tickets de no máximo meio dia.", m.cx);
    await clicarE(m, "gestor-instrucoes-salvar");
    expect(equipe()).toMatchObject({ paraPlanejador: "Tickets de no máximo meio dia." });
    expect(previa(m)).not.toContain("Tickets de no máximo meio dia.");
    clicar(m.render(), "gestor-previa-planejador", m.cx);
    const p = previa(m);
    expect(p).toContain("Orientações do planejador");
    expect(p).toContain("Tickets de no máximo meio dia.");
    expect(p).toContain("proposta-nova --casa");
    expect(p).toMatch(/Não use o `hc`/);
    expect(texto(achar(m.render(), "gestor-previa-onde"))).toContain(`${CASA}/data/agentshift-mod/orientacoes/p-loja/planejador.md`);
    expect(texto(achar(m.render(), "gestor-previa-onde"))).toContain("quando um planejador desta pasta nasce");
  });

  it("cada pasta tem a sua equipe: trocar de pasta mostra a outra, intacta", async () => {
    const m = await abrir();
    await clicarE(m, "gestor-prov-agy");
    await clicarE(m, "gestor-pasta-p-trab");
    const a = m.render();
    expect(texto(achar(a, "gestor-prov-agy"))).toBe("agy (Gemini)");
    expect(texto(a)).toContain("Nenhum épico nesta pasta");
    expect(fx.compartilhado[EQUIPE].pastas["p-trab"]).toBeUndefined();
    expect(previa(m)).not.toContain("agy");
  });

  it("o campo único antigo vira os dois textos nos campos; trocar de pasta relê só no clique, nunca no desenho", async () => {
    fx.compartilhado[EQUIPE] = { v: 1, pastas: { "p-trab": { instrucoes: "Nada sai da máquina." } } };
    const m = await abrir();
    expect(achar(m.render(), "gestor-para-gestor").estado.value()).toBe("");
    const lidas = chamadas.length;
    for (let i = 0; i < 3; i++) m.render();
    await m.assentar();
    expect(chamadas.length).toBe(lidas); // o render não lê o programa de tickets
    await clicarE(m, "gestor-pasta-p-trab");
    const a = m.render();
    expect(achar(a, "gestor-para-gestor").estado.value()).toBe("Nada sai da máquina.");
    expect(achar(a, "gestor-para-trabalhadores").estado.value()).toBe("Nada sai da máquina.");
    expect(chamadas.at(-1)).toEqual(["listar", "--pasta", "p-trab", "--casa", CASA]);
  });

  it("a pasta escolhida sumiu com a seção aberta: o desenho só oferece a escolha (sem ler nada)", async () => {
    const m = await abrir();
    const lidas = chamadas.length;
    fx.compartilhado["agentshift.pastas"] = { v: 1, atribuicoes: {}, pastas: [{ id: "p-trab", nome: "Trabalho", cor: "ansi4", dobrada: false, regras: [] }] };
    const a = m.render();
    expect(texto(achar(a, "gestor-pasta-sumiu"))).toContain("não existe mais");
    await m.assentar();
    expect(chamadas.length).toBe(lidas);
    await clicarE(m, "gestor-pasta-p-trab");
    expect(texto(m.render())).toContain("Provedores liberados em Trabalho");
  });

  it("sem pastas, diz para criar uma", async () => {
    fx.compartilhado["agentshift.pastas"] = { v: 1, atribuicoes: {}, pastas: [] };
    fx.compartilhado["agentshift.escopo"] = { v: 1, escopo: null, ultimo: {} };
    const m = await abrir();
    expect(texto(achar(m.render(), "gestor-sem-pastas"))).toContain("Crie uma pasta");
  });
});
