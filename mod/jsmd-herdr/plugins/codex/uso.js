// Codex pelo último `rate_limits` (5 h e 7 d) que o codex grava nas sessões (`~/.codex/sessions/AAAA/MM/DD/*.jsonl`,
// ou `$CODEX_HOME/sessions`). Porte de `limiteDaLinha`/`lerLimiteDoCodex` de `daemon/src/provedores.ts` (`main`). Os
// arquivos passam de 1 MiB (o teto do `readTextFile`), então o `uso.mjs` daqui acha as 12 sessões mais novas, lê
// só o fim de cada uma (512 KiB) e devolve a última linha com `rate_limits` de cada; aqui escolhemos a mais recente.

const NOME_DA_JANELA = { 300: "five_hour", 10080: "seven_day" };

/** Uma linha do jsonl → leitura, ou undefined. Tolerante: o que não reconhece, ignora. */
export function limiteDaLinha(linha) {
  if (typeof linha !== "string" || !linha.includes('"rate_limits"')) return undefined;
  let o;
  try {
    o = JSON.parse(linha);
  } catch {
    return undefined;
  }
  const rl = o?.payload?.rate_limits;
  // Outros limites (ex.: "premium") não são o da conta.
  if (!rl || typeof rl !== "object" || (rl.limit_id !== undefined && rl.limit_id !== null && rl.limit_id !== "codex")) return undefined;
  const janelas = [];
  for (const w of [rl.primary, rl.secondary]) {
    if (!w || typeof w !== "object" || !Number.isFinite(w.used_percent)) continue;
    const nome = NOME_DA_JANELA[w.window_minutes] ?? `${w.window_minutes}m`;
    janelas.push({ nome, uso: Math.max(0, w.used_percent) / 100, ...(Number.isFinite(w.resets_at) ? { renovaEm: w.resets_at * 1000 } : {}) });
  }
  if (!janelas.length) return undefined;
  const lidoEm = Date.parse(o.timestamp);
  return { janelas, lidoEm: Number.isFinite(lidoEm) ? lidoEm : 0 };
}

/** A saída do `uso.mjs` daqui (uma linha por sessão) → `{ leitura }` ou `{ aviso }`. */
export function lerSaidaDoCodex(stdout) {
  let melhor;
  for (const linha of String(stdout ?? "").split("\n")) {
    const l = limiteDaLinha(linha.trim());
    if (l && (!melhor || l.lidoEm > melhor.lidoEm)) melhor = l;
  }
  return melhor ? { leitura: melhor } : { aviso: { tipo: "sem-dado", texto: "nenhuma sessão recente do Codex com limite" } };
}
