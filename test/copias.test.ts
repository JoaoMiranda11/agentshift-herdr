// O editor e o escritório copiam de propósito arquivos de lib/ do mod principal (um mod não importa arquivo de outro).
// Os pares não podem divergir. Como a comparação é feita:
//  - a cópia do editor pode ter só um cabeçalho a mais no começo (`// Cópia de mod/jsmd-herdr/lib/<arquivo> ...`,
//    em linhas de comentário): o resto do arquivo precisa ser idêntico ao original (`endsWith`);
//  - `vigias.js` pode diferir no teto: o valor de `teto = <n>` é trocado por `teto = N` dos dois lados antes de comparar.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..", "mod");
const ler = (mod: string, arq: string) => readFileSync(join(raiz, mod, "lib", arq), "utf8");
const semTeto = (t: string) => t.replace(/\bteto = \d+/g, "teto = N");

function confere(arq: string, normalizar = (t: string) => t, mod = "jsmd-herdr-editor") {
  const original = normalizar(ler("jsmd-herdr", arq));
  const copia = normalizar(ler(mod, arq));
  expect(copia.endsWith(original), `${arq}: o corpo da cópia diverge do original`).toBe(true);
  const cabecalho = copia.slice(0, copia.length - original.length);
  if (cabecalho) {
    expect(cabecalho.startsWith(`// Cópia de mod/jsmd-herdr/lib/${arq}`)).toBe(true);
    expect(cabecalho.split("\n").filter(Boolean).every((l) => l.startsWith("//"))).toBe(true);
  }
}

describe("cópias entre os mods", () => {
  for (const arq of ["presenca.js", "igual.js", "publicar.js", "despertador.js"]) it(`${arq} não diverge`, () => confere(arq));
  it("vigias.js não diverge, exceto o teto", () => {
    confere("vigias.js", semTeto);
    expect(ler("jsmd-herdr", "vigias.js")).toMatch(/teto = 16/);
    expect(ler("jsmd-herdr-editor", "vigias.js")).toMatch(/teto = 4/);
  });
  // O escritório (M6-e) lê as chaves do núcleo com as mesmas regras dele: pastas, escopo, fila e o nome da aba (e o
  // que eles importam: nome, guardados e ordem).
  for (const arq of ["arvore.js", "pastas.js", "escopo.js", "fila.js", "igual.js", "publicar.js", "nome.js", "guardados.js", "ordem.js"])
    it(`escritório: ${arq} não diverge`, () => confere(arq, undefined, "jsmd-herdr-escritorio"));
});
