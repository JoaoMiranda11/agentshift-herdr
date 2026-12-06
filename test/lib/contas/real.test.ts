// Marcado (REAL=1, entra só quando pedido): o leitor do Claude com o binário de verdade e o login do usuário, pelo
// mesmo comando do daemon (`claude -p --output-format json --no-session-persistence --strict-mcp-config "/usage"`,
// zero tokens), pelo `sh` limpo do mod, numa pasta descartável e com o ambiente limpo da bancada. Confere que o
// formato do /usage ainda é o da amostra gravada (test/fixtures/contas/claude/usage.json).
import { execFile } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ambienteLimpo } from "../../bancada/nucleo.ts";
import { ARGV_DO_CLAUDE, SEGUNDOS_DO_CLAUDE, lerSaidaDoClaude } from "../../../mod/jsmd-herdr/lib/contas/claude.js";
import { comandoLimpo, situacao } from "../../../mod/jsmd-herdr/lib/contas/comando.js";
import { SEGUNDOS_DA_DEEPSEEK, argvDoSaldo, lerSaidaDaDeepseek } from "../../../mod/jsmd-herdr/plugins/deepseek/saldo.js";

describe.skipIf(!process.env.REAL)("Claude de verdade: /usage pelo sh limpo", () => {
  it("lê 5 h e semana sem gastar tokens, numa pasta vazia", async () => {
    const raiz = mkdtempSync(join(process.env.XDG_RUNTIME_DIR || "/tmp", "as-contas-real-"));
    const pasta = join(raiz, "uso-claude");
    try {
      const c = comandoLimpo({ argv: ARGV_DO_CLAUDE, pasta, segundos: SEGUNDOS_DO_CLAUDE });
      const r = await new Promise<any>((ok) =>
        execFile(c.comando, c.args, { env: ambienteLimpo(process.env), timeout: c.opcoes.timeout, maxBuffer: 8 << 20 }, (e: any, stdout, stderr) =>
          ok({ code: typeof e?.code === "number" ? e.code : e ? 1 : 0, stdout: String(stdout), stderr: String(stderr) })),
      );
      const s: any = situacao(r, "claude", SEGUNDOS_DO_CLAUDE);
      expect(s.aviso, r.stderr).toBeUndefined();
      const j = JSON.parse(s.stdout);
      expect(j.total_cost_usd ?? 0).toBe(0);
      const lido: any = lerSaidaDoClaude(s.stdout, Date.now());
      expect(lido.aviso, j.result).toBeUndefined();
      expect(lido.leitura.janelas.map((x: any) => x.nome)).toEqual(["five_hour", "seven_day"]);
      for (const x of lido.leitura.janelas) expect(x.uso).toBeGreaterThanOrEqual(0);
      expect(readdirSync(pasta)).toEqual([]); // o claude não deixou nada na pasta
    } finally {
      rmSync(raiz, { recursive: true, force: true });
    }
  }, 90_000);
});

// Marcado (REAL=1) e só com DEEPSEEK_KEY_FILE apontando um arquivo de chave que a pessoa escolheu (a prova não procura
// nada na casa de verdade): o saldo da DeepSeek pelo script do mod e o `curl` do sistema. Confere que o /user/balance
// ainda tem o formato da amostra gravada (test/fixtures/contas/deepseek/saldo.json). O teste não lê a chave: quem lê é
// o `sh` do mod. Não grava nada. Ex.: REAL=1 DEEPSEEK_KEY_FILE=/caminho/ds.key npx vitest run test/lib/contas/real.test.ts
const CHAVE_REAL = process.env.DEEPSEEK_KEY_FILE ?? "";
describe.skipIf(!process.env.REAL || !CHAVE_REAL || !existsSync(CHAVE_REAL))("DeepSeek de verdade: saldo pelo curl", () => {
  it("lê o saldo na moeda da conta, sem a chave em argv nem no resultado", async () => {
    const c = comandoLimpo({ argv: argvDoSaldo(CHAVE_REAL), segundos: SEGUNDOS_DA_DEEPSEEK + 5 });
    const r = await new Promise<any>((ok) =>
      execFile(c.comando, c.args, { env: ambienteLimpo(process.env), timeout: c.opcoes.timeout, maxBuffer: 1 << 20 }, (e: any, stdout, stderr) =>
        ok({ code: typeof e?.code === "number" ? e.code : e ? 1 : 0, stdout: String(stdout), stderr: String(stderr) })),
    );
    const s: any = situacao(r, "sh", SEGUNDOS_DA_DEEPSEEK + 5);
    expect(s.aviso).toBeUndefined();
    const lido = lerSaidaDaDeepseek(s.stdout, Date.now());
    expect(lido.aviso).toBeUndefined();
    expect(lido.permissao).toBeUndefined(); // o arquivo de verdade deve estar em 0600
    expect(lido.leitura!.saldos.length).toBeGreaterThan(0);
    for (const x of lido.leitura!.saldos) expect(["CNY", "USD"]).toContain(x.moeda);
    expect(typeof lido.leitura!.disponivel).toBe("boolean");
  }, 30_000);
});
