// Peças das vistas `git` e `branches`: a leitora (leitura periódica à mostra + vigia da pasta `.git`) e os desenhos
// que as duas dividem. Cores sempre do theme() recebido. Toda coisa clicável leva dica.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { checking, shared, window } from "herdr";
import { cena, lugarDoPainel } from "./estado.js";
import { chaveDoAlvo } from "../lib/git.js";
import { janelaAtiva } from "../lib/janela.js";
import { criarDespertador } from "../lib/despertador.js";
import { criarPeriodico } from "../lib/periodico.js";
import { criarPresenca } from "../lib/presenca.js";
import { publicar } from "../lib/publicar.js";
import { vigias } from "../lib/vigias-do-mod.js";

/** A versão compartilhada: quem mexe no repositório (preparar, commit, trocar de branch...) a sobe e as cópias à mostra releem. */
export const CHAVE_VERSAO = "agentshift.git.versao";

const NAO_LIDA = Symbol("versão ainda não lida");

/** Sobe a versão compartilhada: as cópias à mostra (painel, branches, diffs) releem. Só depois de uma ação nossa. */
export const avisarMudanca = () => publicar(CHAVE_VERSAO, Date.now());

/** O repositório do lugar do painel (`lugarDoPainel`): `{ cwd, on, space, nome }`, ou null sem espaço ou sem pasta. */
export function alvoDaCena(c = cena()) {
  const s = c.ativo;
  const { cwd, maquina } = lugarDoPainel(c);
  return s && cwd ? { cwd, on: maquina, space: s.id, nome: s.name } : null;
}

/**
 * As pastas que a vista vigia: a raiz do repositório (o que muda nos arquivos) e o `.git` (índice, HEAD, refs; o comum, nas
 * worktrees). Só nesta máquina: a plataforma não vigia máquina remota (aí a vista cai para o periódico).
 */
const pastasDoRepo = (dado, alvo) => {
  if (!dado || alvo?.on) return [];
  return [...new Set([dado.root, dado.gitDir, dado.comumDir].filter(Boolean))];
};

/**
 * Lê o repositório do espaço à frente POR EVENTO e só com a vista à mostra: a leitura começa no primeiro desenho, na
 * troca de espaço, no clique de reler, depois de uma ação (versão compartilhada) e quando a vigia (`vigias-do-mod`,
 * aloca no `aoVoltar` e solta no `aoEsconder` pela `presenca`) avisa que algo mudou na raiz ou no `.git`. Parada, não
 * roda comando nenhum. Só com a vigia em modo "manual" (recusada, caída, máquina remota) o `periodico` liga, a cada 5 s,
 * e a repetição espera a janela do sistema ativa (a primeira leitura e as de evento saem sempre).
 * Uma leitura por vez; resposta de outro alvo é descartada.
 * Uso: `armar(cx)` no `init`, `noRender(cx, alvo)` no começo do `render`, `fechar()` no `close`. O aviso da vigia chega
 * fora de uma chamada (o `cx` de lá já morreu): acorda a vista pelo despertador (`lib/despertador.js`).
 */
export class Leitora {
  constructor({ ler, vigiar = true, pastasDe = pastasDoRepo, intervaloManualMs = 5000 }) {
    this.ler = ler;
    this.vigiar = vigiar;
    this.pastasDe = pastasDe;
    this.alvo = null;
    this.chave = null;
    this.versao = NAO_LIDA;
    this.vigiadas = null;
    this.timers = [];
    this.timerManual = null;
    this.p = criarPeriodico({ intervaloMs: intervaloManualMs, ler: () => this.lerAgora() });
    this.presenca = criarPresenca({ aoVoltar: () => this.p.invalidar(), aoEsconder: () => this.soltar() });
    this.despertador = criarDespertador();
  }

  async lerAgora() {
    const { alvo, chave } = this;
    if (!alvo) return null;
    try {
      return { chave, dado: await this.ler(alvo) };
    } catch (erro) {
      return { chave, erro };
    }
  }

  armar(cx) {
    if (this.vigiar) this.timers.push(this.presenca.armar(cx));
    if (!checking()) this.despertador.armar(cx);
  }

  /** O que a última leitura do alvo de agora devolveu: `{ dado }`, `{ erro }` ou null (ainda não leu). */
  resultado() {
    const r = this.p.valor;
    return r && r.chave === this.chave ? r : null;
  }

  invalidar() {
    this.p.invalidar();
  }

  /** O repositório mudou por uma ação nossa: todas as cópias à mostra releem. */
  mutou() {
    avisarMudanca();
    this.versao = shared(CHAVE_VERSAO);
    this.p.invalidar();
  }

  noRender(cx, alvo) {
    if (checking()) return null;
    const chave = chaveDoAlvo(alvo);
    if (chave !== this.chave) {
      this.alvo = alvo;
      this.chave = chave;
      this.soltar();
      this.p.invalidar();
    }
    const v = shared(CHAVE_VERSAO);
    if (this.versao !== NAO_LIDA && v !== this.versao) this.p.invalidar();
    this.versao = v;
    if (this.vigiar) {
      this.presenca.noRender();
      this.ajustarVigia();
      this.ajustarManual(cx);
    }
    this.p.noRender(cx, janelaAtiva(window()));
    return this.resultado();
  }

  // Aloca (ou troca) as vigias conforme o que a leitura disse; solta quando o alvo some. Só com a vista à mostra.
  ajustarVigia() {
    if (!this.presenca.aMostra) return;
    const pastas = this.pastasDe(this.resultado()?.dado, this.alvo);
    if (!pastas.length && !this.vigiadas) return;
    const chave = JSON.stringify(pastas);
    if (chave === this.vigiadas?.chave) return;
    this.soltar();
    if (!pastas.length) return;
    this.vigiadas = { chave, handles: pastas.map((pasta) => vigias.alocar(this, pasta, () => this.mudou(), () => this.despertador.acordar())) };
  }

  // A vigia não serve (recusada, caída, máquina remota) e já se sabe que há repositório: só então o periódico liga.
  emModoManual() {
    if (!this.vigiar || !this.presenca.aMostra || this.resultado()?.dado === undefined) return false;
    if (!this.vigiadas) return Boolean(this.alvo);
    return this.vigiadas.handles.some((h) => h.modo === "manual");
  }

  ajustarManual(cx) {
    const manual = this.emModoManual();
    if (manual && !this.timerManual) this.timerManual = this.p.armar(cx);
    else if (!manual && this.timerManual) {
      this.timerManual.cancel?.();
      this.timerManual = null;
    }
  }

  mudou() {
    this.p.invalidar();
    this.despertador.acordar();
  }

  soltar() {
    vigias.soltarDe(this);
    this.vigiadas = null;
  }

  fechar() {
    this.despertador.soltar();
    this.soltar();
    for (const t of this.timers) t.cancel?.();
    this.timers = [];
    this.timerManual?.cancel?.();
    this.timerManual = null;
  }
}

// --- textos ---

/** A mensagem de uma leitura que não deu: sem espaço, sem repositório, sem git. Nunca erro de verdade na tela. */
export function textoDoProblema(alvo, erro, o = "o Git") {
  if (!alvo) return `Nenhum espaço à frente com uma pasta. Abra um espaço para ver ${o}.`;
  const pasta = alvo.cwd.split("/").filter(Boolean).pop() ?? alvo.cwd;
  if (erro?.tipo === "sem-repo") return `A pasta ${pasta} não está num repositório git.`;
  if (erro?.tipo === "sem-git") return `O git não está disponível${alvo.on ? ` em ${alvo.on}` : " aqui"}: ${erro.message}`;
  return String(erro?.message ?? erro);
}

export const mensagemDaAcao = (e) => String(e?.message ?? e);

// --- desenho ---

export const textoVazio = (t, id, texto) => div().id(id).p(10).text_size(12).text_color(t.muted).child(texto);

export const separador = (t) => div().h(1).flex_none().bg(t.border).my(3);

/** Um bloco de menu (popup): `titulo` em cima, depois os itens. */
export function menuDe(t, { titulo, itens, erro = null, ocupado = false }) {
  return v_flex().id("git-menu-corpo").size_full().min_h(0).overflow_y_scrollbar().p(6).gap(2).bg(t.popover).text_color(t.foreground)
    .child(div().px(10).py(6).text_size(11).text_color(t.muted).truncate().child(titulo))
    .children(itens)
    .when(ocupado, (el) => el.child(div().px(10).text_size(11).text_color(t.muted).child("Executando…")))
    .when(Boolean(erro), (el) => el.child(div().id("git-menu-erro").px(10).py(4).text_size(11).text_color(t.blocked).child(erro)));
}
