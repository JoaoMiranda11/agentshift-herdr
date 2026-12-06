// Bloco com `view` que este mod não conhece (layout antigo ou erro de digitação): diz qual, em vez de ficar em branco.
import { div } from "gpui-kit";
import { theme } from "herdr";

export class Desconhecida {
  init(p) {
    this.pedida = typeof p?.view === "string" ? p.view : null;
  }

  render() {
    const t = theme();
    const texto = this.pedida ? `AgentShift: vista desconhecida "${this.pedida}"` : "AgentShift: bloco sem vista";
    return div().size_full().flex().items_center().justify_center().bg(t.chrome).text_color(t.muted).text_size(12).child(texto);
  }
}
