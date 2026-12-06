// Plugin `agy` (D79): o Antigravity fora do núcleo. O leitor de uso (`agy --print /usage`, 0 tokens), o selo e a
// entrada na equipe do gestor.
import { ARGV_DO_AGY, SEGUNDOS_DO_AGY, lerSaidaDoAgy } from "./uso.js";

const SUFIXO_DE_ESFORCO = /-(none|minimal|low|medium|high|xhigh|max)$/;

export default {
  id: "agy",
  nome: "Antigravity",
  provedores: [{
    id: "agy",
    nome: "Antigravity",
    programa: "icons/antigravity.svg",
    cor: "ansi6",
    agente: "agy",
    posicao: 2,
    leitura: 60,
    fonte: (ctx) => async () => {
      const s = await ctx.rodar({ argv: ARGV_DO_AGY, pasta: ctx.pastaDeUso("agy"), segundos: SEGUNDOS_DO_AGY + 5, programa: "agy" });
      if (s.aviso) return s;
      if (!s.ok) return { aviso: { tipo: "erro", texto: `o agy saiu com ${s.code}` } };
      return lerSaidaDoAgy(s.stdout, ctx.agora());
    },
  }],
  equipe: [{
    programa: "agy",
    nome: "agy (Gemini)",
    padrao: { modelo: "gemini-4-neon", esforco: "medium", quandoUsar: "Qualidade e leitura de muito material; o que mexe na conta Google do usuário." },
    argv: (m) => ["agy", "--model", SUFIXO_DE_ESFORCO.test(m.modelo) ? m.modelo : `${m.modelo}-${m.esforco}`],
  }],
};
