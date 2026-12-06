// O diálogo de confiança da pasta do codex, lido pela tela na subida (D77). O codex não informa estado nesse diálogo
// (pesquisa 2.5): quem o acha é o núcleo (`lib/confianca.js`), que lê a tela de um codex na subida e pergunta a este
// módulo se é o diálogo e que teclas confiam. Puro. O leitor da tela mora no núcleo (`lib/dialogo-de-confianca.js`),
// que o claude também usa.
//
// Medido (pesquisa 6.12, codex 0.173.0): a tela traz "Trust this folder?" e as opções "› 1. Trust and continue" e
// "2. Back to Agent Command Center", com a primeira já marcada: o Enter confia. Depois o codex informa `idle`.

export { lerDialogo } from "../../lib/dialogo-de-confianca.js";

/** O parágrafo das orientações do gestor quando a equipe tem um codex (D77). */
export const ORIENTACOES = `Diálogo de confiança do \`codex\`: ele NÃO informa estado nesse diálogo (o \`hc get\` fica sem \`status\` e o
\`hc wait\` só volta no tempo esgotado). Depois de lançar um codex, espere com \`hc wait <terminal> --timeout 5\`; se
voltar sem estado, leia a tela UMA vez com \`hc read <terminal>\`: é a única leitura de tela do codex permitida, na
subida. Se ela mostrar "Trust this folder?" com "› 1. Trust and continue" marcada e a pasta for a worktree QUE VOCÊ
CRIOU, responda com \`hc keys <terminal> enter\`. O codex anda um turno sozinho ao confiar (\`working\` e depois
\`idle\` com \`turn\` 1, sem tarefa): espere esse \`idle\` com \`hc wait <terminal>\` ANTES do \`hc send\` da tarefa.
Se não for o diálogo, ou a pasta não for sua, não responda: ele aparece para o usuário em "Precisa de você".
Se ele seguir sem estado, registre o ticket como bloqueado ("pasta não confiada") e siga para o próximo.`;
