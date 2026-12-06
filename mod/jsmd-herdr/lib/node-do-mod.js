// O Node que os scripts do mod usam. O herdr-app aberto pelo menu não herda o `PATH` do nvm, então o instalador grava
// o caminho absoluto do Node que o rodou em `<casa>/data/jsmd-herdr-mod/node` (uma linha). Lido uma vez e guardado no
// módulo; sem o arquivo, vale `node` do `PATH` (e, faltando, a mensagem manda instalar o Node ou reinstalar o mod).
import { appHome, readTextFile } from "herdr";
import { ARQUIVO_DO_NODE, caminhosDe } from "./caminhos.js";

export { ARQUIVO_DO_NODE };

let guardado = null; // a promessa da primeira leitura (guarda também o "sem arquivo": lê uma vez só)

async function ler() {
  try {
    const t = String((await readTextFile(caminhosDe(appHome()).node)) ?? "").split("\n")[0].trim();
    if (t.startsWith("/")) return t;
  } catch {
    // ilegível: tenta o `node` do PATH
  }
  return "node";
}

/** O caminho do Node gravado pelo instalador, ou `node`. */
export function caminhoDoNode() {
  guardado ??= ler();
  return guardado;
}

/** Para os testes: esquece o que leu. */
export const esquecerNode = () => {
  guardado = null;
};
