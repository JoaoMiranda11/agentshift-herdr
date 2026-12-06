// Peças da janela Arquivos. Cores sempre do theme() recebido; toda coisa clicável leva dica.
import { div, image, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { caminhoDoIcone, iconeDoArquivo } from "../lib/arquivos.js";
import { icone } from "./ui.js";

/** Aviso na vista (nunca erro): o que aconteceu e o que ainda funciona. */
export const avisoDaVista = (t, id, texto) =>
  div().id(id).mx(6).my(4).p(8).rounded(6).bg(t.raised).border(1).border_color(t.border).text_size(11.5).text_color(t.muted).child(texto);

function iconeDaEntrada(t, l) {
  if (l.dir) return svg(icone("folder")).size(15).flex_none().text_color(t.muted);
  const id = iconeDoArquivo(l.nome);
  if (!id) return svg(icone("doc")).size(15).flex_none().text_color(t.muted);
  return image(caminhoDoIcone(id)).size(15).flex_none();
}

/**
 * Uma linha da árvore. `gestos`: { pasta(l, cx), arquivo(l, e, cx), menu(l, cx) }. Pasta: um clique abre e fecha.
 * Arquivo: um clique seleciona, dois abrem no editor.
 */
export function linhaDaArvore(t, l, selecionado, gestos) {
  const dica = l.dir
    ? `${l.caminho}: clique abre ou fecha a pasta; botão direito para mais ações`
    : `${l.caminho}: clique seleciona, duplo clique abre no editor; botão direito para mais ações`;
  return h_flex().id(`arq-${l.caminho}`).h(26).flex_none().pl(8 + l.fundo * 16).pr(8).gap(6).items_center().rounded(6).cursor_pointer()
    .hover((s) => s.bg(t.hover))
    .when(!l.dir && selecionado === l.caminho, (e) => e.bg(t.selected))
    .when(l.ignorada, (e) => e.opacity(0.5))
    .tooltip(dica)
    .when(l.dir, (e) => e.on_click((_e, cx) => gestos.pasta(l, cx)))
    .when(!l.dir, (e) => e.on_mouse_down("left", (ev, cx) => gestos.arquivo(l, ev, cx)))
    .on_mouse_down("right", (_e, cx) => {
      cx.stop_propagation();
      gestos.menu(l, cx);
    })
    .child(l.dir ? svg(icone(l.aberta ? "chevron-down" : "chevron-right")).size(11).flex_none().text_color(t.dim) : div().w(11).flex_none())
    .child(iconeDaEntrada(t, l))
    .child(div().flex_1().min_w(0).truncate().text_size(12.5).child(l.nome))
    .when(Boolean(l.marca), (e) => e.child(div().text_size(11).flex_none()
      .text_color(l.marca === "A" ? t.ansi2 : l.marca === "D" || l.marca === "U" ? t.ansi1 : t.blocked).child(l.marca)));
}
