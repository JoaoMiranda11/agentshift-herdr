// Como os leitores rodam um programa pelo `exec` do herdr, que não deixa trocar o ambiente nem matar o grupo de
// processos: um `sh` curto faz o que o daemon fazia em Node (`daemon/src/ambiente.ts` e `usoDaConta.ts`, `main`):
// - ambiente limpo: tira `CLAUDECODE`, `CLAUDE_CODE_*`, `CLAUDE_PID`, `CLAUDE_EFFORT`, `HC_*` e `ANTHROPIC_BASE_URL` e
//   põe `AGENT_NOTIFY_OFF=1` (um claude rodado de dentro do Claude Code herda essas variáveis);
// - `~/.local/bin` no fim do `PATH` (o daemon também procurava lá: o app aberto pelo menu nem sempre tem essa pasta);
// - pasta própria e vazia (criada se falta);
// - tempo limite pelo `timeout` do coreutils, que para o grupo de processos inteiro (o claude e o que ele abriu); sem
//   `timeout` no sistema, vale só o `timeout` do `exec`.
// Programa ausente sai com 127 (do `sh` ou do `timeout`): a vista diz "não encontrado", nunca erro.

/** Quando o Node dos scripts do mod não existe. */
export const AVISO_SEM_NODE = "node não encontrado: instale o Node 18+ ou reinstale o AgentShift";

const LIMPAR = "CLAUDECODE|CLAUDE_CODE_[A-Za-z0-9_]*|CLAUDE_PID|CLAUDE_EFFORT|HC_[A-Za-z0-9_]*|ANTHROPIC_BASE_URL";

export const SCRIPT_LIMPO = [
  'p="$1"; s="$2"; shift 2',
  `for v in $(env | awk -F= '/^(${LIMPAR})=/{print $1}'); do unset "$v"; done`,
  "export AGENT_NOTIFY_OFF=1",
  'PATH="${PATH:-/usr/bin:/bin}:$HOME/.local/bin"; export PATH',
  'if [ "$p" != "-" ]; then mkdir -p "$p" && cd "$p" || exit 126; fi',
  'if command -v timeout >/dev/null 2>&1; then exec timeout -k 5 "$s" "$@"; fi',
  'exec "$@"',
].join("\n");

/**
 * O comando do `exec` para rodar `argv` limpo. `pasta`: onde rodar ("-" ou vazio: onde estiver). `segundos`: o tempo
 * limite (o do `exec` tem 10 s de folga, para o `timeout` falar primeiro).
 */
export function comandoLimpo({ argv, pasta = "-", segundos }) {
  const s = Math.max(1, Math.round(segundos));
  return { comando: "sh", args: ["-c", SCRIPT_LIMPO, "sh", pasta || "-", String(s), ...argv], opcoes: { timeout: (s + 10) * 1000 } };
}

/**
 * Lê o resultado de um `exec` (ou a rejeição dele) e diz o que houve: `{ ok, stdout }` ou
 * `{ aviso: { tipo: "ausente"|"tempo"|"erro", texto } }`. `programa`: o nome para a mensagem.
 */
export function situacao(r, programa, segundos) {
  if (r?.rejeitou) {
    const msg = String(r.erro?.message ?? r.erro ?? "");
    if (/ENOENT|not found|No such file/i.test(msg)) return { aviso: { tipo: "ausente", texto: "sh não encontrado" } };
    return { aviso: { tipo: "erro", texto: `falhou: ${msg.slice(0, 120) || "sem resposta"}` } };
  }
  if (r.code === 127 || r.code === 126) return { aviso: { tipo: "ausente", texto: `${programa} não encontrado` } };
  if (r.code === 124 || r.code === 137) return { aviso: { tipo: "tempo", texto: `sem resposta em ${segundos} s` } };
  return { ok: r.code === 0, stdout: String(r.stdout ?? ""), stderr: String(r.stderr ?? ""), code: r.code };
}
