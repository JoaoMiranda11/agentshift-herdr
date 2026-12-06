import { beforeEach, describe, expect, it } from "vitest";
import AgentShift from "../../mod/agentshift/main.js";
import { achar, clicar, estilo, texto } from "../calco/gpui-kit.js";
import { definirLayout, fx, zerar } from "../calco/herdr.js";
import { montar } from "../calco/montar.ts";
import { JANELAS } from "../../mod/agentshift/lib/janela.js";
import { usarPlugins } from "../../mod/agentshift/lib/registro.js";
import { TODOS } from "../plugins.ts";

const INSTALADAS = ["git", "branches", "worktrees", "arquivos", "contas", "portas", "entrada", "epicos"];

const painel = () => montar(AgentShift, { props: { view: "painel" } });
const todos = (el: any): any[] => (el && typeof el === "object" && el.filhos ? [el, ...el.filhos.flatMap(todos)] : []);
const comJanelas = (active: string) =>
  definirLayout({ id: "root", children: [{ id: "work", children: [{ id: "painel", children: [{ id: "janelas", type: "stack", active, children: INSTALADAS.map((id) => ({ id })) }] }] }] });
const fundo = (a: any, id: string) => estilo(achar(a, `janela-${id}`), "bg");

beforeEach(() => {
  zerar();
  usarPlugins(TODOS);
});

describe("painel", () => {
  it("uma aba por janela do stack, na ordem, cada uma com ícone e dica", () => {
    const a = painel().render();
    expect(todos(achar(a, "janelas-abas")).filter((e) => /^janela-/.test(e.elId ?? "")).map((e) => e.elId.slice(7))).toEqual(INSTALADAS);
    for (const j of JANELAS) {
      const el = achar(a, `janela-${j.id}`);
      expect(estilo(el, "tooltip")).toMatch(new RegExp(`^Mostrar ${j.nome} \\(ctrl-alt-\\d\\)$`));
      expect(todos(el).some((e) => e.tipo === "svg" && e.arg.endsWith(`/${j.icone}.svg`))).toBe(true);
    }
  });

  it("a ativa vem do layout e é a única marcada, com o nome à mostra", () => {
    comJanelas("arquivos");
    const a = painel().render();
    expect(fundo(a, "arquivos")).toBe(fx.tema.selected);
    for (const j of JANELAS.filter((x) => x.id !== "arquivos")) expect(fundo(a, j.id)).toBeUndefined();
    expect(texto(achar(a, "janela-arquivos"))).toContain("Arquivos");
    expect(texto(achar(a, "janela-git"))).not.toContain("Git");
  });

  it("sem layout, a primeira; nada é lembrado em shared (o herdr lembra o filho do stack)", () => {
    expect(fundo(painel().render(), "git")).toBe(fx.tema.selected);
    fx.compartilhado["agentshift.painel"] = { v: 1, janela: "portas" }; // a chave antiga não vale mais
    expect(fundo(painel().render(), "git")).toBe(fx.tema.selected);
  });

  it("clicar troca a janela do stack, sem gravar nada", () => {
    const m = painel();
    clicar(m.render(), "janela-worktrees", m.cx);
    expect(fx.chamadas.run).toEqual([{ nome: "layout.select", args: { stack: "janelas", child: "worktrees" } }]);
    expect(fx.chamadas.setShared).toEqual([]);
  });

  it("a dica de cada aba cita a tecla dela, na ordem: ctrl-alt-1 é Git, ctrl-alt-6 é Portas", () => {
    const a = painel().render();
    expect(estilo(achar(a, "janela-git"), "tooltip")).toBe("Mostrar Git (ctrl-alt-1)");
    expect(estilo(achar(a, "janela-portas"), "tooltip")).toBe("Mostrar Portas (ctrl-alt-6)");
  });

  it("sem o plugin Portas, nem aba nem rastro dele (MP-b, Q5)", () => {
    usarPlugins([]);
    const a = painel().render();
    expect(todos(a).some((e) => e.elId === "janela-portas")).toBe(false);
    expect(texto(a)).not.toContain("Portas");
  });

  it("com layout, só as janelas que o stack tem (bloco fora do layout instalado não vira aba morta)", () => {
    definirLayout({ id: "root", children: [{ id: "janelas", type: "stack", active: "git", children: [{ id: "git" }, { id: "contas" }] }] });
    const a = painel().render();
    expect(todos(a).filter((e) => /^janela-/.test(e.elId ?? "")).map((e) => e.elId)).toEqual(["janela-git", "janela-contas"]);
  });

  it("o botão esconde o painel e diz a tecla", () => {
    const m = painel();
    const a = m.render();
    expect(estilo(achar(a, "esconder-painel"), "tooltip")).toBe("Esconder o painel (ctrl-alt-b)");
    clicar(a, "esconder-painel", m.cx);
    expect(fx.chamadas.run).toEqual([{ nome: "layout.toggle", args: { id: "painel" } }]);
  });

  it("todo elemento clicável tem dica", () => {
    const sem = todos(painel().render()).filter((e) => e.tratadores.on_click && !e.estilos.some(([n]: string[]) => n === "tooltip"));
    expect(sem.map((e) => e.elId)).toEqual([]);
  });
});
