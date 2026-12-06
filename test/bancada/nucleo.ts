// Core isolado para os testes: HC_SESSION `as-*` própria, socket curto numa pasta nova de $XDG_RUNTIME_DIR e XDG
// próprios (com XDG_RUNTIME_DIR próprio o core não usa o systemd). Nunca o herdr do usuário.
import { execFile, execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("../../scripts/core.sh", import.meta.url));
let bin: string | undefined;

/** O binário da release fixa (baixa para o cache na primeira vez). */
export function binDoNucleo(): string {
  bin ??= execFileSync(SCRIPT, { encoding: "utf8" }).trim();
  return bin;
}

// O que um processo herdado de uma sessão do Claude Code ou de um terminal do herdr não pode passar adiante:
// CLAUDECODE/CLAUDE_CODE_* fazem o claude parar de gravar o transcript; HC_* daria a identidade do terminal de quem
// roda os testes; ANTHROPIC_BASE_URL é proxy (proibido).
const HERDADAS = /^(CLAUDECODE|CLAUDE_CODE_.*|CLAUDE_PID|CLAUDE_EFFORT|HC_.*)$/;
const PROIBIDAS = new Set(["ANTHROPIC_BASE_URL"]);

export function ambienteLimpo(origem: NodeJS.ProcessEnv): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(origem)) {
    if (v === undefined || HERDADAS.test(k) || PROIBIDAS.has(k)) continue;
    env[k] = v;
  }
  env.AGENT_NOTIFY_OFF = "1";
  return env;
}

export type Resultado = { stdout: string; stderr: string; code: number };

export type NucleoIsolado = {
  bin: string;
  socket: string;
  /** Ambiente do core isolado (HC_SESSION, HC_SOCKET, XDG_* da pasta, PATH com a pasta do core na frente). */
  env: Record<string, string>;
  pasta: string;
  /** Roda o `hc` deste core. */
  hc: (args: string[], opcoes?: { timeout?: number }) => Promise<Resultado>;
  parar: () => Promise<void>;
};

const rodar = (b: string, args: string[], env: Record<string, string>, timeout = 30_000): Promise<Resultado> =>
  new Promise((ok) =>
    execFile(b, args, { env, timeout, encoding: "utf8" }, (e, stdout, stderr) =>
      ok({ stdout, stderr, code: e ? (typeof e.code === "number" ? e.code : 1) : 0 }),
    ),
  );

/** O processo `pid` nasceu com este `HC_SESSION`? (Falso também se já saiu ou não é nosso.) */
function ehDaSessao(pid: number, sessao: string): boolean {
  try {
    return readFileSync(`/proc/${pid}/environ`, "utf8").split("\0").includes(`HC_SESSION=${sessao}`);
  } catch {
    return false;
  }
}

/**
 * `extra`: variáveis a mais no ambiente do core (os programas que ele lança as herdam); `antesNoPath`: pastas na frente
 * do PATH do core (o `hc run` acha o programa no PATH do CORE, não no de quem chama: medido na M3).
 */
export async function nucleoIsolado({ extra = {}, antesNoPath = [] }: { extra?: Record<string, string>; antesNoPath?: string[] } = {}): Promise<NucleoIsolado> {
  const b = binDoNucleo();
  const pasta = mkdtempSync(join(process.env.XDG_RUNTIME_DIR || tmpdir(), "as-hc-"));
  for (const p of ["estado", "config"]) mkdirSync(join(pasta, p));
  const socket = join(pasta, "s.sock");
  const env: Record<string, string> = {
    ...ambienteLimpo(process.env),
    HC_SESSION: `as-${process.pid}-${pasta.slice(-6)}`,
    HC_SOCKET: socket,
    XDG_RUNTIME_DIR: pasta,
    XDG_STATE_HOME: join(pasta, "estado"),
    XDG_CONFIG_HOME: join(pasta, "config"),
    // O core espera a tela de um programa novo ficar quieta 800 ms antes de colar; nos testes 50 ms bastam.
    HC_SETTLE_MS: "50",
  };
  Object.assign(env, extra);
  env.PATH = [...antesNoPath, join(b, ".."), env.PATH ?? ""].join(":");
  const subiu = await rodar(b, ["server", "start"], env);
  if (subiu.code !== 0) {
    rmSync(pasta, { recursive: true, force: true });
    throw new Error(`herdr-core server start: ${subiu.stderr || subiu.stdout}`);
  }
  let pid: number | undefined;
  try {
    pid = JSON.parse((await rodar(b, ["server", "status"], env)).stdout).pid;
  } catch {
    // sem pid: o `server stop` basta
  }
  return {
    bin: b,
    socket,
    env,
    pasta,
    hc: (args, o) => rodar(b, args, env, o?.timeout),
    parar: async () => {
      await rodar(b, ["server", "stop"], env);
      // Um teste que estourou o tempo pode deixar o core de pé: sem a pasta, ninguém mais o acharia. Só mata se o
      // pid ainda é o deste core (o número pode ter sido reaproveitado por outro processo).
      if (pid && ehDaSessao(pid, env.HC_SESSION)) {
        try {
          process.kill(pid, "SIGKILL");
        } catch {
          // já saiu
        }
      }
      rmSync(pasta, { recursive: true, force: true });
    },
  };
}
