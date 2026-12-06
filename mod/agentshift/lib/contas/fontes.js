// As fontes da vista Contas, sem daemon: a do Claude (núcleo) e as dos plugins instalados (`lib/plugins.js`). Cada uma
// roda um comando (pelo `sh` limpo de `comando.js`) ou lê um arquivo pequeno e devolve `{ leitura }` ou
// `{ aviso: { tipo, texto } }`, nunca lança. Quem roda o processo (`exec`) e lê o arquivo (`lerArquivo`) é passado:
// módulo puro. Sem plugin nenhum, só o Claude tem fonte (D79).
import { ARGV_DO_CLAUDE, SEGUNDOS_DO_CLAUDE, lerSaidaDoClaude } from "./claude.js";
import { caminhoDaChave } from "./chave.js";
import { AVISO_SEM_NODE, comandoLimpo, situacao } from "./comando.js";
import { caminhosDe } from "../caminhos.js";
import { PASTA_DOS_PLUGINS } from "../plugins.js";

/** A pasta de um plugin embutido instalado (`mods/agentshift/plugins/<id>` na casa do herdr-app). */
export const pastaDoPlugin = (casaDoApp, id) => `${casaDoApp}/mods/agentshift/${PASTA_DOS_PLUGINS}/${id}`;
/** A pasta vazia de cada CLI (o claude e o agy não leem projeto nenhum). */
export const pastaDeUso = (casaDoApp, id) => `${caminhosDe(casaDoApp).uso}/${id}`;

/**
 * `registro`: o de `lib/plugins.js` (provedores e esperas). `exec(comando, args, opcoes)`: o do herdr.
 * `lerArquivo(caminho)`: texto ou null. `casa()`, `casaDoApp()`: pastas. `agora()`: relógio (ms). `nodeDoMod()`: o
 * caminho do Node (o que o instalador gravou) ou `node`. `configDaChave(id)`: o arquivo da chave configurado para o
 * provedor (só o caminho; a chave em si nunca passa pelo JS), ou null para o padrão.
 * Devolve `{ [id]: () => Promise<…> }`: o Claude, cada provedor com fonte e, com o plugin delas, as `esperas`.
 */
export function criarFontes({ registro, exec, lerArquivo, casa, casaDoApp, nodeDoMod = async () => "node", configDaChave = /** @type {(id: string) => string | null} */ (() => null), agora = () => Date.now() }) {
  const rodar = async ({ argv, pasta, segundos, programa }) => {
    const { comando, args, opcoes } = comandoLimpo({ argv, pasta, segundos });
    let r;
    try {
      r = await exec(comando, args, opcoes);
    } catch (erro) {
      r = { rejeitou: true, erro };
    }
    const s = situacao(r, programa, segundos);
    if (s.aviso?.tipo === "ausente" && programa === "node") s.aviso.texto = AVISO_SEM_NODE;
    return s;
  };
  const provedores = registro?.provedores ?? [];
  const ctx = {
    rodar,
    rodarNode: async (script, args, segundos) => rodar({ argv: [await nodeDoMod(), script, ...args], segundos: segundos + 5, programa: "node" }),
    lerArquivo,
    casa,
    casaDoApp,
    agora,
    pastaDeUso: (id) => pastaDeUso(casaDoApp(), id),
    pastaDoPlugin: (id) => pastaDoPlugin(casaDoApp(), id),
    arquivoDaChave: (id) => {
      const p = provedores.find((x) => x.id === id);
      return p?.chave ? caminhoDaChave(configDaChave(id), casaDoApp(), casa(), p.chave.arquivo) : null;
    },
    /** Os nomes no `delegate.sh` dos provedores instalados. */
    agentes: () => provedores.map((p) => p.agente).filter(Boolean),
  };

  /** @type {Record<string, () => Promise<any>>} */
  const fontes = {
    async claude() {
      const s = await rodar({ argv: ARGV_DO_CLAUDE, pasta: pastaDeUso(casaDoApp(), "claude"), segundos: SEGUNDOS_DO_CLAUDE, programa: "claude" });
      if (s.aviso) return s;
      // Com erro, o claude ainda responde o JSON com `is_error` (ex.: sem login): o parser diz o motivo.
      if (!s.ok && !s.stdout.trim()) return { aviso: { tipo: "erro", texto: `o claude saiu com ${s.code}: ${s.stderr.trim().split("\n")[0]?.slice(0, 100) ?? ""}`.trim() } };
      return lerSaidaDoClaude(s.stdout, agora());
    },
  };
  for (const p of provedores) if (p.fonte && p.id !== "claude") fontes[p.id] = p.fonte(ctx);
  if (registro?.esperas) fontes.esperas = registro.esperas.fonte(ctx);
  return fontes;
}
