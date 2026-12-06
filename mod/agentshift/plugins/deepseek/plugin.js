// Plugin `deepseek` (D79, D72 revista): o saldo da DeepSeek na vista Contas. A chave mora num arquivo só dela (o núcleo
// sabe o caminho, `ctx.arquivoDaChave`); o `sh` do `saldo.js` a lê e chama o `curl`, sem a chave passar pelo JS.
import { ARQUIVO_DA_CHAVE, SEGUNDOS_DA_DEEPSEEK, argvDoSaldo, lerSaidaDaDeepseek } from "./saldo.js";

export default {
  id: "deepseek",
  nome: "DeepSeek",
  provedores: [{
    id: "deepseek",
    nome: "DeepSeek",
    icone: "deepseek.svg", // o herdr-app não tem: o da LobeHub (MIT, THIRD_PARTY.md)
    posicao: 5,
    leitura: 30,
    saldo: true,
    chave: { arquivo: ARQUIVO_DA_CHAVE },
    nota: "É saldo, não limite: dinheiro na moeda da conta, lido pela API da DeepSeek com o curl.",
    fonte: (ctx) => async () => {
      const arquivo = ctx.arquivoDaChave("deepseek");
      if (!arquivo) return { aviso: { tipo: "sem-chave", texto: "sem chave da DeepSeek" } };
      const s = await ctx.rodar({ argv: argvDoSaldo(arquivo), segundos: SEGUNDOS_DA_DEEPSEEK + 5, programa: "sh" });
      if (s.aviso) return s;
      return lerSaidaDaDeepseek(s.stdout, ctx.agora());
    },
  }],
};
