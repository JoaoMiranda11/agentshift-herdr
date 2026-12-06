// Cópia de mod/agentshift/lib/publicar.js (um mod não importa arquivo de outro; test/copias.test.ts confere que não diverge).
// Único arquivo do mod que chama setShared: ele acorda todos os mods, então só quando o valor muda.
import { shared, setShared } from "herdr";
import { igual } from "./igual.js";

export function criarPublicador({ ler, gravar }) {
  return function publicar(chave, valor) {
    if (igual(ler(chave), valor)) return false;
    gravar(chave, valor);
    return true;
  };
}

export const publicar = criarPublicador({ ler: (chave) => shared(chave), gravar: (chave, valor) => setShared(chave, valor) });
