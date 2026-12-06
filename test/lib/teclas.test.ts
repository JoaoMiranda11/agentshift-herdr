import { describe, expect, it } from "vitest";
import { JANELAS } from "../../mod/agentshift/lib/janela.js";
import { usarPlugins } from "../../mod/agentshift/lib/registro.js";
import { TODOS } from "../plugins.ts";
import { ACOES, TECLAS, mesclarTeclas, teclaDaJanela } from "../../mod/agentshift/lib/teclas.js";

describe("TECLAS", () => {
  it("tem a seção completa", () => {
    for (let n = 1; n <= 9; n++) expect((TECLAS as Record<string, string>)[`alt-${n}`]).toBe(`agentshift.topo.espaco:${n}`);
    expect(TECLAS["ctrl-alt-up"]).toBe("agentshift.topo.espaco-anterior");
    expect(TECLAS["ctrl-alt-down"]).toBe("agentshift.topo.espaco-seguinte");
    expect(TECLAS["alt-up"]).toBe("agentshift.topo.agente-anterior");
    expect(TECLAS["alt-down"]).toBe("agentshift.topo.agente-seguinte");
    expect(TECLAS["ctrl-space"]).toBe("agentshift.topo.precisa");
    expect(TECLAS["ctrl-alt-s"]).toBe("agentshift.topo.escopo-seguinte");
    expect(TECLAS["ctrl-alt-a"]).toBe("agentshift.topo.todas");
    expect(TECLAS["ctrl-alt-g"]).toBe("agentshift.topo.geral");
    expect(TECLAS["ctrl-shift-n"]).toBe("agentshift.topo.novo-espaco");
    expect(TECLAS["ctrl-alt-e"]).toBe("agentshift.topo.capturar");
    expect(TECLAS["ctrl-alt-b"]).toBe("agentshift.topo.painel");
    expect(TECLAS["ctrl-,"]).toBe("agentshift.topo.config");
    expect(TECLAS["alt-left"]).toBe("agentshift.topo.voltar");
    expect(TECLAS["alt-right"]).toBe("agentshift.topo.avancar");
    expect(TECLAS["ctrl-tab"]).toBe("agentshift.topo.trocar:1");
    expect(TECLAS["ctrl-shift-tab"]).toBe("agentshift.topo.trocar:-1");
    expect(Object.keys(TECLAS)).toHaveLength(9 + 15 + 7 + 1);
    // a de Portas vem com o plugin (o instalador junta no keys.json, MP-b): sem ele, nenhuma tecla
    expect((TECLAS as Record<string, string>)["ctrl-alt-6"]).toBeUndefined();
  });
  it("uma tecla por janela do núcleo, fixa (a 6 fica para Portas, que é plugin)", () => {
    const t = TECLAS as Record<string, string>;
    expect(JANELAS.map((j) => t[teclaDaJanela(j.id)!])).toEqual([
      "agentshift.topo.janela:git", "agentshift.topo.janela:branches", "agentshift.topo.janela:worktrees",
      "agentshift.topo.janela:arquivos", "agentshift.topo.janela:contas",
      "agentshift.topo.janela:entrada", "agentshift.topo.janela:epicos",
    ]);
    expect(JANELAS.map((j) => teclaDaJanela(j.id))).toEqual(["ctrl-alt-1", "ctrl-alt-2", "ctrl-alt-3", "ctrl-alt-4", "ctrl-alt-5", "ctrl-alt-7", "ctrl-alt-8"]);
    expect(teclaDaJanela("nao-existe")).toBeNull();
  });

  it("a tecla de uma janela de plugin vem do registro (com o plugin) e some sem ele", () => {
    expect(teclaDaJanela("portas")).toBe("ctrl-alt-6");
    usarPlugins([]);
    expect(teclaDaJanela("portas")).toBeNull();
    usarPlugins(TODOS);
  });
  it("ACOES lista as ações sem repetir nem argumento", () => {
    expect([...ACOES].sort()).toEqual([
      "agente-anterior", "capturar", "agente-seguinte", "config", "escopo-seguinte", "espaco", "espaco-anterior",
      "espaco-seguinte", "geral", "janela", "novo-espaco", "painel", "precisa", "todas", "avancar", "trocar", "voltar", "nova-pasta",
    ].sort());
  });
});

describe("mesclarTeclas", () => {
  const sec = { "alt-1": "agentshift.topo.espaco:1", "alt-2": "agentshift.topo.espaco:2" };

  it("arquivo null vira um JSON só com a seção", () => {
    const r = mesclarTeclas(null, sec);
    expect(JSON.parse(r.texto)).toEqual({ "layout:agentshift-mod": sec });
    expect(r.texto).toBe(JSON.stringify({ "layout:agentshift-mod": sec }, null, 2) + "\n");
    expect(r.adicionadas).toEqual(["alt-1", "alt-2"]);
    expect(r.conflitos).toEqual([]);
  });
  it("seção ausente é criada no fim e preserva o resto e a ordem", () => {
    const orig = JSON.stringify({ z: { a: 1 }, "layout:outro": { x: "y" } }, null, 2);
    const r = mesclarTeclas(orig, sec);
    const obj = JSON.parse(r.texto);
    expect(Object.keys(obj)).toEqual(["z", "layout:outro", "layout:agentshift-mod"]);
    expect(obj.z).toEqual({ a: 1 });
    expect(r.texto).toContain('\n  "layout:agentshift-mod": {\n    "alt-1"');
  });
  it("seção existente: junta o que falta no fim, sem mexer na ordem", () => {
    const orig = JSON.stringify({ "layout:agentshift-mod": { b: "x", "alt-1": "agentshift.topo.espaco:1" }, fim: 1 }, null, 2);
    const r = mesclarTeclas(orig, sec);
    const obj = JSON.parse(r.texto);
    expect(Object.keys(obj)).toEqual(["layout:agentshift-mod", "fim"]);
    expect(Object.keys(obj["layout:agentshift-mod"])).toEqual(["b", "alt-1", "alt-2"]);
    expect(r.adicionadas).toEqual(["alt-2"]);
    expect(r.conflitos).toEqual([]);
  });
  it("tecla igual não conta; tecla com outro comando é conflito e não é trocada", () => {
    const orig = JSON.stringify({ "layout:agentshift-mod": { "alt-1": "agentshift.topo.espaco:1", "alt-2": "outro.comando" } });
    const r = mesclarTeclas(orig, sec);
    expect(r.adicionadas).toEqual([]);
    expect(r.conflitos).toEqual([{ tecla: "alt-2", atual: "outro.comando", nosso: "agentshift.topo.espaco:2" }]);
    expect(JSON.parse(r.texto)["layout:agentshift-mod"]["alt-2"]).toBe("outro.comando");
  });
  it("valor objeto é comparado por igualdade profunda", () => {
    const nosso = { k: { command: "c", args: { a: [1, 2], b: 1 } } };
    const igual = JSON.stringify({ s: { k: { args: { b: 1, a: [1, 2] }, command: "c" } } });
    expect(mesclarTeclas(igual, nosso, "s")).toMatchObject({ adicionadas: [], conflitos: [] });
    const dif = JSON.stringify({ s: { k: { command: "c", args: { a: [2, 1], b: 1 } } } });
    const r = mesclarTeclas(dif, nosso, "s");
    expect(r.conflitos).toHaveLength(1);
    expect(r.conflitos[0].tecla).toBe("k");
  });
  it("nome da seção é parâmetro", () => {
    const r = mesclarTeclas("{}", { a: "b" }, "layout:x");
    expect(JSON.parse(r.texto)).toEqual({ "layout:x": { a: "b" } });
  });
  it("JSON inválido lança", () => {
    expect(() => mesclarTeclas("{ nao", sec)).toThrow();
    expect(() => mesclarTeclas("[]", sec)).toThrow();
  });
  it("convive com a instalação antiga: a seção layout:agentshift dela fica como está, sem conflito", () => {
    const antiga = { "ctrl-space": "as-rail.vez", "alt-left": "as-office.back" };
    const r = mesclarTeclas(JSON.stringify({ global: { "alt-1": "space.select:1" }, "layout:agentshift": antiga }), TECLAS);
    const obj = JSON.parse(r.texto);
    expect(obj["layout:agentshift"]).toEqual(antiga);
    expect(obj["layout:agentshift-mod"]).toEqual(TECLAS);
    expect(r.conflitos).toEqual([]);
  });
});
