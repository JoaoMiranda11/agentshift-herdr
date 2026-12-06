// Varredura estática do orçamento de desempenho do mod: acha o que o herdr-app não perdoa.
// Análise por texto: comentários e strings viram espaços antes de procurar.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export type Achado = { linha: number; regra: string; trecho: string };

// Uma `/` começa literal de regex (e não divisão) quando o que vem antes, sem contar espaços, não é um valor: começo do
// texto, pontuação e operadores, ou uma palavra-chave que espera expressão. Depois de `)`, `]`, nome, número, `++` ou `--`
// é divisão.
const ANTES_DE_REGEX = new Set(["(", ",", "=", ":", "[", "!", "&", "|", "?", "{", "}", ";", "+", "-", "*", "%", "<", ">", "~", "^"]);
const PALAVRAS_ANTES_DE_REGEX = new Set(["return", "typeof", "instanceof", "in", "of", "new", "delete", "void", "throw", "case", "do", "else", "yield", "await"]);
function comecaRegex(out: string[], i: number): boolean {
  let j = i - 1;
  while (j >= 0 && /\s/.test(out[j])) j--;
  if (j < 0) return true;
  // `n++ / 2`: o `++`/`--` do fim de um valor faz da barra uma divisão
  if ((out[j] === "+" || out[j] === "-") && out[j - 1] === out[j]) return false;
  if (ANTES_DE_REGEX.has(out[j])) return true;
  if (!/[\w$]/.test(out[j])) return false;
  let k = j;
  while (k >= 0 && /[\w$]/.test(out[k])) k--;
  return PALAVRAS_ANTES_DE_REGEX.has(out.slice(k + 1, j + 1).join(""));
}

// Troca o conteúdo de comentários, strings e literais de regex por espaços (mantém quebras de linha e posições).
// Dentro de `${ … }` de template volta a ser código.
function mascarar(texto: string): string {
  const out = texto.split("");
  const apagar = (i: number) => { if (out[i] !== "\n") out[i] = " "; };
  const pilha: number[] = []; // chaves abertas dentro de interpolações; 0 = fecha a interpolação
  let i = 0;
  const lerTemplate = () => {
    // i está logo depois de ` ou de } que fecha interpolação
    while (i < texto.length) {
      const c = texto[i];
      if (c === "\\") { apagar(i); apagar(i + 1); i += 2; continue; }
      if (c === "`") { i++; return; }
      if (c === "$" && texto[i + 1] === "{") { i += 2; pilha.push(0); return; }
      apagar(i); i++;
    }
  };
  while (i < texto.length) {
    const c = texto[i];
    const n = texto[i + 1];
    if (c === "/" && n === "/") {
      while (i < texto.length && texto[i] !== "\n") { out[i] = " "; i++; }
    } else if (c === "/" && n === "*") {
      const fim = texto.indexOf("*/", i + 2);
      const f = fim === -1 ? texto.length : fim + 2;
      for (; i < f; i++) apagar(i);
    } else if (c === "/" && comecaRegex(out, i)) {
      // o corpo do regex (aspas, `//`, `/*` dentro) vira espaço; `/` dentro de [...] ou escapada não fecha
      i++;
      let classe = false;
      while (i < texto.length && texto[i] !== "\n" && (classe || texto[i] !== "/")) {
        if (texto[i] === "\\") { apagar(i); i++; }
        else if (texto[i] === "[") classe = true;
        else if (texto[i] === "]") classe = false;
        apagar(i); i++;
      }
      i++;
    } else if (c === "'" || c === '"') {
      i++;
      while (i < texto.length && texto[i] !== c && texto[i] !== "\n") {
        if (texto[i] === "\\") { apagar(i); i++; }
        apagar(i); i++;
      }
      i++;
    } else if (c === "`") {
      i++;
      lerTemplate();
    } else if (c === "{" && pilha.length) {
      pilha[pilha.length - 1]++;
      i++;
    } else if (c === "}" && pilha.length) {
      if (pilha[pilha.length - 1] === 0) { pilha.pop(); i++; lerTemplate(); }
      else { pilha[pilha.length - 1]--; i++; }
    } else i++;
  }
  return out.join("");
}

// Cada mod tem a sua ponte (um mod não importa arquivo de outro): a do `agentshift`, a do editor e a do escritório.
const DONOS_SETSHARED = ["mod/agentshift/lib/publicar.js", "mod/agentshift-editor/lib/publicar.js", "mod/agentshift-escritorio/lib/publicar.js"];
const DONOS_WATCHFOLDER = ["mod/agentshift/lib/vigias-do-mod.js", "mod/agentshift-editor/lib/vigias-do-mod.js"];
// O periódico e a presença armam o timer com o intervalo que receberam e recusam, ao serem criados, menos de 1 s.
const DONOS_DO_TIMER_SEM_NUMERO = ["mod/agentshift/lib/periodico.js", "mod/agentshift/lib/presenca.js", "mod/agentshift-editor/lib/presenca.js"];
// Uma espera curta que não se repete (juntar uma rajada de teclas) é permitida se a linha disser isto.
const ESPERA_UNICA = "varredura: espera única";

/** A correção de cada regra: sai junto com o achado. */
export const CORRECOES: Record<string, string> = {
  setShared: "grave shared por publicar() (lib/publicar.js), que só grava quando o valor muda",
  watchFolder: "vigie pasta pelo alocador (lib/vigias-do-mod.js), só com a vista à mostra",
  setTimeout: "use cx.timer.after(<1 s ou mais>, f) ou lib/periodico.js",
  setInterval: "use cx.timer.every(<1 s ou mais>, f), ou lib/periodico.js para leitura periódica",
  structuredClone: "o QuickJS do herdr-app não tem: copie com JSON.parse(JSON.stringify(x))",
  "guarda-cx": "use o cx que a chamada recebe; para acordar a vista de fora, lib/despertador.js",
  "timer-por-outro-nome": "escreva cx.timer.every( ou cx.timer.after( por extenso",
  "timer-sem-intervalo-fixo": "intervalo em número ou constante do arquivo (1000 ou mais), ou lib/periodico.js",
  "timer-abaixo-de-1s": "intervalo de 1000 ms ou mais; animação é nativa (.frames, .spin, .loop)",
  "espera-sem-intervalo-fixo": "espera em número ou constante do arquivo (1000 ou mais)",
  "espera-abaixo-de-1s": "1000 ms ou mais; se não se repete, comente `varredura: espera única` na linha",
};

const NUMERO = /^\d[\d_]*$/;
const NOME = /^[A-Za-z_$][\w$]*$/;

export function varrer(texto: string, caminho: string): Achado[] {
  const norm = caminho.replace(/\\/g, "/");
  const limpo = mascarar(texto);
  const linhasOrig = texto.split("\n");
  const achados: Achado[] = [];
  const linhaDe = (pos: number) => limpo.slice(0, pos).split("\n").length;
  const acusar = (pos: number, regra: string) => {
    const linha = linhaDe(pos);
    achados.push({ linha, regra, trecho: (linhasOrig[linha - 1] ?? "").trim() });
  };
  // Qualquer uso do nome (chamada, import com outro nome, referência): só o arquivo dono pode tocar nele.
  const usos = (nome: string, permitidos: string[]) => {
    if (permitidos.some((p) => norm.endsWith(p))) return;
    for (const m of limpo.matchAll(new RegExp(`(?<![\\w$])${nome}(?![\\w$])`, "g"))) acusar(m.index, nome);
  };
  const chamadas = (nome: string) => {
    for (const m of limpo.matchAll(new RegExp(`(?<![\\w$])${nome}\\s*\\(`, "g"))) acusar(m.index, nome);
  };
  usos("setShared", DONOS_SETSHARED);
  usos("watchFolder", DONOS_WATCHFOLDER);
  chamadas("setTimeout");
  chamadas("setInterval");
  // O QuickJS do herdr-app não tem `structuredClone` (medido na M3): a vista quebra só na janela.
  usos("structuredClone", []);
  // O `cx` de uma chamada só vale durante ela (pesquisa 6.8): guardado no objeto e usado depois, a janela recusa com
  // "cx is no longer valid", e o erro só sai no log do app. Para acordar a vista de fora, `lib/despertador.js`.
  for (const m of limpo.matchAll(/\.\s*cx\s*=(?![=>])/g)) acusar(m.index, "guarda-cx");

  const constantes = new Map<string, number>();
  for (const m of limpo.matchAll(/\bconst\s+([A-Za-z_$][\w$]*)\s*=\s*(\d[\d_]*)\s*(?:[;,\n]|$)/g)) {
    constantes.set(m[1], Number(m[2].replaceAll("_", "")));
  }
  /** O valor de um argumento que é número à vista ou constante numérica do arquivo; senão, undefined. */
  const numero = (arg: string): number | undefined =>
    NUMERO.test(arg) ? Number(arg.replaceAll("_", "")) : NOME.test(arg) ? constantes.get(arg) : undefined;

  // O timer só pode aparecer como `.timer.every(` ou `.timer.after(`: guardado noutro nome, a varredura não o lê.
  for (const m of limpo.matchAll(/(?<![\w$])timer(?![\w$])/g)) {
    const antes = limpo.slice(0, m.index).trimEnd().endsWith(".");
    const depois = /^\s*\.\s*(every|after)\s*\(/.test(limpo.slice(m.index + "timer".length));
    if (!antes || !depois) acusar(m.index, "timer-por-outro-nome");
  }
  for (const m of limpo.matchAll(/\.timer\s*\.\s*every\s*\(\s*([^,)]*?)\s*(?=[,)])/g)) {
    const valor = numero(m[1]);
    if (valor === undefined) {
      if (!DONOS_DO_TIMER_SEM_NUMERO.some((d) => norm.endsWith(d))) acusar(m.index, "timer-sem-intervalo-fixo");
    } else if (valor < 1000) acusar(m.index, "timer-abaixo-de-1s");
  }
  // Espera de uma vez só (`after`, `sleep`): abaixo de 1 s vira timer periódico se estiver num laço.
  for (const m of limpo.matchAll(/\.(?:timer\s*\.\s*after|sleep)\s*\(\s*([^,)]*?)\s*(?=[,)])/g)) {
    if ((linhasOrig[linhaDe(m.index) - 1] ?? "").includes(ESPERA_UNICA)) continue;
    const valor = m[1] === "" ? 0 : numero(m[1]);
    if (valor === undefined) acusar(m.index, "espera-sem-intervalo-fixo");
    else if (valor < 1000) acusar(m.index, "espera-abaixo-de-1s");
  }
  return achados.sort((a, b) => a.linha - b.linha);
}

function arquivosJs(pasta: string): string[] {
  const lista: string[] = [];
  for (const e of readdirSync(pasta, { withFileTypes: true, recursive: true })) {
    if (e.isFile() && e.name.endsWith(".js")) lista.push(join(e.parentPath, e.name));
  }
  return lista.sort();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arquivos = arquivosJs("mod");
  let total = 0;
  for (const arq of arquivos) {
    for (const a of varrer(readFileSync(arq, "utf8"), arq)) {
      console.log(`${arq}:${a.linha} ${a.regra} ${a.trecho}\n  correção: ${CORRECOES[a.regra] ?? "(sem correção escrita)"}`);
      total++;
    }
  }
  if (total > 0) process.exit(1);
  console.log(`varredura limpa: ${arquivos.length} arquivo(s) em mod/`);
}
