// O que um editor guarda em arquivo: as abas abertas e o texto não salvo de cada uma (o rascunho). Um arquivo por
// editor, `<casa>/data/agentshift-editor/<id>.json`, com o id que veio nos props da aba. Gravado com
// `writeTextFile` e o texto esperado: a gravação nunca passa por cima do que outra cópia acabou de gravar sem ler.
// Sem dependência da plataforma: quem usa passa `ler`, `escrever` e `preparar` (criar a pasta).

export const VERSAO = 1;

/** O id vira nome de arquivo: só letras, números, `-` e `_`, até 80. Sem id, null (o editor não guarda nada). */
export function nomeDoArquivo(id) {
  if (typeof id !== "string") return null;
  const limpo = id.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 80);
  return limpo ? `${limpo}.json` : null;
}

/** As abas de um editor como JSON. `abas`: o que cada aba guarda (caminho, máquina, prévia, quebra, fixa...). */
export function serializar({ ativo, abas }) {
  return JSON.stringify({ versao: VERSAO, ativo: ativo ?? null, abas }, null, 1) + "\n";
}

/**
 * @typedef {{ caminho: string, maquina: string | null, previa: boolean, quebra: boolean, fixa: boolean,
 *   temporaria: boolean, rascunho?: string, base?: string | null }} Aba
 */

/**
 * Lê o que `serializar` gravou. Arquivo ilegível ou de outra versão: nada (o editor abre vazio, nunca quebra).
 * @param {unknown} texto
 * @returns {{ ativo: string | null, abas: Aba[] } | null}
 */
export function desserializar(texto) {
  if (typeof texto !== "string") return null;
  let o;
  try {
    o = JSON.parse(texto);
  } catch {
    return null;
  }
  if (o?.versao !== VERSAO || !Array.isArray(o.abas)) return null;
  const abas = o.abas
    .filter((a) => a && typeof a.caminho === "string" && a.caminho.startsWith("/"))
    .map((a) => ({
      caminho: a.caminho,
      maquina: typeof a.maquina === "string" ? a.maquina : null,
      previa: a.previa === true,
      quebra: a.quebra !== false,
      fixa: a.fixa === true,
      temporaria: a.temporaria === true,
      ...(typeof a.rascunho === "string" ? { rascunho: a.rascunho, base: typeof a.base === "string" ? a.base : null } : {}),
    }));
  return { ativo: typeof o.ativo === "string" ? o.ativo : null, abas };
}

/**
 * Guarda o estado de um editor num arquivo, uma gravação por vez: a que chega no meio de outra espera, e só a
 * última espera vale. `carregar()` lê e lembra o texto do disco (o esperado da próxima gravação). Uma gravação
 * recusada (o arquivo mudou por fora) relê e tenta mais uma vez com o que leu.
 */
export function criarGuarda({ caminho, ler, escrever, preparar }) {
  let noDisco; // undefined: ainda não leu; null: não existe
  let preparado = false;
  let voando = null;
  let proximo = null;

  async function gravarAgora(texto) {
    if (noDisco === undefined) noDisco = await ler(caminho).catch(() => null);
    if (texto === noDisco) return false;
    if (!preparado) {
      await preparar?.();
      preparado = true;
    }
    try {
      await escrever(caminho, texto, noDisco ?? null);
    } catch {
      noDisco = await ler(caminho).catch(() => null);
      if (texto === noDisco) return false;
      await escrever(caminho, texto, noDisco ?? null);
    }
    noDisco = texto;
    return true;
  }

  return {
    async carregar() {
      noDisco = await ler(caminho).catch(() => null);
      return noDisco;
    },
    /** Grava `texto` (o que `serializar` deu). Devolve quando esta gravação (ou uma mais nova) terminou. */
    guardar(texto) {
      proximo = texto;
      if (voando) return voando;
      voando = (async () => {
        try {
          while (proximo !== null) {
            const t = proximo;
            proximo = null;
            await gravarAgora(t).catch(() => {}); // sem como gravar agora: o próximo pedido tenta de novo
          }
        } finally {
          voando = null;
        }
      })();
      return voando;
    },
    get noDisco() {
      return noDisco;
    },
  };
}
