import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, theme } from "herdr";
import { ATRIBUTOS, especieDe, raridadeDe } from "./arte.js";
import { encontroValido } from "./colecao.js";
import { Figuras, botaoFechar, elencoAtual } from "./vista.js";

export class Carta {
  figuras = new Figuras();

  init(props) { this.props = props; }

  render(cx) {
    const t = theme();
    const { endereco, encontro, overlay } = this.props;
    const p = elencoAtual()[endereco];
    const fechar = botaoFechar(t, "fechar-carta", overlay);
    const carta = v_flex().size_full().p(12).gap(10).bg(t.popover).text_color(t.foreground).text_size(12);
    if (!encontroValido(p) || p.id !== encontro || !agents().some(a => a.address === endereco))
      return carta.child(h_flex().justify_end().child(fechar)).child("Este pet foi embora: o agente fechou.");
    const r = raridadeDe(p.raridade), especie = especieDe(p.especie);
    const cor = t[r.tema];
    const figura = this.figuras.desenhar(t, p, 96, cx);
    return carta
      .child(v_flex().h(140).flex_none().rounded(9).bg(t.raised).border(1).border_color(cor).px(8).py(4)
        .child(h_flex().items_center().gap(6)
          .child(div().flex_1().text_color(cor).child("★".repeat(r.stars)))
          .when(p.shiny, el => el.child(div().text_color(t.ansi3).child("✦ shiny")))
          .child(fechar))
        .child(h_flex().flex_1().items_center().justify_center().when(Boolean(figura), el => el.child(figura))))
      .child(h_flex().items_center().gap(6)
        .child(div().flex_1().text_size(18).font_weight(700).child(p.nome))
        .child(div().rounded(8).bg(t.raised).px(8).py(3).child(especie.name)))
      .child(div().text_color(cor).child(r.name))
      .child(v_flex().gap(5).children(ATRIBUTOS.map((rotulo, i) =>
        h_flex().items_center().gap(6).child(div().w(68).child(rotulo))
          .child(div().flex_1().h(5).rounded(3).bg(t.raised).child(div().h(5).w(p.atributos[i] + "%").rounded(3).bg(cor)))
          .child(div().w(24).text_color(t.muted).child(String(p.atributos[i]))))))
      .child(v_flex().flex_1().min_h(0).justify_center().rounded(7).bg(t.raised).p(9).gap(4)
        .child(especie.frase).child(div().text_color(cor).child("▼")));
  }
}
