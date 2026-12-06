// A cópia do `toast` do herdr-app: toda notificação (`notify()` de qualquer mod e os avisos do próprio herdr) cria uma
// cópia desta vista com `props()` = { title, body, level, icon?, action?, timeout?, overlay, fitHeight? }.
// Com a janela em uso o aviso é desenhado (porte do toast nativo do herdr-app 0.1.18, ver THIRD_PARTY.md); sem ela,
// vai para o `notify-send` e o overlay fecha. A falta do `notify-send` nunca é erro: o aviso fica na janela.
import { div, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { checking, closeOverlay, exec, props, run, theme, window } from "herdr";
import { argsDoNotifySend, comoAvisar } from "../lib/aviso.js";
import { reconciliarFila } from "./estado.js";

const BOLINHA = { error: "blocked", warning: "working", success: "done", info: "accent" };
const LOGIN = /^([a-z0-9][a-z0-9_.-]{0,31}) needs login; run hc machine login \1$/;

export class Aviso {
  init(_p, cx) {
    if (checking()) return;
    // Com a janela minimizada só esta cópia roda: é ela que põe o agente na fila.
    reconciliarFila();
    const p = props() ?? {};
    if (comoAvisar(window()) !== "sistema") return;
    cx.spawn(async () => {
      try {
        const r = await exec("notify-send", argsDoNotifySend(p), { timeout: 10_000 });
        if (r?.code === 0) closeOverlay(p.overlay);
      } catch {
        // sem notify-send: o aviso fica na janela
      }
    });
  }

  render() {
    const t = theme();
    const p = props() ?? {};
    const login = LOGIN.exec(p.body ?? "");
    const comando = login ? `hc machine login ${login[1]}` : null;
    const texto = (valor) => (p.fitHeight
      ? div().child(valor)
      : div().truncate().child(typeof valor === "string" ? valor.split("\n", 1)[0] : valor));
    return h_flex()
      .id("aviso")
      .when(p.fitHeight, (el) => el.w_full().min_h(70).flex_none().py(12))
      .when(!p.fitHeight, (el) => el.size_full())
      .px(18)
      .gap(12)
      .items_center()
      .bg(t.popover)
      .cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .on_click(() => {
        if (p.action?.name) run(p.action.name, p.action.args ?? {});
        closeOverlay(p.overlay);
      })
      .child(p.icon ? image(p.icon).w(18).h(18).flex_none() : div().size(8).rounded(4).flex_none().bg(t[BOLINHA[p.level] ?? "accent"]))
      .child(
        v_flex()
          .flex_1()
          .overflow_hidden()
          .child(texto(login ? `${login[1]} needs a login: run` : p.title ?? "").font_semibold().text_size(13).text_color(t.foreground))
          .when(!login && Boolean(p.body), (el) => el.child(texto(p.body).text_size(12).text_color(t.muted)))
          .when(Boolean(login), (el) => el.child(h_flex().gap(8).items_center()
            .child(div().flex_1().min_w(0).truncate().tooltip(comando).text_size(12).text_color(t.muted).child(comando))
            .child(div().id("aviso-copiar").flex_none().px(6).py(3).rounded(4).bg(t.raised)
              .text_size(12).text_color(t.foreground).cursor_pointer().hover((s) => s.bg(t.hover))
              .on_click((_e, cx) => { cx.stop_propagation(); cx.write_to_clipboard(comando); this.copiado = true; cx.notify(); })
              .child(this.copiado ? "Copied" : "Copy")))),
      );
  }
}
