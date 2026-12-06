// O git das vistas `git` e `branches` ligado ao herdr de verdade (exec e leitura de arquivo, na máquina do espaço).
// Um só para todas as cópias: a fila por repositório precisa ser comum a elas.
import { exec, readTextFile } from "herdr";
import { criarGit } from "./git.js";

export const gitDoMod = criarGit({ executar: exec, lerArquivo: readTextFile });
