// O registro dos plugins instalados: o que o índice gerado (`plugins/indice.js`) importa, montado uma vez quando o mod
// carrega. Instalar ou remover um plugin regrava o índice, e a plataforma recarrega o mod inteiro (pesquisa 6.13):
// não há registro que mude com o mod aberto. Sem dependência da plataforma.
// O índice entra inteiro (`* as`): o de antes da MP-b não exporta `MODS`, e um import nomeado que falta derrubaria a
// recarga do mod no meio da reinstalação.
import * as indice from "../plugins/indice.js";
import { JANELAS } from "./janela.js";
import { VISTAS_DO_NUCLEO, montarRegistro } from "./plugins.js";

const opcoes = (mods, botoes) => ({ vistasDoNucleo: VISTAS_DO_NUCLEO, janelasDoNucleo: JANELAS.map((j) => j.id), mods, botoes });
// `BOTOES` (os botões dos plugins de pasta própria no topo) só existe no índice que tem algum; o de antes não o exporta.
let atual = montarRegistro(indice.PLUGINS ?? [], opcoes(indice.MODS ?? [], /** @type {any} */ (indice).BOTOES ?? []));

/** O registro (`lib/plugins.js`, `montarRegistro`). */
export const registro = () => atual;

/** Só para os testes: troca os plugins "instalados" (e os plugins de pasta própria: o padrão é o editor instalado; e os botões deles). */
export function usarPlugins(lista, mods = ["jsmd-herdr-editor"], botoes = []) {
  atual = montarRegistro(lista, opcoes(mods, botoes));
  return atual;
}
