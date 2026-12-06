// Plugin `esperas` (D80): as esperas do `~/.claude/orchestration/delegate.sh` na vista Contas ("em espera até …").
// Lê só os `.cooldown` dos agentes dos provedores instalados que passam pelo delegate (`ctx.agentes()`).
import { lerEspera, pastaDasEsperas } from "./esperas.js";

export default {
  id: "esperas",
  nome: "Esperas do delegate.sh",
  esperas: {
    fonte: (ctx) => async () => {
      const pasta = pastaDasEsperas(ctx.casa());
      const t = ctx.agora();
      const esperas = {};
      for (const a of ctx.agentes()) {
        let texto = null;
        try {
          texto = await ctx.lerArquivo(`${pasta}/${a}.cooldown`);
        } catch {
          texto = null;
        }
        const ate = lerEspera(texto, t);
        if (ate) esperas[a] = ate;
      }
      return { esperas };
    },
  },
};
