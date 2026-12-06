import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, checking, readTextFile, theme } from "herdr";
import { ESPECIES, RARIDADES, especieDe, raridadeDe } from "./arte.js";
import { lerColecao, melhorEncontro, reunirEncontros } from "./colecao.js";
import { Figuras, arquivoDaColecao, botaoFechar, elencoAtual } from "./vista.js";

export class Colecao {
  figuras = new Figuras();
  historico = new Map();
  carregou = false;
  iniciou = false;
  erro = "";
  especie = null;
  encontro = null;

  init(props) { this.overlay = props.overlay; }

  carregar(cx) {
    if (this.iniciou || checking()) return;
    this.iniciou = true;
    cx.spawn(async cx => {
      try {
        for (const p of lerColecao(await readTextFile(arquivoDaColecao()))) this.historico.set(p.id, p);
        this.carregou = true;
      } catch (e) { this.erro = "Não consegui ler a coleção: " + e.message + ". O arquivo não foi sobrescrito."; }
      cx.notify();
    });
  }

  cartao(t, especie, melhor, quantidade, selecionada, cx) {
    const cor = melhor ? t[raridadeDe(melhor.raridade).tema] : t.dim;
    const figura = this.figuras.desenhar(t, melhor ?? { especie: especie.id }, 48, cx, !melhor);
    const dica = melhor ? `${especie.name}: melhor ${raridadeDe(melhor.raridade).name} (encontrado ${quantidade} ${quantidade === 1 ? "vez" : "vezes"}) — clique para ver os encontros`
      : "Espécie ainda não encontrada";
    return v_flex().id("especie-" + especie.id).flex_1().min_w(0).h(108).gap(5).items_center().justify_center()
      .rounded(7).bg(selecionada ? t.selected : t.raised).border(1).border_color(selecionada ? t.accent : t.border)
      .tooltip(dica).cursor_pointer().hover(s => s.bg(t.hover)).on_click((_e, k) => {
        this.especie = especie.id;
        this.encontro = null;
        k.notify();
      })
      .child(h_flex().size(48).when(Boolean(figura), el => el.child(figura)))
      .child(div().text_color(melhor ? t.foreground : t.dim).child(melhor ? especie.name : "???"))
      .child(div().text_size(10).text_color(cor).child(melhor ? "★".repeat(raridadeDe(melhor.raridade).stars) : "não encontrado"));
  }

  painel(t, lista, vivos, elenco, cx) {
    const painel = v_flex().w(280).h_full().flex_none().p(14).gap(9).border_l(1).border_color(t.border)
      .child(h_flex().justify_end().child(botaoFechar(t, "fechar-colecao", this.overlay)));
    if (!lista.length) return painel.child(div().text_color(t.muted).child(this.especie ? "não encontrado" : "Selecione uma espécie"));
    const p = lista.find(e => e.id === this.encontro) ?? melhorEncontro(lista);
    const figura = this.figuras.desenhar(t, p, 96, cx);
    const raridade = raridadeDe(p.raridade);
    return painel
      .child(v_flex().id("pet-em-destaque").h(164).items_center().justify_center().gap(4).bg(t.raised).rounded(8)
        .when(Boolean(figura), el => el.child(figura)).child(div().text_size(18).font_weight(700).child(p.nome))
        .child(div().text_color(t[raridade.tema]).child(especieDe(p.especie).name + " · " + raridade.name + (p.shiny ? " · ✦ shiny" : ""))))
      .child(div().font_weight(600).child("Encontros"))
      .child(v_flex().id("pets-encontros").min_h(0).flex_1().gap(4).overflow_y_scrollbar().children(lista.map(e =>
        v_flex().id("encontro-" + e.id).flex_none().p(7).gap(3).rounded(6).cursor_pointer().bg(e.id === p.id ? t.selected : t.raised)
          .tooltip(e.nome + " · " + especieDe(e.especie).name + " (" + raridadeDe(e.raridade).name + ") — clique para ver este encontro")
          .hover(s => s.bg(t.hover)).on_click((_ev, k) => { this.encontro = e.id; k.notify(); })
          .child(e.nome + " · " + e.agente)
          .child(div().text_color(t.muted).child(e.espaco + " · " + new Date(e.em).toISOString().slice(0, 10)))
          .child(vivos.has(e.endereco) && elenco[e.endereco]?.id === e.id ? div().text_color(t.ansi2).child("● com você") : div().text_color(t.dim).child("encerrado")))));
  }

  render(cx) {
    this.carregar(cx);
    const t = theme(), elenco = elencoAtual();
    const { porEspecie, total, shiny } = reunirEncontros(this.historico, this.carregou ? elenco : {});
    const selecionada = this.especie ?? porEspecie.keys().next().value;
    const melhores = new Map([...porEspecie].map(([id, encontros]) => [id, melhorEncontro(encontros)]));
    const grade = ESPECIES.map(e => this.cartao(t, e, melhores.get(e.id), porEspecie.get(e.id)?.length ?? 0, selecionada === e.id, cx));
    const aviso = this.erro || this.figuras.erro;
    // as duas colunas começam no topo (o h_flex centraliza na vertical por padrão)
    return h_flex().size_full().items_start().bg(t.popover).text_color(t.foreground).text_size(12)
      .child(v_flex().flex_1().min_w(0).h_full().p(18).gap(9)
        .child(div().text_size(19).font_weight(700).child("Coleção de pets"))
        .child(h_flex().gap(6).items_center().child(div().flex_1().text_color(t.muted).child(`${total} ${total === 1 ? "encontrado" : "encontrados"} · ${shiny} shiny`))
          .child(div().child(porEspecie.size + " / 18 espécies")))
        .child(h_flex().h(8).flex_none().rounded(4).overflow_hidden().bg(t.raised).children(RARIDADES.map(r =>
          div().h(8).bg(t[r.tema]).w((100 * [...melhores.values()].filter(p => p.raridade === r.id).length / ESPECIES.length) + "%"))))
        .when(Boolean(aviso), el => el.child(div().text_color(t.blocked).child(aviso)))
        .when(this.carregou && !total, el => el.child("Nenhum pet encontrado ainda: cada agente que começa a trabalhar choca um ovo."))
        .children([0, 6, 12].map(i => h_flex().gap(4).children(grade.slice(i, i + 6)))))
      .child(this.painel(t, porEspecie.get(selecionada) ?? [], new Set(agents().map(a => a.address)), elenco, cx));
  }
}
