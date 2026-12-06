// Onde mora cada dado do mod, na casa do herdr-app (`appHome()`): tudo em `data/agentshift-mod/` (nunca na pasta de
// dados da instalação antiga, sem o sufixo `-mod`, D69). Puro: recebe a casa. Usado pelo mod, pelo programa de tickets
// (`scripts/tickets.mjs`) e pelo instalador, para os três concordarem.
export const DADOS = "data/agentshift-mod";
/** As pastas de dados que o instalador cria (e o desinstalar não apaga: são dados da pessoa). */
export const PASTAS_DE_DADOS = ["entrada", "epicos", "orientacoes", "relatos", "tmp"];
/** Os programas de fora do mod, relativos à casa. */
export const SCRIPTS = "mods/agentshift/scripts";
export const SCRIPT_DE_TICKETS = `${SCRIPTS}/tickets.mjs`;
export const SCRIPT_DE_USO = `${SCRIPTS}/uso.mjs`;
/** O Node que o instalador gravou (uma linha), relativo à casa. */
export const ARQUIVO_DO_NODE = `${DADOS}/node`;
/** O registro do instalador, relativo à casa. */
export const REGISTRO_DA_INSTALACAO = `${DADOS}/instalado.json`;
/** O registro dos plugins (origem, dono e hash por arquivo), relativo à casa. */
export const REGISTRO_DOS_PLUGINS = `${DADOS}/plugins.json`;

const semBarra = (casa) => String(casa ?? "").replace(/\/+$/, "");

/** Os caminhos absolutos de uma casa. `epicosDaPasta(null)` é a pasta de todos os épicos. */
export function caminhosDe(casa) {
  const raiz = semBarra(casa);
  const dados = `${raiz}/${DADOS}`;
  return {
    casa: raiz,
    dados,
    epicos: `${dados}/epicos`,
    epicosDaPasta: (pasta) => (pasta ? `${dados}/epicos/${pasta}` : `${dados}/epicos`),
    entrada: `${dados}/entrada`,
    orientacoes: `${dados}/orientacoes`,
    orientacoesDaPasta: (pasta) => `${dados}/orientacoes/${pasta}`,
    relatos: `${dados}/relatos`,
    tmp: `${dados}/tmp`,
    uso: `${dados}/uso`,
    node: `${raiz}/${ARQUIVO_DO_NODE}`,
    tickets: `${raiz}/${SCRIPT_DE_TICKETS}`,
    scriptDeUso: `${raiz}/${SCRIPT_DE_USO}`,
  };
}
