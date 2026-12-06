// O editor do AgentShift: uma aba central do herdr-app com os arquivos abertos numa faixa de abas, rascunho que
// sobrevive a reinício, busca e troca, vários cursores (os do `Editor` nativo: alt-clique, ctrl-alt-cima/baixo),
// mover, duplicar e comentar linhas, atalhos de Markdown, prévia de Markdown, CSV, imagem e PDF, e marcas do que
// mudou desde o último commit. Adaptado do `file-editor` do Herdr Power Tools (Apache-2.0, commit 8e61753); o que
// mudou está no THIRD_PARTY.md e o contrato de abertura no README.md desta pasta.
//
// Como abre: `run("tab.new", { mod: "agentshift-editor", props: { id, caminho, linha?, coluna?, maquina? } })`. O
// `id` é nosso (o `tab.new` não devolve o da aba) e dá nome ao arquivo do estado,
// `<casa>/data/agentshift-editor/<id>.json`: as abas abertas e o texto não salvo de cada uma. Num editor já aberto,
// o pedido vai em `shared("agentshift-editor.pedido")` (ver `lib/links.js`), ou pelo comando `abrir:<caminho>[:linha]`.
//
// Orçamento (plano 4.1): nada lê com a aba escondida. A cópia só lê e vigia depois de desenhar (`lib/presenca.js`);
// escondida, solta a vigia. O arquivo à mostra é relido quando a pasta dele muda (`watchFolder` pelo alocador do
// mod, teto 4), quando o texto ganha o teclado e quando a aba dele é mostrada; nada de tique periódico.
import { View, div, image } from "gpui-kit";
import { v_flex, h_flex, Editor, EditorState, InputState, Input, TextView, v_virtual_list, Scrollbar } from "gpui-base";
import { props, shared, readTextFile, writeTextFile, exec, theme, settings, nextCommand, notify, keys, checking, panes, focused, spaces, run, appHome } from "herdr";
import * as edit from "./lib/edit.js";
import * as diff from "./lib/diff.js";
import * as previas from "./lib/previa.js";
import { criarGuarda, desserializar, nomeDoArquivo as arquivoDoEstado, serializar } from "./lib/estado.js";
import { criarDespertador } from "./lib/despertador.js";
import { criarPresenca } from "./lib/presenca.js";
import { vigias } from "./lib/vigias-do-mod.js";
import { publicar } from "./lib/publicar.js";
import { MOD, PEDIDO, lerAbrir, pedidoPara } from "./lib/links.js";
import { assinatura, dica, ligacoes } from "./lib/teclas.js";

const TITULO = "Editor";
// Arquivo maior que isto não abre: vira aviso (o `readTextFile` lê até 1 MiB).
export const MAIOR = 1024 * 1024;
// Quanto depois da última tecla o rascunho vai para o arquivo do estado.
const GUARDAR_APOS = 1000;
// Quanto depois de uma tecla as marcas e a contagem são refeitas, e o menor intervalo entre duas leituras do HEAD.
const MARCAR_APOS = 200, HEAD_EVERY = 2000;
const RULER = 8, MARK = 4;
const SIZE = 13;
const textSize = () => Number(settings()?.font_size) || SIZE;
const rowHeight = (zoom, size) => Math.round(size * 1.618034 * zoom) / zoom;
const NO_MARKS = { marks: [], lines: 1 };
const AROUND = 3, MOVE_AFTER = 40;
const GOAL_FOR = 3000;
const REFOCUS = 300, REFOCUS_SOON = 60;
const CSV_WIDTH = 150, CSV_GUTTER = 52, CSV_ROW = 27;
const LIT_MOST = 300;
const LANG = { ts: "js", tsx: "js", mts: "js", cts: "js", jsx: "js", mjs: "js", cjs: "js", toml: "yaml", jsonc: "json", svelte: "html", vue: "html", markdown: "md", mdx: "md" };

const base = (path) => path.slice(path.lastIndexOf("/") + 1);
const pastaDe = (path) => path.slice(0, path.lastIndexOf("/")) || "/";
const same = (a, b) => Boolean(a && b) && a.start === b.start && a.end === b.end;
const idOf = (path, on) => `${on ?? ""}\n${path}`;
const tint = (color, alpha) => (/^#[0-9a-f]{6}$/i.test(color ?? "") ? color + alpha : color);
const indentOf = (d) => edit.indent(d.text, d.name);
const linkModifier = (e) => e.modifiers?.control && !e.modifiers?.alt && !e.modifiers?.shift;

// As teclas ligadas por último (o mapa é do app, não de uma cópia).
let ligadas = null;

export default class EditorDoAgentShift extends View {
  init(_props, cx) {
    const p = props() ?? {};
    // O `cx` de uma chamada morre com ela: o aviso da vigia e o `change` sem `cx` acordam a vista por aqui.
    this.despertador = criarDespertador();
    this.id = typeof p.id === "string" && p.id ? p.id : null;
    const caminho = typeof p.caminho === "string" && p.caminho.startsWith("/") ? p.caminho : null;
    this.inicial = caminho ? { caminho, maquina: typeof p.maquina === "string" ? p.maquina : null, linha: Number(p.linha) || null, coluna: Number(p.coluna) || null } : null;
    this.docs = [];
    this.active = null;
    this.closing = null;
    this.serial = 0;
    this.restaurado = false;
    this.restaurando = null;
    this.visto = undefined;
    this.vigia = null;
    this.handle = cx.focus_handle();
    this.find = { open: false, replacing: false, cs: false, regex: false, matches: [], at: -1, error: null, focused: null };
    this.query = InputState.new({ placeholder: "Buscar" });
    this.to = InputState.new({ placeholder: "Trocar por" });
    this.query.on("change", (_e, cx) => { this.search(true); cx?.notify(); });
    this.query.on("submit", (e, cx) => { if (e?.secondary) this.goTo(cx); else this.step(e?.shift ? -1 : 1); cx?.notify(); });
    this.to.on("submit", (_e, cx) => { this.replaceOne(); cx?.notify(); });
    for (const [name, input] of [["query", this.query], ["to", this.to]]) {
      input.on("focus", (_e, cx) => { this.find.focused = name; cx?.notify(); });
      input.on("blur", (_e, cx) => { if (this.find.focused === name) this.find.focused = null; cx?.notify(); });
    }
    const nome = arquivoDoEstado(this.id);
    const pasta = `${appHome()}/data/agentshift-editor`;
    this.guarda = nome ? criarGuarda({
      caminho: `${pasta}/${nome}`,
      ler: (c) => readTextFile(c),
      escrever: (c, t, esperado) => writeTextFile(c, t, esperado),
      preparar: async () => {
        const r = await exec("mkdir", ["-p", "--", pasta], { timeout: 3000 });
        if (r.code !== 0) throw new Error(r.stderr);
      },
    }) : null;
    this.previas = previas.criarPrevias({ exec, casa: appHome });
    this.voltou = false;
    this.presenca = criarPresenca({ aoVoltar: () => { this.voltou = true; }, aoEsconder: () => this.escondeu() });
    if (checking()) return;
    this.presenca.armar(cx);
    this.despertador.armar(cx);
    this.ligar(cx);
    cx.spawn(async (cx) => {
      for (;;) { const c = await nextCommand(); this.comando(c, cx); cx.notify(); }
    });
  }

  // As teclas do editor (lib/teclas.js). Não do render: lá a plataforma recusa.
  ligar(cx) {
    const agora = assinatura(keys());
    if (agora === ligadas) return;
    try { cx.bind_keys(ligacoes(MOD)); } catch (e) { console.log(`${MOD}: as teclas não foram instaladas: ${e}`); }
    ligadas = agora;
  }

  // A cópia apareceu: a primeira vez restaura (quem chama espera, para o `cx` da tarefa durar); depois, relê o
  // arquivo à mostra (pode ter mudado escondido).
  aoVoltar(cx) {
    if (!this.restaurado) return this.restaurar(cx);
    const d = this.doc();
    if (d) { this.look(d, cx); this.head(d, cx); }
    this.vigiar();
  }

  // A cópia sumiu (duas batidas sem desenho): solta a vigia e guarda o que há.
  escondeu() {
    this.vigia?.h.soltar();
    this.vigia = null;
    if (this.restaurado) this.store();
  }

  async close() {
    this.despertador.soltar();
    this.vigia?.h.soltar();
    this.vigia = null;
    if (this.restaurado) await this.store();
    await Promise.all(this.docs.map((d) => this.previas.descartar(d.media)));
  }

  // A pasta do arquivo à mostra fica vigiada enquanto a cópia está à mostra. Outra máquina: sem vigia.
  vigiar() {
    const d = this.doc();
    const pasta = d && !d.on ? pastaDe(d.path) : null;
    if (this.vigia?.pasta === pasta) return;
    this.vigia?.h.soltar();
    this.vigia = pasta ? { pasta, h: vigias.alocar(this, pasta, (lote) => this.mudouNaPasta(pasta, lote), () => this.despertador.acordar()) } : null;
  }

  // A vigia avisou: o render relê (a cópia pode estar escondida; aí lê quando voltar).
  mudouNaPasta(pasta, lote) {
    for (const d of this.docs) {
      if (d.on || pastaDe(d.path) !== pasta) continue;
      if (lote.includes(d.path) || lote.includes(pasta)) d.needsLook = true;
    }
    this.despertador.acordar();
  }

  doc() { return this.docs.find((d) => d.id === this.active) ?? null; }

  editable() {
    const d = this.doc();
    return d && d.state && !d.readonly && !d.preview ? d : null;
  }

  // O que vai para o arquivo do estado: as abas e o texto não salvo de cada uma.
  estado() {
    return serializar({
      ativo: this.active,
      abas: this.docs.map((d) => ({
        caminho: d.path, maquina: d.on, previa: d.preview, quebra: d.wrap, fixa: d.pinned, temporaria: d.temporary,
        ...(d.dirty ? { rascunho: d.text, base: d.base } : {}),
      })),
    });
  }

  store() { return this.guarda?.guardar(this.estado()) ?? Promise.resolve(); }

  stash(cx) {
    if (this.stashing) return;
    this.stashing = true;
    cx.timer.after(GUARDAR_APOS, () => { this.stashing = false; this.store(); });
  }

  // O que este editor guardou; sem nada guardado, o arquivo dos props. Só uma vez, e já à mostra.
  restaurar(cx) {
    this.restaurando ??= (async () => {
      const kept = desserializar(await this.guarda?.carregar().catch(() => null));
      if (kept) {
        for (const o of kept.abas) {
          this.load({ path: o.caminho, on: o.maquina, preview: o.previa, wrap: o.quebra, pinned: o.fixa, temporary: o.temporaria,
            ...(typeof o.rascunho === "string" ? { draft: o.rascunho, base: o.base } : {}) }, cx, false);
        }
        if (this.docs.some((d) => d.id === kept.ativo)) this.active = kept.ativo;
      } else if (this.inicial) {
        const { caminho, maquina, linha, coluna } = this.inicial;
        const at = coluna ? coluna - 1 : 0;
        this.load({ path: caminho, on: maquina, select: linha ? { line: linha, start: at, end: at } : null }, cx);
      }
      this.restaurado = true;
      const d = this.doc();
      if (d && !d.loaded) this.carregar(d, cx);
      this.vigiar();
      cx.notify();
    })();
    return this.restaurando;
  }

  // Abre `o.path`, ou mostra a aba dele se já está aberta. `o.draft`: o rascunho guardado ({ draft, base }).
  load(o, cx, show = true) {
    const id = idOf(o.path, o.on);
    let d = this.docs.find((d) => d.id === id);
    if (show) cx.timer.after(REFOCUS, () => { if (this.active === id && !this.find.focused) this.focus(); }); // varredura: espera única
    if (d) {
      if (show) {
        if (!o.temporary) d.temporary = false;
        if (o.select) d.select = o.select;
        this.show(d, cx);
        if (d.state && o.select) this.revealSoon(d, cx);
      }
      return d;
    }
    const draft = typeof o.draft === "string" ? o.draft : null;
    d = {
      id, n: ++this.serial, path: o.path, on: o.on ?? null, name: base(o.path), kind: previas.tipo(o.path),
      state: null, loaded: false, select: o.select ?? null,
      base: o.base ?? null, text: draft ?? "", prev: draft ?? "", draft,
      dirty: draft !== null && draft !== (o.base ?? null), readonly: null, preview: Boolean(o.preview), error: null,
      bytes: null, stats: null, media: null, mediaError: null, page: 1, csvPage: 0, csvColumnPage: 0,
      wrap: o.wrap !== false, pinned: Boolean(o.pinned), temporary: o.temporary === true && !o.pinned && draft === null,
      place: null, picked: "", notice: null, disk: null, saving: false, looking: false,
      head: null, oid: null, diff: NO_MARKS, drawn: "", stale: false, marking: false, cost: 0, heading: false, headAt: 0,
    };
    d.markdown = d.kind === "markdown";
    d.preview = Boolean(d.kind && !previas.binario(d.kind) && d.preview);
    const previous = d.temporary && this.docs.find((file) => file.temporary);
    if (previous?.state && !previous.readonly) this.changed(previous, cx);
    if (previous?.temporary && !previous.dirty && !previous.saving) {
      this.docs.splice(this.docs.indexOf(previous), 1, d);
      if (this.closing?.back === previous) this.closing.back = d;
      this.releaseDoc(previous);
    } else this.docs.push(d);
    this.labels = null;
    if (show || !this.active) { this.active = id; this.found(); }
    if (show) { this.store(); this.carregar(d, cx); this.vigiar(); }
    return d;
  }

  // Lê o arquivo de uma aba (uma vez; depois, `look`). Acima de 1 MiB, um aviso no lugar do texto.
  carregar(d, cx) {
    if (d.loaded) return;
    d.loaded = true;
    if (previas.binario(d.kind)) { this.refreshPreview(d, cx); return; }
    const draft = d.draft;
    cx.spawn(async (cx) => {
      try {
        if (!d.on) {
          const r = await exec("stat", ["-Lc", "%s", "--", d.path], { timeout: 3000 }).catch(() => null);
          const bytes = r?.code === 0 ? Number(r.stdout.trim()) : null;
          if (bytes !== null) d.bytes = bytes;
          if (bytes > MAIOR) { d.error = `O arquivo tem ${previas.fileSize(bytes)}: o editor abre até 1 MiB.`; return; }
        }
        let text;
        try { text = await readTextFile(d.path, { on: d.on }); }
        catch { d.error = "O arquivo não pôde ser lido: passa de 1 MiB ou não é texto."; return; }
        if (!this.docs.includes(d)) return;
        if (text === null && draft === null) { d.error = "O arquivo não está mais lá."; return; }
        if (text?.includes("\0")) { d.error = "Arquivo binário: não há texto para mostrar."; return; }
        if ((text?.length ?? 0) > MAIOR) { d.error = "O arquivo passa de 1 MiB: o editor abre até 1 MiB."; return; }
        // Outra máquina: só leitura (a gravação lá não entrou; ver README).
        d.readonly = d.on ? `Arquivo de ${d.on}: só leitura neste editor.` : null;
        const shown = draft ?? text;
        d.base = draft !== null ? d.base : text;
        d.text = d.prev = shown;
        this.textStats(d);
        d.dirty = draft !== null && draft !== d.base;
        if (draft !== null && text !== d.base) { if (text === null) { d.base = null; d.notice = "gone"; } else { d.notice = "changed"; d.disk = text; } }
        const t = theme(), ext = d.name.includes(".") ? d.name.split(".").pop().toLowerCase() : "txt";
        const indent = indentOf(d);
        d.state = EditorState.new({
          language: LANG[ext] ?? ext, value: shown, readonly: Boolean(d.readonly), soft_wrap: d.wrap,
          ...(typeof settings().font_family === "string" ? { font_family: settings().font_family } : {}),
          font_size: textSize(), tab_size: indent.size, hard_tabs: indent.hard,
          syntax: {
            keyword: t.ansi5, string: t.ansi2, comment: t.dim, function: t.ansi4, type: t.ansi3, number: t.ansi1, constant: t.ansi6,
            heading: t.ansi5, list: t.ansi5, code: t.ansi2, quote: t.dim, link: t.ansi4, strong: t.ansi3, emphasis: t.ansi6,
          },
        });
        d.state.on("change", (_e, cx) => this.changed(d, cx));
        d.state.on("submit", (e, cx) => this.entered(d, e, cx));
        d.state.on("focus", (_e, cx) => { this.look(d, cx); this.head(d, cx); });
        if (this.active === d.id) { this.found(); this.focus(); }
        if (d.select) this.revealSoon(d, cx);
        this.head(d, cx);
      } catch (e) {
        d.error = "O arquivo não pôde ser mostrado.";
        console.log(`${MOD}: ${d.path}: ${e}`);
      } finally {
        cx.notify();
      }
    });
  }

  // O lugar pedido (`d.select`) é mostrado um instante depois: o texto precisa estar desenhado.
  revealSoon(d, cx) {
    const select = d.select;
    d.select = null;
    cx.timer.after(REFOCUS_SOON, (cx) => { if (this.active === d.id) this.reveal(d, select, cx); }); // varredura: espera única
  }

  focus() {
    const d = this.doc();
    if (d?.state && !d.preview) d.state.focus();
    else this.handle.focus();
  }

  // `cx` falta quando o `change` vem de um `replace` do próprio mod: o que pede `cx` vai pelo despertador.
  changed(d, cx) {
    if (!this.docs.includes(d) || !d.state) return;
    const text = d.state.value();
    if (text === d.text) return;
    d.prev = d.text;
    d.text = text;
    const dirty = !d.readonly && text !== d.base;
    if (dirty) d.temporary = false;
    const searching = this.find.open && d.id === this.active;
    if (searching) this.search(false);
    const comCx = (f) => (cx ? f(cx) : this.despertador.acordar(f));
    if (dirty !== d.dirty || searching) { d.dirty = dirty; comCx((cx) => cx.notify()); }
    if (!d.readonly) comCx((cx) => this.stash(cx));
    comCx((cx) => this.remark(d, cx));
  }

  entered(d, e, cx) {
    if (!d.markdown || d.readonly || e?.shift || e?.secondary) return;
    const sel = d.state.selected_range();
    if (sel.start !== sel.end) return;
    this.apply(d, edit.continued(d.prev, d.text, sel.start));
    if (cx) cx.notify();
    else this.despertador.acordar();
  }

  apply(d, r) {
    if (!r || !d?.state) return false;
    if (r.range) { d.state.set_selected_range(r.range); d.state.replace(r.insert); }
    if (r.select) d.state.set_selected_range(r.select);
    return true;
  }

  // Relê o arquivo: mudança de fora aparece na hora quando nada está por salvar aqui, e vira pergunta quando está.
  look(d, cx) {
    if (!d) return;
    if (previas.binario(d.kind)) return this.refreshPreview(d, cx);
    if (!d.state || d.looking || d.saving || d.notice === "changed") return;
    const path = d.path;
    d.looking = true;
    cx.spawn(async (cx) => {
      try {
        const text = await readTextFile(path, { on: d.on });
        if (!this.docs.includes(d) || d.path !== path || d.saving) return;
        if (text === null) {
          if (d.base !== null && !d.readonly) { d.base = null; d.dirty = true; d.temporary = false; d.notice = "gone"; this.store(); cx.notify(); }
          return;
        }
        if (text === d.base || text.includes("\0") || text.length > MAIOR) return;
        if (d.dirty && d.text !== text) { d.notice = "changed"; d.disk = text; }
        else {
          this.take(d, text, cx);
          if (d.goal && Date.now() - d.goal.at < GOAL_FOR && this.active === d.id) this.reveal(d, d.goal.select, cx);
        }
        cx.notify();
      } catch { /* ilegível por ora: a próxima leitura tenta de novo */ }
      finally { d.looking = false; }
    });
  }

  // Imagem e PDF: um PNG por programa de fora (lib/previa.js). A falta do programa é mensagem, não erro.
  refreshPreview(d, cx, force = false) {
    if (!this.docs.includes(d) || !previas.binario(d.kind)) return;
    if (d.previewJob) { d.previewAgain = true; return; }
    const job = d.previewJob = { path: d.path };
    const old = d.media;
    if (force) d.mediaError = null;
    cx.spawn(async (cx) => {
      try {
        const r = await this.previas.ler(d.path, { tipo: d.kind, maquina: d.on, pagina: d.page });
        if (d.previewJob !== job || !this.docs.includes(d) || d.path !== job.path) { await this.previas.descartar(r); return; }
        if (r.mensagem) { d.media = null; d.mediaError = r.mensagem; }
        else { d.media = r; d.mediaError = null; if (r.page) d.page = r.page; }
        if (old && old.arquivo !== r.arquivo) await this.previas.descartar(old);
      } catch (e) {
        if (d.previewJob === job) d.mediaError = `A prévia falhou: ${String(e?.message ?? e)}`;
      } finally {
        if (d.previewJob === job) {
          d.previewJob = null;
          if (d.previewAgain) { d.previewAgain = false; this.refreshPreview(d, cx, true); }
          cx.notify();
        }
      }
    });
  }

  textStats(d) {
    d.stats = previas.textInfo(d.text);
    if (d.kind === "csv") this.loadCsv(d);
    if (d.kind === "markdown" && d.markdownSource !== d.text) { d.markdownSource = d.text; d.markdownLinks = edit.markdownLinks(d.text); }
  }

  loadCsv(d) {
    if (d.csv?.text === d.text && d.csv.page === d.csvPage && d.csv.columnPage === d.csvColumnPage) return;
    let result = previas.csv(d.text, d.csvPage, d.csvColumnPage);
    const lastRowPage = Math.max(0, Math.ceil(result.rowCount / previas.CSV_ROWS) - 1);
    const lastColumnPage = Math.max(0, Math.ceil(result.columns / previas.CSV_COLS) - 1);
    if (d.csvPage > lastRowPage || d.csvColumnPage > lastColumnPage) {
      d.csvPage = Math.min(d.csvPage, lastRowPage);
      d.csvColumnPage = Math.min(d.csvColumnPage, lastColumnPage);
      result = previas.csv(d.text, d.csvPage, d.csvColumnPage);
    }
    for (const row of result.rows) for (const cell of row.cells) cell.label = cell.display.replace(/\r\n|\r|\n/g, " ↵ ");
    d.csv = { ...result, text: d.text, page: d.csvPage, columnPage: d.csvColumnPage };
  }

  previewPage(d, step, cx) {
    if (!d || d.previewJob) return;
    if (d.kind === "pdf" && d.media) {
      d.page = Math.max(1, Math.min(d.media.pages, d.media.page + step));
      if (d.page !== d.media.page) this.refreshPreview(d, cx);
    }
    if (d.kind === "csv" && d.preview && d.csv) {
      d.csvPage = Math.max(0, Math.min(Math.ceil(d.csv.rowCount / previas.CSV_ROWS) - 1, d.csvPage + step));
      this.loadCsv(d);
    }
  }

  csvColumns(d, step) {
    const last = Math.max(0, Math.ceil(d.csv.columns / previas.CSV_COLS) - 1);
    d.csvColumnPage = Math.max(0, Math.min(last, d.csvColumnPage + step));
    this.loadCsv(d);
  }

  // O texto do disco vira o do editor.
  take(d, text, cx) {
    const sel = d.state.selected_range();
    d.base = d.text = d.prev = text;
    this.textStats(d);
    d.dirty = false; d.notice = null; d.disk = null;
    d.state.set_value(text);
    const indent = indentOf(d);
    d.state.set_tab_size(indent.size, indent.hard);
    d.place = null;
    const at = Math.min(sel.start, text.length);
    d.state.set_selected_range({ start: at, end: at });
    if (this.find.open && d.id === this.active) this.search(false);
    this.mark(d);
    this.store();
  }

  // O arquivo como o último commit o tem, quando o git tem outro nome para ele: as linhas que diferem ganham marca.
  head(d, cx) {
    if (!d?.state || d.readonly || d.heading || Date.now() - d.headAt < HEAD_EVERY) return;
    d.heading = true; d.headAt = Date.now();
    const path = d.path, here = () => this.docs.includes(d) && d.path === path;
    const git = (...args) => exec("git", args, { cwd: pastaDe(path), on: d.on, timeout: 10000 });
    cx.spawn(async (cx) => {
      try {
        const at = await git("rev-parse", "--verify", "--quiet", `HEAD:./${d.name}`);
        const oid = at.code === 0 ? at.stdout.trim() : null;
        if (!here() || oid === d.oid) return;
        let text = null;
        if (oid) {
          const blob = await git("cat-file", "blob", oid);
          if (!here() || blob.code !== 0) return;
          if (!blob.stdout.includes("\0") && blob.stdout.length <= MAIOR) text = blob.stdout;
        }
        d.oid = oid; d.head = text;
        if (this.mark(d)) cx.notify();
      } catch { /* sem git, ou a máquina sumiu: a próxima leitura tenta de novo */ }
      finally { d.heading = false; }
    });
  }

  mark(d) {
    const began = Date.now();
    d.stale = false;
    d.diff = d.head === null ? NO_MARKS : diff.compare(d.head, d.text);
    d.cost = Date.now() - began;
    const now = JSON.stringify(d.diff), differs = now !== d.drawn;
    d.drawn = now;
    return differs;
  }

  // Depois de uma rajada de teclas: as marcas e a contagem de linhas.
  remark(d, cx) {
    d.stale = true;
    if (d.marking) return;
    d.marking = true;
    cx.timer.after(MARCAR_APOS, (cx) => { // varredura: espera única (junta uma rajada de teclas)
      d.marking = false;
      if (!this.docs.includes(d)) return;
      this.textStats(d);
      if (d.head !== null) this.mark(d);
      cx.notify();
    });
  }

  change(by, mark, cx) {
    const d = this.doc();
    if (!d?.state || d.preview) return;
    if (d.stale) this.mark(d);
    const m = mark ?? diff.next(d.diff.marks, edit.position(d.text, d.state.selected_range().start).line - 1, by);
    if (!m) return;
    const text = d.text, lines = d.diff.lines;
    const at = (line) => { const o = diff.range(text, { line: Math.max(0, Math.min(lines - 1, line)), count: 0 }).start; return { start: o, end: o }; };
    this.travel(d, [at(m.line + m.count + AROUND), at(m.line - AROUND), diff.range(text, m)], cx);
  }

  // O cursor passa por `moves`, um quadro ou dois de distância: o editor só rola até onde o começo da seleção pede.
  travel(d, moves, cx) {
    const text = d.text;
    const turn = this.turn = (this.turn ?? 0) + 1;
    const move = (i, cx) => {
      if (turn !== this.turn || this.doc() !== d || d.text !== text) return;
      d.state.set_selected_range(moves[i]);
      if (i + 1 < moves.length) cx.timer.after(MOVE_AFTER, (cx) => move(i + 1, cx)); // varredura: espera única
    };
    move(0, cx);
    d.state.focus();
  }

  // Mostra `select` ({ line de 1, start, end na linha }): selecionado e trazido à vista.
  reveal(d, select, cx) {
    const line = Math.floor(Number(select?.line)) - 1;
    if (!d?.state || !(line >= 0)) return;
    d.goal = { select, at: d.goal?.select === select ? d.goal.at : Date.now() };
    const text = d.text, whole = diff.range(text, { line, count: 1 });
    const within = (n) => Math.max(whole.start, Math.min(whole.end, whole.start + (Number(n) || 0)));
    const range = { start: within(select.start), end: within(select.end) };
    if (d.preview) { this.unpreview(d, range, cx); cx.notify(); return; }
    this.bring(d, range, cx);
  }

  bring(d, range, cx) {
    const text = d.text, end = text.length;
    const sel = { start: Math.min(range.start, end), end: Math.min(range.end, end) };
    const line = edit.position(text, sel.start).line - 1;
    const at = (n) => { const o = diff.range(text, { line: Math.max(0, n), count: 0 }).start; return { start: o, end: o }; };
    this.travel(d, [at(line + AROUND), at(line - AROUND), sel], cx);
  }

  save(d, cx) {
    if (!d?.state || d.readonly || d.saving || !d.dirty) return;
    const text = d.state.value();
    d.saving = true;
    cx.spawn(async (cx) => {
      try {
        await writeTextFile(d.path, text, d.base);
        d.base = text;
        d.dirty = d.state.value() !== text;
        d.notice = null; d.disk = null;
        d.headAt = 0;
        this.head(d, cx);
        this.store();
      } catch (e) {
        // Recusada: o arquivo não é mais o que foi lido. Vê o que ele é agora e pergunta.
        const disk = await readTextFile(d.path, { on: d.on }).catch(() => undefined);
        if (disk === null) { d.base = null; d.notice = "gone"; }
        else if (typeof disk === "string" && disk !== d.base) { d.notice = "changed"; d.disk = disk; }
        else notify({ title: `Não foi possível salvar “${d.name}”`, body: String(e?.message ?? e), level: "error" });
      } finally {
        d.saving = false;
        if (!d.dirty && this.closing?.files.includes(d)) this.advanceClose();
        cx.notify();
      }
    });
  }

  // As abas limpas fecham juntas; a cada uma com texto não salvo, uma pergunta.
  closeFiles(files, preferred, bulk) {
    if (!files.length) return;
    const active = this.doc();
    this.closing = { files, bulk, back: files.includes(active) ? preferred : active };
    this.advanceClose();
  }

  advanceClose(discard = null) {
    const closing = this.closing;
    const drop = new Set(closing.files.filter((d) => !d.saving && (!d.dirty || d === discard)));
    const active = this.doc();
    if (drop.has(active)) {
      const at = this.docs.indexOf(active);
      const next = closing.back ?? this.docs.slice(at + 1).find((d) => !drop.has(d)) ?? this.docs.slice(0, at).reverse().find((d) => !drop.has(d));
      this.active = next?.id ?? null;
    }
    this.docs = this.docs.filter((d) => !drop.has(d));
    this.labels = null;
    closing.files = closing.files.filter((d) => !drop.has(d));
    for (const d of drop) this.releaseDoc(d);
    if (closing.files.length) this.active = closing.files[0].id;
    else this.closing = null;
    if (this.doc() !== active) {
      this.found(); this.focus();
      const next = this.doc();
      if (next) next.needsLook = true;
      this.vigiar();
    }
    this.store();
  }

  releaseDoc(d) {
    d.state?.release();
    this.previas.descartar(d.media);
  }

  cancelClose() { this.closing = null; this.focus(); }

  closeTargets(action, d) {
    if (action === "fechar") return d ? [d] : [];
    if (action === "fechar-todas") return this.docs.filter((o) => !o.pinned);
    if (action === "fechar-outras") return this.docs.filter((o) => !o.pinned && o !== d);
    if (action === "fechar-a-direita") return this.docs.slice(this.docs.indexOf(d) + 1).filter((o) => !o.pinned);
    return [];
  }

  tabAction(action, d) {
    if (!d) return;
    if (action === "fixar") {
      d.temporary = false;
      d.pinned = !d.pinned;
      this.docs.splice(this.docs.indexOf(d), 1);
      const at = this.docs.findIndex((o) => !o.pinned);
      this.docs.splice(at < 0 ? this.docs.length : at, 0, d);
      if (d.pinned && this.closing?.bulk && this.closing.files.includes(d)) {
        this.closing.files = this.closing.files.filter((o) => o !== d);
        this.advanceClose();
        return;
      }
      this.store();
      return;
    }
    this.closeFiles(this.closeTargets(action, d), action === "fechar-outras" || action === "fechar-a-direita" ? d : null, action !== "fechar");
  }

  unpreview(d, range, cx) {
    if (!d?.preview) return;
    d.preview = false; d.place = null;
    this.store();
    this.focus();
    if (range) cx.timer.after(REFOCUS_SOON, (cx) => { if (this.doc() === d && !d.preview && d.state) this.bring(d, range, cx); }); // varredura: espera única
  }

  cursor(d) { return d.preview && d.place ? d.place : d.state.selected_range(); }

  at(d, m) {
    if (d.preview) d.place = { start: m.start, end: m.end };
    else d.state.set_selected_range(m);
  }

  search(reveal) {
    const f = this.find, d = this.doc();
    const r = d?.state ? edit.find(d.text, this.query.value(), f) : { matches: [] };
    f.matches = r.matches; f.error = r.error ?? null;
    const sel = d?.state ? this.cursor(d) : { start: 0, end: 0 };
    f.at = f.matches.findIndex((m) => same(m, sel));
    if (reveal && f.matches.length && d) {
      const from = f.at >= 0 ? f.at : f.matches.findIndex((m) => m.start >= sel.start);
      f.at = from < 0 ? 0 : from;
      this.at(d, f.matches[f.at]);
    }
  }

  found() { if (this.find.open) this.search(false); }

  step(by) {
    const f = this.find, d = this.doc(), n = f.matches.length;
    if (!d?.state || !n) return;
    const sel = this.cursor(d);
    let at = f.matches.findIndex((m) => same(m, sel));
    if (at >= 0) at = (at + by + n) % n;
    else if (by > 0) { at = f.matches.findIndex((m) => m.start >= sel.start); if (at < 0) at = 0; }
    else { at = n - 1; while (at > 0 && f.matches[at].end > sel.start) at--; if (f.matches[at].end > sel.start) at = n - 1; }
    f.at = at;
    this.at(d, f.matches[at]);
  }

  goTo(cx) {
    const f = this.find, d = this.doc();
    if (!d?.state) return;
    const m = f.at >= 0 ? f.matches[f.at] : null;
    if (d.preview) return this.unpreview(d, m, cx);
    if (m) d.state.set_selected_range(m);
    d.state.focus();
  }

  replaceOne() {
    const f = this.find, d = this.editable();
    if (!d || !f.matches.length) return;
    const sel = d.state.selected_range(), m = f.matches.find((m) => same(m, sel));
    if (!m) return this.step(1);
    const insert = edit.replacement(d.text.slice(m.start, m.end), this.query.value(), f, this.to.value());
    const at = m.start + insert.length;
    this.apply(d, { range: m, insert, select: { start: at, end: at } });
    this.search(false);
    this.step(1);
  }

  replaceAll() {
    const d = this.editable();
    if (!d) return;
    const r = edit.replaceAll(d.text, this.query.value(), this.find, this.to.value());
    if (!r.count) return;
    const at = Math.min(d.state.selected_range().start, r.text.length);
    this.apply(d, { range: { start: 0, end: d.text.length }, insert: r.text, select: { start: at, end: at } });
    this.search(false);
    notify({ title: `${r.count} ${r.count === 1 ? "troca" : "trocas"}`, body: `em ${d.name}` });
  }

  openFind(replacing) {
    const f = this.find, d = this.doc();
    f.open = true;
    if (replacing && !d?.preview) f.replacing = true;
    const sel = d?.state && !d.preview ? d.state.selected_range() : null;
    const picked = d?.preview ? d.picked ?? "" : sel && sel.end > sel.start ? d.text.slice(sel.start, sel.end) : "";
    if (picked && !picked.includes("\n")) this.query.set_value(picked);
    this.query.set_selected_range({ start: 0, end: this.query.value().length });
    this.query.focus();
    this.search(false);
  }

  closeFind() {
    this.find.open = false;
    this.find.replacing = false;
    this.focus();
  }

  // Um comando do mod: tecla, paleta ou botão.
  comando(texto, cx) {
    const dois = String(texto).indexOf(":");
    const name = dois < 0 ? String(texto) : String(texto).slice(0, dois);
    const arg = dois < 0 ? undefined : String(texto).slice(dois + 1);
    const d = this.doc();
    if (name === "focus") return this.focus();
    if (name === "abrir") {
      const o = lerAbrir(arg);
      if (o) this.pedir({ caminho: o.caminho, linha: o.linha }, cx);
      return;
    }
    if (name === "salvar") return this.save(d, cx);
    if (name === "reler") { if (d) { d.headAt = 0; this.look(d, cx); this.head(d, cx); } return; }
    if ((name === "buscar" || name === "trocar") && d?.state) {
      if (d.preview && !d.markdown) this.unpreview(d, null, cx);
      return this.openFind(name === "trocar");
    }
    if (name === "abrir-link" && d?.state && !d.preview) {
      const url = edit.urlAt(d.text, d.state.selected_range());
      if (url) cx.open_url(url);
      else notify({ title: "Nenhum link da web no cursor", level: "info" });
      return;
    }
    if (name === "pagina-seguinte" || name === "pagina-anterior") return this.previewPage(d, name === "pagina-seguinte" ? 1 : -1, cx);
    if (name === "busca-seguinte") return this.step(1);
    if (name === "busca-anterior") return this.step(-1);
    if (name === "esc") {
      if (d && this.closing?.files[0] === d) this.cancelClose();
      else if (this.find.open) this.closeFind();
      return;
    }
    if (name === "aba-anterior" || name === "aba-seguinte") return this.cycle(name === "aba-seguinte" ? 1 : -1, cx);
    if (["fixar", "fechar", "fechar-todas", "fechar-outras", "fechar-a-direita"].includes(name)) return this.tabAction(name, d);
    if (name === "mudanca-seguinte") return this.change(1, null, cx);
    if (name === "mudanca-anterior") return this.change(-1, null, cx);
    if (name === "previa") {
      if (!d?.kind || previas.binario(d.kind) || !d.state) return;
      if (d.preview) return this.unpreview(d, d.place, cx);
      d.preview = true; d.place = null; d.picked = "";
      this.find.replacing = false;
      if (!d.markdown) this.find.open = false;
      this.textStats(d);
      this.store();
      return this.focus();
    }
    if (name === "quebra") {
      if (!d?.state) return;
      d.wrap = !d.wrap;
      d.state.set_soft_wrap(d.wrap);
      this.store();
      return this.focus();
    }
    // O resto muda o texto: não com um campo da busca no teclado.
    const e = this.editable();
    if (!e || this.find.focused) return;
    const text = e.text, sel = e.state.selected_range();
    const md = e.markdown;
    const r = name === "negrito" && md ? edit.wrap(text, sel, "**") : name === "italico" && md ? edit.wrap(text, sel, "_")
      : name === "codigo" && md ? edit.wrap(text, sel, "`") : name === "riscado" && md ? edit.wrap(text, sel, "~~")
      : name === "link" && md ? edit.link(text, sel)
      : name === "marcadores" && md ? edit.list(text, sel, "bullet") : name === "numeros" && md ? edit.list(text, sel, "number")
      : name === "tarefas" && md ? edit.list(text, sel, "task")
      : name === "comentar" ? edit.comment(text, sel, edit.commentOf(e.name))
      : name === "linha-acima" ? edit.move(text, sel, -1) : name === "linha-abaixo" ? edit.move(text, sel, 1)
      : name === "duplicar" ? edit.duplicate(text, sel)
      : name === "proxima-igual" ? edit.nextSame(text, sel) : null;
    this.apply(e, r);
  }

  // Um arquivo pedido de fora (link no terminal, comando, outra vista): depois da restauração.
  pedir(o, cx) {
    cx.spawn(async (cx) => {
      await this.restaurar(cx);
      const at = o.coluna ? o.coluna - 1 : 0;
      this.load({ path: o.caminho, on: o.maquina ?? null, select: o.linha ? { line: o.linha, start: at, end: at } : null }, cx);
      cx.notify();
    });
  }

  // O pedido em `shared` (lib/links.js), quando é para este editor: lido no render, atendido um passo depois.
  pedidos(cx) {
    const o = shared(PEDIDO);
    if (!pedidoPara(o, { id: this.id, abaEmFoco: focused()?.tab ?? null, visto: this.visto })) return;
    this.visto = o.em;
    cx.spawn(async (cx) => {
      await null;
      if (shared(PEDIDO)?.em === o.em) publicar(PEDIDO, null);
      this.pedir(o, cx);
    });
  }

  // A aba do herdr leva o nome do arquivo à mostra; um nome que alguém deu fica.
  nomear(cx) {
    const d = this.doc();
    const quer = d?.name ?? TITULO;
    if (quer === this.dito) return;
    const f = focused();
    const eu = f?.pane ? panes().find((p) => p.pane === f.pane && p.mod === MOD) : null;
    if (!eu) return;
    const aba = spaces().flatMap((s) => s.tabs ?? []).find((t) => t.id === eu.tab);
    if (!aba) return;
    this.dito = quer;
    const nosso = (tem) => !tem || tem === TITULO || tem === this.nomeado || this.docs.some((o) => o.name === tem);
    const daAba = aba.named ? aba.name : "";
    // O cabeçalho do painel de um mod mostra o nome da pasta do mod, a menos que o painel tenha nome.
    const doPainel = eu.name ?? "";
    const renomear = [];
    if (nosso(daAba) && daAba !== quer) renomear.push(["tab.rename", { id: eu.tab, name: quer }]);
    if (nosso(doPainel) && doPainel !== quer) renomear.push(["pane.rename", { pane: eu.pane, name: quer }]);
    if (!renomear.length) return;
    this.nomeado = quer;
    cx.spawn(async () => { await null; for (const [c, a] of renomear) run(c, a); });
  }

  show(o, cx) {
    this.active = o.id;
    this.found();
    if (!o.loaded) this.carregar(o, cx);
    else { this.look(o, cx); this.head(o, cx); }
    this.focus();
    this.vigiar();
    this.store();
  }

  cycle(by, cx) {
    const at = this.docs.findIndex((d) => d.id === this.active), o = this.docs[at + by];
    if (at >= 0 && o) this.show(o, cx);
  }

  // --- desenho ---

  button(t, id, label, tip, action, o = {}) {
    return h_flex().id(id).h(24).min_w(24).px(7).flex_none().items_center().justify_center().rounded(6).cursor_pointer()
      .text_size(12).text_color(o.on ? t.foreground : t.muted)
      .when(Boolean(o.on), (el) => el.bg(t.selected))
      .when(Boolean(o.bold), (el) => el.font_semibold())
      .when(Boolean(o.italic), (el) => el.italic())
      .when(Boolean(o.off), (el) => el.opacity(0.4))
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip(tip)
      .on_click((_e, cx) => { if (!o.off) action(cx); cx.notify(); })
      .child(label);
  }

  strip(t, d) {
    const labels = this.labels ??= edit.tabLabels(this.docs);
    return h_flex().id("ed-strip").h(36).flex_none().pl(6).pr(8).gap(2).items_center().border_b(1).border_color(t.border).bg(t.background)
      .on_click(() => this.focus())
      .child(h_flex().id("ed-tabs").flex_1().min_w(0).h_full().gap(2).items_center().overflow_x_scroll()
        .children(this.docs.map((o) => {
          const on = o.id === this.active;
          return h_flex().id(`ed-tab-${o.n}`).h(26).flex_none().max_w(220).pl(9).pr(4).gap(6).items_center().rounded(7).cursor_pointer()
            .text_size(12.5).text_color(on ? t.foreground : t.muted)
            .when(on, (el) => el.bg(t.selected))
            .when(!on, (el) => el.hover((s) => s.bg(t.hover)))
            .tooltip(`${o.pinned ? "Fixa · " : ""}${o.on ? `${o.on}: ${o.path}` : o.path} · clique direito ${o.pinned ? "solta" : "fixa"}, botão do meio fecha`)
            .on_click((e, cx) => { if (e?.click_count === 2) o.temporary = false; this.show(o, cx); cx.notify(); })
            .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); this.tabAction("fixar", o); cx.notify(); })
            .on_mouse_down("middle", (_e, cx) => { cx.stop_propagation(); this.tabAction("fechar", o); cx.notify(); })
            .when(o.pinned, (el) => el.child(div().w(6).h(6).flex_none().rounded(3).bg(t.accent)))
            .child(div().min_w(0).truncate().when(o.temporary, (el) => el.font_family("Geist Mono").italic()).child(labels.get(o.id) ?? o.name))
            .child(h_flex().id(`ed-shut-${o.n}`).size(18).flex_none().items_center().justify_center().rounded(5)
              .text_size(o.dirty ? 9 : 13).text_color(o.dirty ? t.foreground : t.dim)
              .hover((s) => s.bg(t.raised).text_color(t.foreground))
              .tooltip(dica(o.dirty ? "Não salvo · fechar" : "Fechar", "fechar"))
              .on_click((_e, cx) => { cx.stop_propagation(); this.tabAction("fechar", o); cx.notify(); })
              .child(o.dirty ? "●" : "×"));
        })))
      .when(Boolean(d?.state), (el) => el
        .when(!d.preview, (el) => el.child(this.button(t, "ed-wrap", "Quebra", dica(d.wrap ? "Linhas longas quebram: rolar para o lado" : "Linhas longas rolam para o lado: quebrar", "quebra"), (cx) => this.comando("quebra", cx), { on: d.wrap })))
        .when(Boolean(d.kind), (el) => el.child(this.button(t, "ed-preview", d.preview ? "Editar" : "Prévia", dica(d.preview ? "Voltar ao texto" : "Ver renderizado", "previa"), (cx) => this.comando("previa", cx), { on: d.preview })))
        .when(d.diff.marks.length > 0 && !d.preview, (el) => el.child(this.button(t, "ed-changes", `±${d.diff.marks.length}`,
          dica(`${d.diff.marks.length === 1 ? "1 mudança" : `${d.diff.marks.length} mudanças`} desde o último commit: ir à próxima`, "mudanca-seguinte"), (cx) => this.comando("mudanca-seguinte", cx))))
        .child(this.button(t, "ed-find", "Buscar", dica("Buscar neste arquivo", "buscar"), (cx) => this.comando("buscar", cx), { on: this.find.open }))
        .when(!d.readonly, (el) => el.child(this.button(t, "ed-save", d.saving ? "Salvando…" : "Salvar", dica(d.dirty ? "Salvar" : "Nada a salvar", "salvar"), (cx) => this.comando("salvar", cx), { off: !d.dirty }))))
      .when(this.vigia?.h.modo === "manual" && Boolean(d), (el) => el.child(this.button(t, "ed-reload", "Reler",
        "Esta pasta está sem vigia (teto ou árvore grande): reler o arquivo do disco", (cx) => this.comando("reler", cx))))
      .when(previas.binario(d?.kind) && Boolean(d?.mediaError), (el) => el.child(this.button(t, "ed-retry", "Tentar de novo",
        "Gerar a prévia outra vez", (cx) => this.refreshPreview(d, cx, true), { off: Boolean(d.previewJob) })));
  }

  tools(t) {
    const b = (name, label, tip, o) => this.button(t, `ed-md-${name}`, label, dica(tip, name), (cx) => { this.comando(name, cx); this.focus(); }, o);
    return h_flex().id("ed-tools").h(32).flex_none().px(6).gap(1).items_center().border_b(1).border_color(t.border).overflow_hidden()
      .child(b("negrito", "B", "Negrito", { bold: true }))
      .child(b("italico", "I", "Itálico", { italic: true }))
      .child(b("riscado", "S", "Riscado"))
      .child(b("codigo", "</>", "Código"))
      .child(b("link", "Link", "Link"))
      .child(div().w(1).h(14).mx(5).flex_none().bg(t.border))
      .child(b("marcadores", "• Lista", "Lista com marcadores"))
      .child(b("numeros", "1. Lista", "Lista numerada"))
      .child(b("tarefas", "☐ Tarefas", "Lista de tarefas: de novo marca ou desmarca"));
  }

  finder(t, d) {
    const f = this.find, n = f.matches.length, has = Boolean(this.query.value());
    const count = f.error ? "Padrão inválido" : !has ? "" : !n ? "Nada achado" : f.at >= 0 ? `${f.at + 1} de ${n}` : `${n} achados`;
    const field = (state, name) => Input.new(state).h(26).flex_1().min_w(60).px(8).rounded(6).border_1()
      .border_color(name === "query" && (f.error || (has && !n)) ? t.blocked : f.focused === name ? t.accent : t.input).bg(t.background).text_size(12.5).text_color(t.foreground);
    const can = !d.readonly && !d.preview;
    const m = f.at >= 0 ? f.matches[f.at] : null;
    const at = m ? edit.position(d.text, m.start) : null;
    const lineEnd = m ? (d.text.indexOf("\n", m.end) < 0 ? d.text.length : d.text.indexOf("\n", m.end)) : 0;
    const part = m ? {
      before: d.text.slice(Math.max(m.start - at.column + 1, m.start - 32), m.start).trimStart(),
      hit: d.text.slice(m.start, Math.min(m.end, m.start + 80)).split("\n")[0],
      after: d.text.slice(m.end, Math.max(m.end, Math.min(lineEnd, m.end + 80))),
    } : null;
    return v_flex().id("ed-find-bar").flex_none().px(8).py(6).gap(6).border_b(1).border_color(t.border).bg(t.surface)
      .child(h_flex().gap(4).items_center()
        .child(this.button(t, "ed-find-more", f.replacing ? "▾" : "▸", dica("Trocar", "trocar"), () => { f.replacing = !f.replacing; }, { off: !can }))
        .child(field(this.query, "query"))
        .child(div().w(84).flex_none().text_right().text_size(11.5).text_color(f.error || (has && !n) ? t.blocked : t.dim).child(count))
        .child(this.button(t, "ed-find-cs", "Aa", "Diferenciar maiúsculas", () => { f.cs = !f.cs; this.search(true); }, { on: f.cs }))
        .child(this.button(t, "ed-find-re", ".*", "Expressão regular", () => { f.regex = !f.regex; this.search(true); }, { on: f.regex }))
        .child(this.button(t, "ed-find-prev", "↑", dica("Anterior", "busca-anterior"), () => this.step(-1), { off: !n }))
        .child(this.button(t, "ed-find-next", "↓", dica("Seguinte", "busca-seguinte"), () => this.step(1), { off: !n }))
        .child(this.button(t, "ed-find-shut", "×", dica("Fechar a busca", "esc"), () => this.closeFind())))
      .when(Boolean(part), (el) => el.child(h_flex().id("ed-find-line").ml(26).pl(4).pr(4).h(22).gap(10).items_center().rounded(5).cursor_pointer().text_size(11.5)
        .hover((s) => s.bg(t.hover))
        .tooltip("Ir a esta linha, com o teclado no texto (ctrl-enter)")
        .on_click((_e, cx) => { this.goTo(cx); cx.notify(); })
        .child(div().flex_none().text_color(t.accent).child(`Linha ${at.line}`))
        .child(h_flex().flex_1().min_w(0).overflow_hidden().whitespace_nowrap().text_color(t.muted)
          .child(div().flex_none().child(part.before))
          .child(div().flex_none().px(1).rounded(3).bg(t.selection).text_color(t.foreground).child(part.hit))
          .child(div().flex_1().min_w(0).truncate().child(part.after)))))
      .when(f.replacing && can, (el) => el.child(h_flex().gap(4).items_center().pl(28)
        .child(field(this.to, "to"))
        .child(this.button(t, "ed-find-one", "Trocar", "Trocar este e ir ao seguinte (enter)", () => this.replaceOne(), { off: !n }))
        .child(this.button(t, "ed-find-all", "Trocar todos", "Trocar todos os achados", () => this.replaceAll(), { off: !n }))));
  }

  // A faixa ao lado do texto: o arquivo de cima a baixo, com uma marca onde as linhas diferem do último commit.
  ruler(t, d) {
    const lines = Math.max(1, d.diff.lines), color = { added: t.ansi2, changed: t.ansi4, deleted: t.ansi1 };
    return div().w(RULER).flex_none().border_l(1).border_color(t.border)
      .child(div().id(`ed-ruler-${d.n}`).relative().w_full().h(lines * rowHeight(Number(settings().zoom) || 1, textSize())).max_h("100%").overflow_hidden()
        .children(d.diff.marks.map((m, i) => {
          const last = m.line + Math.max(1, m.count) >= lines;
          return div().id(`ed-mark-${d.n}-${i}`).absolute().left(0).w_full().min_h(MARK).cursor_pointer()
            .when(last, (el) => el.bottom(0))
            .when(!last, (el) => el.top(`${(m.line / lines) * 100}%`))
            .h(`${(m.count / lines) * 100}%`)
            .tooltip(diff.say(m))
            .on_click((_e, cx) => { this.change(0, m, cx); cx.notify(); })
            .child(div().ml(2).w(4).h_full().min_h(MARK).rounded(1).bg(color[m.kind]));
        })));
  }

  page(t, d) {
    const links = d.markdownSource === d.text ? d.markdownLinks : null;
    let view = TextView.markdown(`ed-md-${d.n}`, links?.text ?? d.text).raw_html(false).selectable(true)
      .on_selection_change((s) => {
        if (!this.docs.includes(d)) return;
        d.place = s?.range ? { start: links?.source(s.range.start) ?? s.range.start, end: links?.source(s.range.end) ?? s.range.end } : null;
        d.picked = s?.text ?? "";
      });
    const f = this.find;
    if (!f.open || f.error || !this.query.value()) return view;
    const n = Math.min(f.matches.length, LIT_MOST);
    const light = (m, color) => {
      const start = links?.start(m.start) ?? m.start, end = links?.end(m.end) ?? m.end;
      if (end > start) view = view.highlight_range(start, end, color);
    };
    for (let i = 0; i < n; i++) if (i !== f.at) light(f.matches[i], t.selection);
    const m = f.matches[f.at];
    if (m) light(m, tint(t.ansi3, "66"));
    return view;
  }

  pager(t, d, label, before, after) {
    return h_flex().h(32).flex_none().gap(8).items_center().justify_center()
      .border_b(1).border_color(t.border).bg(t.surface).text_size(12).text_color(t.muted)
      .child(this.button(t, "ed-prev-page", "‹", dica("Página anterior", "pagina-anterior"), (cx) => this.previewPage(d, -1, cx), { off: !before }))
      .child(label)
      .child(this.button(t, "ed-next-page", "›", dica("Página seguinte", "pagina-seguinte"), (cx) => this.previewPage(d, 1, cx), { off: !after }));
  }

  // O CSV como tabela, só para ler: uma página de linhas e colunas por vez.
  csvTable(t, d, empty) {
    const result = d.csv;
    if (!result?.rowCount) return empty("Este CSV está vazio.");
    const firstCol = result.columnPage * previas.CSV_COLS;
    const cols = Math.min(result.columns - firstCol, previas.CSV_COLS);
    const id = `ed-csv-${d.n}-${result.page}-${result.columnPage}`, first = result.page * previas.CSV_ROWS;
    const cell = (width) => div().w(width).h_full().flex_none().flex().items_center().px(8).border_r(1).border_color(t.border);
    const label = (value, color) => div().min_w(0).truncate().text_color(color).child(value);
    const gutter = (value) => cell(CSV_GUTTER).child(label(value, t.dim));
    const row = (record, index) => h_flex().h(CSV_ROW).items_center().border_b(1).border_color(t.border).bg(index % 2 ? t.surface : t.background)
      .child(gutter(String(first + index + 1)))
      .children(Array.from({ length: cols }, (_, i) => cell(CSV_WIDTH).child(label(record.cells[i]?.label ?? "", t.foreground))));
    const header = h_flex().h(CSV_ROW).flex_none().items_center().border_b(1).border_color(t.border).bg(t.raised)
      .child(gutter("#")).children(Array.from({ length: cols }, (_, i) => cell(CSV_WIDTH).child(label(String(firstCol + i + 1), t.dim))));
    return v_flex().id(`ed-csv-${d.n}`).flex_1().min_h(0)
      .child(this.pager(t, d, `Linhas ${first + 1}–${first + result.rows.length} de ${result.rowCount}`, first > 0, first + result.rows.length < result.rowCount))
      .when(result.columns > previas.CSV_COLS, (el) => el.child(h_flex().h(30).flex_none().gap(6).items_center().justify_center()
        .text_size(11).text_color(t.muted).border_b(1).border_color(t.border)
        .child(this.button(t, "ed-prev-col", "‹", "Colunas anteriores", () => this.csvColumns(d, -1), { off: !firstCol }))
        .child(`Colunas ${firstCol + 1}–${firstCol + cols} de ${result.columns}`)
        .child(this.button(t, "ed-next-col", "›", "Colunas seguintes", () => this.csvColumns(d, 1), { off: firstCol + cols >= result.columns }))))
      .when(result.clipped || result.unclosed, (el) => el.child(div().px(8).py(4).flex_none().text_size(11).text_color(t.muted)
        .child([result.clipped ? "Células longas cortadas na tabela" : "", result.unclosed ? "Há uma aspa sem par no texto" : ""].filter(Boolean).join(" · "))))
      .child(div().id(`ed-csv-scroll-${d.n}`).flex_1().min_h(0).min_w(0).overflow_x_scrollbar()
        .child(v_flex().w(CSV_GUTTER + cols * CSV_WIDTH).h_full().min_h(0)
          .child(header)
          .child(v_flex().id(`${id}-body`).relative().flex_1().min_h(0)
            .child(v_virtual_list(id, result.rows.length, CSV_ROW, (i) => String(first + i),
              (range) => result.rows.slice(range.start, range.end).map((record, i) => row(record, i + range.start))).flex_1().min_h(0))
            .child(Scrollbar.vertical(id).absolute().inset_0()))));
  }

  // Imagem e PDF: o PNG da prévia, ou a mensagem (falta a ferramenta, arquivo remoto, grande).
  media(t, d, empty) {
    const m = d.media;
    if (!m) return empty(d.mediaError ?? "Gerando a prévia…");
    const viewport = this.mediaSize ?? { width: 360, height: 360 };
    const shown = image(m.asset);
    const sized = m.width && m.height;
    const scale = sized ? Math.min(1, (viewport.width - 24) / m.width, (viewport.height - 24) / m.height) : 1;
    return v_flex().flex_1().min_h(0)
      .when(d.kind === "pdf", (el) => el.child(this.pager(t, d, `Página ${m.page} de ${m.pages}`, !d.previewJob && m.page > 1, !d.previewJob && m.page < m.pages)))
      .child(div().id("ed-media").flex_1().min_h(0).min_w(0)
        .on_size_change((size, cx) => {
          const zoom = Number(settings().zoom) || 1;
          const novo = { width: size.width / zoom, height: size.height / zoom };
          if (novo.width !== this.mediaSize?.width || novo.height !== this.mediaSize?.height) { this.mediaSize = novo; cx.notify(); }
        })
        .when(Boolean(sized), (el) => el.flex().items_center().justify_center().overflow_hidden()
          .child(shown.w(Math.max(1, m.width * scale)).h(Math.max(1, m.height * scale))))
        .when(!sized, (el) => el.overflow_y_scrollbar().p(12).child(shown)));
  }

  statusBar(t, d) {
    const items = [];
    if (d.bytes !== null) items.push([previas.fileSize(d.bytes), `${d.bytes.toLocaleString("pt-BR")} bytes no disco`]);
    if (d.stats && !previas.binario(d.kind)) {
      items.push([`${d.stats.lines.toLocaleString("pt-BR")} ${d.stats.lines === 1 ? "linha" : "linhas"}`],
        [`${d.stats.chars.toLocaleString("pt-BR")} ${d.stats.chars === 1 ? "caractere" : "caracteres"}`]);
      if (d.stats.eol) items.push([d.stats.eol, "Fim de linha"]);
    }
    if (d.kind === "pdf" && d.media) items.push([`${d.media.pages} ${d.media.pages === 1 ? "página" : "páginas"}`]);
    if (d.kind === "imagem" && d.media?.width) items.push([`${d.media.width} × ${d.media.height} px`]);
    if (d.kind === "csv" && d.csv) items.push([`${d.csv.rowCount.toLocaleString("pt-BR")} linhas × ${d.csv.columns} colunas`]);
    if (d.dirty) items.push(["Não salvo"]);
    else if (d.readonly) items.push(["Só leitura"]);
    if (d.on) items.push([d.on, "Arquivo de outra máquina"]);
    if (this.vigia?.h.modo === "manual") items.push(["Sem vigia", "Relê ao focar o texto ou em Reler"]);
    return h_flex().id("ed-status").h(24).flex_none().min_w(0).px(10).gap(12).items_center().overflow_x_scroll()
      .border_t(1).border_color(t.border).bg(t.surface).text_color(t.muted).text_size(11)
      .children(items.map(([label, description], i) => div().id(`ed-stat-${i}`).flex_none().whitespace_nowrap()
        .when(Boolean(description), (el) => el.tooltip(description)).child(label)));
  }

  notice(t, d, closing = false) {
    const act = (id, label, tip, action, primary) => h_flex().id(id).h(24).px(10).flex_none().items_center().rounded(6).cursor_pointer()
      .border_1().border_color(primary ? t.solid : t.input).bg(primary ? t.solid : t.raised).text_color(primary ? t.solid_foreground : t.foreground)
      .text_size(12).hover((s) => s.opacity(0.88)).tooltip(tip).on_click((_e, cx) => { action(cx); cx.notify(); }).child(label);
    const row = (text, ...actions) => h_flex().id(closing ? "ed-close-notice" : "ed-notice").flex_none().min_h(38).px(12).py(6).gap(8).items_center().border_b(1).border_color(t.border).bg(t.surface)
      .child(div().flex_1().min_w(0).text_size(12.5).text_color(t.foreground).child(text)).children(actions);
    if (closing) {
      const cancel = act("ed-n-cancel", "Cancelar", "Não fechar (esc)", () => this.cancelClose());
      if (d.saving) return row(`Salvando “${d.name}”…`, cancel);
      if (!d.dirty) return row(`Fechar “${d.name}”?`, cancel, act("ed-n-close", "Fechar", "Fechar a aba", () => this.advanceClose(), true));
      const discard = act("ed-n-discard", "Descartar", "Fechar e perder o que não foi salvo", () => this.advanceClose(d));
      if (!d.state || d.readonly || d.notice === "changed") return row(`“${d.name}” tem mudanças não salvas.`, cancel, discard);
      return row(`“${d.name}” tem mudanças não salvas.`, cancel, discard, act("ed-n-save", "Salvar", dica("Salvar e fechar", "salvar"), (cx) => this.save(d, cx), true));
    }
    if (d.notice === "changed") return row("O arquivo mudou no disco enquanto era editado aqui.",
      act("ed-n-theirs", "Carregar o do disco", "Trocar o seu texto pelo do disco", (cx) => {
        this.take(d, d.disk, cx);
        if (!d.dirty && this.closing?.files.includes(d)) this.advanceClose();
      }),
      act("ed-n-mine", "Manter o meu", "Ficar com o seu texto; salvar passa por cima do disco", () => { d.base = d.disk; d.disk = null; d.notice = null; d.dirty = d.text !== d.base; this.store(); this.focus(); }, true));
    if (d.notice === "gone") return row("O arquivo não está mais no disco: foi movido ou apagado. Salvar o grava de novo.",
      act("ed-n-ok", "OK", "Entendi", () => { d.notice = null; this.focus(); }));
    return div();
  }

  typed(e, cx) {
    const m = e.modifiers ?? {}, ch = e.key_char;
    if (!ch || ch.length !== 1 || m.control || m.alt || m.platform || m.function) return;
    const d = this.editable();
    if (!d || this.find.focused) return;
    if (!this.apply(d, edit.surround(d.text, d.state.selected_range(), ch, d.markdown))) return;
    cx.stop_propagation();
    cx.notify();
  }

  // Ctrl-clique num endereço da web no texto: o herdr já pôs o cursor lá; lê depois do clique.
  sourceLink(d, e, cx) {
    const press = this.linkPress;
    this.linkPress = null;
    if (press?.doc !== d || !linkModifier(e) || Math.hypot(e.position.x - press.x, e.position.y - press.y) > 5) return;
    cx.spawn(async (cx) => {
      await null;
      if (this.doc() !== d || d.preview || !d.state) return;
      const selection = d.state.selected_range();
      if (selection.start !== selection.end) return;
      const url = edit.urlAt(d.text, selection);
      if (url) cx.open_url(url);
    });
  }

  render(cx) {
    this.presenca.noRender();
    if (this.voltou) {
      this.voltou = false;
      cx.spawn(async (cx) => { await null; await this.aoVoltar(cx); cx.notify(); });
    }
    if (ligadas !== null && assinatura(keys()) !== ligadas) cx.spawn(async (cx) => { await null; this.ligar(cx); });
    if (this.restaurado) this.pedidos(cx);
    this.nomear(cx);
    const t = theme(), d = this.doc();
    if (d?.needsLook && this.restaurado) {
      d.needsLook = false;
      cx.spawn(async (cx) => { await null; this.look(d, cx); this.head(d, cx); });
    }
    const empty = (text) => v_flex().id("ed-empty").flex_1().min_h(0).items_center().justify_center().p(24).text_size(13).text_color(t.dim)
      .on_mouse_down("left", () => this.handle.focus()).child(text);
    const vazio = !this.id ? "Editor sem id: abra-o com tab.new { mod: \"agentshift-editor\", props: { id, caminho } }."
      : !this.restaurado ? "Abrindo…" : "Ctrl-clique num caminho de arquivo no terminal para abri-lo aqui.";
    const corpo = !d ? empty(vazio)
      : d.error ? empty(d.error)
      : previas.binario(d.kind) ? this.media(t, d, empty)
      : !d.state ? empty("Lendo…")
      : d.preview && d.kind === "csv" ? this.csvTable(t, d, empty)
      : d.preview ? div().id(`ed-view-${d.n}`).flex_1().min_h(0).overflow_y_scrollbar().px(28).py(20)
          .on_mouse_down("left", () => this.handle.focus())
          .child(div().w_full().max_w(820).child(this.page(t, d)))
      : h_flex().flex_1().min_h(0).items_stretch()
          .child(v_flex().id(`ed-text-${d.n}`).flex_1().min_w(0).min_h(0).on_key_down((e, cx) => this.typed(e, cx))
            .on_mouse_down("left", (e) => {
              this.linkPress = linkModifier(e) && e.click_count === 1 ? { doc: d, x: e.position.x, y: e.position.y } : null;
            })
            .on_mouse_up("left", (e, cx) => this.sourceLink(d, e, cx))
            .child(Editor.new(d.state).text_size(textSize()).flex_1().min_h(0)))
          .when(d.head !== null, (el) => el.child(this.ruler(t, d)));
    return v_flex().id("agentshift-editor").size_full().min_h(0).bg(t.background).text_color(t.foreground).text_size(13)
      .track_focus(this.handle)
      .on_mouse_down("back", (_e, cx) => { this.cycle(-1, cx); cx.notify(); })
      .on_mouse_down("forward", (_e, cx) => { this.cycle(1, cx); cx.notify(); })
      .child(this.strip(t, d))
      .when(Boolean(d?.state && d.markdown && !d.preview && !d.readonly), (el) => el.child(this.tools(t)))
      .when(Boolean(d?.state && this.find.open), (el) => el.child(this.finder(t, d)))
      .when(Boolean(d?.state && d.notice), (el) => el.child(this.notice(t, d)))
      .when(Boolean(d && this.closing?.files[0] === d), (el) => el.child(this.notice(t, d, true)))
      .when(Boolean(d?.state && d.readonly), (el) => el.child(div().flex_none().px(12).py(5).border_b(1).border_color(t.border).text_size(11.5).text_color(t.dim).child(d.readonly)))
      .child(corpo)
      .when(Boolean(d), (el) => el.child(this.statusBar(t, d)));
  }
}
