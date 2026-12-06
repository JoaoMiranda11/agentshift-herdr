// A faixa de abas do painel direito (36 px no alto da coluna `painel`): uma aba por janela do `stack` `janelas`, a
// mostrada marcada, e à direita o botão que esconde o painel. O herdr lembra sozinho, por layout, o filho do stack:
// a faixa só lê o layout e pede `layout.select`.
import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { layout, run, theme } from "herdr";
import { filhoAtivo, janelasDoLayout, todasAsJanelas } from "../lib/janela.js";
import { registro } from "../lib/registro.js";
import { teclaDaJanela } from "../lib/teclas.js";
import { botao, icone, segurar } from "./ui.js";

/** A dica de uma aba da faixa: o que faz e a tecla (a mesma tecla, com ela à mostra, esconde o painel). */
export const dicaDaJanela = (j) => `Mostrar ${j.nome} (${teclaDaJanela(j.id)})`;

export class Painel {
  render() {
    const t = theme();
    const l = layout();
    // As do núcleo e as dos plugins instalados (MP-b), só as que o layout tem: sem o plugin, a aba não existe.
    const janelas = janelasDoLayout(l, todasAsJanelas(registro().janelas));
    // A janela que o stack mostra agora (não confundir com a janela do sistema); sem layout, a primeira.
    const mostrada = filhoAtivo(l, "janelas") ?? janelas[0]?.id;
    const aba = (j) => {
      const on = j.id === mostrada;
      // No painel de 380 px as oito com nome não cabem: só a mostrada mostra o nome; as outras são o ícone com dica.
      return h_flex().id(`janela-${j.id}`).h(26).px(on ? 8 : 7).gap(6).flex_none().items_center().rounded(6).cursor_pointer()
        .text_color(on ? t.foreground : t.muted).when(on, (el) => el.bg(t.selected))
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .tooltip(dicaDaJanela(j))
        .on_mouse_down("left", segurar)
        .on_click(() => run("layout.select", { stack: "janelas", child: j.id }))
        .child(svg(icone(j.icone)).size(14).flex_none().text_color(on ? t.foreground : t.muted))
        .when(on, (el) => el.child(div().text_size(12).child(j.nome)));
    };
    return h_flex().id("painel-abas").size_full().px(6).gap(2).items_center().bg(t.chrome).text_color(t.muted)
      .child(h_flex().id("janelas-abas").flex_1().min_w(0).gap(2).items_center().overflow_x_hidden().children(janelas.map(aba)))
      .child(botao(t, { id: "esconder-painel", icone: "chevron-right", dica: "Esconder o painel (ctrl-alt-b)",
        aoClicar: () => run("layout.toggle", { id: "painel" }) }));
  }
}
