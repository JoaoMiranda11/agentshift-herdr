// Gravar um arquivo do mod criando a pasta quando ela falta. O `writeTextFile` do herdr recusa arquivo novo numa pasta
// que não existe; aí, e só para arquivo novo (`esperado` null), cria a pasta (`mkdir -p --`, com prazo) e tenta de novo.
// Se a recusa era outra coisa, a segunda tentativa falha igual e o erro sobe.
import { exec, writeTextFile } from "herdr";

const pastaDe = (caminho) => caminho.slice(0, caminho.lastIndexOf("/"));

/**
 * `writeTextFile(caminho, texto, esperado)`; arquivo novo numa pasta que falta cria a pasta antes da segunda tentativa.
 * @param {string} caminho @param {string} texto @param {string | null} [esperado]
 */
export async function gravarCriandoPasta(caminho, texto, esperado = null) {
  try {
    await writeTextFile(caminho, texto, esperado);
  } catch (e) {
    if (esperado !== null) throw e;
    await exec("mkdir", ["-p", "--", pastaDe(caminho)], { timeout: 5000 });
    await writeTextFile(caminho, texto, null);
  }
}
