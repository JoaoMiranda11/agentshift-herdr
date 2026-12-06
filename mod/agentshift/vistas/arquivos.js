// Vista `arquivos` (painel direito): a árvore da pasta do espaço à frente, com prévia, menu de botão direito e as
// ações de criar, renomear e excluir. Porte do `as-arquivos` antigo, no orçamento do mod novo:
// - a releitura vem da vigia de pasta (alocador, só com a vista à mostra, pela presença); vigia recusada, árvore
//   grande demais ou pasta de outra máquina caem para o botão "Atualizar" e uma leitura a cada 5 s (periódico), sempre
//   pelo `render`, nunca escondida;
// - nenhum timer de 1 s; o pedido de recarga entre cópias vai por `publicar`;
// - o duplo clique e o item "Abrir no editor" do menu abrem o arquivo no editor (`abrirNoEditor`; de outra máquina, só
//   para leitura); "Ver prévia" segue como prévia só de leitura no painel.
// Um mod, três papéis, escolhidos pelo `modo` dos props: painel (padrão), `menu` (popup de botão direito) e `acao`
// (diálogo de criar, renomear e excluir).
import { div } from "gpui-kit";
import { Editor, EditorState, Input, InputState, h_flex, v_flex } from "gpui-base";
import { checking, closeOverlay, home, notify, openOverlay, props, readTextFile, run, settings, shared, theme, window, writeTextFile, exec } from "herdr";
import {
  LIMITES, alturaDoMenu, caminhoCurto, criarFs, itensDoMenu, juntarPedidos, linguagemDe, linhasDaArvore, nomeDoArquivo,
  ordenarEntradas, pastaDe, pastasAfetadas, pedidoVale, pedidoVazio, syntaxDoTema,
} from "../lib/arquivos.js";
import { janelaAtiva } from "../lib/janela.js";
import { criarDespertador } from "../lib/despertador.js";
import { criarPeriodico } from "../lib/periodico.js";
import { criarPresenca } from "../lib/presenca.js";
import { publicar } from "../lib/publicar.js";
import { vigias } from "../lib/vigias-do-mod.js";
import { CHAVE as CHAVE_EDITOR, lerConfig as lerEditorExterno, nomeDoPadrao } from "../lib/editor-externo.js";
import { AbrirCom, abrirExterno } from "./abrir-com.js";
import { abrirNoEditor, cena, editorInstalado, lugarDoPainel, pedirRepoDoLugar } from "./estado.js";
import { repoDaPasta } from "../lib/repos.js";
import { avisoDaVista, linhaDaArvore } from "./pecas-arquivos.js";
import { botao, botaoDeTexto, itemDeMenu, monograma } from "./ui.js";

export const CHAVE_ATUALIZAR = "agentshift.arquivos.atualizar";
const INTERVALO_MANUAL_MS = 5000;

const fs = criarFs({ exec, escrever: writeTextFile, casa: home, plataforma: () => window()?.platform ?? "linux" });
const mensagem = (e) => String(e?.message ?? e);

/**
 * Onde a árvore está: a raiz do repositório do lugar do painel (`lugarDoPainel`) quando ele está num repositório já lido
 * no cache, senão o próprio cwd (a raiz troca quando o cache chegar).
 */
export function localDe(c) {
  const s = c.ativo;
  const info = s ? c.info.get(s.id) : null;
  const lugar = lugarDoPainel(c);
  const on = lugar.maquina;
  const raiz = lugar.cwd ? repoDaPasta(c.repos, on, lugar.cwd)?.topo ?? lugar.cwd : null;
  const pasta = info?.pasta ? c.estado.pastas.find((p) => p.id === info.pasta) ?? null : null;
  return { espaco: s?.id ?? null, nome: s?.name ?? "", raiz, on, pasta, chave: raiz ? `${on ?? ""}:${raiz}` : "" };
}

class PainelArquivos {
  init(_p, cx) {
    // O `cx` de uma chamada morre com ela: leitura pedida pela vigia ou pelo render começa pela tarefa do despertador.
    this.despertador = criarDespertador();
    this.fechado = false;
    this.chave = null;
    this.loc = { raiz: null, on: null, chave: "" };
    this.salvos = new Map(); // chave -> { abertas, arquivo }
    this.zerarArvore();
    this.vigia = null;
    this.eraManual = false;
    this.fila = pedidoVazio();
    this.emCurso = null;
    this.ultimoAtualizar = undefined;
    this.presenca = criarPresenca({ aoVoltar: () => this.iniciar(), aoEsconder: () => this.soltarVigia() });
    this.manual = criarPeriodico({ intervaloMs: INTERVALO_MANUAL_MS, ler: () => this.ler({ tudo: true }) });
    if (checking()) return; // no `herdr-app check` não há o que vigiar nem ler
    this.presenca.armar(cx);
    this.manual.armar(cx);
    this.despertador.armar(cx);
  }

  zerarArvore() {
    this.entradas = new Map();
    this.abertas = new Set();
    this.cortadas = new Set();
    this.marcas = {};
    this.ignorados = new Set();
    this.erro = null;
    this.selecionado = null;
    this.mostrarPrevia(null);
  }

  // --- vigia e leitura ---

  soltarVigia() {
    this.vigia?.soltar();
    this.vigia = null;
  }

  get modo() {
    if (!this.loc.raiz) return "vazio";
    return this.vigia?.modo === "vigia" ? "vigia" : "manual";
  }

  /** A vista voltou a aparecer, ou o local mudou: guarda o de antes, aloca a vigia e relê. */
  iniciar() {
    if (checking() || this.fechado) return;
    this.soltarVigia();
    if (this.chave !== this.loc.chave) {
      if (this.chave) this.salvos.set(this.chave, { abertas: this.abertas, arquivo: this.arquivo });
      const salvo = this.salvos.get(this.loc.chave);
      this.zerarArvore();
      this.abertas = new Set(salvo?.abertas);
      this.chave = this.loc.chave;
      if (salvo?.arquivo) this.mostrarPrevia(salvo.arquivo);
    }
    const { raiz, on } = this.loc;
    if (!raiz) return;
    // Outra máquina não tem vigia (o herdr só vigia pasta daqui).
    this.vigia = on ? null : vigias.alocar(this, raiz, (caminhos) => this.aoMudar(caminhos), () => this.despertador.acordar());
    this.eraManual = this.modo === "manual";
    if (this.eraManual) this.manual.invalidar();
    else this.ler({ tudo: true });
  }

  aoMudar(caminhos) {
    if (this.fechado) return;
    const a = pastasAfetadas(this.loc.raiz, caminhos, this.abertas);
    if (!a.tudo && !a.git && a.pastas.size === 0) return;
    this.ler(a);
  }

  /** Pede uma leitura (junta com as que esperam). Devolve a promessa de quando a fila esvaziar. */
  ler(pedido) {
    const p = { tudo: Boolean(pedido.tudo), pastas: new Set(pedido.pastas ?? []), git: Boolean(pedido.git) || Boolean(pedido.tudo) };
    this.fila = juntarPedidos(this.fila, p);
    if (this.emCurso) return this.emCurso;
    // sem a tarefa do despertador (no `herdr-app check`, ou já fechada) não há como ler
    if (!this.despertador.armado) return Promise.resolve();
    this.emCurso = new Promise((ok) => {
      this.despertador.rodar((cx) => cx.spawn(async (cx) => {
        try {
          while (pedidoVale(this.fila) && !this.fechado) {
            const vez = this.fila;
            this.fila = pedidoVazio();
            const antes = this.assinatura();
            await this.executar(vez, { chave: this.chave, raiz: this.loc.raiz, on: this.loc.on });
            if (!this.fechado && (this.assinatura() !== antes || !this.entradas.get("")?.length)) cx.notify();
          }
        } finally {
          this.emCurso = null;
          ok();
        }
      }));
    });
    return this.emCurso;
  }

  async executar(p, ctx) {
    if (!ctx.raiz) return;
    const vale = () => !this.fechado && this.chave === ctx.chave;
    const visiveis = ["", ...this.abertas].filter((r) => p.tudo || p.pastas.has(r));
    for (const rel of visiveis) {
      if (!vale()) return;
      await this.carregar(rel, ctx, vale);
    }
    if (!p.git || !vale()) return;
    try {
      const g = await fs.statusGit(ctx.raiz, ctx.on);
      if (!vale()) return;
      this.marcas = g.marcas;
      this.ignorados = g.ignorados;
    } catch {
      /* sem git, sem marcas */
    }
  }

  async carregar(rel, ctx, vale) {
    let lista;
    try {
      lista = await fs.listarPasta(rel ? `${ctx.raiz}/${rel}` : ctx.raiz, ctx.on);
    } catch (e) {
      if (!vale()) return;
      if (rel === "") this.erro = mensagem(e);
      else this.fecharPasta(rel); // sumiu ou ficou ilegível: sai da árvore sem barulho
      return;
    }
    if (!vale() || (rel && !this.abertas.has(rel))) return;
    let usadas = 0;
    for (const [r, es] of this.entradas) if (r !== rel) usadas += es.length;
    const { lista: ordenada, cortou } = ordenarEntradas(lista, usadas);
    this.entradas.set(rel, ordenada);
    if (cortou) this.cortadas.add(rel);
    else this.cortadas.delete(rel);
    if (rel === "") this.erro = null;
    // pasta aberta que não existe mais nesta pasta fecha
    const base = rel ? `${rel}/` : "";
    for (const a of [...this.abertas]) {
      if (!a.startsWith(base)) continue;
      const resto = a.slice(base.length);
      if (!resto.includes("/") && !ordenada.some((e) => e.dir && e.name === resto)) this.fecharPasta(a);
    }
  }

  assinatura() {
    return JSON.stringify([this.chave, this.erro, [...this.cortadas], [...this.entradas], this.marcas, [...this.ignorados], [...this.abertas]]);
  }

  fecharPasta(rel) {
    for (const a of [...this.abertas]) {
      if (a === rel || a.startsWith(`${rel}/`)) {
        this.abertas.delete(a);
        this.entradas.delete(a);
        this.cortadas.delete(a);
      }
    }
  }

  // --- gestos ---

  alternar(l, cx) {
    if (this.abertas.has(l.caminho)) this.fecharPasta(l.caminho);
    else {
      this.abertas.add(l.caminho);
      this.ler({ pastas: [l.caminho] }); // só a pasta aberta; o git não muda
    }
    cx.notify();
  }

  clicarArquivo(l, ev, cx) {
    // O motivo de não abrir (arquivo de outra máquina sem o editor) aparece na própria vista, sem `notify`.
    if ((ev?.click_count ?? 1) >= 2) this.aviso = abrirNoEditor({ caminho: `${this.loc.raiz}/${l.caminho}`, maquina: this.loc.on })?.erro ?? null;
    else this.selecionado = l.caminho;
    cx.notify();
  }

  abrirMenu(alvo0) {
    const alvo = { ...alvo0, padrao: nomeDoPadrao(lerEditorExterno(shared(CHAVE_EDITOR))), ...(editorInstalado() ? {} : { semEditor: true }) };
    const itens = itensDoMenu(alvo);
    openOverlay({
      mod: "agentshift", kind: "popup", width: 245, height: alturaDoMenu(itens),
      props: { view: "arquivos", modo: "menu", ...alvo, espaco: this.loc.espaco },
    });
  }

  abrirAcao(acao) {
    if (!this.loc.raiz) return;
    openOverlay({
      mod: "agentshift", kind: "dialog", width: 420, height: 200,
      props: { view: "arquivos", modo: "acao", acao, pasta: this.loc.raiz, on: this.loc.on },
    });
  }

  /** Comando `arquivos.previa:<caminho relativo>` (vem do menu) e `arquivos.atualizar`. */
  comando({ acao, arg }) {
    if (acao === "previa" && arg) this.mostrarPrevia(arg);
    else if (acao === "atualizar") this.manual.invalidar();
  }

  // --- prévia ---

  mostrarPrevia(rel) {
    this.codigo?.release();
    this.codigo = null;
    this.arquivo = rel;
    this.arquivoErro = null;
    this.previaGeracao = (this.previaGeracao ?? 0) + 1;
    if (!rel || checking() || !this.despertador?.armado) return;
    const minha = this.previaGeracao;
    const { raiz, on } = this.loc;
    const caminho = `${raiz}/${rel}`;
    this.despertador.rodar((cx) => cx.spawn(async (cx) => {
      let texto = null;
      try {
        const tamanho = await fs.tamanho(caminho, on);
        if (tamanho !== null && tamanho > LIMITES.previaMax) this.arquivoErro = "Arquivo maior que 1 MiB: sem prévia aqui";
        else {
          texto = await readTextFile(caminho, { on });
          if (texto === null) this.arquivoErro = "Este arquivo não existe mais";
          else if (texto.includes("\0")) this.arquivoErro = "Arquivo binário: sem prévia de texto";
        }
      } catch {
        this.arquivoErro = "Não foi possível mostrar a prévia";
      }
      if (minha !== this.previaGeracao || this.fechado) return;
      if (texto !== null && !this.arquivoErro) {
        const s = settings() ?? {};
        const limitado = texto.length > LIMITES.previaTexto;
        this.codigo = EditorState.new({
          language: linguagemDe(rel), readonly: true, soft_wrap: true,
          value: limitado ? `${texto.slice(0, LIMITES.previaTexto)}\n… (arquivo truncado)` : texto,
          font_family: s.font_family, font_size: Number(s.font_size) || 12, syntax: syntaxDoTema(theme()),
        });
      }
      cx.notify();
    }));
  }

  close() {
    this.fechado = true;
    this.despertador.soltar();
    vigias.soltarDe(this);
    this.vigia = null;
    this.codigo?.release();
    this.codigo = null;
  }

  // --- desenho ---

  render(cx) {
    const t = theme();
    const c = cena();
    pedirRepoDoLugar(c, lugarDoPainel(c));
    this.loc = localDe(c);
    if (!checking()) {
      this.presenca.noRender(); // o primeiro desenho (e cada volta) chama `iniciar`
      if (this.chave !== this.loc.chave) this.iniciar(); // trocou de espaço com a vista à mostra
      this.sincronizarAtualizar();
      if (this.modo === "manual") {
        if (!this.eraManual) {
          this.eraManual = true; // a vigia foi recusada depois: lê já
          this.manual.invalidar();
        }
        // A repetição de 5 s espera a janela ativa; entrar no modo manual e o "Atualizar" são eventos e leem sempre.
        this.manual.noRender(cx, janelaAtiva(window()));
      } else this.eraManual = false;
    }
    const { raiz, on } = this.loc;
    const linhas = linhasDaArvore({ entradas: this.entradas, abertas: this.abertas, marcas: this.marcas, ignorados: this.ignorados, raiz });
    const corDaPasta = this.loc.pasta ? t[this.loc.pasta.cor] ?? null : null;

    const topo = h_flex().h(40).flex_none().px(10).gap(8).items_center().border_b(1).border_color(t.border)
      .when(Boolean(this.arquivo), (e) => e.child(botao(t, { id: "arq-voltar", icone: "chevron-left", dica: "Voltar à árvore", aoClicar: (_e, k) => { this.mostrarPrevia(null); k.notify(); } })))
      .when(!this.arquivo, (e) => e.child(monograma(t, this.loc.nome || "?", corDaPasta)))
      .child(v_flex().flex_1().min_w(0)
        .child(div().id("arq-titulo").truncate().text_size(12.5).font_weight(700).text_color(t.foreground)
          .tooltip(raiz ? `${this.arquivo ? `${raiz}/${this.arquivo}` : raiz}` : "Nenhuma pasta")
          .on_mouse_down("right", (_e, k) => {
            k.stop_propagation();
            if (!raiz) return;
            this.abrirMenu(this.arquivo
              ? { path: `${raiz}/${this.arquivo}`, rel: this.arquivo, dir: false, on, raiz: false }
              : { path: raiz, rel: "", dir: true, on, raiz: true });
          })
          .child(this.arquivo ?? (this.loc.nome || "Arquivos")))
        .when(!this.arquivo && Boolean(raiz), (e) => e.child(div().truncate().text_size(10.5).text_color(t.dim).child(caminhoCurto(raiz, home())))))
      .when(Boolean(this.arquivo), (e) => e.child(botaoDeTexto(t, { id: "arq-copiar-previa", rotulo: "Copiar caminho", dica: "Copiar o caminho do arquivo", aoClicar: (_e, k) => this.copiar(`${raiz}/${this.arquivo}`, k) })))
      .when(!this.arquivo && Boolean(raiz) && this.modo === "manual", (e) => e.child(botao(t, { id: "arq-atualizar", icone: "refresh", dica: "Atualizar a árvore", aoClicar: (_e, k) => { this.manual.invalidar(); k.notify(); } })))
      .when(!this.arquivo && Boolean(raiz) && !on, (e) => e.child(botao(t, { id: "arq-novo-arquivo", icone: "arquivos/arquivo-novo", dica: "Novo arquivo na raiz", aoClicar: () => this.abrirAcao("novo-arquivo") })))
      .when(!this.arquivo && Boolean(raiz), (e) => e.child(botao(t, { id: "arq-nova-pasta", icone: "arquivos/pasta-nova", dica: "Nova pasta na raiz", aoClicar: () => this.abrirAcao("nova-pasta") })));

    const gestos = { pasta: (l, k) => this.alternar(l, k), arquivo: (l, ev, k) => this.clicarArquivo(l, ev, k),
      menu: (l) => this.abrirMenu({ path: `${raiz}/${l.caminho}`, rel: l.caminho, dir: l.dir, on, raiz: false }) };

    const vazia = !this.entradas.get("")?.length;
    const arvore = v_flex().id("arq-arvore").flex_1().min_h(0).overflow_y_scrollbar().p(6)
      .on_mouse_down("right", () => { if (raiz) this.abrirMenu({ path: raiz, rel: "", dir: true, on, raiz: true }); })
      .when(this.modo === "manual" && Boolean(raiz), (e) => e.child(avisoDaVista(t, "arq-aviso-manual", on
        ? "Pasta de outra máquina: a árvore se atualiza a cada 5 s ou pelo botão Atualizar."
        : "Pasta grande demais para vigiar (ou vigias em uso): a árvore se atualiza a cada 5 s ou pelo botão Atualizar.")))
      .children(linhas.map((l) => linhaDaArvore(t, l, this.selecionado, gestos)))
      .when(Boolean(this.erro), (e) => e.child(avisoDaVista(t, "arq-aviso-erro", `Não foi possível ler a pasta: ${this.erro}`)))
      .when(Boolean(this.aviso), (e) => e.child(avisoDaVista(t, "arq-aviso-abrir", this.aviso ?? "")))
      .when(!this.erro && vazia, (e) => e.child(avisoDaVista(t, "arq-aviso-vazia", !raiz ? "Nenhuma pasta neste espaço." : this.emCurso || !this.entradas.has("") ? "Carregando arquivos…" : "Pasta vazia")))
      .when(this.cortadas.size > 0, (e) => e.child(avisoDaVista(t, "arq-aviso-limite", "Lista limitada a 500 itens por pasta e 5.000 no total.")));

    const previa = this.codigo
      ? Editor.new(this.codigo).flex_1().min_h(0)
      : div().id("arq-previa-aviso").p(12).text_size(12).text_color(t.dim).child(this.arquivoErro ?? "Carregando arquivo…");

    return v_flex().id("arquivos").size_full().min_h(0).bg(t.chrome).text_color(t.foreground).text_size(13)
      .child(topo)
      .child(this.arquivo ? previa : arvore);
  }

  copiar(texto, cx) {
    cx.write_to_clipboard(texto);
    notify({ title: "Caminho copiado", body: texto, level: "info", timeout: 2000 });
  }

  /** Outra cópia (o diálogo) criou, renomeou ou excluiu algo: relê o que mudou, sem esperar a vigia. */
  sincronizarAtualizar() {
    const v = shared(CHAVE_ATUALIZAR);
    const n = v?.n;
    if (this.ultimoAtualizar === undefined) {
      this.ultimoAtualizar = n ?? null;
      return;
    }
    if ((n ?? null) === this.ultimoAtualizar) return;
    this.ultimoAtualizar = n ?? null;
    if (!v || (v.on ?? null) !== this.loc.on || !this.loc.raiz) return;
    const a = pastasAfetadas(this.loc.raiz, [v.pasta], this.abertas);
    if (a.tudo || a.pastas.size || a.git) this.ler({ ...a, git: true });
  }
}

/** O menu de botão direito (popup): ↑ ↓ Enter Esc. */
class MenuArquivos {
  init(spec, cx) {
    this.spec = spec;
    this.overlay = spec.overlay;
    this.itens = itensDoMenu(spec);
    this.acoes = this.itens.filter((i) => !i.sep);
    this.em = 0;
    this.handle = cx.focus_handle();
    this.handle.focus();
  }

  executar(item, cx) {
    const p = this.spec;
    if (this.overlay) closeOverlay(this.overlay);
    if (!item) return;
    const pasta = p.dir ? p.path : pastaDe(p.path);
    const erro = (titulo) => (e) => notify({ title: titulo, body: mensagem(e), level: "error" });
    switch (item.id) {
      case "editor": abrirNoEditor({ caminho: p.path, maquina: p.on ?? null }); break;
      case "externo": abrirExterno({ caminho: p.path }, "padrao").then((r) => r.erro && notify({ title: "Abrir no editor externo", body: r.erro, level: "error" })); break;
      case "abrir-com":
        openOverlay({ mod: "agentshift", kind: "popup", width: 260, height: 320, props: { view: "arquivos", modo: "abrir-com", caminho: p.path } });
        break;
      case "previa": run(`agentshift.arquivos.previa:${p.rel}`); break;
      case "terminal": run("tab.new", { space: p.espaco, folder: p.path }); break;
      case "abrir-gerenciador": fs.abrirNoSistema(p.path).catch(erro("Abrir no gerenciador de arquivos")); break;
      case "abrir-padrao": fs.abrirNoSistema(p.path).catch(erro("Abrir com o app padrão")); break;
      case "mostrar-pasta": fs.abrirNoSistema(pasta).catch(erro("Mostrar na pasta")); break;
      case "copiar-abs":
        cx.write_to_clipboard(p.path);
        notify({ title: "Caminho copiado", body: p.path, level: "info", timeout: 2000 });
        break;
      case "copiar-rel":
        cx.write_to_clipboard(p.rel);
        notify({ title: "Caminho relativo copiado", body: p.rel, level: "info", timeout: 2000 });
        break;
      case "novo-arquivo":
      case "nova-pasta":
        openOverlay({ mod: "agentshift", kind: "dialog", width: 420, height: 200, props: { view: "arquivos", modo: "acao", acao: item.id, pasta, on: p.on } });
        break;
      case "renomear":
        openOverlay({ mod: "agentshift", kind: "dialog", width: 420, height: 200, props: { view: "arquivos", modo: "acao", acao: "renomear", path: p.path, on: p.on } });
        break;
      case "excluir":
        openOverlay({ mod: "agentshift", kind: "dialog", modal: true, width: 440, height: 230, props: { view: "arquivos", modo: "acao", acao: "excluir", path: p.path, dir: p.dir, on: p.on } });
        break;
    }
  }

  render() {
    const t = theme();
    let n = -1;
    return v_flex().id("arq-menu").track_focus(this.handle).size_full().min_h(0).p(5).bg(t.popover).text_color(t.foreground).text_size(12.5)
      .on_key_down((e, k) => {
        if (!this.acoes.length) return;
        if (e.key === "down") this.em = (this.em + 1) % this.acoes.length;
        else if (e.key === "up") this.em = (this.em + this.acoes.length - 1) % this.acoes.length;
        else if (e.key === "enter") this.executar(this.acoes[this.em], k);
        else if (e.key === "escape" && this.overlay) closeOverlay(this.overlay);
        else return;
        k.notify();
      })
      .child(div().h(26).px(8).pt(4).text_size(11).font_weight(700).text_color(t.muted).truncate().child(nomeDoArquivo(this.spec.path) || this.spec.path || ""))
      .children(this.itens.map((it, i) => {
        if (it.sep) return div().id(`menu-sep-${i}`).mx(7).my(4).h(1).bg(t.border);
        const meu = ++n;
        return itemDeMenu(t, {
          id: `menu-${it.id}`, rotulo: it.rotulo, dica: it.dica, icone: it.icone, perigo: it.perigo, realce: meu === this.em,
          aoClicar: (_e, k) => this.executar(it, k),
        });
      }));
  }
}

const TITULOS = { "novo-arquivo": "Novo arquivo", "nova-pasta": "Nova pasta", renomear: "Renomear" };

/** O diálogo de novo arquivo, nova pasta, renomear e excluir. */
class AcaoArquivos {
  init(spec, cx) {
    this.spec = spec;
    this.overlay = spec.overlay;
    this.erro = null;
    this.ocupado = false;
    this.fechado = false;
    this.handle = cx.focus_handle();
    if (spec.acao === "excluir") this.handle.focus();
    else if (!checking()) {
      this.entrada = InputState.new({ placeholder: spec.acao === "nova-pasta" ? "nome-da-pasta" : "arquivo.ts", value: spec.acao === "renomear" ? nomeDoArquivo(spec.path) : "" });
      this.entrada.on("submit", (_e, cx) => this.confirmar(cx));
      this.entrada.focus();
    }
  }

  fechar() {
    if (this.overlay) closeOverlay(this.overlay);
  }

  confirmar(cx) {
    if (this.ocupado) return;
    const p = this.spec;
    this.ocupado = true;
    this.erro = null;
    cx.notify();
    cx.spawn(async (k) => {
      try {
        const nome = this.entrada?.value() ?? "";
        let pastaMexida;
        if (p.acao === "novo-arquivo") {
          const criado = await fs.criarArquivo(p.pasta, nome);
          abrirNoEditor({ caminho: criado, maquina: p.on ?? null });
          pastaMexida = p.pasta;
        } else if (p.acao === "nova-pasta") {
          await fs.criarPasta(p.pasta, nome, p.on);
          pastaMexida = p.pasta;
        } else if (p.acao === "renomear") {
          await fs.renomearItem(p.path, nome, p.on);
          pastaMexida = pastaDe(p.path);
        } else {
          const r = await fs.excluirItem(p.path, p.on);
          pastaMexida = pastaDe(p.path);
          notify({ title: r.lixeira ? "Movido para a lixeira" : "Excluído", body: nomeDoArquivo(p.path), level: "info", timeout: 2500 });
        }
        publicar(CHAVE_ATUALIZAR, { n: Date.now(), pasta: pastaMexida, on: p.on ?? null });
        this.fechar();
      } catch (e) {
        this.erro = mensagem(e);
        this.ocupado = false;
        if (!this.fechado) k.notify();
      }
    });
  }

  close() {
    this.fechado = true;
    this.entrada?.release();
  }

  render() {
    const t = theme();
    const p = this.spec;
    const excluir = p.acao === "excluir";
    const titulo = excluir ? (p.dir ? "Excluir pasta?" : "Excluir arquivo?") : TITULOS[p.acao] ?? "Ação";
    const ok = excluir ? "Excluir" : p.acao === "renomear" ? "Renomear" : "Criar";
    return v_flex().id("arq-acao").size_full().p(16).gap(10).bg(t.popover).text_color(t.foreground)
      .track_focus(this.handle)
      .on_key_down((e, k) => {
        if (e.key === "escape") this.fechar();
        else if (e.key === "enter" && excluir) this.confirmar(k);
      })
      .child(div().text_size(14).font_weight(700).child(titulo))
      .when(excluir, (e) => e
        .child(div().text_size(12).text_color(t.muted).child("Vai para a lixeira do sistema; sem lixeira (ou em outra máquina), é apagado de vez."))
        .child(div().p(8).rounded(6).bg(t.raised).border(1).border_color(t.border).text_size(11.5).truncate().child(p.path ?? "")))
      .when(!excluir && Boolean(this.entrada), (e) => e
        .child(div().text_size(11.5).text_color(t.muted).truncate().child(p.acao === "renomear" ? p.path ?? "" : p.pasta ?? ""))
        .child(div().id("arq-acao-entrada").h(32).px(10).flex().items_center().rounded(6).bg(t.input).border(1).border_color(t.border)
          .child(Input.new(this.entrada).flex_1().text_size(12.5).text_color(t.foreground))))
      .when(Boolean(this.erro), (e) => e.child(div().id("arq-acao-erro").text_size(11.5).text_color(t.blocked).child(this.erro)))
      .child(h_flex().flex_1().items_end().justify_end().gap(8)
        .child(botaoDeTexto(t, { id: "arq-cancelar", rotulo: "Cancelar", dica: "Fechar sem fazer nada (Esc)", aoClicar: () => this.fechar() }))
        .child(botaoDeTexto(t, { id: "arq-confirmar", rotulo: this.ocupado ? "Aguarde…" : ok, dica: excluir ? "Excluir de vez este item (Enter)" : `${ok} (Enter)`, aoClicar: (_e, k) => this.confirmar(k), perigo: excluir, primario: !excluir })));
  }
}

export class Arquivos {
  init(_dado, cx) {
    const p = props() ?? {};
    const Parte = p.modo === "menu" ? MenuArquivos : p.modo === "acao" ? AcaoArquivos : p.modo === "abrir-com" ? AbrirCom : PainelArquivos;
    this.parte = new Parte();
    this.parte.init(p, cx);
  }

  render(cx) {
    return this.parte.render(cx);
  }

  comando(c, cx) {
    this.parte.comando?.(c, cx);
  }

  close(cx) {
    this.parte.close?.(cx);
  }
}
