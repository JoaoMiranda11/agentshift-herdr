// Peças do diálogo de pasta e do menu do espaço. Cores sempre do theme() recebido; botões, itens de menu e amostras de
// cor são os comuns de ui.js (todos com dica).
import { div } from "gpui-kit";
import { v_flex } from "gpui-base";

export const titulo = (t, texto) => div().text_size(11.5).text_color(t.dim).child(texto);
export const erroTexto = (t, texto) => div().id("erro").text_size(12).text_color(t.blocked).child(texto);
export const coluna = (...filhos) => v_flex().gap(6).children(filhos);
