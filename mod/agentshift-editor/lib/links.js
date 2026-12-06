// `arquivo:linha` clicado num terminal: onde fica o arquivo, em que linha, e qual editor o abre. Sem dependência
// da plataforma; `link.js` liga isto ao herdr.
//
// `lugar()` e `onde()` vêm do `editor-links/link.js` do Herdr Power Tools (Apache-2.0, commit 8e61753), com nomes
// em português; `escolherEditor()` e o pedido são nossos (ver THIRD_PARTY.md).

export const MOD = "agentshift-editor";
/** A chave em `shared` do pedido de abrir um arquivo num editor já aberto (ver README). */
export const PEDIDO = "agentshift-editor.pedido";
/** Pedido mais velho que isto foi deixado por quem não chegou a ser atendido: ninguém o pega. */
export const FRESCO_MS = 10_000;

// Binários que o editor não mostra: vão ao próximo tratador de link, e depois ao do herdr.
export const BINARIO = /\.(psd|sketch|fig|zip|gz|tgz|bz2|xz|zst|7z|rar|dmg|pkg|iso|exe|dll|so|dylib|a|o|class|jar|wasm|pyc|woff2?|ttf|otf|eot|mp3|mp4|m4a|mov|avi|mkv|webm|wav|flac|ogg|sqlite3?|db)$/i;
const ANCORA = /#L(\d+)(?:-L?\d+)?$/;
const FAIXA = /:(\d+)-L?\d+$/;
const LUGAR = /(?::(\d+)(?::(\d+))?|\((\d+)(?:,\s*(\d+))?\)):?$/;

const contar = (n) => (Number(n) > 0 ? Number(n) : null);

/** A linha e a coluna com que o texto clicado acaba (de 1), ou nulos, e o texto sem elas. */
export function lugar(bruto) {
  let texto = bruto ?? "";
  if (texto.endsWith(".")) texto = texto.slice(0, -1);
  const linhas = ANCORA.exec(texto) ?? FAIXA.exec(texto);
  if (linhas) return { linha: contar(linhas[1]), coluna: null, resto: texto.slice(0, linhas.index) };
  const m = LUGAR.exec(texto);
  if (!m) return { linha: null, coluna: null, resto: texto };
  return { linha: contar(m[1] ?? m[3]), coluna: contar(m[2] ?? m[4]), resto: texto.slice(0, m.index) };
}

/** O caminho do arquivo na máquina dele: o que o herdr resolveu, ou (noutra máquina) o texto e a pasta do terminal. */
export function onde(link, origem, resto) {
  if (link.path) return link.path;
  if (!origem.machine) return null;
  let p = resto;
  if (p.startsWith("file://")) {
    try { p = decodeURIComponent(new URL(p).pathname); } catch { return null; }
  }
  if (p.startsWith("/")) return p;
  if (p.startsWith("~")) return null; // a casa da outra máquina não é conhecida aqui
  if (!origem.cwd) return null;
  return `${origem.cwd.replace(/\/+$/, "")}/${p.replace(/^\.\//, "")}`;
}

/** O que o clique pede: `{ caminho, linha, coluna, maquina }`, ou null quando não é para o editor. */
export function lerClique({ link, source }) {
  if (link?.kind !== "file" || !source) return null;
  const proprio = lugar(link.raw);
  const linha = link.line ?? proprio.linha;
  const coluna = link.line ? link.column ?? null : proprio.coluna;
  const caminho = onde(link, source, proprio.resto);
  if (!caminho || BINARIO.test(caminho)) return null;
  return { caminho, linha: linha ?? null, coluna: coluna ?? null, maquina: source.machine ?? null };
}

/**
 * A aba de um editor já aberto que deve receber o arquivo: a do espaço do terminal clicado, preferindo a que está
 * à mostra nele; senão, nenhuma (abre-se um editor novo naquele espaço).
 */
export function escolherEditor(paineis, espacos, idDoEspaco) {
  const doEspaco = espacos.find((s) => s.id === idDoEspaco);
  if (!doEspaco) return null;
  const abas = new Map(doEspaco.tabs.map((t) => [t.id, t]));
  const editores = paineis.filter((p) => p.mod === MOD && abas.has(p.tab));
  if (!editores.length) return null;
  return (editores.find((p) => abas.get(p.tab).active) ?? editores[0]).tab;
}

/** Um id nosso para a aba nova (`tab.new` não devolve o dela). */
export function novoId(agora = Date.now(), sorte = Math.random) {
  return `ed-${agora.toString(36)}-${Math.floor(sorte() * 36 ** 6).toString(36).padStart(6, "0")}`;
}

/** O nome da aba: o do arquivo. */
export const nomeDoArquivo = (caminho) => caminho.slice(caminho.lastIndexOf("/") + 1) || caminho;

/** O pedido vale para este editor? Fresco, ainda não atendido, e para a aba em foco (a dele) ou para o id dele. */
export function pedidoPara(pedido, { id, abaEmFoco, visto, agora = Date.now() }) {
  if (!pedido || typeof pedido.caminho !== "string" || !pedido.caminho.startsWith("/")) return false;
  if (pedido.em === visto || !(agora - pedido.em < FRESCO_MS)) return false;
  if (pedido.id) return pedido.id === id;
  return Boolean(pedido.tab) && pedido.tab === abaEmFoco;
}

/** O comando `abrir:<caminho>[:linha]` do mod. */
export function lerAbrir(arg) {
  const t = String(arg ?? "");
  const m = /^(.*?):(\d+)$/.exec(t);
  const caminho = m ? m[1] : t;
  return caminho.startsWith("/") ? { caminho, linha: m ? Number(m[2]) : null } : null;
}
