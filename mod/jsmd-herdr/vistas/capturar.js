// Captura rápida da Entrada (D75, ctrl-alt-e): um campo que já nasce com o foco, a pasta onde o item cai (a do escopo; em
// "Todas", a do espaço à frente; dá para trocar) e dois gestos: Enter grava e fecha, Esc fecha sem gravar.
import { div } from "gpui-kit";
import { Input, InputState, h_flex, v_flex } from "gpui-base";
import { appHome, checking, closeOverlay, props, theme } from "herdr";
import { acrescentar, arquivoDaPasta, mudar } from "../lib/entrada.js";
import { cena } from "./estado.js";
import { destinoPadrao, destinos, ioDaEntrada, nomeDoDestino } from "./pecas-entrada.js";
import { blocoDePasta, botaoDeTexto } from "./ui.js";

export class Capturar {
  init(_dado, cx) {
    this.overlay = props()?.overlay;
    this.erro = null;
    this.gravando = false;
    this.destino = checking() ? null : destinoPadrao(cena());
    // O campo nasce aqui (nunca no render) e já com o foco.
    this.campo = InputState.new({ placeholder: "O que você quer anotar?", value: "" });
    this.campo.on("submit", (_e, cx) => this.gravar(cx));
    this.campo.focus();
  }

  close() {
    this.campo?.release();
  }

  fechar() {
    const id = this.overlay ?? props()?.overlay;
    if (id) closeOverlay(id);
  }

  // O `cx` do Enter morre no primeiro `await`: a gravação corre numa tarefa, que tem o seu.
  // Sem `cx` (o evento não o trouxe), não grava: sem tarefa, o `await` ficaria sem quem o acorde.
  gravar(cx) {
    if (this.gravando || !cx) return;
    const texto = this.campo.value();
    if (!texto.trim()) {
      this.erro = "Escreva algo antes de gravar.";
      return cx.notify();
    }
    this.gravando = true;
    cx.spawn(async (cx) => {
      try {
        await mudar(ioDaEntrada, arquivoDaPasta(appHome(), this.destino), (e) => acrescentar(e, texto));
      } catch (e) {
        this.erro = `Não gravei: ${e instanceof Error ? e.message : String(e)}`;
        this.gravando = false;
        return cx.notify();
      }
      this.fechar();
    });
  }

  render(cx) {
    const t = theme();
    const c = cena();
    const opcoes = destinos(c);
    const chip = (d) => botaoDeTexto(t, {
      id: `destino-${d.id ?? "fora"}`, rotulo: h_flex().gap(6).items_center().child(blocoDePasta(t, d.cor, 14)).child(d.nome),
      dica: `Guardar em Tickets de ${d.nome}`, marcado: d.id === this.destino,
      aoClicar: (_e, cx) => {
        this.destino = d.id;
        cx.notify();
      },
    });
    return v_flex().id("capturar").size_full().min_h(0).p(16).gap(10).bg(t.popover).text_color(t.foreground).text_size(13)
      .on_key_down((e, k) => {
        if (e.key !== "escape") return;
        this.fechar();
        k.stop_propagation();
      })
      .child(div().text_size(14).font_weight(600).child("Anotar em Tickets"))
      .child(div().w_full().child(Input.new(this.campo)))
      .child(div().text_size(11.5).text_color(t.muted).child(`Vai para a pasta ${nomeDoDestino(c, this.destino)}. Enter grava, Esc fecha.`))
      .child(h_flex().id("destinos").flex_wrap().gap(6).children(opcoes.map(chip)))
      .when(Boolean(this.erro), (el) => el.child(div().text_size(12).text_color(t.blocked).child(this.erro)));
  }
}
