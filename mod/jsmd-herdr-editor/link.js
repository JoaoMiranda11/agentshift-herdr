// Ctrl-clique num caminho de arquivo no terminal (`src/app.ts:42`, `src/app.ts:42:7`, `#L42`, `:5-12`): o arquivo
// abre no editor, na linha. Um editor já aberto no espaço do terminal recebe o pedido em `shared` e a aba dele é
// selecionada; sem editor no espaço, uma aba nova de editor nasce ali com o arquivo nos props. O que o editor não
// mostra (pasta, arquivo que não existe, binário, terminal fora de aba) passa ao próximo tratador.
// Adaptado do `editor-links/link.js` do Herdr Power Tools (Apache-2.0, commit 8e61753): ver THIRD_PARTY.md.
import { exec, panes, run, spaces } from "herdr";
import { publicar } from "./lib/publicar.js";
import { MOD, PEDIDO, escolherEditor, lerClique, nomeDoArquivo, novoId } from "./lib/links.js";

const CONFERIR_MS = 5000;

export async function handleLink(clique) {
  const pedido = lerClique(clique);
  const origem = clique?.source;
  if (!pedido || !origem?.tab) return "pass";
  // Só arquivo comum (nem pasta, nem um que não existe): o editor mostraria um erro.
  try {
    const r = await exec("test", ["-f", pedido.caminho], { on: pedido.maquina, timeout: CONFERIR_MS });
    if (r.code !== 0) return "pass";
  } catch {
    return "pass";
  }
  const aba = escolherEditor(panes(), spaces(), origem.space);
  if (aba) {
    publicar(PEDIDO, { tab: aba, ...pedido, em: Date.now() });
    run("tab.select", { id: aba });
  } else {
    run("tab.new", {
      mod: MOD,
      name: nomeDoArquivo(pedido.caminho),
      ...(origem.space ? { space: origem.space } : {}),
      props: { id: novoId(), caminho: pedido.caminho, linha: pedido.linha, coluna: pedido.coluna, maquina: pedido.maquina },
    });
  }
  return "handled";
}
