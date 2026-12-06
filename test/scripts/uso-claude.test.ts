// `uso.mjs claude`: o comando que o gestor roda para conferir o teto de uso (troca o {{COMANDO_USO}} das orientações).
// Um claude falso responde o /usage com as amostras gravadas; nada de claude de verdade.
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const SCRIPT = join(import.meta.dirname, "../../mod/agentshift/scripts/uso.mjs");
const AMOSTRAS = join(import.meta.dirname, "../fixtures/contas/claude");
const pasta = mkdtempSync(join(process.env.XDG_RUNTIME_DIR ?? "/tmp", "as-uso-"));
afterAll(() => rmSync(pasta, { recursive: true, force: true }));

/** Um claude falso que confere o argv, grava o ambiente e a pasta, e responde `corpo` (ou dorme). */
function falso(nome: string, corpo: string, { dormir = false, codigo = 0 } = {}) {
  const arq = join(pasta, `${nome}.sh`);
  const resp = join(pasta, `${nome}.resp`);
  writeFileSync(resp, corpo);
  writeFileSync(arq, `#!/bin/sh
env > "${pasta}/${nome}.env"; pwd > "${pasta}/${nome}.pwd"; echo "$@" > "${pasta}/${nome}.argv"
${dormir ? "sleep 30" : ""}
cat "${resp}"; exit ${codigo}
`);
  chmodSync(arq, 0o755);
  return arq;
}
const rodar = (bin: string, ms = "5000", extra: string[] = []) => {
  const r = spawnSync("node", [SCRIPT, "claude", ms, ...extra], {
    encoding: "utf8",
    env: { PATH: process.env.PATH ?? "", HOME: pasta, AGENTSHIFT_CLAUDE: bin, CLAUDECODE: "1", CLAUDE_CODE_ENTRYPOINT: "cli", HC_TERMINAL_ID: "t9", ANTHROPIC_BASE_URL: "http://proxy" },
    timeout: 20_000,
  });
  return { code: r.status, json: JSON.parse(r.stdout.trim().split("\n").at(-1)!) };
};

describe("uso.mjs claude", () => {
  it("amostra válida: percentuais de 5 h e semana, ambiente limpo, pasta própria, argv do /usage", () => {
    const bin = falso("valida", readFileSync(join(AMOSTRAS, "usage.json"), "utf8"));
    const alvo = join(pasta, "vazia");
    const r = rodar(bin, "5000", [alvo]);
    expect(r.code).toBe(0);
    expect(r.json).toMatchObject({ ok: true, provedor: "claude", cincoHoras: 14, semana: 69 });
    expect(r.json.renovaCincoHoras).toMatch(/^\d{4}-\d\d-\d\dT/);
    const env = readFileSync(join(pasta, "valida.env"), "utf8");
    expect(env).not.toMatch(/^(CLAUDECODE|CLAUDE_CODE_ENTRYPOINT|HC_TERMINAL_ID|ANTHROPIC_BASE_URL)=/m);
    expect(env).toMatch(/^AGENT_NOTIFY_OFF=1$/m);
    expect(readFileSync(join(pasta, "valida.pwd"), "utf8").trim()).toBe(alvo);
    expect(readFileSync(join(pasta, "valida.argv"), "utf8").trim()).toBe("-p --output-format json --no-session-persistence --strict-mcp-config /usage");
  });
  it("amostra com erro, sem dado e inválida: ok false, código 1, o motivo", () => {
    for (const [nome, arq] of [["erro", "usage-erro.json"], ["semdado", "usage-sem-dado.json"], ["invalida", "usage-invalida.txt"]]) {
      const r = rodar(falso(nome, readFileSync(join(AMOSTRAS, arq), "utf8")));
      expect(r.code, nome).toBe(1);
      expect(r.json.ok).toBe(false);
      expect(r.json.erro).toBeTruthy();
    }
  });
  it("claude ausente e claude que não responde a tempo", () => {
    const ausente = rodar(join(pasta, "nao-existe"));
    expect(ausente).toMatchObject({ code: 1, json: { ok: false, erro: "claude não encontrado" } });
    const t0 = Date.now();
    const lento = rodar(falso("lento", "{}", { dormir: true }), "1000");
    expect(lento.code).toBe(1);
    expect(lento.json.erro).toMatch(/não respondeu/);
    expect(Date.now() - t0).toBeLessThan(10_000);
  });
});
