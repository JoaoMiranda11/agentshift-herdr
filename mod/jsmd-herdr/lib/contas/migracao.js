// Migração do `provedores.json` do daemon antigo, `agentshiftd` (ele gravava em `$XDG_CONFIG_HOME/agentshift/`, ver
// `daemon/src/main.ts` na `main`) para a configuração da vista Contas. Preserva ordem, visibilidade, fonte, nome e
// quotas manuais; ignora o que é legado (`saldoApi`, a quota "saldo" da DeepSeek, chaves desconhecidas). Pode rodar
// duas vezes: o que a configuração nova já tem vale mais, e migrar de novo o mesmo arquivo não muda nada. Só lê a
// origem; quem grava o resultado é a vista (no `shared`).
import { normalizarConfig } from "./config.js";

/** Onde o daemon guardava a configuração (sem `XDG_CONFIG_HOME`, que o mod não enxerga). */
export const origemDaMigracao = (casa) => `${casa}/.config/agentshift/provedores.json`;

/**
 * `texto`: o conteúdo do `provedores.json` (null se não existe). `atual`: a configuração da vista. Devolve
 * `{ config, mudou, aviso }`: a configuração mesclada, já com `migrado: true`.
 */
export function migrar(texto, atual) {
  const base = normalizarConfig(atual);
  let bruto = null;
  let aviso = null;
  if (typeof texto === "string" && texto.trim()) {
    try {
      bruto = JSON.parse(texto);
    } catch {
      aviso = "O provedores.json antigo não é JSON válido: nada foi migrado.";
    }
  }
  const velho = normalizarConfig(bruto);
  const itens = { ...velho.itens };
  // O que a configuração nova já tem vale mais, campo a campo.
  for (const [id, item] of Object.entries(base.itens)) itens[id] = { ...(itens[id] ?? {}), ...item };
  const personalizados = [...base.personalizados];
  for (const p of velho.personalizados) if (!personalizados.some((x) => x.id === p.id)) personalizados.push(p);
  const ordem = base.ordem ?? velho.ordem;
  const config = normalizarConfig({ ...base, itens, personalizados, ...(ordem ? { ordem } : {}), migrado: true });
  return { config, mudou: JSON.stringify(config) !== JSON.stringify(normalizarConfig(atual)), aviso };
}
