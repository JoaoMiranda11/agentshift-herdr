// Pontes com o herdr. Os recursos da barra pertencem à sua cópia e somem com ela ao remover o plugin.
import { div, image, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { agents, appHome, checking, closeOverlay, machines, openOverlay, readTextFile, shared, terminals } from "herdr";
import { gravarCriandoPasta } from "../../lib/gravar-do-mod.js";
import { publicar } from "../../lib/publicar.js";
import { botao, iconeDoPrograma } from "../../vistas/ui.js";
import { botaoDeSinal } from "../../vistas/pecas-barra.js";
import { especieDe, raridadeDe } from "./arte.js";
import { PASTA, acaoDoOvo, elencoComNascimento, encontroValido, idDaSessao, mesmaSessao, registrarNascimento, sortearEncontro } from "./colecao.js";
import { caminhoDaFigura, garantirFigura } from "./figuras.js";

const ELENCO = "agentshift.pets.elenco";
export const elencoAtual = () => shared(ELENCO) ?? {};
function gravar(caminho, texto, antes) {
  if (checking()) throw new Error("gravação desativada durante a verificação do mod");
  return gravarCriandoPasta(caminho, texto, antes);
}
export const arquivoDaColecao = () => appHome() + "/" + PASTA + "/colecao.json";
const estados = new WeakMap();

function mudarElenco(pet) {
  if (!checking()) publicar(ELENCO, elencoComNascimento(elencoAtual(), pet, agents(), terminals(), machines()));
}

export function botaoFechar(t, id, overlay) {
  return botao(t, { id, icone: "close", tamanho: 24, dica: "Fechar (Esc)", aoClicar: () => closeOverlay(overlay) });
}

export function botaoDoCabecalho(t) {
  return botaoDeSinal(t, { id: "pets-colecao", sinal: "✦", dica: "Abrir a coleção de pets",
    aoClicar: () => openOverlay({ mod: "agentshift", kind: "dialog", width: 880, height: 580, props: { view: "pets-colecao" } }) });
}

export class Figuras {
  caminhos = new Map();
  erro = "";

  desenhar(t, p, tamanho, cx, silhueta = false) {
    if (checking()) return null;
    const caminho = caminhoDaFigura(p, silhueta);
    if (!this.caminhos.has(caminho)) {
      this.caminhos.set(caminho, false);
      cx.spawn(async (cx) => {
        try {
          await garantirFigura(appHome() + "/" + caminho, p, silhueta, readTextFile, gravar);
          this.caminhos.set(caminho, true);
        } catch (e) { this.erro = "Não consegui preparar a imagem do pet: " + e.message; }
        cx.notify();
      });
    }
    if (!this.caminhos.get(caminho)) return null;
    return (silhueta ? svg(caminho).text_color(t.dim) : image(caminho)).size(tamanho).flex_none();
  }
}

function estadoDaBarra(dono) {
  if (!estados.has(dono)) estados.set(dono, { figuras: new Figuras(), ovos: new Map() });
  return estados.get(dono);
}

// O ovo é do agente (o endereço), não da sessão: o `created_ms` do terminal pode chegar no meio do segundo do ovo e
// trocaria a chave. A sessão (`id`) só entra na hora de nascer.
function incubar(estado, id, a, nome, cx) {
  const ovos = estado.ovos;
  const acao = acaoDoOvo(ovos.get(a.address), a.status);
  if (acao === "armar") {
    ovos.set(a.address, "esperando");
    cx.timer.after(1000, cx => {
      if (agents().some(outro => outro.address === a.address)) ovos.set(a.address, "pronto");
      else ovos.delete(a.address);
      cx.notify();
    });
  }
  // Uma cópia escondida não recebe render. O timer só marca o ovo; a leitura começa na próxima linha visível.
  if (acao !== "nascer") return;
  ovos.set(a.address, "gravando");
  const novo = sortearEncontro(a, id, nome, Date.now());
  cx.spawn(async (cx) => {
    try {
      const arquivo = arquivoDaColecao();
      const pet = await registrarNascimento(() => readTextFile(arquivo), (texto, antes) => gravar(arquivo, texto, antes), novo);
      // Um terminal pode ter fechado ou sido substituído durante a gravação. O encontro continua no histórico.
      const terminal = terminals().find(t => t.address === a.address);
      if (agents().some(outro => outro.address === a.address) && mesmaSessao(pet, a.address, idDaSessao(a.address, terminal))) mudarElenco(pet);
      ovos.delete(a.address);
    } catch { ovos.set(a.address, "erro"); }
    cx.notify();
  });
}

export function iconeDoAgente(t, a, cx, { dono, nome, terminal }) {
  if (checking()) return null;
  const estado = estadoDaBarra(dono);
  const id = idDaSessao(a.address, terminal);
  const atual = elencoAtual()[a.address];
  const pet = mesmaSessao(atual, a.address, id) && encontroValido(atual) ? atual : null;
  if (!pet) incubar(estado, id, a, nome, cx);
  if (estado.ovos.get(a.address) === "erro") return null;
  const figura = estado.figuras.desenhar(t, pet, 20, cx);
  if (!figura) return null;
  const dica = pet ? `${pet.nome} · ${especieDe(pet.especie).name} (${raridadeDe(pet.raridade).name}) — clique para ver a carta`
    : "Ovo: choca quando o agente começar a trabalhar no primeiro prompt";
  return div().id((pet ? "pet-" : "ovo-") + a.address).relative().size(20).flex_none().rounded(5).tooltip(dica)
    .when(Boolean(pet), el => el.cursor_pointer().hover(s => s.bg(t.hover)).on_click((_e, k) => {
      k.stop_propagation();
      openOverlay({ mod: "agentshift", kind: "popup", at: "pointer", width: 272, height: 432,
        props: { view: "pets-carta", endereco: pet.endereco, encontro: pet.id } });
    }))
    .child(figura)
    .child(h_flex().id("selo-" + a.address).absolute().right(0).bottom(0).size(10).rounded(5)
      .items_center().justify_center().bg(t.popover).border(1).border_color(t.border).child(iconeDoPrograma(t, a.program, 8)));
}
