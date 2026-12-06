// "Abrir com…": o popup que lista os editores externos instalados, e `abrirExterno`, que abre um arquivo num deles
// (ou no padrão) solto do mod: `sh -c` com um script fixo (`LANCAR`) e o programa e os argumentos como posicionais.
// Quem está instalado só se descobre ao abrir o popup (um `exec` de `command -v` por programa); parado, nada roda.
// Usado pelos menus das vistas `arquivos` e `git`.
import { div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { checking, closeOverlay, exec, props, shared, theme } from "herdr";
import { CHAVE, PERSONALIZADO, PROGRAMAS, detectarInstalados, lerConfig, mensagemDeFalta, montarAbertura } from "../lib/editor-externo.js";
import { itemDeMenu } from "./ui.js";

/**
 * O lançador: solta o editor sem esperar a saída (gedit e kate só voltam quando a janela fecha). O script é fixo; o
 * programa e os argumentos vão como posicionais (`$0`, `$@`), nunca dentro do texto do script. Programa que não está
 * no PATH sai com 127 antes de soltar.
 */
export const LANCAR = 'command -v "$0" >/dev/null 2>&1 || exit 127; nohup "$0" "$@" >/dev/null 2>&1 &';

/**
 * Abre `caminho` (e `linha`) no editor externo. `escolha`: um id da lista, "personalizado" ou "padrao". Devolve
 * `{ erro }` (texto para a vista) ou `{ ok: true }`. Só o padrão automático consulta o PATH.
 * @param {{ caminho: string, linha?: number | null }} alvo @param {string} escolha @param {(c: string, a: string[], o?: any) => Promise<any>} [executar]
 */
export async function abrirExterno({ caminho, linha = null }, escolha, executar = exec) {
  const cfg = lerConfig(shared(CHAVE));
  const automatico = escolha === "padrao" && !cfg.padrao;
  const instalados = automatico ? await detectarInstalados(executar) : undefined;
  const r = montarAbertura(cfg, escolha, instalados, { arquivo: caminho, linha });
  if (r.erro) return { erro: r.erro };
  try {
    const saida = await executar("sh", ["-c", LANCAR, r.programa, ...r.args], { timeout: 5000 });
    if (saida?.code === 127) throw new Error("não instalado");
    if (saida?.code && saida.code !== 0) return { erro: String(saida.stderr || "").trim() || `${r.programa} saiu com ${saida.code}.` };
  } catch {
    return { erro: `Não consegui rodar ${r.programa}: ${mensagemDeFalta(PROGRAMAS.find((p) => p.bin === r.programa)?.id ?? null)}` };
  }
  return { ok: true };
}

export class AbrirCom {
  init(spec, cx) {
    this.spec = spec ?? props() ?? {};
    this.instalados = null;
    this.erro = "";
    this.ocupado = false;
    if (checking()) return;
    cx.spawn(async (c) => {
      this.instalados = await detectarInstalados(exec);
      c.notify();
    });
  }

  escolher(escolha, cx) {
    if (this.ocupado) return;
    this.ocupado = true;
    this.erro = "";
    cx.spawn(async (c) => {
      const r = await abrirExterno({ caminho: this.spec.caminho, linha: this.spec.linha ?? null }, escolha);
      this.ocupado = false;
      if (r.erro) this.erro = r.erro;
      else if (this.spec.overlay) closeOverlay(this.spec.overlay);
      c.notify();
    });
  }

  render(cx) {
    const t = theme();
    const cfg = lerConfig(shared(CHAVE));
    const lista = PROGRAMAS.filter((p) => this.instalados?.includes(p.id));
    // Popup não rola (AGENTS.md): ele se ajusta ao conteúdo; a lista é curta (os editores conhecidos).
    return v_flex().id("abrir-com").size_full().min_h(0).p(6).gap(2).bg(t.popover).text_color(t.foreground)
      .child(div().px(10).h(26).flex_none().flex().items_center().text_size(11).text_color(t.muted).truncate().child("Abrir com…"))
      .when(this.instalados === null, (e) => e.child(div().id("abrir-com-lendo").px(10).text_size(11.5).text_color(t.muted).child("Procurando os editores…")))
      .children(lista.map((p) => itemDeMenu(t, {
        id: `abrir-com-${p.id}`, rotulo: p.nome, dica: `Abrir o arquivo no ${p.nome} (${p.bin})`, marcado: cfg.padrao === p.id,
        aoClicar: (_e, c) => this.escolher(p.id, c),
      })))
      .when(Boolean(cfg.comando), (e) => e.child(itemDeMenu(t, {
        id: "abrir-com-personalizado", rotulo: "Comando personalizado", dica: `Abrir com o comando das configurações: ${cfg.comando}`,
        marcado: cfg.padrao === PERSONALIZADO, aoClicar: (_e, c) => this.escolher(PERSONALIZADO, c),
      })))
      .when(this.instalados !== null && !lista.length && !cfg.comando, (e) => e.child(div().id("abrir-com-vazio").px(10).py(4).text_size(11.5).text_color(t.muted)
        .child("Nenhum editor da lista está instalado. Escolha um comando em Configurações, Editor externo.")))
      .when(Boolean(this.erro), (e) => e.child(div().id("abrir-com-erro").px(10).py(4).text_size(11.5).text_color(t.blocked).child(this.erro)));
  }
}
