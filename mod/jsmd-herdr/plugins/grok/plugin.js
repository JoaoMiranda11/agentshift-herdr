// Plugin `grok` (D79): o Grok fora do núcleo. O leitor de uso (o fim do log do Grok, pelo `tail`) e o selo. Na equipe,
// o Grok entra pelo `cursor-agent` (plugin `cursor`, modelo `grok-…`).
import { ARGV_DO_GROK, SEGUNDOS_DO_GROK, lerCaudaDoGrok } from "./uso.js";

export default {
  id: "grok",
  nome: "Grok",
  provedores: [{
    id: "grok",
    nome: "Grok",
    programa: "icons/grok.svg",
    fundo: true, // o ícone é preto
    cor: "ansi13",
    agente: "grok",
    posicao: 4,
    leitura: 10,
    fonte: (ctx) => async () => {
      const s = await ctx.rodar({ argv: ARGV_DO_GROK, segundos: SEGUNDOS_DO_GROK, programa: "tail" });
      if (s.aviso) return s;
      if (!s.ok) return { aviso: { tipo: "sem-dado", texto: "sem log do Grok nesta máquina" } };
      return lerCaudaDoGrok(s.stdout);
    },
  }],
};
