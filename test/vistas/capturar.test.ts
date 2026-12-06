import { beforeEach, describe, expect, it } from "vitest";
import AgentShift from "../../mod/agentshift/main.js";
import { achar, clicar, estilo, texto } from "../calco/gpui-kit.js";
import { fx, zerar } from "../calco/herdr.js";
import { montar } from "../calco/montar.ts";
import { espaco } from "./cena.ts";
import { readFileSync } from "node:fs";

const ARQ = (id: string) => `/casa/.config/herdr-app/data/agentshift-mod/entrada/${id}.json`;
const pasta = (id: string, nome: string, caminho: string) => ({ id, nome, cor: "ansi4", regras: [{ tipo: "caminho", caminho, maquina: null }] });
const itens = (id: string) => JSON.parse(fx.arquivos[ARQ(id)]).itens;
const tecla = (m: any, key: string) => {
  let parou = false;
  achar(m.render(), "capturar").tratadores.on_key_down({ key, keystroke: key, modifiers: {} }, { ...m.cx, stop_propagation: () => (parou = true) });
  return parou;
};
const PROPS = { view: "capturar", overlay: "ov7" };

beforeEach(() => {
  zerar();
  fx.espacos = [espaco("s1", "api", { active: true, folder: "/w/api" }), espaco("s2", "cli", { index: 2, folder: "/f/cli" })];
  fx.compartilhado["agentshift.pastas"] = { v: 1, pastas: [pasta("p-web", "Web", "/w"), pasta("p-ferr", "Ferramentas", "/f")], atribuicoes: {}, migrados: [] };
});

describe("capturar", () => {
  it("o campo nasce no init, já com foco, e o render não cria focus_handle", () => {
    const m = montar(AgentShift, { props: PROPS });
    expect(m.vista.vista.campo).toBeTruthy();
    expect(m.vista.vista.campo.valor).toBe("");
    let focou = 0;
    const antes = m.vista.vista.campo.focus;
    m.vista.vista.campo.focus = () => (focou++, antes());
    let criou = 0;
    (m.cx as any).focus_handle = () => (criou++, {});
    m.render();
    m.render();
    expect(criou).toBe(0);
    expect(focou).toBe(0);
    const fonte = readFileSync("mod/agentshift/vistas/capturar.js", "utf8");
    expect(fonte).not.toMatch(/focus_handle/);
    expect(fonte).toMatch(/this\.campo\.focus\(\)/);
  });

  it("mostra a pasta do espaço à frente (em Todas) e deixa trocar", () => {
    const m = montar(AgentShift, { props: PROPS });
    let a = m.render();
    expect(texto(a)).toContain("pasta Web");
    expect(estilo(achar(a, "destino-p-web"), "border_color")).toBeTruthy();
    clicar(a, "destino-p-ferr", m.cx);
    a = m.render();
    expect(texto(a)).toContain("pasta Ferramentas");
    clicar(a, "destino-fora", m.cx);
    expect(texto(m.render())).toContain("Fora de pasta");
    expect(estilo(achar(a, "destino-fora"), "tooltip")).toContain("Fora de pasta");
  });

  it("com escopo, a pasta é a do escopo", () => {
    fx.compartilhado["agentshift.escopo"] = { v: 1, escopo: "p-ferr", ultimo: {} };
    const m = montar(AgentShift, { props: PROPS });
    expect(texto(m.render())).toContain("pasta Ferramentas");
  });

  it("Enter grava na pasta e fecha; Esc fecha sem gravar", async () => {
    const m = montar(AgentShift, { props: PROPS });
    m.vista.vista.campo.digitar("ligar para o banco", m.cx);
    m.vista.vista.campo.focus = () => {};
    // o Enter do campo dispara o submit registrado no init
    (m.vista.vista as any).gravar(m.cx);
    await m.assentar();
    expect(itens("p-web").map((i: any) => i.texto)).toEqual(["ligar para o banco"]);
    expect(itens("p-web")[0].origem).toBe("local");
    expect(fx.fechados).toEqual(["ov7"]);

    zerar();
    fx.espacos = [espaco("s1", "api", { active: true, folder: "/w/api" })];
    fx.compartilhado["agentshift.pastas"] = { v: 1, pastas: [pasta("p-web", "Web", "/w")], atribuicoes: {}, migrados: [] };
    const m2 = montar(AgentShift, { props: PROPS });
    m2.vista.vista.campo.digitar("não grava", m2.cx);
    expect(tecla(m2, "escape")).toBe(true);
    await m2.assentar();
    expect(fx.fechados).toEqual(["ov7"]);
    expect(fx.arquivos[ARQ("p-web")]).toBeUndefined();
    expect(fx.chamadas.writeTextFile).toEqual([]);
  });

  it("texto vazio não grava nem fecha", async () => {
    const m = montar(AgentShift, { props: PROPS });
    await m.vista.vista.gravar(m.cx);
    expect(fx.fechados).toEqual([]);
    expect(texto(m.render())).toContain("Escreva algo");
  });

  it("toda coisa clicável tem dica", () => {
    const m = montar(AgentShift, { props: PROPS });
    const todos = (el: any): any[] => (el && typeof el === "object" && el.filhos ? [el, ...el.filhos.flatMap(todos)] : []);
    const sem = todos(m.render()).filter((e) => (e.tratadores.on_click || e.tratadores.on_mouse_down_left) && !e.estilos.some(([n, v]: any[]) => n === "tooltip" && v));
    expect(sem.map((e) => e.elId)).toEqual([]);
  });
  it("Enter sem cx (evento que não o trouxe) não quebra nem fica gravando pela metade", async () => {
    const m = montar(AgentShift, { props: PROPS });
    m.vista.vista.campo.digitar("anotação", m.cx);
    expect(() => m.vista.vista.gravar(undefined)).not.toThrow();
    await m.assentar();
    expect(m.vista.vista.gravando).toBe(false);
    expect(fx.chamadas.writeTextFile).toEqual([]);
    expect(() => m.vista.vista.gravar(null)).not.toThrow();
  });
});
