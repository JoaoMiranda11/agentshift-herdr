// A ponte das contas: liga as fontes puras (`lib/contas/fontes.js`) ao `exec` e ao `readTextFile` do herdr, guarda o
// leitor único do módulo (todas as cópias da vista Contas dividem a fila e o resultado) e lê e grava a configuração
// no `shared`. A seção "Contas" das configurações usa `lerConfigDasContas` e `gravarConfigDasContas` com as ações de
// `lib/contas/config.js`.
import { appHome, exec, home, readTextFile, shared } from "herdr";
import { catalogo, normalizarConfig } from "./contas/config.js";
import { arquivoPadraoDaChave, caminhoDaChave } from "./contas/chave.js";
import { criarFontes } from "./contas/fontes.js";
import { criarLeitorDeContas } from "./contas/leitor.js";
import { caminhoDoNode } from "./node-do-mod.js";
import { publicar } from "./publicar.js";
import { registro } from "./registro.js";

export const CHAVES_DAS_CONTAS = { config: "agentshift.contas.config", resumo: "agentshift.contas" };

/** O nome do arquivo padrão da chave de um provedor (o plugin dele diz), ou null se ele não lê com chave. */
const nomeDaChave = (id) => catalogo().find((p) => p.id === id)?.chave?.arquivo ?? null;
/** O que a configuração diz do arquivo da chave do provedor (null: o padrão). */
const configDaChave = (id) => normalizarConfig(shared(CHAVES_DAS_CONTAS.config)).itens[id]?.arquivo ?? null;
/** O arquivo da chave do provedor: o configurado (`~/` expandido) ou o padrão na casa do herdr-app; null sem chave. */
export const arquivoDaChave = (id) => (nomeDaChave(id) ? caminhoDaChave(configDaChave(id), appHome(), home(), nomeDaChave(id)) : null);
/** Onde a chave do provedor mora quando ninguém escolhe outro arquivo. */
export const arquivoPadraoDaChaveDe = (id) => (nomeDaChave(id) ? arquivoPadraoDaChave(appHome(), nomeDaChave(id)) : null);

/**
 * As fontes do Claude e dos plugins instalados, montadas uma vez por registro (o registro não muda com o mod aberto:
 * instalar ou remover um plugin recarrega o mod).
 */
let feitas = { de: null, fontes: null };
export const fontesDasContas = () => {
  if (feitas.de !== registro()) {
    feitas = {
      de: registro(),
      fontes: criarFontes({ registro: registro(), exec, lerArquivo: (c) => readTextFile(c), casa: home, casaDoApp: appHome, nodeDoMod: caminhoDoNode, configDaChave }),
    };
  }
  return feitas.fontes;
};
export const leitorDasContas = criarLeitorDeContas({ fontes: fontesDasContas });

/** A configuração das contas (ordem, visibilidade, fonte, quotas manuais, barras da linha), já normalizada. */
export const lerConfigDasContas = () => normalizarConfig(shared(CHAVES_DAS_CONTAS.config));

/** Grava a configuração (só se mudou). Devolve a configuração gravada. */
export function gravarConfigDasContas(config) {
  const limpa = normalizarConfig(config);
  publicar(CHAVES_DAS_CONTAS.config, limpa);
  return limpa;
}

/** O resumo pequeno para outras vistas (pior uso, esgotada, espera por provedor). */
export const publicarResumoDasContas = (resumo) => publicar(CHAVES_DAS_CONTAS.resumo, resumo);
