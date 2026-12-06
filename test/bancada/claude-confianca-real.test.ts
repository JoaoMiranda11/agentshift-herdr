// O diálogo de confiança da pasta com o claude DE VERDADE (teste marcado: só roda com `REAL=1`; fatia P, pesquisa
// 6.25). Grava a tela do diálogo (`hc read`) e o que o `hc get` diz dele, confere que `lerDialogo` (núcleo,
// `lib/dialogo-de-confianca.js`) o reconhece e tira as teclas, e sai com Esc SEM confiar ("Esc to cancel"; o Ctrl+C
// não sai desse diálogo, medido): nenhum prompt, nenhum turno, nenhuma chamada ao modelo (o diálogo vem antes de tudo).
//
// Isolamento: core isolado (`nucleoIsolado`, ambiente limpo, sem `CLAUDECODE`/`CLAUDE_CODE_*`, `AGENT_NOTIFY_OFF=1`),
// pasta descartável em `$XDG_RUNTIME_DIR/as-clreal-*` nunca confiada, `claude --model haiku --effort low` pelo caminho absoluto do
// binário (o `hc run` não passa por `bash -ic`). O login é o do usuário.
// EFEITO COLATERAL CONHECIDO: o claude grava no `~/.claude.json` ao subir (o teste só olha a data de modificação,
// nunca o conteúdo). Sem confiar, a pasta não fica confiada.
// `AS_SAIDA=<pasta>` guarda a medida (`medida.json`). A tela vai para `test/fixtures/claude/confianca-<versão>.txt`
// (com `AS_GRAVAR=1`), sem caminhos: a pasta vira `<pasta>` e a casa vira `<casa>`.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { lerDialogoDoClaude as lerDialogo } from "../../mod/jsmd-herdr/lib/dialogo-de-confianca.js";
import { nucleoIsolado, type NucleoIsolado } from "./nucleo.ts";

const dorme = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const json = (s: string): any => {
  try {
    return JSON.parse(s.trim().split("\n").filter(Boolean).at(-1) ?? "");
  } catch {
    return null;
  }
};
const palavra = (st: any) => (typeof st === "string" ? st : st?.state ?? null);
const mtime = (p: string) => {
  try {
    return statSync(p).mtimeMs;
  } catch {
    return null;
  }
};

describe.skipIf(!process.env.REAL)("claude de verdade: o diálogo de confiança da pasta", () => {
  let nucleo: NucleoIsolado;
  let raiz = "";
  let pasta = "";
  let claude = "";

  beforeAll(async () => {
    // aqui e não no corpo do describe: pulado (sem REAL), o arquivo não procura o claude (test/real-pulado.test.ts)
    claude = execFileSync("sh", ["-c", "command -v claude"], { encoding: "utf8" }).trim();
    raiz = mkdtempSync(join(process.env.XDG_RUNTIME_DIR || tmpdir(), "as-clreal-"));
    pasta = join(raiz, "loja");
    mkdirSync(pasta);
    nucleo = await nucleoIsolado();
  }, 60_000);

  afterAll(async () => {
    try {
      await nucleo?.hc(["kill", "cl", "--json"]);
    } finally {
      await nucleo?.parar();
      rmSync(raiz, { recursive: true, force: true });
    }
  });

  it("para no diálogo, a tela se lê e o Esc sai sem confiar", async () => {
    const claudeJsonAntes = mtime(join(homedir(), ".claude.json"));
    const t0 = Date.now();
    const r = await nucleo.hc(["run", "--bg", "--json", "--name", "cl", "--cwd", pasta, "--", claude, "--model", "haiku", "--effort", "low"]);
    expect(r.code, r.stderr).toBe(0);
    const terminal = json(r.stdout)?.address;
    let get: any = null;
    let texto = "";
    let msAteBloquear: number | null = null;
    while (Date.now() - t0 < 30_000) {
      get = json((await nucleo.hc(["get", terminal, "--json"])).stdout);
      if (palavra(get?.status) === "blocked" && msAteBloquear === null) msAteBloquear = Date.now() - t0;
      const lido = json((await nucleo.hc(["read", terminal, "--json"])).stdout);
      texto = typeof lido?.text === "string" ? lido.text : "";
      if (lerDialogo(texto)) break;
      await dorme(500);
    }
    const msAteATela = Date.now() - t0;
    const dialogo = lerDialogo(texto);
    const semCaminho = texto.split(pasta).join("<pasta>").split(homedir()).join("<casa>");
    // a versão: o binário instalado é um link para `.../versions/<versão>`
    const versao = /(\d+\.\d+\.\d+)$/.exec(realpathSync(claude))?.[1] ?? "x";
    // sai sem confiar: Esc (o diálogo não grava nada sem a escolha)
    await nucleo.hc(["keys", terminal, "esc", "--json"]);
    let depois: any = null;
    for (let i = 0; i < 10; i++) {
      await dorme(500);
      depois = json((await nucleo.hc(["get", terminal, "--json"])).stdout);
      if (depois?.state !== "live" || palavra(depois?.status) !== "blocked") break;
    }
    const medida = {
      msAteBloquear, msAteATela, dialogo,
      get: get && { status: get.status, reported: get.reported, turn: get.turn, program: get.program, foreground: get.foreground },
      depoisDoEsc: depois && { state: depois.state, status: depois.status, exit_code: depois.exit_code, turn: depois.turn },
      claudeJsonMudou: mtime(join(homedir(), ".claude.json")) !== claudeJsonAntes,
    };
    if (process.env.AS_SAIDA) writeFileSync(join(process.env.AS_SAIDA, "medida-claude.json"), JSON.stringify({ ...medida, tela: semCaminho }, null, 1));
    if (process.env.AS_GRAVAR) writeFileSync(join(import.meta.dirname, `../fixtures/claude/confianca-${versao}.txt`), semCaminho);
    expect(dialogo, semCaminho).toEqual({ teclas: ["down", "enter"], opcao: "Yes, I trust this folder" });
    expect(palavra(get?.status)).toBe("blocked");
    expect(get?.turn ?? 0).toBe(0);
  }, 90_000);
});
