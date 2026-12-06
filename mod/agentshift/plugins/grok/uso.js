// Grok pelo último `billing: fetched credits config` no fim de `~/.grok/logs/unified.jsonl` (ou
// `$GROK_HOME/logs/unified.jsonl`). O log passa de 1 MiB (o teto do `readTextFile`): lemos o último 1 MiB pelo
// `tail -c`. Porte de `limiteDaLinhaDoGrok`/`lerLimiteDoGrok` de `daemon/src/provedores.ts` (`main`). O saldo pré-pago
// é dinheiro e fica de fora (D63).

export const SEGUNDOS_DO_GROK = 10;
export const CAUDA_DO_GROK = 1024 * 1024;
export const ARGV_DO_GROK = ["sh", "-c", `exec tail -c ${CAUDA_DO_GROK} "\${GROK_HOME:-$HOME/.grok}/logs/unified.jsonl"`];

const tsValido = (s) => {
  if (typeof s !== "string" || !s.trim()) return undefined;
  const t = Date.parse(s);
  return Number.isFinite(t) && t > 86_400_000 ? t : undefined;
};

/** Uma linha do log → leitura, ou undefined. */
export function limiteDaLinhaDoGrok(linha) {
  if (typeof linha !== "string" || !linha.includes("billing: fetched credits config")) return undefined;
  let o;
  try {
    o = JSON.parse(linha);
  } catch {
    return undefined;
  }
  const ctx = o?.ctx;
  const cfg = ctx?.config;
  if (!cfg || typeof cfg !== "object" || !Number.isFinite(cfg.creditUsagePercent)) return undefined;
  const tipo = String(cfg.currentPeriod?.type ?? "").toUpperCase();
  const [nome, rotulo] = tipo.includes("WEEK") ? ["seven_day", "7d"] : tipo.includes("MONTH") ? ["monthly", "mês"] : tipo.includes("DAY") ? ["daily", "1d"] : ["plan", "plano"];
  const renovaEm = tsValido(cfg.currentPeriod?.end ?? cfg.billingPeriodEnd);
  const lidoEm = Date.parse(o.ts);
  const plano = typeof ctx?.subscriptionTier === "string" && ctx.subscriptionTier.trim() ? ctx.subscriptionTier.trim() : undefined;
  return {
    janelas: [{ nome, rotulo, uso: Math.max(0, Number(cfg.creditUsagePercent) / 100), ...(renovaEm ? { renovaEm } : {}) }],
    ...(plano ? { plano } : {}),
    lidoEm: Number.isFinite(lidoEm) ? lidoEm : 0,
  };
}

/** O fim do log → `{ leitura }` ou `{ aviso }` (a última linha reconhecida vale). */
export function lerCaudaDoGrok(texto) {
  const linhas = String(texto ?? "").split("\n");
  for (let i = linhas.length - 1; i >= 0; i--) {
    const l = limiteDaLinhaDoGrok(linhas[i]);
    if (l) return { leitura: l };
  }
  return { aviso: { tipo: "sem-dado", texto: "o log do Grok não tem leitura de créditos" } };
}
