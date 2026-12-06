import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const SCRIPT = join(import.meta.dirname, "../../mod/agentshift/scripts/sessoes.mjs");
const PASTA = "/w/loja";
const OUTRA = "/w/outra";
let casa = "";

const jl = (...os: unknown[]) => os.map((o) => JSON.stringify(o)).join("\n") + "\n";
const rodar = (pasta: string, ...extra: string[]) => JSON.parse(execFileSync("node", [SCRIPT, pasta, ...extra], { env: { HOME: casa, PATH: process.env.PATH }, encoding: "utf8" }));
const escrever = (caminho: string, texto: string, segundos: number) => {
  mkdirSync(join(caminho, ".."), { recursive: true });
  writeFileSync(caminho, texto);
  utimesSync(caminho, segundos, segundos);
};
const claude = (nome: string, texto: string, seg: number, pasta = "-w-loja") => escrever(join(casa, ".claude/projects", pasta, `${nome}.jsonl`), texto, seg);
const codex = (dia: string, nome: string, cwd: string, mensagem: string, seg: number, extra: object = {}) =>
  escrever(join(casa, ".codex/sessions", dia, `rollout-${nome}.jsonl`), jl(
    { type: "session_meta", payload: { id: nome, cwd, thread_source: "user", ...extra } },
    { type: "response_item", payload: { type: "message", role: "developer", content: [{ type: "input_text", text: "regras" }] } },
    { type: "response_item", payload: { type: "message", role: "user", content: [{ type: "input_text", text: "# AGENTS.md instructions for /x" }, { type: "input_text", text: "<environment_context>" }] } },
    { type: "response_item", payload: { type: "message", role: "user", content: [{ type: "input_text", text: mensagem }] } },
  ), seg);

beforeAll(() => {
  const base = process.env.XDG_RUNTIME_DIR ?? "/tmp";
  casa = mkdtempSync(join(base, "as-sessoes-"));
  // Claude: título do usuário (no fim), título da IA (no meio), só a primeira mensagem, sessão de outra pasta, lixo.
  claude("a-velha", jl({ type: "user", message: { role: "user", content: "primeira da velha" } }), 1000);
  claude("b-ia", jl(
    { type: "user", isMeta: true, message: { role: "user", content: "meta" } },
    { type: "user", message: { role: "user", content: "<command-name>/clear</command-name>" } },
    { type: "user", message: { role: "user", content: [{ type: "text", text: "pergunta  com\nquebra" }] } },
    { type: "ai-title", aiTitle: "Titulo da IA" },
  ), 2000);
  claude("c-nome", jl({ type: "user", message: { role: "user", content: "oi" } }, { type: "ai-title", aiTitle: "da IA" }, { type: "custom-title", customTitle: "Nome do usuario" }), 3000);
  claude("d-lixo", "isto não é json\n{cortada", 4000);
  claude("e-outra", jl({ type: "user", message: { role: "user", content: "outra" } }), 5000, "-w-outra");
  // Codex: duas da pasta, uma de outra, uma de subagente, uma sem mensagem de usuário útil.
  codex("2026/12/01", "x-velha", PASTA, "tarefa antiga", 6000);
  codex("2026/12/02", "x-nova", PASTA, "tarefa nova", 7000);
  codex("2026/12/02", "x-outra", OUTRA, "de outra pasta", 8000);
  codex("2026/12/02", "x-sub", PASTA, "subagente", 9000, { thread_source: "subagent" });
  escrever(join(casa, ".codex/sessions/2026/12/02/rollout-x-quebrada.jsonl"), "{lixo\n", 9500);
  escrever(join(casa, ".codex/sessions/2026/12/02/notas.txt"), "não é rollout", 9600);
});
afterAll(() => rmSync(casa, { recursive: true, force: true }));

describe("scripts/sessoes.mjs", () => {
  it("lista as sessões do Claude desta pasta, mais novas primeiro, com título", () => {
    const r = rodar(PASTA);
    expect(r.claude.map((s: any) => s.id)).toEqual(["c-nome", "b-ia", "a-velha"]);
    expect(r.claude.map((s: any) => s.titulo)).toEqual(["Nome do usuario", "Titulo da IA", "primeira da velha"]);
    expect(r.claude[0].quando).toBe(3000 * 1000);
  });
  it("lista as do Codex só desta pasta e de usuário, pelo cwd da sessão", () => {
    const r = rodar(PASTA);
    expect(r.codex.map((s: any) => s.id)).toEqual(["x-nova", "x-velha"]);
    expect(r.codex.map((s: any) => s.titulo)).toEqual(["tarefa nova", "tarefa antiga"]);
    expect(r.cortado).toBe(false);
  });
  it("pasta com barra no fim e pasta de outro projeto", () => {
    expect(rodar(`${PASTA}/`).codex).toHaveLength(2);
    const o = rodar(OUTRA);
    expect(o.claude.map((s: any) => s.id)).toEqual(["e-outra"]);
    expect(o.codex.map((s: any) => s.id)).toEqual(["x-outra"]);
  });
  it("diz quando cortou pelo máximo", () => {
    const r = rodar(PASTA, "--max", "2");
    expect(r.claude).toHaveLength(2);
    expect(r.codex).toHaveLength(2);
    expect(r.cortado).toBe(true);
  });
  it("sem pastas de sessão devolve listas vazias, sem erro", () => {
    const vazia = mkdtempSync(join(process.env.XDG_RUNTIME_DIR ?? "/tmp", "as-sessoes-"));
    try {
      const r = JSON.parse(execFileSync("node", [SCRIPT, PASTA], { env: { HOME: vazia, PATH: process.env.PATH }, encoding: "utf8" }));
      expect(r).toEqual({ claude: [], codex: [], cortado: false });
    } finally {
      rmSync(vazia, { recursive: true, force: true });
    }
  });
  it("lê o título do fim de um arquivo grande e não devolve o conteúdo da conversa", () => {
    const enchimento = jl({ type: "assistant", message: { content: "x".repeat(400_000) } });
    claude("f-grande", jl({ type: "user", message: { role: "user", content: "inicio" } }) + enchimento + jl({ type: "custom-title", customTitle: "Titulo no fim" }), 10_000);
    const r = rodar(PASTA);
    expect(r.claude[0]).toMatchObject({ id: "f-grande", titulo: "Titulo no fim" });
    expect(JSON.stringify(r).length).toBeLessThan(2000);
  });
  it("sem a pasta no argumento sai com erro de uso", () => {
    expect(() => execFileSync("node", [SCRIPT], { env: { HOME: casa }, stdio: "pipe" })).toThrow();
  });
});
