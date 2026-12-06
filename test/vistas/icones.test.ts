// Nenhum ícone com dois sentidos: as janelas do painel, os botões do topo e o da faixa do painel têm ícones únicos, e o
// ícone de uma janela não aparece em botão nenhum de outra coisa.
import { readFileSync, readdirSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import JsmdHerdr from "../../mod/jsmd-herdr/main.js";
import { todasAsJanelas } from "../../mod/jsmd-herdr/lib/janela.js";
import { registro } from "../../mod/jsmd-herdr/lib/registro.js";

// As do núcleo e as dos plugins (o test/setup.ts liga todos, Portas inclusive).
const JANELAS = todasAsJanelas(registro().janelas);
import { achar } from "../calco/gpui-kit.js";
import { definirJanela, zerar } from "../calco/herdr.js";
import { montar } from "../calco/montar.ts";
import { cena } from "./cena.ts";

const todos = (el: any): any[] => (el && typeof el === "object" && el.filhos ? [el, ...el.filhos.flatMap(todos)] : []);
const iconeDe = (el: any) => {
  const s = todos(el).find((e) => e.tipo === "svg");
  return s ? s.arg.replace(/^.*\/icones\//, "").replace(/\.svg$/, "") : null;
};

beforeEach(() => {
  zerar();
  cena();
  definirJanela({ buttons: true });
});

describe("ícones", () => {
  it("janelas, botões do topo e a engrenagem da barra: um ícone cada, sem repetir", () => {
    const topo = montar(JsmdHerdr, { props: { view: "topo" } }).render();
    const faixa = montar(JsmdHerdr, { props: { view: "painel" } }).render();
    const barra = montar(JsmdHerdr, { props: { view: "barra" } }).render();
    const usados: Record<string, string> = {};
    for (const j of JANELAS) usados[`janela ${j.id}`] = j.icone;
    for (const id of ["alternar-barra", "nova-aba", "alternar-geral", "alternar-painel", "plugins"]) usados[`topo ${id}`] = iconeDe(achar(topo, id));
    usados["barra configuracoes"] = iconeDe(achar(barra, "configuracoes"));
    for (const j of JANELAS) expect(iconeDe(achar(faixa, `janela-${j.id}`)), j.id).toBe(j.icone);
    expect(usados).toMatchObject({
      "janela git": "file-text", "janela branches": "branch", "janela worktrees": "copy", "janela arquivos": "doc",
      "janela contas": "sliders", "janela portas": "globe", "topo alternar-painel": "split", "topo alternar-barra": "sidebar",
      "barra configuracoes": "gear",
    });
    const repetidos = Object.entries(usados).filter(([, i]) => Object.values(usados).filter((x) => x === i).length > 1);
    expect(repetidos).toEqual([]);
  });

  it("o ícone de uma janela e o da pasta não servem a outro botão em vista nenhuma do mod", () => {
    // Varredura do código: `icone: "<nome>"` de botão. Ícone de janela só em JANELAS; `folder` só para pasta.
    const dir = new URL("../../mod/jsmd-herdr/vistas/", import.meta.url);
    const deJanela = new Set(JANELAS.map((j) => j.icone).filter((i) => i !== "branch")); // branch: a branch, nas vistas Git
    const achados: string[] = [];
    for (const f of readdirSync(dir).filter((n) => n.endsWith(".js"))) {
      const texto = readFileSync(new URL(f, dir), "utf8");
      for (const m of texto.matchAll(/icone: "([\w/-]+)"[^\n]*?(?:id|rotulo): "([^"]+)"|id: "([^"]+)"[^\n]*?icone: "([\w/-]+)"/g)) {
        const nome = m[1] ?? m[4];
        const id = m[2] ?? m[3];
        const mesmaJanela = JANELAS.some((j) => j.id === id && j.icone === nome); // a seção Contas das configurações
        if (deJanela.has(nome) && !mesmaJanela) achados.push(`${f}: ${id} usa ${nome}`);
        if (nome === "folder" && !/pasta/i.test(id)) achados.push(`${f}: ${id} usa folder`);
        // o fixar do espiar mora no cabeçalho da barra (barra.js, só no espiar): é o mesmo gesto do alternar-barra do topo
        if (nome === "sidebar" && f !== "topo.js" && !(f === "barra.js" && id === "fixar-barra")) achados.push(`${f}: ${id} usa sidebar`);
      }
    }
    expect(achados).toEqual([]);
  });
});
