// Editor externo (puro): a lista de programas permitidos, como cada um abre `arquivo` e `arquivo:linha`, o comando
// personalizado (parser do `editor-config.js` do H2, sem mudar o jeito de aspas e de `{file}`) e a escolha do padrão.
// Nunca passa por shell: o resultado é `{ programa, args }` para `exec(programa, args)`. Só roda programa da lista ou um
// caminho absoluto que a pessoa escolheu nas configurações.

/** @typedef {{ arquivo: string, linha?: number | null }} Alvo */
/** @param {string} arq @param {number | null | undefined} [n] */
const alvoDeLinha = (arq, n) => (n ? [`${arq}:${n}`] : [arq]);
/** @param {string} arq @param {number | null | undefined} [n] */
const comG = (arq, n) => (n ? ["-g", `${arq}:${n}`] : [arq]);

/** Os programas permitidos, na ordem em que o padrão automático os procura. `abrir(arquivo, linha)` devolve os args. */
export const PROGRAMAS = [
  { id: "code", nome: "VS Code", bin: "code", abrir: comG },
  { id: "cursor", nome: "Cursor", bin: "cursor", abrir: comG },
  { id: "zed", nome: "Zed", bin: "zed", abrir: alvoDeLinha },
  { id: "subl", nome: "Sublime Text", bin: "subl", abrir: alvoDeLinha },
  { id: "codium", nome: "VSCodium", bin: "codium", abrir: comG },
  { id: "windsurf", nome: "Windsurf", bin: "windsurf", abrir: comG },
  { id: "kate", nome: "Kate", bin: "kate", abrir: (arq, n) => (n ? ["-l", String(n), arq] : [arq]) },
  { id: "gedit", nome: "gedit", bin: "gedit", abrir: (arq, n) => (n ? [`+${n}`, arq] : [arq]) },
];

export const CHAVE = "agentshift.editor-externo";
export const PERSONALIZADO = "personalizado";

export const programaDaLista = (idOuBin) => PROGRAMAS.find((p) => p.id === idOuBin || p.bin === idOuBin) ?? null;

/** A configuração gravada, tolerante: `padrao` é um id da lista, "personalizado" ou null (o primeiro instalado). */
export function lerConfig(raw) {
  const r = raw && typeof raw === "object" ? raw : {};
  const comando = typeof r.comando === "string" ? r.comando.trim() : "";
  const padrao = r.padrao === PERSONALIZADO ? PERSONALIZADO : programaDaLista(r.padrao)?.id ?? null;
  return { v: 1, padrao, comando };
}

/** O nome do padrão para o rótulo do menu, sem consultar nada; null = automático. */
export function nomeDoPadrao(cfg) {
  if (cfg.padrao === PERSONALIZADO) return cfg.comando ? "o comando personalizado" : null;
  return programaDaLista(cfg.padrao)?.nome ?? null;
}

/** Quebra o comando em palavras, com aspas simples e duplas (sem escapes nem expansão). */
export function palavras(texto) {
  const s = String(texto ?? "").trim();
  const tokens = [];
  let atual = "";
  let aspa = null;
  let temAtual = false;
  for (const ch of s) {
    if (aspa) {
      if (ch === aspa) aspa = null;
      else atual += ch;
    } else if (ch === '"' || ch === "'") {
      aspa = ch;
      temAtual = true;
    } else if (/\s/.test(ch)) {
      if (atual || temAtual) tokens.push(atual);
      atual = "";
      temAtual = false;
    } else atual += ch;
  }
  if (aspa) return null; // aspa aberta
  if (atual || temAtual) tokens.push(atual);
  return tokens;
}

const absoluto = (p) => p.startsWith("/") && !p.includes("\0") && !p.split("/").includes("..");

/** O programa é aceito? Da lista (pelo nome) ou um caminho absoluto. */
export function programaPermitido(programa) {
  if (!programa) return false;
  if (programa.includes("/")) return absoluto(programa);
  return programaDaLista(programa) !== null;
}

/**
 * O comando personalizado vira `{ programa, args }` para o arquivo (e a linha). Placeholders `{file}` e `{line}`; sem
 * `{file}`, o arquivo vai no fim (na forma `arquivo:linha` do programa, se ele é da lista). `{ erro }` se não vale.
 * @param {string} comando @param {Alvo} alvo
 */
export function analisarComando(comando, { arquivo, linha = null }) {
  const t = palavras(comando);
  if (t === null) return { erro: "O comando tem uma aspa aberta." };
  if (!t.length) return { erro: "Nenhum comando personalizado nas configurações." };
  const programa = t[0];
  if (!programaPermitido(programa)) {
    return { erro: programa.includes("/")
      ? "O comando personalizado precisa de um caminho absoluto (começa com /), sem \"..\"."
      : `\"${programa}\" não está na lista de editores permitidos: use um da lista ou o caminho absoluto do programa.` };
  }
  const resto = t.slice(1);
  const usa = resto.some((x) => x.includes("{file}"));
  const troca = (x) => x.replaceAll("{file}", arquivo).replaceAll("{line}", String(linha ?? 1));
  if (usa) return { programa, args: resto.map(troca) };
  const conhecido = programaDaLista(programa.split("/").pop());
  return { programa, args: [...resto.map(troca), ...(conhecido ? conhecido.abrir(arquivo, linha) : [arquivo])] };
}

/** O programa da lista para o arquivo. */
/** @param {string} id @param {Alvo} alvo */
export function comandoDoPrograma(id, { arquivo, linha = null }) {
  const p = programaDaLista(id);
  if (!p) return { erro: `Editor desconhecido: ${id}.` };
  return { programa: p.bin, args: p.abrir(arquivo, linha) };
}

/** Quem abre quando a pessoa não escolheu: o padrão configurado, senão o primeiro da lista que está instalado. */
export function escolherPadrao(cfg, instalados) {
  if (cfg.padrao === PERSONALIZADO) return cfg.comando ? PERSONALIZADO : null;
  if (cfg.padrao) return cfg.padrao;
  return PROGRAMAS.find((p) => instalados.includes(p.id))?.id ?? null;
}

export const mensagemDeFalta = (id) => {
  const p = programaDaLista(id);
  return p ? `${p.nome} (${p.bin}) não está instalado ou não está no PATH.` : "Nenhum editor externo encontrado: escolha um nas configurações (Editor externo).";
};

/**
 * Resolve o que rodar. `escolha`: um id da lista, "personalizado" ou "padrao". `instalados`: ids (só consultado
 * quando o padrão é automático ou a escolha precisa conferir). `{ erro }` vira mensagem na vista.
 */
/** @param {any} cfg @param {string} escolha @param {string[] | undefined} instalados @param {Alvo} alvo */
export function montarAbertura(cfg, escolha, instalados, alvo) {
  const quem = escolha === "padrao" ? escolherPadrao(cfg, instalados) : escolha;
  if (!quem) return { erro: mensagemDeFalta(null) };
  if (quem === PERSONALIZADO) return analisarComando(cfg.comando, alvo);
  if (instalados && !instalados.includes(quem)) return { erro: mensagemDeFalta(quem) };
  return comandoDoPrograma(quem, alvo);
}

/**
 * Quais programas da lista estão no PATH: um `exec` por programa, todos juntos. O `sh -c` roda só um texto fixo que
 * recebe o nome da lista como argumento posicional (nada vindo da pessoa vira código de shell).
 * @param {(c: string, a: string[], o?: any) => Promise<{ code: number }>} exec
 */
export async function detectarInstalados(exec) {
  const achados = await Promise.all(PROGRAMAS.map((p) =>
    exec("sh", ["-c", 'command -v "$1" >/dev/null 2>&1', "sh", p.bin], { timeout: 4000 }).then((r) => r.code === 0, () => false)));
  return PROGRAMAS.filter((_, i) => achados[i]).map((p) => p.id);
}

/** O botão "Testar" das configurações: o editor que abriria existe? `{ ok, texto }`. */
export async function testar(cfg, exec) {
  const quem = cfg.padrao;
  if (quem === PERSONALIZADO) {
    const a = analisarComando(cfg.comando, { arquivo: "/tmp/teste" });
    if (a.erro) return { ok: false, texto: a.erro };
    const existe = a.programa.includes("/")
      ? await exec("test", ["-x", a.programa], { timeout: 4000 }).then((r) => r.code === 0, () => false)
      : (await detectarInstalados(exec)).includes(programaDaLista(a.programa).id);
    return existe ? { ok: true, texto: `Achei ${a.programa}.` } : { ok: false, texto: `Não achei ${a.programa}.` };
  }
  const instalados = await detectarInstalados(exec);
  const id = escolherPadrao(cfg, instalados);
  if (!id) return { ok: false, texto: mensagemDeFalta(null) };
  return instalados.includes(id) ? { ok: true, texto: `${programaDaLista(id).nome} está instalado.` } : { ok: false, texto: mensagemDeFalta(id) };
}
