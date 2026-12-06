// Antigravity (`agy`) pelo `agy --print /usage --output-format json --print-timeout 15s` (0 tokens), numa pasta
// própria. Porte de `lerUsoDoAgy` de `daemon/src/provedores.ts` (`main`): 5 h e 7 d de "Gemini Models" nas barras
// principais; os outros grupos (Claude e GPT) como extras em %.

export const SEGUNDOS_DO_AGY = 15;
export const ARGV_DO_AGY = ["agy", "--print", "/usage", "--output-format", "json", "--print-timeout", `${SEGUNDOS_DO_AGY}s`];

const tsValido = (s) => {
  if (typeof s !== "string" || !s.trim()) return undefined;
  const t = Date.parse(s);
  return Number.isFinite(t) && t > 86_400_000 ? t : undefined; // 1970-01-01: bucket ainda não tocado
};

function nomeDaJanela(w) {
  const s = String(w ?? "").toLowerCase();
  if (s === "5h" || s === "five_hour") return { nome: "five_hour", rotulo: "5h" };
  if (s === "weekly" || s === "7d" || s === "seven_day") return { nome: "seven_day", rotulo: "7d" };
  return s ? { nome: s, rotulo: s.slice(0, 6) } : null;
}
/** "Claude and GPT models" (o grupo dos modelos de terceiros, ids `3p-*`) → "Claude/GPT"; sem nome, "Extra". */
export const nomeDoGrupo = (nome) => String(nome ?? "").replace(/\s+models?$/i, "").replace(/\s+(?:and|&)\s+/gi, "/").trim().slice(0, 16) || "Extra";
const ordem = (n) => (n === "five_hour" ? 0 : n === "seven_day" ? 1 : 2);
const fracao = (b) => Math.max(0, Math.min(1, 1 - Number(b.remaining_fraction)));

/** JSON do `agy` → `{ janelas, quotasExtras?, lidoEm }`, ou undefined. */
export function lerUsoDoAgy(saida, agora) {
  let o;
  try {
    o = JSON.parse(String(saida ?? ""));
  } catch {
    return undefined;
  }
  const grupos = o?.command?.data?.groups;
  if (!Array.isArray(grupos) || !grupos.length) return undefined;
  const principal = grupos.find((g) => typeof g?.name === "string" && /gemini/i.test(g.name)) ?? grupos[0];
  const janelas = [];
  const quotasExtras = [];
  for (const b of Array.isArray(principal?.buckets) ? principal.buckets : []) {
    if (!b || typeof b !== "object" || !Number.isFinite(b.remaining_fraction)) continue;
    const w = nomeDaJanela(b.window);
    if (!w) continue;
    const renovaEm = tsValido(b.reset_time);
    janelas.push({ nome: w.nome, rotulo: w.rotulo, uso: fracao(b), ...(renovaEm ? { renovaEm } : {}) });
  }
  janelas.sort((a, b) => ordem(a.nome) - ordem(b.nome));
  for (const g of grupos) {
    if (g === principal || !Array.isArray(g?.buckets)) continue;
    const pref = nomeDoGrupo(g?.name);
    const buckets = [...g.buckets].sort((a, b) => ordem(nomeDaJanela(a?.window)?.nome ?? "") - ordem(nomeDaJanela(b?.window)?.nome ?? ""));
    for (const b of buckets) {
      if (!b || typeof b !== "object" || !Number.isFinite(b.remaining_fraction)) continue;
      const w = nomeDaJanela(b.window);
      if (!w) continue;
      const renovaEm = tsValido(b.reset_time);
      quotasExtras.push({
        id: String(b.id ?? `agy-${pref}-${w.rotulo}`).toLowerCase(),
        nome: `${pref} ${w.rotulo}`,
        usado: Math.round(fracao(b) * 100),
        limite: 100,
        unidade: "%",
        ...(renovaEm ? { renovaEm } : {}),
        auto: true,
      });
    }
  }
  if (!janelas.length && !quotasExtras.length) return undefined;
  return { janelas, ...(quotasExtras.length ? { quotasExtras } : {}), lidoEm: agora };
}

/** Resultado do comando → `{ leitura }` ou `{ aviso }`. */
export function lerSaidaDoAgy(stdout, agora) {
  const leitura = lerUsoDoAgy(stdout, agora);
  return leitura ? { leitura } : { aviso: { tipo: "sem-dado", texto: "o agy não trouxe uso reconhecível" } };
}
