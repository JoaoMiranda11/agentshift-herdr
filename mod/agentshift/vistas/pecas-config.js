// Peças e regras puras da vista `config` (a área de configurações). Cores sempre do theme() recebido.
// Os botões de texto, a cara da pasta e o `segurar` são os comuns de ui.js.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { segurar } from "./ui.js";

/** O nome (ou os nomes, quando o layout dá um por aparência) do tema em uso, a partir do `settings()`. */
export function nomesDoTemaAtual(ajustes) {
  const t = ajustes?.theme;
  if (typeof t === "string") return [t];
  if (t && typeof t === "object") return [t.light, t.dark].filter((n) => typeof n === "string");
  return [];
}

/** As cores da amostra de um tema (data do `themes()`), das que ele tem. */
export const coresDaAmostra = (cores) => ["background", "foreground", "accent", "ansi1", "ansi2", "ansi4"]
  .map((k) => cores?.[k]).filter((c) => typeof c === "string");

/** O resumo das regras de uma pasta numa linha. `casa` encurta o caminho; `repos` dá o nome do repositório. */
export function resumoDasRegras(pasta, repos, casa) {
  if (!pasta.regras.length) return "Sem regras: só os espaços que você puser nela";
  return pasta.regras.map((r) => {
    if (r.tipo === "caminho") {
      const c = !r.maquina && casa && (r.caminho === casa || r.caminho.startsWith(`${casa}/`)) ? `~${r.caminho.slice(casa.length)}` : r.caminho;
      return c;
    }
    if (r.tipo === "repo") return `repo ${repos?.repos?.[r.repo]?.nome || r.repo}`;
    return `máquina ${r.maquina ?? "esta"}`;
  }).join(" · ");
}

/** Título da seção (grande) e a frase que diz o que ela faz. */
export const tituloDaSecao = (t, nome, frase) => v_flex().flex_none().gap(2)
  .child(div().text_size(16).font_weight(700).text_color(t.foreground).child(nome))
  .child(div().text_size(12).text_color(t.muted).child(frase));

export const subtitulo = (t, texto) => div().flex_none().mt(6).text_size(11.5).font_weight(600).text_color(t.dim).child(texto);
export const nota = (t, id, texto) => div().id(id).flex_none().text_size(12).text_color(t.muted).child(texto);

/** Linha clicável de lista (tema, layout, janela): nome, marca de "em uso" e o que mais vier em `filhos`. */
export function linhaDeEscolha(t, { id, nome, dica, marcada, aoClicar, antes = null, rotuloMarca = "em uso" }) {
  return h_flex().id(id).h(34).px(10).gap(10).flex_none().items_center().rounded(6).text_size(13).cursor_pointer()
    .bg(marcada ? t.selected : t.raised).border(1).border_color(marcada ? t.accent : t.border)
    .text_color(t.foreground).hover((s) => s.bg(t.hover)).tooltip(dica)
    .on_mouse_down("left", segurar).on_click(aoClicar)
    .when(Boolean(antes), (e) => e.child(antes))
    .child(div().flex_1().min_w(0).truncate().child(nome))
    .when(marcada, (e) => e.child(div().flex_none().text_size(11.5).text_color(t.accent).child(`✓ ${rotuloMarca}`)));
}
