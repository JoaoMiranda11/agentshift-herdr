#!/usr/bin/env node
// O `/usage` do Claude fora do mod (o Claude é do núcleo, D79). Roda pelo `node`, sempre pelo `sh` limpo de
// `lib/contas/comando.js` (ambiente sem as variáveis do Claude Code, tempo limite no grupo). Os leitores dos outros
// provedores moram nos plugins deles (`plugins/codex/uso.mjs`, `plugins/kiro/uso.mjs`).
//
//   node uso.mjs claude <ms> [pasta]
//                             o `/usage` do Claude (0 tokens, D52), para o GESTOR conferir o teto de uso antes de lançar
//                             (o comando vai nas orientações no lugar de {{COMANDO_USO}}). Ambiente limpo (sem as variáveis
//                             do Claude Code), pasta vazia própria, grupo de processos parado no tempo limite. Uma linha:
//                             {"ok":true,"cincoHoras":14,"semana":69,"renovaCincoHoras":"…"} (percentuais inteiros) ou
//                             {"ok":false,"erro":"…"} com código 1. `AGENTSHIFT_CLAUDE` troca o binário (testes).
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { ARGV_DO_CLAUDE, lerSaidaDoClaude } from "../lib/contas/claude.js";

// As mesmas variáveis que `lib/contas/comando.js` tira: um claude rodado de dentro do Claude Code as herda.
const HERDADAS = /^(CLAUDECODE|CLAUDE_CODE_[A-Za-z0-9_]*|CLAUDE_PID|CLAUDE_EFFORT|HC_[A-Za-z0-9_]*|ANTHROPIC_BASE_URL)$/;

function claude(esperaMs, pastaPedida) {
  const bin = process.env.AGENTSHIFT_CLAUDE || "claude";
  const env = {};
  for (const [k, v] of Object.entries(process.env)) if (!HERDADAS.test(k)) env[k] = v;
  env.AGENT_NOTIFY_OFF = "1";
  env.PATH = `${env.PATH || "/usr/bin:/bin"}:${join(homedir(), ".local/bin")}`;
  const pasta = pastaPedida || join(tmpdir(), "agentshift-uso-claude");
  let acabou = false;
  let p;
  const fim = (o) => {
    if (acabou) return;
    acabou = true;
    if (p?.pid && p.exitCode === null) {
      try {
        process.kill(-p.pid, "SIGKILL");
      } catch {
        // já saiu
      }
    }
    process.stdout.write(JSON.stringify(o) + "\n", () => process.exit(o.ok ? 0 : 1));
  };
  try {
    mkdirSync(pasta, { recursive: true });
    p = spawn(bin, ARGV_DO_CLAUDE.slice(1), { cwd: pasta, env, stdio: ["ignore", "pipe", "pipe"], detached: true });
  } catch (e) {
    return fim({ ok: false, erro: `não deu para rodar o claude: ${e?.message ?? e}` });
  }
  const relogio = setTimeout(() => fim({ ok: false, erro: `o claude não respondeu o /usage em ${Math.round(esperaMs / 1000)} s` }), esperaMs);
  relogio.unref();
  let saida = "";
  let erro = "";
  p.stdout.on("data", (b) => (saida += b));
  p.stderr.on("data", (b) => (erro += b));
  p.once("error", (e) => fim({ ok: false, erro: e?.code === "ENOENT" ? "claude não encontrado" : `claude: ${e?.message ?? e}` }));
  p.once("close", (codigo) => {
    if (!saida.trim()) return fim({ ok: false, erro: `o claude saiu com ${codigo}: ${erro.trim().split("\n")[0]?.slice(0, 120) ?? ""}`.trim() });
    const r = lerSaidaDoClaude(saida, Date.now());
    if (!r.leitura) return fim({ ok: false, erro: r.aviso?.texto ?? "o /usage não trouxe o uso" });
    const janela = (nome) => r.leitura.janelas.find((j) => j.nome === nome);
    const pct = (j) => (j ? Math.round(j.uso * 100) : null);
    const cinco = janela("five_hour");
    fim({
      ok: true,
      provedor: "claude",
      cincoHoras: pct(cinco),
      semana: pct(janela("seven_day")),
      ...(cinco?.renovaEm ? { renovaCincoHoras: new Date(cinco.renovaEm).toISOString() } : {}),
    });
  });
}

const [sub, ms, pasta] = process.argv.slice(2);
if (sub === "claude") claude(Math.max(1000, Number(ms) || 60_000), pasta);
else {
  process.stderr.write("uso: uso.mjs claude [ms] [pasta]\n");
  process.exit(2);
}
