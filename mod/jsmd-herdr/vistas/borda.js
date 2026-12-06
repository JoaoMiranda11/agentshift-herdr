// A faixa da borda esquerda (5 px, sempre no layout): com a barra lateral escondida, o ponteiro entrando nela abre o
// espiar (a barra num overlay que desliza); com a barra à mostra, não faz nada. Só lê `layout()` ao vivo, sem timer.
import { div } from "gpui-kit";
import { layout, openOverlay, theme } from "herdr";

export const LARGURA_ESPIAR = 268; // 260 de barra + 8 de margem transparente (o ponteiro não passa por um vão)

/** O nó `sidebar` da árvore viva está com `hidden`? Sem layout ou sem o nó, vale "à mostra". */
export function barraEscondida() {
  const achar = (n) => {
    if (!n || typeof n !== "object") return null;
    if (n.id === "sidebar") return n;
    for (const f of Array.isArray(n.children) ? n.children : []) {
      const r = achar(f);
      if (r) return r;
    }
    return null;
  };
  return achar(layout())?.hidden === true;
}

export function abrirEspiar() {
  return openOverlay({
    mod: "jsmd-herdr", kind: "window", frame: "none", key: "jsmd-herdr-espiar", at: { x: 0, y: 0 },
    width: LARGURA_ESPIAR, height: 1, props: { view: "espiar" },
  });
}

export class Borda {
  render() {
    return div().id("borda").size_full().bg(theme().chrome).on_hover((dentro) => {
      if (dentro && barraEscondida()) abrirEspiar();
    });
  }
}
