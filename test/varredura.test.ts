import { describe, expect, it } from "vitest";
import { CORRECOES, varrer } from "../scripts/varredura.ts";

const regras = (t: string, c = "mod/agentshift/x.js") => varrer(t, c).map((a) => a.regra);

describe("varrer", () => {
  it("literal de regex com aspas ou `//` dentro não confunde: o código depois dele segue sendo lido", () => {
    // as aspas do regex abririam uma string que engoliria a linha; o `//` viraria comentário
    expect(regras(`const A = /["']/; setTimeout(f, 1);`)).toEqual(["setTimeout"]);
    expect(regras(String.raw`const U = /https?:\/\/x/.test(u) && /a"b/g; setShared('k', 1);`)).toEqual(["setShared"]);
    expect(regras(String.raw`if (/^\/\//.test(c)) watchFolder(p);`)).toEqual(["watchFolder"]);
    expect(regras(`const C = /[/"]/; setInterval(f, 1);`)).toEqual(["setInterval"]); // a barra dentro de [...] não fecha
    expect(regras(`return /"/.test(s) ? 1 : 2; structuredClone(x);`)).toEqual(["structuredClone"]);
    // e o que está DENTRO do regex não acusa
    expect(regras(String.raw`const R = /setTimeout\(/;`)).toEqual([]);
    // divisão não é regex: a / b / c segue código
    expect(regras(`const m = a / b; const n = c / 2; setTimeout(f, 1);`)).toEqual(["setTimeout"]);
    expect(regras(`const m = (a + b) / 2 / x; setTimeout(f, 1);`)).toEqual(["setTimeout"]);
    // `++`/`--` antes da barra fecham um valor: é divisão
    expect(regras(`n++ / 2; setTimeout(f, 1);`)).toEqual(["setTimeout"]);
    expect(regras(`const q = i-- / 2; setInterval(f, 1);`)).toEqual(["setInterval"]);
  });
  it("setShared fora do publicar.js acusa; dentro não", () => {
    expect(regras("setShared('a', 1);")).toEqual(["setShared"]);
    expect(regras("setShared('a', 1);", "mod/agentshift/lib/publicar.js")).toEqual([]);
  });
  it("watchFolder fora de vigias-do-mod.js acusa; dentro não", () => {
    expect(regras("watchFolder(p);")).toEqual(["watchFolder"]);
    expect(regras("watchFolder(p);", "mod/agentshift/lib/vigias-do-mod.js")).toEqual([]);
  });
  it("setTimeout e setInterval acusam em qualquer lugar", () => {
    expect(regras("setTimeout(f, 1);")).toEqual(["setTimeout"]);
    expect(regras("setInterval(f, 1);", "mod/agentshift/lib/publicar.js")).toEqual(["setInterval"]);
    expect(regras("const setTimeoutX = 1; meuSetTimeout(f)")).toEqual([]);
  });
  it("timer.every com literal menor que 1000 acusa; 1000 ou mais não", () => {
    expect(regras("cx.timer.every(500, f);")).toEqual(["timer-abaixo-de-1s"]);
    expect(regras("cx.timer.every(1000, f);")).toEqual([]);
    expect(regras("cx.timer.every(1_000, f);")).toEqual([]);
    expect(regras("cx.timer.every(999, f);")).toEqual(["timer-abaixo-de-1s"]);
  });
  it("timer.every com constante do arquivo", () => {
    expect(regras("const RAPIDO = 200;\ncx.timer.every(RAPIDO, f);")).toEqual(["timer-abaixo-de-1s"]);
    expect(regras("const LENTO = 5000;\ncx.timer.every(LENTO, f);")).toEqual([]);
    expect(regras("export const LENTO = 5_000;\nthis.cx.timer.every( LENTO , f);")).toEqual([]);
  });
  it("timer.every com intervalo calculado ou desconhecido acusa", () => {
    expect(regras("cx.timer.every(n * 1000, f);")).toEqual(["timer-sem-intervalo-fixo"]);
    expect(regras("cx.timer.every(NAO_EXISTE, f);")).toEqual(["timer-sem-intervalo-fixo"]);
    expect(regras("let X = 5000;\ncx.timer.every(X, f);")).toEqual(["timer-sem-intervalo-fixo"]);
    expect(regras("const X = calcular();\ncx.timer.every(X, f);")).toEqual(["timer-sem-intervalo-fixo"]);
  });
  it("só o periódico arma timer com o intervalo que recebeu (ele recusa menos de 1 s ao ser criado)", () => {
    const codigo = "return cx.timer.every(intervaloMs, f);";
    expect(varrer(codigo, "mod/agentshift/lib/periodico.js")).toEqual([]);
    expect(varrer(codigo, "mod/agentshift/vistas/git.js").map((a) => a.regra)).toEqual(["timer-sem-intervalo-fixo"]);
    expect(varrer(codigo, "mod/agentshift/lib/presenca.js")).toEqual([]);
    expect(varrer("cx.timer.every(500, f);", "mod/agentshift/lib/periodico.js").map((a) => a.regra)).toEqual(["timer-abaixo-de-1s"]);
  });
  it("setShared e watchFolder acusam com qualquer forma de uso, não só a chamada", () => {
    expect(regras('import { setShared as s } from "herdr";')).toEqual(["setShared"]);
    expect(regras("const f = herdr.watchFolder;")).toEqual(["watchFolder"]);
    expect(varrer('import { shared, setShared } from "herdr";', "mod/agentshift/lib/publicar.js")).toEqual([]);
  });
  it("timer por outro nome acusa: a varredura só lê `.timer.every(` e `.timer.after(`", () => {
    expect(regras("const { timer } = cx;\ntimer.every(5000, f);")).toContain("timer-por-outro-nome");
    expect(regras("const t = cx.timer;")).toEqual(["timer-por-outro-nome"]);
    expect(regras("cx.timer.every(5000, f);\ncx.timer.after(2000, f);")).toEqual([]);
  });
  it("espera curta (sleep ou after abaixo de 1 s) acusa, salvo se a linha disser que é única", () => {
    expect(regras("for (;;) { await cx.sleep(100); }")).toEqual(["espera-abaixo-de-1s"]);
    expect(regras("cx.timer.after(200, f);")).toEqual(["espera-abaixo-de-1s"]);
    expect(regras("await cx.sleep(n);")).toEqual(["espera-sem-intervalo-fixo"]);
    expect(regras("await cx.sleep(1000);\ncx.timer.after(1500, f);")).toEqual([]);
    expect(regras("cx.timer.after(200, f); // varredura: espera única (junta uma rajada de teclas)")).toEqual([]);
  });
  it("structuredClone acusa em qualquer lugar do mod (o QuickJS do herdr não tem); em comentário, não", () => {
    expect(regras("const copia = structuredClone(atual);")).toEqual(["structuredClone"]);
    expect(regras("const f = globalThis.structuredClone;", "mod/agentshift/lib/publicar.js")).toEqual(["structuredClone"]);
    expect(regras("const copia = JSON.parse(JSON.stringify(atual)); // sem structuredClone")).toEqual([]);
    expect(regras("const meuStructuredClone = 1;")).toEqual([]);
  });
  it("guardar o cx no objeto acusa (ele morre quando a chamada volta); usar o cx da chamada, não", () => {
    expect(regras("init(_p, cx) {\n  this.cx = cx;\n}")).toEqual(["guarda-cx"]);
    expect(regras("this.cx=cx;")).toEqual(["guarda-cx"]);
    expect(regras("leitora.cx = cx;")).toEqual(["guarda-cx"]);
    expect(regras("if (this.cx == null) ok();\nconst f = (cx) => cx.notify();\ncx.notify();")).toEqual([]);
    expect(regras("// this.cx = cx\nconst s = 'this.cx = cx';")).toEqual([]);
  });
  it("toda regra que a varredura acusa tem a correção escrita", () => {
    const amostras = ["setShared(1)", "watchFolder(p)", "setTimeout(f, 1)", "setInterval(f, 1)", "structuredClone(x)",
      "this.cx = cx", "const t = cx.timer;", "cx.timer.every(n * 2, f)", "cx.timer.every(500, f)", "cx.sleep(n)",
      "cx.sleep(100)"];
    const achadas = new Set(amostras.flatMap((a) => regras(a)));
    expect(achadas.size).toBe(Object.keys(CORRECOES).length);
    for (const r of achadas) expect(CORRECOES[r], r).toBeTruthy();
  });
  it("every de lista não é timer", () => {
    expect(regras("const ok = lista.every((x) => x > 0);")).toEqual([]);
  });
  it("ignora comentários de linha e de bloco", () => {
    expect(regras("// setShared(1)\n/* setTimeout(f)\n watchFolder(x) */\nok();")).toEqual([]);
  });
  it("ignora strings e templates", () => {
    expect(regras("const a = 'setShared(';\nconst b = \"setTimeout(\";\nconst c = `watchFolder(`;")).toEqual([]);
    expect(regras("const a = 'it\\'s setShared(';")).toEqual([]);
  });
  it("código depois de string/comentário na mesma linha ainda acusa, com a linha certa", () => {
    const a = varrer("const s = '//';\n\nsetTimeout(f, 1); // fim", "mod/x.js");
    expect(a).toHaveLength(1);
    expect(a[0].linha).toBe(3);
    expect(a[0].trecho).toContain("setTimeout(");
  });
  it("interpolação de template é código", () => {
    expect(regras("const a = `x ${setTimeout(f, 1)} y`;")).toEqual(["setTimeout"]);
  });
  it("limpo", () => expect(varrer("export const a = 1;\n", "mod/x.js")).toEqual([]));
});
