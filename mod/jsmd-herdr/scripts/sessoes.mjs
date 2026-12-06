// Lista as sessões de Claude e Codex de uma pasta, para o menu "+" (vista `novo`). Node 18+, só módulos do núcleo.
// Uso: node sessoes.mjs <pasta> [--max N] [--sem-codex] (sem o plugin do Codex, só as do Claude). Lê a casa do usuário (HOME). Imprime um JSON pequeno em stdout:
//   { "claude": [{ id, titulo, quando }], "codex": [...], "cortado": bool }
// `quando` é o mtime em ms. Só lê o começo e o fim de cada arquivo; nunca devolve o conteúdo das conversas, só o título.
// Tolerante: pasta ou arquivo que falta, linha que não é JSON ou formato novo são ignorados.
import { closeSync, openSync, readSync, readdirSync, statSync, fstatSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const CABECA = 256 * 1024;
const CAUDA = 64 * 1024;
const TITULO = 120;
const LIMITE_BYTES = 900 * 1024;
const VARRIDOS_DO_CODEX = 600;

function ler(caminho, inicio, tamanho) {
  let fd;
  try {
    fd = openSync(caminho, "r");
    const total = fstatSync(fd).size;
    const de = Math.max(0, Math.min(inicio, total));
    const n = Math.min(tamanho, total - de);
    const buf = Buffer.alloc(n);
    readSync(fd, buf, 0, n, de);
    return { texto: buf.toString("utf8"), total };
  } catch {
    return null;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

const linhas = (texto, descartarPrimeira = false, descartarUltima = false) => {
  const l = texto.split("\n");
  if (descartarPrimeira) l.shift();
  if (descartarUltima) l.pop();
  const out = [];
  for (const s of l) {
    if (!s.startsWith("{")) continue;
    try { out.push(JSON.parse(s)); } catch { /* linha cortada ou lixo */ }
  }
  return out;
};

const limpar = (s) => String(s).replace(/\s+/g, " ").trim().slice(0, TITULO);

/** O texto de uma mensagem de usuário que vale como título; null se for ruído (comando, contexto injetado). */
function textoDeUsuario(conteudo) {
  const t = typeof conteudo === "string" ? conteudo
    : Array.isArray(conteudo) ? conteudo.map((p) => (p && typeof p.text === "string" ? p.text : "")).join(" ") : "";
  const s = limpar(t);
  return s && !s.startsWith("<") && !s.startsWith("# AGENTS.md") && !s.startsWith("[Image") ? s : null;
}

export function sessaoDoClaude(caminho, mtime) {
  const cabeca = ler(caminho, 0, CABECA);
  if (!cabeca) return null;
  const id = caminho.replace(/^.*\//, "").replace(/\.jsonl$/, "");
  let nome = null, ai = null, primeira = null;
  for (const o of linhas(cabeca.texto, false, cabeca.total > CABECA)) {
    if (typeof o.customTitle === "string") nome = o.customTitle;
    if (o.type === "ai-title" && typeof o.aiTitle === "string") ai = o.aiTitle;
    if (primeira === null && o.type === "user" && !o.isMeta && !o.isSidechain) primeira = textoDeUsuario(o.message?.content);
  }
  if (cabeca.total > CABECA) {
    const cauda = ler(caminho, cabeca.total - CAUDA, CAUDA);
    for (const o of cauda ? linhas(cauda.texto, true) : []) {
      if (typeof o.customTitle === "string") nome = o.customTitle;
      if (o.type === "ai-title" && typeof o.aiTitle === "string") ai = o.aiTitle;
    }
  }
  if (primeira === null && nome === null && ai === null) return null; // nada que valha retomar
  return { id, titulo: limpar(nome ?? ai ?? primeira ?? ""), quando: mtime };
}

export function sessaoDoCodex(caminho, mtime, pasta) {
  const cabeca = ler(caminho, 0, CABECA);
  if (!cabeca) return null;
  const todas = linhas(cabeca.texto, false, cabeca.total > CABECA);
  const meta = todas.find((o) => o.type === "session_meta")?.payload;
  if (!meta || typeof meta.id !== "string" || meta.cwd !== pasta) return null;
  if (meta.thread_source && meta.thread_source !== "user") return null;
  let primeira = null;
  for (const o of todas) {
    const p = o.payload;
    if (o.type === "response_item" && p?.type === "message" && p.role === "user") {
      primeira = textoDeUsuario(p.content);
      if (primeira) break;
    }
  }
  return { id: meta.id, titulo: limpar(primeira ?? ""), quando: mtime };
}

const listar = (pasta) => {
  try {
    return readdirSync(pasta, { withFileTypes: true });
  } catch {
    return [];
  }
};
const mtimeDe = (caminho) => {
  try { return Math.floor(statSync(caminho).mtimeMs); } catch { return null; }
};

export function doClaude(casa, pasta, max) {
  const dir = join(casa, ".claude", "projects", pasta.replace(/[^a-zA-Z0-9]/g, "-"));
  const arquivos = listar(dir).filter((d) => d.isFile() && d.name.endsWith(".jsonl"))
    .map((d) => ({ caminho: join(dir, d.name), mtime: mtimeDe(join(dir, d.name)) })).filter((a) => a.mtime !== null)
    .sort((a, b) => b.mtime - a.mtime);
  const lista = [];
  for (const a of arquivos) {
    if (lista.length >= max) return { lista, cortado: true };
    const s = sessaoDoClaude(a.caminho, a.mtime);
    if (s) lista.push(s);
  }
  return { lista, cortado: false };
}

export function doCodex(casa, pasta, max) {
  const raiz = join(casa, ".codex", "sessions");
  const desc = (xs) => xs.map((d) => d.name).sort().reverse();
  const lista = [];
  let varridos = 0;
  for (const a of desc(listar(raiz).filter((d) => d.isDirectory() && /^\d{4}$/.test(d.name))))
    for (const m of desc(listar(join(raiz, a)).filter((d) => d.isDirectory())))
      for (const d of desc(listar(join(raiz, a, m)).filter((x) => x.isDirectory())))
        for (const f of desc(listar(join(raiz, a, m, d)).filter((x) => x.isFile() && /^rollout-.*\.jsonl$/.test(x.name)))) {
          if (lista.length >= max || varridos >= VARRIDOS_DO_CODEX) return { lista: lista.sort((x, y) => y.quando - x.quando), cortado: true };
          varridos++;
          const caminho = join(raiz, a, m, d, f);
          const mtime = mtimeDe(caminho);
          const s = mtime === null ? null : sessaoDoCodex(caminho, mtime, pasta);
          if (s) lista.push(s);
        }
  return { lista: lista.sort((x, y) => y.quando - x.quando), cortado: false };
}

/** `comCodex: false` (sem o plugin do Codex, D79): nem olha as sessões do Codex. */
export function montar(casa, pasta, max = 20, { comCodex = true } = {}) {
  const pastaLimpa = pasta.length > 1 ? pasta.replace(/\/+$/, "") : pasta;
  const c = doClaude(casa, pastaLimpa, max);
  const x = comCodex ? doCodex(casa, pastaLimpa, max) : { lista: [], cortado: false };
  const saida = { claude: c.lista, codex: x.lista, cortado: c.cortado || x.cortado };
  // Garante abaixo de 1 MiB: tira as mais velhas até caber.
  while (JSON.stringify(saida).length > LIMITE_BYTES && (saida.claude.length || saida.codex.length)) {
    (saida.claude.length >= saida.codex.length ? saida.claude : saida.codex).pop();
    saida.cortado = true;
  }
  return saida;
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const pasta = process.argv[2];
  const i = process.argv.indexOf("--max");
  const max = i > 0 ? Math.max(1, Math.min(100, Number(process.argv[i + 1]) || 20)) : 20;
  if (!pasta) {
    process.stderr.write("uso: node sessoes.mjs <pasta> [--max N] [--sem-codex]\n");
    process.exit(2);
  }
  process.stdout.write(JSON.stringify(montar(homedir(), pasta, max, { comCodex: !process.argv.includes("--sem-codex") })));
}
