// Plugin `codex` (D79): tudo o que é do Codex, fora do núcleo. O leitor de uso (as sessões que o codex grava, pelo
// `uso.mjs` daqui), o selo (ícone e cor), a entrada na equipe do gestor e o diálogo de confiança da pasta (D77).
import { lerDialogo, ORIENTACOES } from "./confianca.js";
import { lerSaidaDoCodex } from "./uso.js";

const SEGUNDOS = 20;

export default {
  id: "codex",
  nome: "Codex",
  provedores: [{
    id: "codex",
    nome: "Codex",
    programa: "icons/codex.svg",
    cor: "ansi4",
    agente: "codex",
    posicao: 1,
    leitura: 20,
    fonte: (ctx) => async () => {
      const s = await ctx.rodarNode(`${ctx.pastaDoPlugin("codex")}/uso.mjs`, [String(SEGUNDOS * 1000)], SEGUNDOS);
      if (s.aviso) return s;
      if (!s.ok) return { aviso: { tipo: "erro", texto: `o leitor do Codex saiu com ${s.code}` } };
      return lerSaidaDoCodex(s.stdout);
    },
  }],
  equipe: [{
    programa: "codex",
    nome: "Codex",
    padrao: { modelo: "gpt-5.6-luna", esforco: "medium", quandoUsar: "Código genérico com critério de aceite claro; trabalho longo e ruidoso." },
    argv: (m) => ["codex", "--no-daemon", "-m", m.modelo, "-c", `model_reasoning_effort=${m.esforco}`, "-s", "workspace-write", "-a", "on-request"],
  }],
  // Turnos que o codex anda sozinho ao sair do diálogo de confiança (medido: `working` → `idle` com `turn: 1`, pesquisa 6.12).
  confianca: [{ programa: "codex", lerDialogo, folga: 1, orientacoes: ORIENTACOES }],
};
