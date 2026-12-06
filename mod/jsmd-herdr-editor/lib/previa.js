// As prévias do editor: Markdown e CSV são desenhadas aqui mesmo; imagem e PDF viram um PNG numa pasta da casa
// (`<casa>/data/jsmd-herdr-editor/previa/`), onde o `image()` do app lê. Programa de fora só se existir: o PDF
// usa o Poppler (`pdfinfo` e `pdftoppm`) e a imagem que o app não lê sozinho usa o ImageMagick (`magick`). Sem
// ele, a prévia vira uma mensagem, nunca um erro. Nada de servidor nem de processo que fique de pé.
//
// A classificação, o CSV, `textInfo` e `fileSize` vêm do `preview.js` do Herdr Power Tools (Apache-2.0, commit
// 8e61753), com nomes e textos em português; o resto foi reescrito (ver THIRD_PARTY.md).

// Formatos que o carregador de imagem do app lê sem conversão.
const NATIVAS = /\.(png|jpe?g|gif|webp|svg|bmp|ico)$/i;
// Formatos que só aparecem convertidos pelo ImageMagick.
const CONVERTIDAS = /\.(tiff?|hei[cf]|avif|icns|psd)$/i;
const MAIOR_MIDIA = 50 * 1024 * 1024;

/** "imagem", "pdf", "csv", "markdown" ou null (texto sem prévia). */
export function tipo(caminho) {
  if (NATIVAS.test(caminho) || CONVERTIDAS.test(caminho)) return "imagem";
  if (/\.pdf$/i.test(caminho)) return "pdf";
  if (/\.(csv|tsv)$/i.test(caminho)) return "csv";
  if (/\.(md|markdown|mdx)$/i.test(caminho)) return "markdown";
  return null;
}

/** Imagem e PDF não têm texto: a aba só mostra a prévia. */
export const binario = (t) => t === "imagem" || t === "pdf";

export const MENSAGENS = {
  semPoppler: "A prévia de PDF precisa do Poppler (pdfinfo e pdftoppm), que não está instalado nesta máquina.",
  semMagick: "Esta imagem só aparece convertida pelo ImageMagick (magick), que não está instalado nesta máquina.",
  remota: "Prévia de imagem e PDF só para arquivo desta máquina.",
  grande: "O arquivo passa de 50 MiB: sem prévia.",
  sumiu: "O arquivo não está mais lá.",
};

/** Linhas, caracteres (pontos de código) e fim de linha de um texto. */
export function textInfo(text) {
  const endings = text.match(/\r\n|\n|\r/g) ?? [];
  const kinds = new Set(endings);
  const eol = kinds.size > 1 ? "Fins de linha misturados" : ({ "\r\n": "CRLF", "\n": "LF", "\r": "CR" })[endings[0]];
  const pairs = text.match(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g)?.length ?? 0;
  return { lines: endings.length + 1, chars: text.length - pairs, eol };
}

export function fileSize(size) {
  if (size < 1024) return `${size} B`;
  const units = ["KiB", "MiB", "GiB", "TiB", "PiB"];
  let value = size / 1024, unit = 0;
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit++; }
  return `${Number(value.toFixed(value < 10 ? 1 : 0)).toLocaleString("pt-BR")} ${units[unit]}`;
}

// --- CSV: uma página de linhas e colunas por vez, contando o arquivo inteiro ---

export const CSV_ROWS = 50, CSV_COLS = 24;

function delimiter(text) {
  let quoted = false;
  const counts = new Map([[",", 0], [";", 0], ["\t", 0]]);
  for (const ch of text) {
    if (ch === '"') quoted = !quoted;
    if (quoted) continue;
    if (ch === "\n" || ch === "\r") break;
    if (counts.has(ch)) counts.set(ch, counts.get(ch) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0][0];
}

export function csv(text, page, columnPage = 0) {
  const rows = [];
  const start = page * CSV_ROWS, firstColumn = columnPage * CSV_COLS;
  const bom = text.charCodeAt(0) === 0xFEFF ? 1 : 0, separator = delimiter(text.slice(bom));
  let cells = [], rowCount = 0, columns = 0, col = 0, from = bom;
  let quoted = false, clipped = false, open = false;
  const visible = () => rowCount >= start && rowCount < start + CSV_ROWS;
  const endCell = end => {
    if (visible() && col >= firstColumn && col < firstColumn + CSV_COLS) {
      const sample = csvValue(text.slice(from, Math.min(end, from + 1004)));
      if (sample.length > 500) clipped = true;
      cells.push({ start: from, end, display: sample.slice(0, 500).replace(/[\uD800-\uDBFF]$/, "") });
    }
    col++;
  };
  const endRow = end => {
    endCell(end);
    if (visible()) rows.push({ cells, end, columns: col });
    columns = Math.max(columns, col);
    rowCount++; col = 0; cells = []; open = false;
  };
  for (let i = bom; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') i++;
        else quoted = false;
      }
    } else if (ch === '"' && i === from) {
      quoted = true; open = true;
    } else if (ch === separator) {
      endCell(i); from = i + 1; open = true;
    } else if (ch === "\n" || ch === "\r") {
      endRow(i);
      if (ch === "\r" && text[i + 1] === "\n") i++;
      from = i + 1;
    } else open = true;
  }
  if (open) endRow(text.length);
  return { rows, rowCount, columns, clipped, unclosed: quoted, separator };
}

export function csvValue(raw) {
  if (!raw.startsWith('"')) return raw;
  let closed = false;
  return raw.slice(1).replace(/""|"/g, match => {
    if (closed) return match;
    if (match === '""') return '"';
    closed = true;
    return "";
  });
}

// --- imagem e PDF, por programa de fora ---

/** Largura e altura de um PNG pelo cabeçalho (os 24 primeiros bytes, como `od` os escreve), ou null. */
export function tamanhoDoPng(saidaDoOd) {
  const bytes = String(saidaDoOd).trim().split(/\s+/).map(Number);
  if (bytes.length !== 24 || bytes.slice(0, 8).join(",") !== "137,80,78,71,13,10,26,10") return null;
  const n = (at) => bytes.slice(at, at + 4).reduce((v, b) => 256 * v + b, 0);
  const width = n(16), height = n(20);
  return width && height ? { width, height } : null;
}

/**
 * As prévias de imagem e PDF. `exec` é o do herdr (rejeita quando o programa não existe); `casa()` é a pasta do
 * herdr-app, de onde o `image()` lê. Cada versão ganha um nome novo, para o app não reaproveitar a textura antiga.
 */
export function criarPrevias({ exec, casa }) {
  let serie = 0;
  const pasta = () => `${casa()}/data/jsmd-herdr-editor/previa`;
  const ativo = (arquivo) => arquivo.slice(casa().length + 1);
  let preparada = false;
  const rodar = async (cmd, args, timeout = 8000) => {
    const r = await exec(cmd, args, { timeout });
    if (r.code !== 0) throw new Error(r.stderr.trim().split("\n")[0] || `${cmd} falhou`);
    return r.stdout;
  };
  const preparar = async () => {
    if (preparada) return;
    await rodar("mkdir", ["-p", "--", pasta()], 3000);
    preparada = true;
  };
  // Existe o programa? `exec` rejeita quando não consegue começar: é a falta dele, não um erro.
  const existe = async (cmd) => {
    try {
      const r = await exec("sh", ["-c", 'command -v "$1" >/dev/null', "previa", cmd], { timeout: 3000 });
      return r.code === 0;
    } catch {
      return false;
    }
  };
  const tamanhoDe = async (arquivo) => {
    try {
      return tamanhoDoPng(await rodar("od", ["-An", "-tu1", "-N24", arquivo], 3000));
    } catch {
      return null;
    }
  };
  const bytesDe = async (caminho) => {
    const r = await exec("stat", ["-Lc", "%s", "--", caminho], { timeout: 3000 });
    return r.code === 0 ? Number(r.stdout.trim()) : null;
  };

  return {
    /**
     * A prévia de `caminho`: `{ arquivo, asset, width?, height?, pages?, page? }` ou `{ mensagem }` (falta a
     * ferramenta, arquivo remoto ou grande). Lança só quando a ferramenta existe e falhou.
     * @param {string} caminho
     * @param {{ tipo?: string | null, maquina?: string | null, pagina?: number }} [opcoes]
     */
    async ler(caminho, { tipo: t, maquina = null, pagina = 1 } = {}) {
      if (maquina) return { mensagem: MENSAGENS.remota };
      const bytes = await bytesDe(caminho);
      if (bytes === null) return { mensagem: MENSAGENS.sumiu };
      if (bytes > MAIOR_MIDIA) return { mensagem: MENSAGENS.grande };
      if (t === "pdf") {
        if (!(await existe("pdfinfo")) || !(await existe("pdftoppm"))) return { mensagem: MENSAGENS.semPoppler };
        const info = await rodar("pdfinfo", ["--", caminho]);
        const pages = Number(/^Pages:\s+(\d+)/m.exec(info)?.[1]);
        if (!pages) throw new Error("Este PDF não tem páginas");
        const page = Math.max(1, Math.min(pages, pagina));
        await preparar();
        const prefixo = `${pasta()}/pdf-${++serie}-${page}`;
        await rodar("pdftoppm", ["-f", String(page), "-l", String(page), "-scale-to", "1600", "-singlefile", "-png", caminho, prefixo], 20000);
        const arquivo = `${prefixo}.png`;
        return { arquivo, asset: ativo(arquivo), pages, page, ...(await tamanhoDe(arquivo)) };
      }
      await preparar();
      if (NATIVAS.test(caminho)) {
        const ext = caminho.slice(caminho.lastIndexOf(".") + 1).toLowerCase();
        const arquivo = `${pasta()}/img-${++serie}.${ext}`;
        await rodar("cp", ["--", caminho, arquivo], 10000);
        return { arquivo, asset: ativo(arquivo), ...(ext === "png" ? await tamanhoDe(arquivo) : {}) };
      }
      if (!(await existe("magick"))) return { mensagem: MENSAGENS.semMagick };
      const arquivo = `${pasta()}/img-${++serie}.png`;
      await rodar("magick", [`${caminho}[0]`, "-resize", "2400x2400>", arquivo], 15000);
      return { arquivo, asset: ativo(arquivo), ...(await tamanhoDe(arquivo)) };
    },
    /** Apaga o PNG de uma prévia que saiu de uso. */
    async descartar(previa) {
      if (previa?.arquivo) await exec("rm", ["-f", "--", previa.arquivo], { timeout: 3000 }).catch(() => {});
    },
  };
}
