// O nome antigo do mod (agentshift, até 2026-12-06): o estado que durava no `shared` com ele passa ao nome novo na
// primeira vez que o mod sobe. Só as chaves de estado (não os sinais de "atualizar" nem os comandos); o que já existe
// com o nome novo ganha. Puro: recebe como ler e gravar.

/** Os sufixos das chaves de estado do núcleo que existiam com `agentshift.` (as do escritório, ele mesmo leva). */
export const CHAVES_ANTIGAS = [
  ...["arquivadas", "confianca", "contas", "contas.config", "editor-externo", "epicos-ui", "equipe", "escopo", "fila", "filhos",
    "geral", "gestor-pendente", "git.versao", "historico", "ordemAgentes", "pastas", "pets.elenco", "planejador-pendente",
    "plugins.ultimo", "repos", "ui"].map((s) => [`agentshift.${s}`, `jsmd-herdr.${s}`]),
];

/**
 * Copia cada chave antiga com valor para a nova sem valor e apaga a antiga (grava `null`). Devolve as chaves novas que
 * recebeu. Rodar de novo não faz nada.
 */
export function migrarChavesAntigas({ ler, publicar, chaves = CHAVES_ANTIGAS }) {
  const feitas = [];
  for (const [velha, nova] of chaves) {
    const valor = ler(velha);
    if (valor === undefined || valor === null) continue;
    const atual = ler(nova);
    if (atual === undefined || atual === null) {
      publicar(nova, valor);
      feitas.push(nova);
    }
    publicar(velha, null);
  }
  return feitas;
}
