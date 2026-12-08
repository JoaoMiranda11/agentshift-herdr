// O escritório do jsmd-herdr (M6-e, B11; escritório antigo no plugin, 5.12b): os agentes numa sala, cada um com o
// estado NOSSO (o da fila "Precisa de você"). Plugin de pasta própria e opcional (D78, D81): entra e sai pelo gerenciador de
// plugins, tem teclado próprio (`focusable`, que o `jsmd-herdr` não pode ter, D46) e lê do núcleo, só leitura, as chaves
// que já existem no `shared` (`jsmd-herdr.pastas`, `jsmd-herdr.escopo`, `jsmd-herdr.fila`). O estado dele fica em
// `jsmd-herdr-escritorio.*` (`lib/sala.js`, `PROPRIAS`).
//
// A sala é a do escritório antigo (herdr-cozy-office, MIT, commit 672293e; THIRD_PARTY.md): a loja isométrica com seis
// ilhas de quatro mesas, o balcão e o descanso, a arte de `art/` nos tons claro e escuro e a letra Nunito (`fonts/`, OFL).
// Quem trabalha senta à mesa (o monitor acende), quem espera você acena no balcão, quem terminou comemora no descanso e
// quem está parado toma café. A colocação é a de lá (`lib/cena.js`, `assign`: a mesa dura enquanto o agente vive, e
// quem é do mesmo espaço senta na mesma ilha); a ilha ganhou uma placa com o nome do espaço.
//
// Duas cópias possíveis: a do bloco `escritorio` da pilha `centro` (props `modo: "centro"`) e a da janela flutuante
// (`openOverlay` com `kind: "window"`, `key` e `keep`; props `modo: "pip"`). Quem manda é `jsmd-herdr-escritorio.modo`:
// soltar grava "pip", abre a janela e devolve o centro ao `main`; a cópia do centro que volta a ser mostrada (o botão
// do topo, a tecla) grava "centro", e a janela, ao desenhar com outro modo, se fecha.
//
// Orçamento (v3 4.1): nenhum timer de animação e, parada, nenhuma animação: só `.transition` (nativa, anda quando uma
// pessoa muda de lugar ou a câmera muda, e para). O escritório antigo pulava quem precisa de você e balançava quem anda
// com `.loop`: saíram (um `.loop` à mostra redesenha a janela a 30 qps, pesquisa 6.21.8). Nenhuma leitura de arquivo nem
// processo; escondida, não desenha. Os únicos timers: o relógio da idade (60 s) enquanto alguém está enquadrado, e os 6 s
// do "Desfazer" depois de dispensar.
import { View, div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, checking, closeOverlay, home, keys, layout, nextCommand, openOverlay, panes, props, run, shared, spaces, terminals, theme } from "herdr";
import { publicar } from "./lib/publicar.js";
import { idade } from "./lib/fila.js";
import { DO_NUCLEO, PROPRIAS, ROTULOS, destinoDaPessoa, lerDispensados, montarSala, podarDispensados, proximaDoGrupo, removendoOEscritorio, vizinha } from "./lib/sala.js";
import { ESTADO_DA_CENA, assentar, camera, layout as montarCena, lerAssentos, shadowBox, signPlates } from "./lib/cena.js";
import { LOOK, lookCamera, panBy, zoomAt } from "./lib/olhar.js";
import { FALAS, SAY, SAY_INK, STATE_HEX, TOKENS, WALK, focusAt, memoWidth, sayBoxes, stepWalk, tomDoFundo } from "./lib/desenho.js";
import { acaoDaTecla } from "./lib/teclado.js";

const MOD = "jsmd-herdr-escritorio";
const CHAVE_DA_JANELA = `${MOD}-janela`;
const icone = (nome) => `mods/${MOD}/icones/${nome}.svg`;
const ARTE = `mods/${MOD}/art`;
const FONTE = "Nunito";
/** Os tamanhos da janela flutuante (B11). */
export const TAMANHOS = Object.freeze({ P: [360, 220], M: [480, 300], G: [640, 400] });
const SEGUINTE = { P: "M", M: "G", G: "P" };
const RELOGIO = 60_000;
const DESFAZER = 6000;
/** A câmera desliza assim quando muda (enquadrar, voltar à sala inteira). */
const DESLIZAR = { duration: 450, easing: "ease-in-out" };
/** Logo depois de uma roda, a cena acompanha quase sem suavizar. */
const ACOMPANHAR = { duration: 40, easing: "ease-out" };
const AREA_PADRAO = { w: 900, h: 600 };
/** A altura da faixa de cima (chips e botões), no centro e na janela flutuante. */
const FAIXA = { centro: 48, pip: 34 };
/** Depois de soltar a janela, o desenho que vem antes de o centro trocar não toma a sala de volta (ms). */
const SOLTANDO = 400;
/** A ação do topo que abre e fecha a sala no centro; a tecla é a que a pessoa tem para ela no `keys()`. */
const ACAO_DO_TOPO = "jsmd-herdr.topo.centro:escritorio";
const teclaDoTopo = () => (keys() ?? []).find((k) => k?.action === ACAO_DO_TOPO)?.keys ?? null;

const parar = (_e, cx) => cx.stop_propagation();
/** O filho que a pilha `centro` mostra agora (null sem layout). */
function centroAtivo() {
  const achar = (n) => (n && typeof n === "object" ? (n.id === "centro" ? n : (Array.isArray(n.children) ? n.children : []).map(achar).find(Boolean) ?? null) : null);
  const a = achar(layout())?.active;
  return typeof a === "string" ? a : null;
}
/** O caminho de um desenho da cena no tom de agora. */
function arte(tom, d) {
  if (d.kind === "room") return `${ARTE}/${tom}/room.svg`;
  if (d.kind === "person") return `${ARTE}/${tom}/people/${d.look}-${d.pose}.svg`;
  if (d.kind === "fx") return `${ARTE}/fx/${d.name}.svg`;
  return `${ARTE}/${tom}/${d.name}.svg`;
}
const figura = (caminho) => image(caminho).size_full();
/** As pessoas da sala no formato da cena (`lib/cena.js`). */
const sessoes = (pessoas) => pessoas.map((p) => ({ id: p.terminal, space: p.espaco, spaceName: p.nomeDoEspaco, state: ESTADO_DA_CENA[p.estado] ?? "idle" }));

export default class Escritorio extends View {
  init(_p, cx) {
    const p = props() ?? {};
    // O nome antigo do mod (agentshift-escritorio, até 2026-12-06): as chaves dele passam ao novo. Depois da primeira
    // vez, são só quatro leituras sem efeito.
    if (!checking()) {
      for (const nova of Object.values(PROPRIAS)) {
        const velha = nova.replace(/^jsmd-herdr-escritorio\./, "agentshift-escritorio.");
        const valor = shared(velha);
        if (valor === undefined || valor === null) continue;
        if (shared(nova) === undefined || shared(nova) === null) publicar(nova, valor);
        publicar(velha, null);
      }
    }
    this.pip = p.modo === "pip";
    this.overlay = typeof p.overlay === "string" ? p.overlay : null;
    this.foco = null; // o terminal escolhido (com o cartão)
    this.camFoco = false; // a câmera enquadra quem foi escolhido (a roda solta a câmera, o cartão fica)
    this.olhar = null; // o zoom e o centro da pessoa (lib/olhar.js); null: a sala inteira
    this.olhouEm = 0;
    this.cams = null;
    this.passos = new Map(); // terminal -> memória de andar (lib/desenho.js, stepWalk)
    this.vagas = {}; // terminal -> "help:k" | "stand:k" | "seat:k" (a vaga do estado; só nesta cópia, ver render)
    this.sobre = null; // o terminal sob o ponteiro (a fala dele vem por cima)
    this.busca = "";
    this.ajuda = false;
    this.area = { ...AREA_PADRAO };
    this.desfazer = null; // { chave } do último dispensado, por 6 s
    this.timerDesfazer = null;
    this.relogio = null;
    // Quando esta cópia do centro soltou a janela: logo depois, o desenho que vem antes de o centro trocar não toma a sala
    // de volta. Carimbo, e não trava: a cópia escondida não desenha, então nada a zeraria até a sala voltar.
    this.soltouEm = 0;
    this.fechou = false; // esta cópia da janela já pediu para fechar (volta a false quando o modo é "pip" de novo)
    this.handle = cx.focus_handle();
    if (checking()) return;
    // `focus` vem do herdr (pane.go até o bloco); outros comandos do mod não existem
    cx.spawn(async (cx) => {
      for (;;) {
        const c = await nextCommand();
        if (c === "focus") this.handle.focus();
        cx.notify();
      }
    });
  }

  // --- a cena ---

  entrada() {
    return {
      agentes: agents() ?? [], terminais: terminals() ?? [], espacos: spaces() ?? [], paineis: panes() ?? [],
      pastas: shared(DO_NUCLEO.pastas), escopo: shared(DO_NUCLEO.escopo), fila: shared(DO_NUCLEO.fila),
      dispensados: lerDispensados(shared(PROPRIAS.dispensados)), casa: home(),
    };
  }

  sala() {
    return montarSala({ ...this.entrada(), busca: this.busca });
  }

  // --- ações ---

  enquadrar(terminal, cx) {
    this.foco = terminal;
    this.camFoco = Boolean(terminal);
    if (!this.relogio && terminal) this.relogio = cx.timer.every(RELOGIO, (cx) => cx.notify());
    cx.notify();
  }

  /** Sai do enquadramento; `salaInteira` (o chip "Sala inteira" e o Esc) também desfaz o zoom da roda. */
  sair(cx, { salaInteira = false } = {}) {
    if (salaInteira) this.olhar = null;
    this.foco = null;
    this.camFoco = false;
    this.relogio?.cancel();
    this.relogio = null;
    cx.notify();
  }

  abrir(p, cx) {
    if (!p) return;
    const d = destinoDaPessoa(p);
    run(d.name, d.args);
    if (!this.pip) run("layout.select", { stack: "centro", child: "main" });
    this.sair(cx);
  }

  dispensar(p, cx) {
    if (!p || p.estado !== "pronto" || !p.chave) return;
    const fila = shared(DO_NUCLEO.fila);
    const atuais = podarDispensados(lerDispensados(shared(PROPRIAS.dispensados)), fila?.itens);
    publicar(PROPRIAS.dispensados, [...atuais, p.chave]);
    this.desfazer = { chave: p.chave };
    this.timerDesfazer?.cancel();
    this.timerDesfazer = cx.timer.after(DESFAZER, (cx) => {
      this.desfazer = null;
      this.timerDesfazer = null;
      cx.notify();
    });
    this.sair(cx);
  }

  desfazerDispensa(cx) {
    if (!this.desfazer) return;
    publicar(PROPRIAS.dispensados, lerDispensados(shared(PROPRIAS.dispensados)).filter((c) => c !== this.desfazer.chave));
    this.desfazer = null;
    this.timerDesfazer?.cancel();
    this.timerDesfazer = null;
    cx.notify();
  }

  abrirJanela(tamanho) {
    const [width, height] = TAMANHOS[tamanho] ?? TAMANHOS.M;
    openOverlay({ mod: MOD, kind: "window", key: CHAVE_DA_JANELA, keep: true, width, height, props: { modo: "pip" } });
  }

  soltar() {
    // o centro troca antes de o modo mudar: o desenho que a publicação provoca já vê o centro no `main`
    this.soltouEm = Date.now();
    run("layout.select", { stack: "centro", child: "main" });
    publicar(PROPRIAS.modo, "pip");
    this.abrirJanela(this.tamanho());
  }

  prender() {
    publicar(PROPRIAS.modo, "centro");
    run("layout.select", { stack: "centro", child: "escritorio" });
    this.fecharJanela();
  }

  fecharJanela() {
    // o id de agora: a mesma cópia pode voltar noutra janela (keep, a mesma chave aberta de novo)
    const id = (typeof props()?.overlay === "string" ? props().overlay : null) ?? this.overlay;
    if (this.fechou || !id) return;
    this.fechou = true;
    closeOverlay(id);
  }

  fechar() {
    if (this.pip) {
      publicar(PROPRIAS.modo, "centro");
      this.fecharJanela();
    } else run("layout.select", { stack: "centro", child: "main" });
  }

  tamanho = () => (["P", "M", "G"].includes(shared(PROPRIAS.tamanho)) ? shared(PROPRIAS.tamanho) : "M");

  /** Uma tecla com o escritório focado (`on_key_down`). */
  tecla(e, cx) {
    const s = this.sala();
    const atual = s.pessoas.find((p) => p.terminal === this.foco) ?? null;
    const a = acaoDaTecla(e, { busca: this.busca, enquadrado: Boolean(atual) });
    if (!a) return;
    cx.stop_propagation?.();
    if (a.tipo === "andar") return this.enquadrar(vizinha(s.pessoas, this.foco, a.delta), cx);
    if (a.tipo === "abrir") return this.abrir(atual ?? s.pessoas[0], cx);
    if (a.tipo === "pular") {
      const t = proximaDoGrupo(s.pessoas, a.grupo, this.foco);
      return t ? this.enquadrar(t, cx) : undefined;
    }
    if (a.tipo === "dispensar") return this.dispensar(atual, cx);
    if (a.tipo === "buscar") {
      this.busca = a.texto;
      this.foco = null;
      this.camFoco = false;
      return cx.notify();
    }
    if (a.tipo === "sair") return this.sair(cx, { salaInteira: true });
    if (a.tipo === "ajuda") {
      this.ajuda = !this.ajuda;
      return cx.notify();
    }
    if (a.tipo === "devolver") {
      if (this.ajuda) {
        this.ajuda = false;
        return cx.notify();
      }
      if (!this.pip) run("layout.select", { stack: "centro", child: "main" });
      else this.handle.release?.();
    }
  }

  /** A roda: Ctrl+roda aproxima e afasta em volta do ponteiro; a roda sozinha anda pela sala. */
  roda(e, cx) {
    const c = this.cams;
    if (!c) return;
    const dy = e.delta?.y ?? 0, dx = e.delta?.x ?? 0;
    // enquadrado, a roda parte do que está à mostra e solta a câmera (o cartão fica)
    const de = this.camFoco ? c.cam : null;
    this.camFoco = false;
    if (e.modifiers?.control) {
      const p = e.local_position;
      const em = p && Number.isFinite(p.x) && Number.isFinite(p.y) ? [p.x, p.y] : null;
      this.olhar = zoomAt(de ? null : this.olhar, c.base, c.sala, c.W, c.H, dy > 0 ? 1.1 : 1 / 1.1, em, de);
    } else this.olhar = panBy(de ? null : this.olhar, c.base, c.sala, c.W, dx, dy, de);
    this.olhouEm = Date.now();
    cx.stop_propagation?.();
    cx.notify();
  }

  // --- o modo (centro ou janela) ---

  /** Coerência entre as duas cópias, a cada desenho (só a cópia à mostra desenha). */
  seguirModo() {
    if (checking()) return;
    const modo = shared(PROPRIAS.modo) === "pip" ? "pip" : "centro";
    if (this.pip) {
      // removendo o escritório pelo gerenciador: a janela fecha antes de a pasta do mod sumir (pesquisa 6.21.10)
      if (removendoOEscritorio(shared(DO_NUCLEO.ultimo))) {
        publicar(PROPRIAS.modo, "centro");
        this.fecharJanela();
      } else if (modo !== "pip") this.fecharJanela();
      else this.fechou = false;
      return;
    }
    const soltando = Date.now() - this.soltouEm < SOLTANDO;
    if (centroAtivo() === "escritorio" && modo === "pip" && !soltando) publicar(PROPRIAS.modo, "centro");
  }

  // --- desenho ---

  render(cx) {
    const tom = tomDoFundo(theme()?.background);
    const t = TOKENS[tom];
    this.seguirModo();
    const s = this.sala();
    // Os lugares contam todos os da sala (sem a busca: filtrar não troca ninguém de lugar), e quem fechou sai do mapa.
    const tudo = this.busca ? montarSala(this.entrada()) : s;
    const vivos = [...(agents() ?? []).map((a) => a.address), ...tudo.pessoas.map((p) => p.terminal)];
    // No shared, só as mesas (mudam quando alguém chega ou sai); a vaga do estado (balcão, descanso) muda a cada troca de
    // estado e fica na memória desta cópia: publicar acorda todos os mods.
    const assentos = assentar({ desk: lerAssentos(shared(PROPRIAS.assentos)).desk, spot: this.vagas }, sessoes(tudo.pessoas), vivos);
    this.vagas = assentos.spot;
    if (!checking()) publicar(PROPRIAS.assentos, { desk: assentos.desk });
    const cena = montarCena(sessoes(s.pessoas), assentos);
    const semLugar = s.pessoas.filter((p) => assentos.desk[p.terminal] === undefined && assentos.spot[p.terminal] === undefined);
    if (this.foco && !cena.people[this.foco]) {
      // quem estava escolhido saiu da sala (fechou, mudou de escopo, a busca o tirou)
      this.foco = null;
      this.camFoco = false;
      this.relogio?.cancel();
      this.relogio = null;
    }
    const W = Math.max(1, this.area.w), H = Math.max(1, this.area.h);
    const faixa = this.pip ? FAIXA.pip : FAIXA.centro;
    const alvo = this.foco ? cena.people[this.foco] : null;
    const base = camera(W, H, null, cena.bounds, { inset: faixa });
    const cam = alvo && this.camFoco ? camera(W, H, alvo, cena.bounds, { at: focusAt(W) }) : lookCamera(base, this.olhar, cena.bounds);
    this.cams = { base, cam, sala: cena.bounds, W, H };
    const k = W / cam.w;
    const sx = (x) => (x - cam.x) * k, sy = (y) => (y - cam.y) * k;
    const agora = Date.now();
    const deslize = agora - this.olhouEm < LOOK.live ? ACOMPANHAR : DESLIZAR;
    const pos = (el, x, y, w, h, ir = deslize) => el.absolute().left(sx(x)).top(sy(y)).w(w * k).h(h * k)
      .transition("left", ir).transition("top", ir).transition("width", deslize).transition("height", deslize);
    const porTerminal = new Map(s.pessoas.map((p) => [p.terminal, p]));

    const quadros = [];
    const falas = [];
    for (const d of cena.drawables) {
      if (d.kind !== "person") {
        quadros.push(pos(div().id(`o-${d.id}`), d.x, d.y, d.w, d.h).child(figura(arte(tom, d))));
        continue;
      }
      const p = porTerminal.get(d.id);
      const passo = stepWalk(this.passos.get(d.id), d.feet, agora);
      this.passos.set(d.id, passo);
      const andando = agora < passo.at + passo.ms + WALK.fade;
      const ir = andando ? { duration: passo.ms, easing: "ease-in-out" } : deslize;
      const surgir = { duration: WALK.fade, delay: andando ? passo.ms : 0 };
      quadros.push(this.pessoa(tom, t, p, d, passo, ir, surgir, k));
      const ponta = cena.people[d.id].say;
      const calada = this.camFoco && this.foco === d.id;
      falas.push({ id: d.id, state: calada ? null : cena.people[d.id].state, text: FALAS[p.estado] ?? "", tip: [sx(ponta[0]), sy(ponta[1])], ir, surgir });
    }
    for (const id of this.passos.keys()) if (!cena.people[id]) this.passos.delete(id); // quem volta é posto, não anda

    const baloes = this.baloes(falas, W, H, k, faixa);
    if (alvo && this.camFoco) {
      // o foco: um círculo de luz na cabeça de quem foi enquadrado; o resto da sala, e as falas, na penumbra
      const r = 1000;
      quadros.push(...baloes);
      quadros.push(pos(div().id("o-luz"), alvo.head[0] - r, alvo.head[1] + 20 - r, 2 * r, 2 * r).child(figura(`${ARTE}/fx/spot-${tom}.svg`)));
    }
    const placas = signPlates([...cena.signs, ...cena.placas], k, cam).map((g) => this.placa(t, g, sx, sy, deslize));

    const raiz = div().id("escritorio").size_full().relative().overflow_hidden().bg(t.stage).text_color(t.chipText).text_size(12.5).font_family(FONTE)
      .track_focus(this.handle)
      .on_key_down((e, cx) => this.tecla(e, cx))
      .on_size_change((tam, cx) => {
        if (Math.abs(tam.width - this.area.w) < 1 && Math.abs(tam.height - this.area.h) < 1) return;
        this.area = { w: tam.width, h: tam.height };
        cx.notify();
      })
      .on_scroll_wheel((e, cx) => this.roda(e, cx))
      .child(this.chao())
      .children(quadros)
      .children(placas)
      .when(!(alvo && this.camFoco), (el) => el.children(baloes))
      .when(Boolean(alvo), (el) => el.child(this.cartao(t, porTerminal.get(this.foco), alvo, sx, sy, W, H, faixa, agora)))
      .child(this.faixa(t, s, W, faixa));
    return raiz
      .when(!s.pessoas.length, (el) => el.child(this.pilula(t, s.buscaVazia ? "Ninguém com esse nome" : "Tudo calmo por enquanto")))
      .when(semLugar.length > 0, (el) => el.child(this.corredor(t, semLugar)))
      .when(Boolean(this.desfazer), (el) => el.child(this.avisoDeDispensa(t)))
      .when(this.ajuda, (el) => el.child(this.painelDeAjuda(t, faixa)))
      .when(!this.pip && this.focado(), (el) => el.child(this.legenda(t)));
  }

  focado() {
    try {
      return Boolean(this.handle?.is_focused?.());
    } catch {
      return false;
    }
  }

  /** O chão: clicar sai do enquadramento; duplo clique volta para a sala inteira. No flutuante, arrastar move a janela. */
  chao() {
    return div().id("sala").absolute().top(0).left(0).size_full()
      .on_mouse_down("left", () => this.handle.focus())
      .on_click((e, cx) => {
        if ((e?.click_count ?? 1) >= 2) {
          this.olhar = null;
          return this.sair(cx);
        }
        if (this.foco) this.sair(cx);
      });
  }

  /** Uma pessoa: duas vezes de desenho (a de agora e a de quem andava), o halo e a sombra no chão. */
  pessoa(tom, t, p, d, passo, ir, surgir, k) {
    const z = (f, id) => div().id(id).absolute().left((f.x - d.x) * k).top((f.y - d.y) * k).w(f.w * k).h(f.h * k).child(figura(arte(tom, f)));
    const vezes = [0, 1].map((vez) => {
      const atual = vez === passo.slot;
      // a outra vez é quem andava (em pé, com sombra), depois que esta pessoa andou uma vez
      const visual = atual ? { pose: d.pose, halo: d.halo, shadow: d.shadow } : passo.at > -Infinity ? { pose: "stand", halo: null, shadow: shadowBox(d.feet) } : null;
      return div().id(`pessoa-${d.id}-v${vez}`).absolute().left(0).top(0).size_full()
        .opacity(atual ? 1 : 0).transition("opacity", surgir)
        .when(Boolean(visual?.halo), (el) => el.child(z(visual.halo, `pessoa-${d.id}-h${vez}`)))
        .when(Boolean(visual?.shadow), (el) => el.child(z(visual.shadow, `pessoa-${d.id}-s${vez}`)))
        .when(Boolean(visual), (el) => el.child(div().absolute().left(0).top(0).size_full().child(figura(arte(tom, { ...d, pose: visual.pose })))));
    });
    const rot = ROTULOS[p.estado] ?? ROTULOS.ocioso;
    const quando = p.desde ? ` (${idade(p.desde, Date.now())})` : "";
    const enquadrada = this.foco === p.terminal;
    return div().id(`pessoa-${d.id}`).absolute().left((d.x - this.cams.cam.x) * k).top((d.y - this.cams.cam.y) * k).w(d.w * k).h(d.h * k)
      .transition("left", ir).transition("top", ir).transition("width", ir).transition("height", ir)
      .cursor_pointer()
      .tooltip(`${p.nome} · ${p.nomeDoEspaco} — ${rot.dica}${quando}; clique para enquadrar, clique de novo para abrir`)
      .on_hover((dentro, cx) => this.passar(d.id, dentro, cx))
      .on_mouse_down("left", (e, cx) => {
        parar(e, cx);
        this.handle.focus();
      })
      .on_click((_e, cx) => (enquadrada ? this.abrir(p, cx) : this.enquadrar(p.terminal, cx)))
      .children(vezes);
  }

  /** O ponteiro sobre uma pessoa ou a fala dela traz a fala por cima, inteira. */
  passar(id, dentro, cx) {
    const antes = this.sobre;
    if (dentro) this.sobre = id;
    else if (this.sobre === id) this.sobre = null;
    if (this.sobre !== antes) cx.notify();
  }

  /** As falas: uma por pessoa, sempre presente (vazia quando não tem o que dizer), para surgir depois de chegar. */
  baloes(falas, W, H, k, faixa) {
    const caixas = new Map(sayBoxes(falas, { W, H, k, top: faixa, hovered: this.sobre }).map((b, n) => [b.id, { ...b, n }]));
    const ordem = [...falas].sort((a, b) => (caixas.get(a.id)?.n ?? -1) - (caixas.get(b.id)?.n ?? -1));
    return ordem.map((f) => {
      const b = caixas.get(f.id);
      return div().id(`fala-${f.id}`).absolute().left(b ? b.x : f.tip[0]).top(b ? b.y : f.tip[1])
        .w(b ? b.w : 0).h(b ? b.h + b.lift + SAY.tailH : 0)
        .transition("left", f.ir).transition("top", f.ir)
        .opacity(b ? b.opacity : 0).transition("opacity", f.surgir)
        .when(Boolean(b), (el) => el.on_hover((dentro, cx) => this.passar(f.id, dentro, cx)).child(this.balao(b)));
    });
  }

  balao(b) {
    const fs = b.fs, calmo = b.state === "idle";
    const tinta = calmo ? SAY_INK.idle : SAY_INK[b.state] ?? SAY_INK.text;
    const forte = b.state === "needs" || b.state === "approve";
    const lift = b.lift ?? 0;
    return div().absolute().left(0).top(0).size_full()
      .when(lift > 0, (el) => el.child(div().absolute().left(b.tail + SAY.tailW / 2 - 1).top(b.h - 1).w(2).h(lift + 1).bg("#FFFFFF")))
      .child(div().absolute().left(b.tail).top(b.h - 1 + lift).w(SAY.tailW).h(SAY.tailH).opacity(calmo ? 0.7 : 1).child(figura(`${ARTE}/fx/say-tail.svg`)))
      .child(h_flex().absolute().left(0).top(0).w(b.w).h(b.h).items_center().justify_center()
        .gap(Math.round(fs * 0.35)).px(Math.round(fs * 0.75)).rounded(b.h / 2).bg("#FFFFFF").shadow_sm()
        .when(Boolean(b.glyph), (el) => el.child(div().flex_none().w(Math.round(fs * 1.1)).h(Math.round(fs * 1.2)).child(figura(`${ARTE}/fx/${b.glyph}.svg`))))
        .when(Boolean(b.text), (el) => el.child(div().whitespace_nowrap().text_size(fs).text_color(tinta)
          .when(forte, (x) => x.font_bold()).when(!forte, (x) => x.font_semibold()).child(b.text))));
  }

  /** Uma placa num poste: a das zonas (Balcão, Descanso) escura; a da ilha, com o nome do espaço, clara. */
  placa(t, g, sx, sy, deslize) {
    const ilha = Number.isInteger(g.ilha);
    const fundo = ilha ? t.chip : t.sign, tinta = ilha ? t.chipText : t.signText;
    return div().id(ilha ? `ilha-${g.ilha}` : `placa-${g.text}`).absolute().left(sx(g.x)).top(sy(g.y) - g.h)
      .transition("left", deslize).transition("top", deslize)
      .child(div().absolute().left(-1).top(g.h - 1).w(2).h(g.post + 1).rounded(1).bg(ilha ? t.line : t.sign))
      .child(div().relative().left(g.dx - 200).w(400).flex().justify_center()
        .child(div().h(g.h).px(g.fs * 0.75).flex().items_center().rounded(g.h / 2).bg(fundo).shadow_sm()
          .when(ilha, (el) => el.border(1).border_color(t.line))
          .child(div().whitespace_nowrap().text_size(g.fs).font_weight(ilha ? 800 : 900).text_color(tinta).child(g.text))));
  }

  cartao(t, p, alvo, sx, sy, W, H, faixa, agora) {
    const w = memoWidth(W);
    let left = sx(alvo.head[0]) + 46;
    let top = Math.max(faixa + 4, sy(alvo.head[1]) - 30);
    if (left + w > W - 10) left = Math.max(10, sx(alvo.head[0]) - 46 - w);
    top = Math.min(top, Math.max(faixa + 4, H - 170));
    const rot = ROTULOS[p.estado] ?? ROTULOS.ocioso;
    const cor = STATE_HEX[ESTADO_DA_CENA[p.estado]] ?? STATE_HEX.idle;
    const estado = (rot.balao ?? (p.estado === "trabalhando" ? "Trabalhando" : "Parado")) + (p.desde ? ` · ${idade(p.desde, agora)}` : "");
    const botao = (id, rotulo, dica, aoClicar, primario = false) => h_flex().id(id).h(28).px(12).items_center().justify_center().rounded(14)
      .text_size(12.5).font_weight(800).cursor_pointer()
      .bg(primario ? t.chipText : t.chip).text_color(primario ? t.memo : t.chipText).border(1).border_color(primario ? t.chipText : t.line)
      .hover((s) => (primario ? s.opacity(0.85) : s.bg(t.hover)))
      .tooltip(dica).on_mouse_down("left", parar).on_click((_e, cx) => aoClicar(cx)).child(rotulo);
    return v_flex().id("cartao").absolute().left(left).top(top).w(w).p(12).gap(6).rounded(12).bg(t.memo).border(1).border_color(t.line).shadow_md()
      .on_mouse_down("left", parar)
      .child(h_flex().items_center().gap(6)
        .child(div().size(8).flex_none().rounded(4).bg(cor))
        .child(div().flex_1().min_w(0).truncate().text_size(11.5).font_weight(900).text_color(cor).child(estado)))
      .child(div().text_size(14).font_weight(800).truncate().child(p.nome))
      .child(div().text_size(12).font_semibold().text_color(t.chipMuted).truncate().child(`${p.nomeDoEspaco} · ${p.programa ?? "Agente"}`))
      .child(h_flex().gap(6).mt(4)
        .child(botao("abrir-terminal", "Abrir terminal", "Abrir o terminal deste agente (Enter)", (cx) => this.abrir(p, cx), true))
        .when(p.estado === "pronto", (el) => el.child(botao("dispensar", "Dispensar", "Tirar do 'Terminou' até ele terminar de novo (⌫)", (cx) => this.dispensar(p, cx)))));
  }

  chip(t, id, rotulo, dica, cor, aoClicar, h) {
    return h_flex().id(id).h(h).px(10).gap(6).rounded(h / 2).items_center().flex_none().text_size(12).font_bold()
      .bg(t.chip).border(1).border_color(t.line).text_color(t.chipText)
      .when(Boolean(cor), (el) => el.child(div().size(8).flex_none().rounded(4).bg(cor)))
      .tooltip(dica)
      .on_mouse_down("left", parar)
      .when(Boolean(aoClicar), (el) => el.cursor_pointer().hover((s) => s.border_color(t.chipMuted)).on_click((_e, cx) => aoClicar(cx)))
      .child(rotulo);
  }

  botaoIcone(t, id, nome, dica, aoClicar, h) {
    return h_flex().id(id).size(h).flex_none().items_center().justify_center().rounded(h / 2).cursor_pointer()
      .bg(t.chip).border(1).border_color(t.line)
      .hover((s) => s.border_color(t.chipMuted)).tooltip(dica)
      .on_mouse_down("left", parar).on_click((_e, cx) => aoClicar(cx))
      .child(svg(icone(nome)).size(14).text_color(t.chipText));
  }

  faixa(t, s, largura, altura) {
    const c = s.contagem;
    const h = this.pip ? 24 : 28;
    const pular = (grupo) => (cx) => {
      const alvo = proximaDoGrupo(s.pessoas, grupo, this.foco);
      if (alvo) this.enquadrar(alvo, cx);
    };
    const n = (v) => String(v);
    return h_flex().id("faixa").absolute().top(0).left(0).w_full().h(altura).px(this.pip ? 6 : 12).gap(6).items_center()
      .when(this.pip, (el) => el.child(div().id("arrastar").flex_1().h_full().cursor_move().tooltip("Arraste para mover o escritório")))
      .when(!this.pip, (el) => el.child(div().flex_1()))
      .when(Boolean(this.foco), (el) => el.child(this.chip(t, "sala-inteira", "← Sala inteira", "Voltar para a sala inteira (Esc)", null, (cx) => this.sair(cx, { salaInteira: true }), h)))
      .child(this.chip(t, "chip-espera", `Espera ${n(c.espera)}`, "Ir para quem espera há mais tempo (Espaço)", STATE_HEX.needs, pular("espera"), h))
      .when(largura >= 470 || !this.pip, (el) => el.child(this.chip(t, "chip-trabalhando", `Trabalhando ${n(c.trabalhando)}`, `${c.trabalhando} ${c.trabalhando === 1 ? "agente trabalhando" : "agentes trabalhando"} agora`, STATE_HEX.working, null, h)))
      .when(largura >= 400 || !this.pip, (el) => el.child(this.chip(t, "chip-terminou", `Terminou ${n(c.terminou)}`, "Ir para quem terminou (Shift+Espaço)", STATE_HEX.done, pular("pronto"), h)))
      .when(!this.pip || largura >= 560, (el) => el.child(this.chip(t, "chip-busca", this.busca ? `⌕ ${this.busca}` : "⌕ Buscar", "Filtrar por nome ou espaço (digite com o escritório focado)", null, () => this.handle.focus(), h)))
      .when(this.pip, (el) => el.child(h_flex().id("tamanho").size(h).flex_none().items_center().justify_center().rounded(h / 2).cursor_pointer()
        .bg(t.chip).border(1).border_color(t.line).text_size(12).font_weight(800).text_color(t.chipText).hover((x) => x.border_color(t.chipMuted))
        .tooltip("Mudar o tamanho da janela flutuante").on_mouse_down("left", parar)
        .on_click(() => {
          const novo = SEGUINTE[this.tamanho()];
          publicar(PROPRIAS.tamanho, novo);
          this.abrirJanela(novo);
        })
        .child(this.tamanho())))
      .child(this.pip
        ? this.botaoIcone(t, "modo", "prender", "Prender na área central", () => this.prender(), h)
        : this.botaoIcone(t, "modo", "soltar", "Soltar como janela flutuante", () => this.soltar(), h))
      .child(this.botaoIcone(t, "fechar", "fechar", `Fechar o escritório${teclaDoTopo() ? ` (${teclaDoTopo()} reabre)` : ""}`, () => this.fechar(), h));
  }

  pilula(t, texto) {
    return h_flex().absolute().bottom(this.pip ? 12 : 36).left(0).w_full().justify_center()
      .child(div().px(12).h(26).flex().items_center().rounded(13).bg(t.chip).border(1).border_color(t.line).text_size(12).font_bold().text_color(t.chipMuted).child(texto));
  }

  corredor(t, gente) {
    const nomes = gente.slice(0, 8).map((p) => p.nome).join(", ") + (gente.length > 8 ? "…" : "");
    return h_flex().id("corredor").absolute().left(10).bottom(this.pip ? 8 : 32).h(22).px(9).items_center().rounded(11).bg(t.chip).border(1).border_color(t.line)
      .text_size(11).font_bold().text_color(t.chipMuted).tooltip(`Sem lugar na sala (todas as mesas ocupadas): ${nomes}`)
      .child(`+${gente.length} no corredor`);
  }

  avisoDeDispensa(t) {
    return h_flex().id("aviso-dispensa").absolute().bottom(this.pip ? 8 : 32).right(10).h(30).px(10).gap(10).items_center().rounded(15)
      .bg(t.memo).border(1).border_color(t.line).shadow_sm().on_mouse_down("left", parar)
      .child(div().text_color(t.chipMuted).font_semibold().child("Dispensado"))
      .child(h_flex().id("desfazer").h(22).px(8).items_center().rounded(11).cursor_pointer().font_weight(800).text_color(STATE_HEX.needs)
        .hover((s) => s.bg(t.hover)).tooltip("Volta a mostrar que ele terminou").on_mouse_down("left", parar)
        .on_click((_e, cx) => this.desfazerDispensa(cx)).child("Desfazer"));
  }

  painelDeAjuda(t, faixa) {
    const linhas = [
      ["← →", "escolher quem enquadrar"], ["Enter", "abrir o terminal"], ["Espaço", "ir para quem espera"],
      ["Shift+Espaço", "ir para quem terminou"], ["⌫", "dispensar quem terminou (ou apagar a busca)"], ["letras", "filtrar por nome ou espaço"],
      ["Esc", "limpar a busca, sair do enquadramento, voltar"], ["Ctrl+roda", "aproximar e afastar"], ["Roda", "andar pela sala"],
      ["Duplo clique", "voltar para a sala inteira"], ["?", "mostrar ou esconder estas teclas"],
    ];
    return v_flex().id("ajuda").absolute().top(faixa + 4).right(10).w(300).p(12).gap(4).rounded(12).bg(t.memo).border(1).border_color(t.line).shadow_md()
      .on_mouse_down("left", parar)
      .child(div().font_weight(800).mb(4).child("Teclas do escritório"))
      .children(linhas.map(([k, o]) => h_flex().gap(8).child(div().w(92).flex_none().font_bold().child(k)).child(div().text_color(t.chipMuted).font_semibold().child(o))));
  }

  legenda(t) {
    return h_flex().id("legenda").absolute().bottom(0).left(0).w_full().h(24).px(14).gap(12).items_center().bg(t.chip).border_t(1).border_color(t.line)
      .text_size(11.5).font_semibold().text_color(t.chipMuted)
      .child("← → Escolher · Enter Abrir · ⌫ Dispensar · Espaço Quem espera · Esc Voltar · ? Teclas");
  }
}

