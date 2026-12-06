// A janela Entrada do painel (D58, D75): os itens avulsos da pasta em foco (em "Todas", agrupados por pasta), mais novos
// em cima, com idade. Editar, apagar (pede confirmação) e "Virar ticket": mostra o texto inteiro, pede o épico e só
// depois do clique em "Criar ticket" chama o programa de tickets. Lê o arquivo da pasta ao aparecer, ao trocar de
// escopo e quando a vigia da pasta `entrada/` avisa; parada, nenhuma leitura. Vigia caída (modo manual): o aviso e o
// botão Reler. O que espera um `await` depois de um clique (gravar, promover) corre numa tarefa (`tarefa`).
import { div, svg } from "gpui-kit";
import { Input, InputState, h_flex, v_flex } from "gpui-base";
import { appHome, checking, openOverlay, run, theme } from "herdr";
import { FORA, PASTA_DA_ENTRADA, apagar, arquivoDaPasta, editar, ler, marcarPromovido, mudar, ordenados, pastaDoArquivo, tituloDoTexto } from "../lib/entrada.js";
import { novoEpico, novoTicket } from "../lib/gestor-do-mod.js";
import { vigias } from "../lib/vigias-do-mod.js";
import { criarDespertador } from "../lib/despertador.js";
import { criarPresenca } from "../lib/presenca.js";
import { idade } from "../lib/sessoes.js";
import { tickets } from "../lib/tickets-do-mod.js";
import { abrirCaptura, cena } from "./estado.js";
import { ioDaEntrada, nomeDoDestino } from "./pecas-entrada.js";
import { blocoDePasta, botao, botaoDeTexto, icone, itemDeMenu, selo } from "./ui.js";

const chaveDe = (idPasta) => idPasta ?? FORA;
const idDeChave = (chave) => (chave === FORA ? null : chave);
const cortar = (t, n) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);

export class Entrada {
  init(_p, cx) {
    // O `cx` de uma chamada morre com ela: o que chega depois (vigia, leitura, gravação) acorda pelo despertador.
    this.despertador = criarDespertador();
    this.fechado = false;
    this.lidos = new Map(); // chave -> { estado, bruto }
    this.erros = new Map(); // chave -> mensagem
    this.chaveDoEscopo = null; // os arquivos que a vista está lendo/mostrando (ids de pasta, juntos)
    this.vigia = null;
    this.pastaGarantida = false;
    this.edicao = null; // { chave, id, campo }
    this.promocao = null;
    this.erro = null;
    this.presenca = criarPresenca({ aoVoltar: () => this.iniciar(), aoEsconder: () => this.soltarVigia() });
    if (checking()) return;
    this.presenca.armar(cx);
    this.despertador.armar(cx);
  }

  close() {
    this.fechado = true;
    this.despertador.soltar();
    vigias.soltarDe(this);
    this.vigia = null;
    this.edicao?.campo.release();
    this.promocao?.titulo?.release();
  }

  soltarVigia() {
    this.vigia?.soltar();
    this.vigia = null;
  }

  /** Pede desenho: com o `cx` da chamada quando há um, senão pelo despertador. */
  desenhar(cx) {
    if (cx) cx.notify();
    else this.despertador.acordar();
  }

  /** As pastas (ids; null = fora de pasta) cujos itens a vista mostra agora. */
  idsDoEscopo(c) {
    return c.escopo ? [c.escopo] : [...c.estado.pastas.map((p) => p.id), null];
  }

  /** A vista voltou a aparecer: aloca a vigia da pasta `entrada/` e relê o que está em foco. */
  iniciar() {
    if (checking() || this.fechado) return;
    this.soltarVigia();
    this.despertador.rodar((cx) => cx.spawn(async () => {
      // A pasta `entrada/` vem do instalador; sem ela, a vigia falha e a vista fica em modo manual (botão Reler).
      if (this.fechado || !this.presenca.aMostra) return;
      this.soltarVigia();
      this.vigia = vigias.alocar(this, PASTA_DA_ENTRADA(appHome()), (caminhos) => this.aoMudar(caminhos), () => this.despertador.acordar());
    }));
    this.carregar(this.idsDoEscopo(cena()));
  }

  aoMudar(caminhos) {
    if (this.fechado) return;
    const meus = new Set(this.idsDoEscopo(cena()).map(chaveDe));
    const ids = [];
    for (const caminho of caminhos ?? []) {
      const id = pastaDoArquivo(caminho);
      if (id !== undefined && meus.has(chaveDe(id)) && !ids.includes(id)) ids.push(id);
    }
    if (ids.length) this.carregar(ids);
  }

  /** Lê os arquivos dessas pastas (só os que estão em foco são pedidos por quem chama). */
  carregar(ids) {
    this.despertador.rodar((cx) => cx.spawn(async (cx) => {
      for (const id of ids) {
        const chave = chaveDe(id);
        try {
          const r = await ler(ioDaEntrada, arquivoDaPasta(appHome(), id));
          this.lidos.set(chave, r);
          this.erros.delete(chave);
        } catch (e) {
          this.erros.set(chave, e instanceof Error ? e.message : String(e));
        }
      }
      if (!this.fechado) cx.notify();
    }));
  }

  /**
   * Corre `f(cx)` numa tarefa: o `cx` de um clique morre no primeiro `await`, o da tarefa vale até ela acabar. Pelo
   * despertador, vale de qualquer lugar (clique, comando, Enter); no fim, um desenho.
   */
  tarefa(f) {
    this.despertador.rodar((cx) => cx.spawn(async (cx) => {
      try {
        await f(cx);
      } finally {
        if (!this.fechado) cx.notify();
      }
    }));
  }

  /** Grava uma edição no arquivo da pasta (relendo e tentando de novo uma vez se mudou por fora). Devolve true se gravou. */
  async gravar(chave, f) {
    try {
      const r = await mudar(ioDaEntrada, arquivoDaPasta(appHome(), idDeChave(chave)), f);
      this.lidos.set(chave, { estado: r.estado, bruto: r.bruto });
      this.erro = null;
      return true;
    } catch (e) {
      this.erro = `Não gravei: ${e instanceof Error ? e.message : String(e)}`;
      return false;
    }
  }

  /** Aplica uma edição numa tarefa. */
  aplicar(chave, f) {
    this.tarefa(() => this.gravar(chave, f));
  }

  /** Os comandos `entrada.apagar:<chave>|<idDoItem>`, vindos da confirmação. */
  comando({ acao, arg }) {
    if (acao !== "apagar" || typeof arg !== "string") return;
    const corte = arg.indexOf("|");
    if (corte < 1) return;
    const chave = arg.slice(0, corte);
    const id = arg.slice(corte + 1);
    if (!this.lidos.has(chave)) return;
    this.aplicar(chave, (e) => apagar(e, id));
  }

  // --- editar ---

  comecarEdicao(chave, item, cx) {
    this.edicao?.campo.release();
    const campo = InputState.new({ placeholder: "Texto do item", value: item.texto });
    campo.on("submit", () => this.salvarEdicao());
    campo.focus();
    this.edicao = { chave, id: item.id, campo };
    this.desenhar(cx);
  }

  cancelarEdicao(cx) {
    this.edicao?.campo.release();
    this.edicao = null;
    this.desenhar(cx);
  }

  salvarEdicao() {
    const e = this.edicao;
    if (!e) return;
    const texto = e.campo.value();
    this.tarefa(async () => {
      const ok = await this.gravar(e.chave, (est) => editar(est, e.id, texto));
      if (ok && this.edicao === e) {
        e.campo.release();
        this.edicao = null;
      }
    });
  }

  pedirApagar(chave, item) {
    openOverlay({
      mod: "agentshift", kind: "dialog", width: 380, height: 160,
      props: { view: "confirmar", acao: `agentshift.entrada.apagar:${chave}|${item.id}`, texto: `Apagar este item da Entrada? "${cortar(item.texto, 120)}"` },
    });
  }

  // --- virar ticket ---

  comecarPromocao(chave, item, cx) {
    const idPasta = idDeChave(chave);
    if (idPasta === null) return;
    this.promocao?.titulo?.release();
    const p = { chave, idPasta, item, epicos: null, escolhido: null, titulo: null, ocupado: false, erro: null };
    this.promocao = p;
    cx.notify();
    cx.spawn(async (cx) => {
      const r = await tickets(["listar", "--pasta", idPasta]);
      if (this.promocao !== p) return;
      if (r.ok) {
        p.epicos = (r.epicos ?? []).map((e) => ({ id: e.id, titulo: e.titulo }));
        p.escolhido = p.epicos[0]?.id ?? "novo";
      } else {
        p.epicos = [];
        p.escolhido = "novo";
        p.erro = `Não consegui listar os épicos: ${r.erro}`;
      }
      if (p.escolhido === "novo") this.abrirCampoDoEpico(p);
      cx.notify();
    });
  }

  abrirCampoDoEpico(p) {
    if (p.titulo) return;
    p.titulo = InputState.new({ placeholder: "Título do épico novo", value: "" });
    p.titulo.focus();
  }

  cancelarPromocao(cx) {
    this.promocao?.titulo?.release();
    this.promocao = null;
    this.desenhar(cx);
  }

  /**
   * O clique em "Criar ticket", depois de a pessoa ver o texto: só aqui o programa de tickets é chamado (pelas mesmas
   * funções da janela Épicos: a descrição vai por um temporário, apagado depois do `ticket-novo`). Corre numa tarefa.
   */
  confirmarPromocao(cx) {
    const p = this.promocao;
    if (!p || p.ocupado || p.epicos === null || !p.escolhido) return;
    const novo = p.escolhido === "novo";
    const tituloDoEpico = novo ? (p.titulo?.value() ?? "").trim() : "";
    if (novo && !tituloDoEpico) {
      p.erro = "Dê um título ao épico novo.";
      return cx.notify();
    }
    p.ocupado = true;
    p.erro = null;
    cx.notify();
    this.tarefa(async () => {
      try {
        let epico = p.escolhido;
        if (novo) {
          const e = await novoEpico({ idDaPasta: p.idPasta, titulo: tituloDoEpico });
          if (!e.ok) throw new Error(`o épico não foi criado: ${e.erro}`);
          epico = e.epico.id;
        }
        const r = await novoTicket({ idDoEpico: epico, idDaPasta: p.idPasta, titulo: tituloDoTexto(p.item.texto), descricao: `${p.item.texto}\n`, origem: "entrada" });
        if (!r.ok) throw new Error(`o ticket não foi criado: ${r.erro}`);
        const marca = { epico, ticket: r.ticket?.id ?? "", em: Date.now() };
        const ok = await this.gravar(p.chave, (e) => marcarPromovido(e, p.item.id, marca));
        if (!ok) throw new Error(`o ticket ${marca.ticket} foi criado, mas não consegui marcar o item (${this.erro})`);
        if (this.promocao === p) {
          p.titulo?.release();
          this.promocao = null;
        }
      } catch (e) {
        p.ocupado = false;
        p.erro = e instanceof Error ? e.message : String(e);
      }
    });
  }

  verNoEpico() {
    run("layout.show", { id: "painel" });
    run("layout.select", { stack: "janelas", child: "epicos" });
  }

  // --- desenho ---

  render(cx) {
    this.presenca.noRender();
    const t = theme();
    const c = cena();
    // Trocou de escopo (ou de pastas): lê os arquivos do novo foco.
    const ids = this.idsDoEscopo(c);
    const chave = ids.map(chaveDe).join(",");
    if (chave !== this.chaveDoEscopo) {
      const primeira = this.chaveDoEscopo === null;
      this.chaveDoEscopo = chave;
      if (!primeira && !checking()) this.carregar(ids);
    }
    const corpo = this.promocao ? this.telaDePromocao(t, c, cx) : this.lista(t, c, ids, cx);
    return v_flex().id("entrada").size_full().min_h(0).bg(t.chrome).text_color(t.foreground).text_size(12.5).child(corpo);
  }

  cabeca(t, c, total) {
    return h_flex().id("entrada-cabeca").h(36).px(10).gap(8).flex_none().items_center().border_b(1).border_color(t.border)
      .child(svg(icone("bandeja")).size(14).flex_none().text_color(t.muted))
      .child(div().flex_1().min_w(0).truncate().text_size(13).font_weight(600).child(c.escopo ? `Entrada · ${nomeDoDestino(c, c.escopo)}` : "Entrada · todas as pastas"))
      .when(total > 0, (el) => el.child(selo(t, total, t.muted)))
      .child(botao(t, { id: "entrada-reler", icone: "refresh", dica: "Reler os itens da Entrada", aoClicar: () => this.carregar(this.idsDoEscopo(cena())) }))
      .child(botao(t, { id: "entrada-anotar", icone: "plus", dica: "Anotar na Entrada (ctrl-alt-e)", aoClicar: () => abrirCaptura() }));
  }

  lista(t, c, ids, cx) {
    const secoes = ids.map((id) => ({ id, chave: chaveDe(id), itens: ordenados(this.lidos.get(chaveDe(id))?.estado ?? { itens: [] }) }));
    const total = secoes.reduce((n, s) => n + s.itens.filter((i) => !i.promovido).length, 0);
    const vazia = secoes.every((s) => s.itens.length === 0);
    const corpo = v_flex().id("entrada-lista").flex_1().min_h(0).overflow_y_scrollbar().p(8).gap(8);
    if (this.erro) corpo.child(div().text_size(12).text_color(t.blocked).child(this.erro));
    // A vigia pode cair depois de alocada (o `modo` muda): lido a cada desenho.
    if (this.vigia?.modo === "manual") {
      corpo.child(h_flex().id("entrada-manual").gap(8).items_center().p(6).rounded(6).bg(t.raised)
        .child(div().flex_1().min_w(0).text_size(11.5).text_color(t.muted).child("A Entrada não está sendo vigiada: o que mudar por fora só aparece ao reler."))
        .child(botaoDeTexto(t, { id: "entrada-manual-reler", rotulo: "Reler", dica: "Ler os itens da Entrada de novo", aoClicar: () => this.carregar(this.idsDoEscopo(cena())) })));
    }
    for (const s of secoes) {
      const erroDaPasta = this.erros.get(s.chave);
      if (erroDaPasta) corpo.child(div().text_size(12).text_color(t.blocked).child(`Não consegui ler a Entrada: ${erroDaPasta}`));
      if (c.escopo === null && s.itens.length > 0) corpo.child(this.cabecaDaPasta(t, c, s));
      for (const item of s.itens) corpo.child(this.cartao(t, s, item, cx));
    }
    if (vazia) {
      corpo.child(div().id("entrada-vazia").p(8).text_color(t.muted)
        .child(`Nada na Entrada${c.escopo ? ` de ${nomeDoDestino(c, c.escopo)}` : ""}. Anote com ctrl-alt-e: o item fica aqui até você transformá-lo em ticket.`));
    }
    return v_flex().size_full().min_h(0).child(this.cabeca(t, c, total)).child(corpo);
  }

  cabecaDaPasta(t, c, s) {
    const pasta = c.estado.pastas.find((p) => p.id === s.id);
    return h_flex().id(`entrada-pasta-${s.chave}`).h(22).gap(6).items_center().tooltip(`Itens da Entrada de ${nomeDoDestino(c, s.id)}`)
      .child(blocoDePasta(t, pasta?.cor ?? null, 14))
      .child(div().flex_1().min_w(0).truncate().text_size(11.5).font_weight(600).text_color(t.muted).child(nomeDoDestino(c, s.id)))
      .child(selo(t, s.itens.length, t.muted));
  }

  cartao(t, s, item, cx) {
    const id = `${s.chave}-${item.id}`;
    const editando = this.edicao && this.edicao.chave === s.chave && this.edicao.id === item.id;
    // A cara da Entrada: o ícone de bandeja num quadrado tracejado de borda, nunca monograma nem ícone de programa.
    const marca = h_flex().size(18).flex_none().rounded(5).items_center().justify_center().bg(t.raised).border(1).border_color(t.border)
      .child(svg(icone("bandeja")).size(11).text_color(item.promovido ? t.done : t.muted));
    const el = v_flex().id(`item-${id}`).p(8).gap(6).rounded(8).bg(t.surface).border(1).border_color(t.border);
    if (editando) {
      return el
        .child(div().w_full().child(Input.new(this.edicao.campo)))
        .child(h_flex().gap(6).justify_end()
          .child(botaoDeTexto(t, { id: `cancelar-${id}`, rotulo: "Cancelar", dica: "Descartar a edição", aoClicar: (_e, cx) => this.cancelarEdicao(cx) }))
          .child(botaoDeTexto(t, { id: `salvar-${id}`, rotulo: "Salvar", dica: "Guardar o texto novo (Enter)", primario: true, aoClicar: () => this.salvarEdicao() })));
    }
    const rodape = h_flex().gap(4).items_center()
      .child(div().flex_1().min_w(0).text_size(11).text_color(t.dim).tooltip(item.criado ? new Date(item.criado).toLocaleString("pt-BR") : "sem data").child(item.criado ? idade(item.criado) : ""));
    if (item.promovido) {
      rodape.child(botaoDeTexto(t, { id: `ver-${id}`, rotulo: "ver no épico", dica: `Abrir a janela Épicos (ticket ${item.promovido.ticket})`, aoClicar: () => this.verNoEpico() }));
    } else {
      rodape
        .child(botao(t, { id: `editar-${id}`, icone: "doc", dica: "Editar o texto do item", aoClicar: (_e, cx) => this.comecarEdicao(s.chave, item, cx) }))
        .child(botao(t, { id: `apagar-${id}`, icone: "close", dica: "Apagar o item (pede confirmação)", perigo: true, aoClicar: () => this.pedirApagar(s.chave, item) }))
        .child(botaoDeTexto(t, {
          id: `virar-${id}`, rotulo: "Virar ticket", ativo: s.id !== null,
          dica: s.id === null ? "Itens fora de pasta não viram ticket: nenhum épico os recebe" : "Ver o texto inteiro e escolher o épico (nada é criado ainda)",
          aoClicar: (_e, cx) => this.comecarPromocao(s.chave, item, cx),
        }));
    }
    const texto = div().flex_1().min_w(0).text_color(item.promovido ? t.dim : t.foreground).when(Boolean(item.promovido), (e) => e.line_through()).child(cortar(item.texto, 300));
    return el.child(h_flex().gap(8).items_start().child(marca).child(texto)).child(rodape);
  }

  telaDePromocao(t, c, cx) {
    const p = this.promocao;
    const lista = v_flex().id("promocao-epicos").gap(2);
    if (p.epicos === null) lista.child(div().text_color(t.muted).child("Lendo os épicos da pasta…"));
    else {
      for (const e of p.epicos) {
        lista.child(itemDeMenu(t, {
          id: `epico-${e.id}`, rotulo: e.titulo || e.id, dica: `Pôr o ticket no épico ${e.titulo || e.id}`, marcado: p.escolhido === e.id,
          aoClicar: (_e, cx) => {
            p.escolhido = e.id;
            cx.notify();
          },
        }));
      }
      lista.child(itemDeMenu(t, {
        id: "epico-novo", rotulo: p.epicos.length ? "Novo épico…" : "Criar um épico para esta pasta", dica: "Criar um épico novo e pôr o ticket nele", icone: "plus", marcado: p.escolhido === "novo",
        aoClicar: (_e, cx) => {
          p.escolhido = "novo";
          this.abrirCampoDoEpico(p);
          cx.notify();
        },
      }));
      if (p.escolhido === "novo" && p.titulo) lista.child(div().w_full().px(4).child(Input.new(p.titulo)));
    }
    const pronto = p.epicos !== null && Boolean(p.escolhido) && !p.ocupado;
    return v_flex().id("promocao").size_full().min_h(0).p(10).gap(10)
      .child(div().text_size(13).font_weight(600).child("Virar ticket"))
      .child(div().text_size(11).text_color(t.muted).child("Este é o texto que vira a descrição do ticket:"))
      .child(div().id("promocao-texto").max_h(180).flex_none().overflow_y_scrollbar().p(8).rounded(8).bg(t.surface).border(1).border_color(t.border).child(p.item.texto))
      .child(div().text_size(11).text_color(t.muted).child(`Título: ${tituloDoTexto(p.item.texto)}`))
      .child(div().text_size(11).text_color(t.muted).child(`Épico (pasta ${nomeDoDestino(c, p.idPasta)}):`))
      .child(lista)
      .when(Boolean(p.erro), (el) => el.child(div().text_size(12).text_color(t.blocked).child(p.erro)))
      .child(h_flex().gap(6).justify_end().mt(4)
        .child(botaoDeTexto(t, { id: "promocao-cancelar", rotulo: "Cancelar", dica: "Voltar sem criar nada", aoClicar: (_e, cx) => this.cancelarPromocao(cx) }))
        .child(botaoDeTexto(t, {
          id: "promocao-criar", rotulo: p.ocupado ? "Criando…" : "Criar ticket", primario: true, ativo: pronto,
          dica: pronto ? "Criar o ticket neste épico e marcar o item como promovido" : "Escolha o épico primeiro",
          aoClicar: (_e, cx) => this.confirmarPromocao(cx),
        })));
  }
}
