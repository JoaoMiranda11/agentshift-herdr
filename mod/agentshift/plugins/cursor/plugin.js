// Plugin `cursor` (D79): o Cursor fora do núcleo. Sem fonte automática (só quotas manuais na vista Contas), o selo, a
// espera do `delegate.sh` e a entrada na equipe do gestor (`cursor-agent`, que também chama os modelos do Grok).
const SUFIXO_DE_ESFORCO = /-(none|minimal|low|medium|high|xhigh|max)$/;

export default {
  id: "cursor",
  nome: "Cursor",
  provedores: [{ id: "cursor", nome: "Cursor", programa: "icons/cursor.svg", fundo: true, cor: "ansi14", agente: "cursor", posicao: 6 }],
  equipe: [{
    programa: "cursor",
    nome: "Cursor (e Grok)",
    padrao: { modelo: "composer-2.5", esforco: "medium", quandoUsar: "Segunda opinião e outros modelos pelo login do Cursor." },
    argv: (m) => ["cursor-agent", "--model", m.modelo.startsWith("grok-") && !SUFIXO_DE_ESFORCO.test(m.modelo) ? `${m.modelo}-${m.esforco}` : m.modelo],
  }],
};
