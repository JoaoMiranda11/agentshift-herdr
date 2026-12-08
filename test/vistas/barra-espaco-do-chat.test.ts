// HERDR-115: a aba que um chat ganhou ao mudar de espaço (`moverParaEspaco`) recebe o nome e o foco no desenho da
// barra, que está sempre à mostra (a janela que pediu pode já não estar).
import { afterEach, beforeEach, expect, it } from "vitest";
import JsmdHerdr from "../../mod/jsmd-herdr/main.js";
import { fx, zerar } from "../calco/herdr.js";
import { montar } from "../calco/montar.ts";
import { moverParaEspaco } from "../../mod/jsmd-herdr/vistas/estado.js";
import { aba, espaco } from "./cena.ts";

const abertas: any[] = [];
afterEach(async () => {
  for (const m of abertas.splice(0)) await m.fechar();
});
beforeEach(() => {
  zerar();
  fx.espacos = [espaco("s1", "loja", { active: true, folder: "/w/loja", tabs: [aba("a1", "x", { active: true })] })];
});

it("a barra dá o nome e o foco à aba pedida quando ela aparece; com painel, o chat sai antes (park)", async () => {
  const hcs: string[][] = [];
  fx.responder = (cmd: string, args: string[]) => {
    if (cmd === "hc") hcs.push(args);
    return { code: 0, stdout: "{}", stderr: "" };
  };
  fx.paineis = [{ id: "pn5", terminal: "t5", tab: "a1" }];
  const r = (await moverParaEspaco("t5", "s2", { nome: "gestor-login", focar: true })) as { ok: true; aba: string };
  expect(r.ok).toBe(true);
  expect(fx.chamadas.run[0]).toEqual({ nome: "terminal.park", args: { terminal: "t5" } }); // com painel: só o rótulo não move
  expect(hcs).toEqual([["label", "t5", "herdr.space=s2", `herdr.tab=${r.aba}`]]);
  const m = montar(JsmdHerdr, { props: { view: "barra" } });
  abertas.push(m);
  m.render();
  expect(fx.chamadas.run.some((x: any) => x.nome === "tab.rename")).toBe(false); // ainda no painel velho
  fx.paineis = [{ id: "pn6", terminal: "t5", tab: r.aba }];
  m.render();
  expect(fx.chamadas.run.slice(-2)).toEqual([
    { nome: "tab.rename", args: { id: r.aba, name: "gestor-login" } },
    { nome: "pane.focus", args: { terminal: "t5" } },
  ]);
});

it("sem terminal ou sem espaço, nem tenta; o hc falhando volta o erro", async () => {
  expect((await moverParaEspaco("t5", null)).ok).toBe(false);
  fx.responder = () => ({ code: 3, stdout: "", stderr: "no such terminal" });
  const r = await moverParaEspaco("t9", "s1", { nome: "w1" });
  expect(r).toEqual({ ok: false, erro: "Não deu para mover w1: no such terminal" });
});
