// Kiro pelo `kiro-cli acp` (`initialize` + `_kiro/account/getUsage`, JSON-RPC, 0 tokens). O `exec` do herdr não
// escreve no stdin, então o `uso.mjs` daqui conversa com o `kiro-cli` e devolve uma linha JSON. Porte de
// `lerUsoDoKiro` de `daemon/src/provedores.ts` (`main`): créditos do plano, bônus e extras; moeda e US$ são ignorados.

export const SEGUNDOS_DO_KIRO = 15;

const tsValido = (s) => {
  if (typeof s !== "string" || !s.trim()) return undefined;
  const t = Date.parse(s);
  return Number.isFinite(t) && t > 86_400_000 ? t : undefined;
};
const arredondar = (n) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10));

/** Resposta de `_kiro/account/getUsage` → `{ janelas, quotasExtras?, plano?, lidoEm }`, ou undefined. */
export function lerUsoDoKiro(dados, agora) {
  if (!dados || typeof dados !== "object") return undefined;
  const data = dados.data && typeof dados.data === "object" ? dados.data : dados;
  const plano = typeof data.planName === "string" && data.planName.trim() ? data.planName.trim() : undefined;
  const renovaEm = typeof data.billingCycleReset === "string" ? (tsValido(`${data.billingCycleReset.trim()}T00:00:00Z`) ?? tsValido(data.billingCycleReset)) : undefined;
  const janelas = [];
  const quotasExtras = [];
  for (const b of Array.isArray(data.usageBreakdowns) ? data.usageBreakdowns : []) {
    if (!b || typeof b !== "object") continue;
    const limite = Number(b.limit);
    const usado = Number(b.used);
    const pct = Number(b.percentage);
    if (!b.hasLimit && !Number.isFinite(pct)) continue;
    const uso = Number.isFinite(limite) && limite > 0 && Number.isFinite(usado) ? Math.max(0, usado / limite) : Number.isFinite(pct) ? Math.max(0, pct / 100) : undefined;
    if (uso === undefined) continue;
    const nome = String(b.resourceType ?? b.displayName ?? "credits").toLowerCase();
    const rotulo = /credit/i.test(nome) ? "créd" : String(b.displayName ?? nome).slice(0, 6);
    const detalhe = Number.isFinite(limite) && limite > 0 && Number.isFinite(usado) ? `${arredondar(usado)}/${arredondar(limite)} ${rotulo}` : undefined;
    janelas.push({ nome, rotulo, uso, ...(detalhe ? { detalhe } : {}), ...(renovaEm ? { renovaEm } : {}) });
  }
  for (const [origem, lista] of [["Bônus", data.bonusCredits], ["Extra", data.addOnCredits]]) {
    if (!Array.isArray(lista)) continue;
    lista.forEach((c, i) => {
      if (!c || typeof c !== "object") return;
      const limite = Number(c.limit ?? c.total ?? c.amount);
      const usado = Number(c.used ?? c.currentUsage ?? 0);
      if (!Number.isFinite(limite) || limite <= 0 || !Number.isFinite(usado)) return;
      const exp = tsValido(c.expiresAt ?? c.expirationDate ?? c.resetDate);
      quotasExtras.push({
        id: `kiro-${origem === "Bônus" ? "bonus" : "extra"}-${i}`,
        nome: typeof c.displayName === "string" && c.displayName.trim() ? c.displayName.trim() : origem,
        usado: Math.max(0, usado),
        limite,
        unidade: "créd",
        ...(exp ? { renovaEm: exp } : {}),
        auto: true,
      });
    });
  }
  if (!janelas.length && !quotasExtras.length) return undefined;
  return { janelas, ...(quotasExtras.length ? { quotasExtras } : {}), ...(plano ? { plano } : {}), lidoEm: agora };
}

/**
 * A linha do `uso.mjs` daqui: `{"result": …}` (a resposta do getUsage), `{"ausente": "kiro-cli"}` ou `{"erro": "…"}`.
 * Devolve `{ leitura }` ou `{ aviso }`.
 */
export function lerSaidaDoKiro(stdout, agora) {
  let o;
  try {
    o = JSON.parse(String(stdout ?? "").trim().split("\n").at(-1) ?? "");
  } catch {
    return { aviso: { tipo: "erro", texto: "o leitor do Kiro respondeu algo que não é JSON" } };
  }
  if (typeof o?.ausente === "string") return { aviso: { tipo: "ausente", texto: `${o.ausente} não encontrado` } };
  if (typeof o?.erro === "string") return { aviso: { tipo: "erro", texto: o.erro.slice(0, 120) } };
  const leitura = lerUsoDoKiro(o?.result, agora);
  return leitura ? { leitura } : { aviso: { tipo: "sem-dado", texto: "o kiro-cli não trouxe créditos" } };
}
