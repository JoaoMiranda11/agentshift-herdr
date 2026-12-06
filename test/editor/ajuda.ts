// Ajuda dos testes do editor: o que o `exec` do calço responde (stat, git, ferramentas de prévia), a montagem com
// fechamento garantido (o alocador de vigias vive no módulo e passa de um teste a outro) e o caminho do estado.
import { afterEach, beforeEach } from "vitest";
import { fx, zerar } from "../calco/herdr.js";
import { montar, type Montada } from "../calco/montar.ts";
import EditorDoAgentShift from "../../mod/agentshift-editor/main.js";

export const CASA = "/casa/.config/herdr-app";
export const estadoDe = (id: string) => `${CASA}/data/agentshift-editor/${id}.json`;
export const PNG_1600x900 = "137 80 78 71 13 10 26 10 0 0 0 13 73 72 68 82 0 0 6 64 0 0 3 132";

/** Ferramentas de prévia "instaladas" (as outras faltam: o `exec` rejeita, como na plataforma). */
export const ferramentas = new Set<string>();
/** O que o git responde: o arquivo como o HEAD o tem, por caminho; ausente, o git não o tem. */
export const noHead: Record<string, string> = {};

function responder(cmd: string, args: string[], opcoes: any) {
  const ok = (stdout = "") => ({ code: 0, stdout, stderr: "" });
  const falha = (code = 1, stderr = "") => ({ code, stdout: "", stderr });
  if (["pdfinfo", "pdftoppm", "magick"].includes(cmd) && !ferramentas.has(cmd)) throw new Error(`spawn ${cmd} ENOENT`);
  switch (cmd) {
    case "stat": {
      const c = args.at(-1)!;
      return fx.arquivos[c] == null ? falha() : ok(`${Buffer.byteLength(fx.arquivos[c])}\n`);
    }
    case "test":
      return fx.arquivos[args.at(-1)!] == null ? falha() : ok();
    case "sh":
      if (String(args[1]).includes("command -v")) return ferramentas.has(args.at(-1)!) ? ok() : falha();
      return ok();
    case "git": {
      const caminho = `${opcoes.cwd}/${String(args.at(-1)).replace(/^HEAD:\.\//, "")}`;
      if (args[0] === "rev-parse") return noHead[caminho] == null ? falha(1) : ok(`oid:${caminho}\n`);
      if (args[0] === "cat-file") return ok(noHead[String(args.at(-1)).slice(4)] ?? "");
      return falha(128);
    }
    case "pdfinfo":
      return ok("Title: x\nPages:          3\n");
    case "od":
      return ok(PNG_1600x900);
    default:
      return ok(); // mkdir, cp, rm, pdftoppm, magick
  }
}

let montadas: Montada[] = [];

beforeEach(() => {
  zerar();
  ferramentas.clear();
  for (const k of Object.keys(noHead)) delete noHead[k];
  fx.responder = responder;
});
afterEach(async () => {
  for (const m of montadas) await m.fechar().catch(() => {});
  montadas = [];
});

/** Monta o editor à mostra, desenha uma vez e deixa a restauração e as leituras assentarem. */
export async function abrirEditor(props: Record<string, unknown> = {}, { aMostra = true } = {}) {
  const m = montar(EditorDoAgentShift as any, { props, aMostra });
  montadas.push(m);
  if (aMostra) {
    m.render();
    await assentarTudo(m);
  }
  return m;
}

/** Assenta e desenha até nada mais pedir desenho (o render começa leituras, que pedem outro render). */
export async function assentarTudo(m: Montada, voltas = 6) {
  for (let i = 0; i < voltas; i++) await m.assentar();
}

/** As linhas de 1 a n: "linha 1\nlinha 2\n…". */
export const linhas = (n: number) => Array.from({ length: n }, (_, i) => `linha ${i + 1}`).join("\n") + "\n";

/** Onde começa a linha `n` (de 1) num texto. */
export function inicioDaLinha(texto: string, n: number) {
  let at = 0;
  for (let i = 1; i < n; i++) at = texto.indexOf("\n", at) + 1;
  return at;
}
