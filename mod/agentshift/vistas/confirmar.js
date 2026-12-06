// Vista `confirmar` (o diálogo 380x160 do over9k-close): o texto e dois botões. Enter confirma, Esc cancela.
// Props: { overlay, acao, args, texto, rotulo?, dica? }. Confirmar roda `run(acao, args)` e fecha; cancelar só fecha.
// `rotulo` e `dica` trocam o texto do botão de confirmar (padrão: "Fechar").
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { checking, closeOverlay, props, run, theme } from "herdr";
import { cancelarArquivarPendente, consumirArquivarPendente } from "../lib/arquivar-pendente.js";
import { gravarSessaoArquivada } from "./estado.js";

export class Confirmar {
  init(_dado, cx) {
    const p = props() ?? {};
    this.overlay = p.overlay;
    this.acao = typeof p.acao === "string" ? p.acao : null;
    this.args = p.args;
    this.texto = typeof p.texto === "string" && p.texto ? p.texto : "Nada para confirmar.";
    this.rotulo = typeof p.rotulo === "string" && p.rotulo ? p.rotulo : "Fechar";
    this.dica = typeof p.dica === "string" && p.dica ? p.dica : "Fechar de verdade (Enter)";
    if (checking()) return;
    this.foco = cx?.focus_handle?.();
    this.foco?.focus();
  }

  close() {
    this.foco?.release?.();
  }

  fechar() {
    if (this.acao === "terminal.kill" && this.args?.terminal) cancelarArquivarPendente(this.args.terminal);
    const id = this.overlay ?? props()?.overlay;
    if (id) closeOverlay(id);
  }

  confirmar() {
    const term = this.args?.terminal;
    if (this.acao === "terminal.kill" && term) {
      const arq = consumirArquivarPendente(term);
      if (arq) gravarSessaoArquivada(arq.chaveEspaco, arq.entrada, arq.agora ?? Date.now());
    }
    if (this.acao) run(this.acao, this.args);
    this.fechar();
  }

  render() {
    const t = theme();
    const botao = (id, rotulo, dica, bg, cor, aoClicar) => h_flex().id(id).h(32).px(14).items_center().justify_center().rounded(8)
      .border(1).border_color(bg === t.raised ? t.border : bg).bg(bg).text_color(cor).text_size(12.5).cursor_pointer()
      .hover((s) => s.opacity(0.88)).tooltip(dica).on_click(aoClicar).child(rotulo);
    return v_flex().id("confirmar").size_full().min_h(0).p(18).gap(12).bg(t.popover).text_size(13)
      .when(Boolean(this.foco), (el) => el.track_focus(this.foco))
      .on_key_down((e, cx) => {
        if (e.key === "enter") this.confirmar();
        else if (e.key === "escape") this.fechar();
        else return;
        cx.stop_propagation();
      })
      .child(div().flex_1().min_h(0).text_color(t.foreground).child(this.texto))
      .child(h_flex().justify_end().gap(8)
        .child(botao("cancelar", "Cancelar", "Não fechar (Esc)", t.raised, t.foreground, () => this.fechar()))
        .child(botao("fechar", this.rotulo, this.dica, t.blocked, t.background, () => this.confirmar())));
  }
}
