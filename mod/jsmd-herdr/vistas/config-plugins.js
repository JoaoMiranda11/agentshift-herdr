// A seção "Plugins" da área de configurações (MP-b, B5): o gerenciador. Lista o catálogo e o que está instalado, mostra
// o plano (os arquivos e o que muda) antes do clique que confirma (D82) e aplica só aquele plano. Quem lista, planeja,
// instala e remove é o instalador, pela ponte `lib/plugins-do-mod.js`; os textos e as contas são de `lib/gerenciador.js`.
// Um plugin que regrava o índice recarrega o mod: o resultado vai antes ao `shared` (`jsmd-herdr.plugins.ultimo`), e a
// cópia nova o mostra. Nada lê com a seção fechada; nenhum timer; nenhum `notify` (L7): tudo aparece aqui.
import { div } from "gpui-kit";
import { Input, InputState, h_flex, v_flex } from "gpui-base";
import { appHome, checking, shared, theme } from "herdr";
import {
  CHAVE_DO_ULTIMO, ESTADOS, FORMAS, acoesDoItem, faixaDoUltimo, faltaDoCartao, itensDaLista, linhaDoCartao, motivoDaFalha, procedencia, procedenciaDoCartao,
  linhasDaOrigem, textosDoPlano,
} from "../lib/gerenciador.js";
import { instalar, listar, planejar, regravar, remover } from "../lib/plugins-do-mod.js";
import { publicar } from "../lib/publicar.js";
import { nota, subtitulo, tituloDaSecao } from "./pecas-config.js";
import { botao, botaoDeTexto, translucida } from "./ui.js";

const FILTROS = [["todos", "Todos"], ["instalados", "Instalados"], ["disponiveis", "Disponíveis"]];
const COR_DA_MARCA = { "+": "ansi2", "~": "ansi4", "−": "ansi1", "⚠": "ansi3", "=": "dim" };
const DICA_DA_MARCA = { "+": "novo", "~": "substitui o instalado", "−": "apagado", "⚠": "alterado na casa: fica como está", "=": "igual, não muda" };

/** O estado da seção, criado ao entrar nela: a primeira listagem sai daqui (só com a seção à mostra). */
export function criarEstadoDePlugins(cx) {
  const e = {
    carregando: true, listagem: null, falha: null, faixa: null,
    modo: "lista", plano: null, ocupado: null, filtro: "todos",
    busca: InputState.new({ placeholder: "Buscar plugins por nome ou função" }),
  };
  e.busca.on("change", (_ev, c) => c?.notify?.());
  recarregar(e, cx);
  return e;
}

export const soltarEstadoDePlugins = (e) => e?.busca.release?.();

function recarregar(e, cx) {
  e.carregando = true;
  cx.spawn(async (c) => {
    const r = await listar();
    e.carregando = false;
    if (r.ok) (e.listagem = r.dado, (e.falha = null));
    else e.falha = r;
    c.notify();
  });
}

/** Pede o plano de `acao` para o plugin e abre a confirmação (nada é gravado antes do clique final). */
function pedirPlano(e, acao, p, cx, aviso = null) {
  e.ocupado = "planejando";
  e.faixa = aviso;
  cx.spawn(async (c) => {
    const r = await planejar(acao === "remover" ? "remover" : "instalar", [p.id]);
    e.ocupado = null;
    if (r.ok) (e.plano = { ...r.dado, rotulo: acao }, (e.modo = "confirmar"));
    else (e.faixa = { tipo: "erro", texto: motivoDaFalha(r, appHome()) }, (e.modo = "lista"));
    c.notify();
  });
}

/**
 * Aplica o plano mostrado. O resultado vai ao `shared` antes de qualquer gravação: gravar um arquivo do mod o recarrega
 * e a tarefa que espera o instalador morre (pesquisa 6.15.7); a cópia nova confere o resultado na lista. O instalador
 * aplica tudo numa fase só (o processo dele sobrevive à recarga). Falha antes de gravar (o check, o plano velho) não
 * recarrega nada: esta tarefa segue viva e mostra o motivo; plano velho refaz o plano.
 */
function confirmar(e, cx) {
  const plano = e.plano;
  if (!plano || e.ocupado) return;
  e.ocupado = "aplicando";
  const nomes = (plano.plugins ?? []).map((p) => p.nome);
  const acao = plano.acao === "remover" ? "remover" : plano.rotulo === "atualizar" ? "atualizar" : "instalar";
  const ultimo = (estado, extra = {}) => publicar(CHAVE_DO_ULTIMO, { acao, ids: plano.ids, nomes, estado, em: Date.now(), ...extra });
  ultimo("aplicando");
  cx.spawn(async (c) => {
    const r = plano.acao === "remover" ? await remover(plano.ids, plano.assinatura) : await instalar(plano.ids, plano.assinatura);
    e.ocupado = null;
    if (!r.ok) {
      if (r.codigo === "plano") {
        publicar(CHAVE_DO_ULTIMO, null);
        pedirPlano(e, plano.rotulo, { id: plano.ids[0] }, c, { tipo: "aviso", texto: motivoDaFalha(r, appHome()) });
      } else {
        ultimo("falhou", { erro: motivoDaFalha(r, appHome()) });
        e.modo = "lista";
        e.faixa = { tipo: "erro", texto: motivoDaFalha(r, appHome()) };
      }
      return c.notify();
    }
    // Sem recarga (nada do mod mudou): esta cópia segue viva e relê.
    e.modo = "lista";
    e.plano = null;
    recarregar(e, c);
    c.notify();
  });
}

/** Conclui uma instalação que caiu entre as fases: o layout e o índice do que o registro tem (`--regravar-plugins`). */
function concluir(e, p, cx) {
  if (e.ocupado) return;
  e.ocupado = "aplicando";
  e.faixa = null;
  const ultimo = (estado, extra = {}) => publicar(CHAVE_DO_ULTIMO, { acao: "instalar", ids: [p.id], nomes: [p.nome], estado, em: Date.now(), ...extra });
  ultimo("aplicando");
  cx.spawn(async (c) => {
    const r = await regravar();
    e.ocupado = null;
    if (!r.ok) {
      ultimo("falhou", { erro: motivoDaFalha(r, appHome()) });
      e.faixa = { tipo: "erro", texto: motivoDaFalha(r, appHome()) };
    } else recarregar(e, c);
    c.notify();
  });
}

/** O corpo da seção. `irPara(secao, cx)` troca a seção do diálogo. */
export function corpoPlugins(t, e) {
  const cab = tituloDaSecao(t, "Plugins", "Recursos opcionais: embutidos (em plugins/) ou plugins de pasta própria. Os nossos vêm da cópia local do repositório; os de terceiros, só da lista permitida, com commit e hash fixos.");
  if (!e) return v_flex().gap(8).child(cab).child(nota(t, "plugins-checagem", "Plugins indisponíveis durante a checagem do herdr-app."));
  return e.modo === "confirmar" && e.plano ? confirmacao(t, e, cab) : lista(t, e, cab);
}

function faixa(t, id, f, fechar = null) {
  const cor = f.tipo === "erro" ? t.ansi1 : f.tipo === "aviso" ? t.ansi3 : t.ansi2;
  return h_flex().id(id).flex_none().p(8).gap(8).items_center().rounded(6).bg(translucida(cor, "1f", t.raised)).border(1).border_color(cor ?? t.border)
    .child(div().flex_1().min_w(0).text_size(12).text_color(t.foreground).child(f.texto))
    .when(Boolean(fechar), (el) => el.child(botao(t, { id: `${id}-fechar`, icone: "close", tamanho: 22, dica: "Fechar este aviso", aoClicar: fechar })));
}

function lista(t, e, cab) {
  const ultimo = faixaDoUltimo(shared(CHAVE_DO_ULTIMO), e.listagem, Date.now());
  const travado = Boolean(e.ocupado) || Boolean(e.falha) || e.carregando;
  const { instalados, disponiveis, nenhumInstalado, buscaVazia } = itensDaLista(e.listagem, { busca: e.busca.value(), filtro: e.filtro });
  const origem = linhasDaOrigem(e.listagem?.origem);
  const terceiros = (e.listagem?.disponiveis ?? []).some((p) => p.forma === "terceiro");

  const cartao = (p) => {
    const estado = p.instalado ? (p.pendente ? ESTADOS.pendente : ESTADOS[p.estado ?? "atualizado"] ?? ESTADOS.atualizado) : null;
    const forma = FORMAS[p.forma] ?? FORMAS.embutido;
    const semGit = p.forma === "terceiro" && !e.listagem?.ambiente?.git;
    const chip = (id, rotulo, dica, cor = null) => div().id(id).h(16).px(5).flex_none().flex().items_center().rounded(5).text_size(10)
      .bg(cor ? translucida(cor, "26", t.surface) : t.surface).text_color(cor ?? t.muted).tooltip(dica).child(rotulo);
    const acoes = acoesDoItem(p).map((a) => botaoDeTexto(t, {
      id: `plugin-${p.id}-${a}`,
      rotulo: { instalar: "Instalar…", atualizar: "Atualizar…", remover: "Remover…", concluir: "Concluir instalação" }[a],
      primario: a !== "remover", perigo: a === "remover",
      ativo: !travado && !(semGit && a !== "remover" && a !== "concluir"),
      dica: semGit && a !== "remover" && a !== "concluir" ? "Sem git: instale o git para buscar plugins de terceiros"
        : {
          instalar: `Ver os arquivos e confirmar a instalação de ${p.nome}`, atualizar: `Ver os arquivos e confirmar a atualização de ${p.nome}`,
          remover: `Ver os arquivos que serão apagados e confirmar a remoção de ${p.nome}`,
          concluir: `${p.nome} está no registro, mas falta o layout e o índice (a instalação caiu no meio): gravá-los agora (o mod recarrega)`,
        }[a],
      aoClicar: (_ev, cx) => (a === "concluir" ? concluir(e, p, cx) : pedirPlano(e, a, p, cx)),
    }));
    const proc = procedenciaDoCartao(p);
    const falta = faltaDoCartao(p);
    return h_flex().id(`plugin-${p.id}`).min_h(58).flex_none().p(10).gap(10).items_center().rounded(8).bg(t.raised).border(1).border_color(t.border)
      .child(div().size(24).flex_none().rounded(6).flex().items_center().justify_center().bg(t.surface).text_color(t.muted).text_size(13).font_weight(700)
        .child(String(p.nome ?? p.id).charAt(0).toUpperCase()))
      .child(v_flex().flex_1().min_w(0).gap(2)
        .child(h_flex().gap(6).items_center().min_w(0)
          .child(div().truncate().text_size(13).font_weight(700).text_color(t.foreground).child(p.nome))
          .child(chip(`plugin-${p.id}-forma`, forma.rotulo, forma.dica))
          .when(Boolean(estado), (el) => el.child(chip(`plugin-${p.id}-estado`, estado.rotulo, estado.dica, t[estado.cor]))))
        .when(Boolean(p.descricao), (el) => el.child(div().text_size(12).text_color(t.muted).child(p.descricao)))
        .child(div().text_size(10.5).font_family("Geist Mono").text_color(t.dim).child(linhaDoCartao(p, e.listagem)))
        .when(Boolean(proc), (el) => el.child(div().id(`plugin-${p.id}-procedencia`).truncate().text_size(10.5).font_family("Geist Mono").text_color(t.dim)
          .tooltip(proc?.dica ?? "").child(proc?.texto ?? "")))
        .when(Boolean(falta), (el) => el.child(div().id(`plugin-${p.id}-falta`).text_size(11.5).text_color(t.ansi3).child(falta ?? ""))))
      .child(h_flex().gap(6).flex_none().children(acoes));
  };
  const grupo = (id, titulo, itens) => v_flex().id(id).gap(6).child(subtitulo(t, `${titulo} (${itens.length})`)).children(itens.map(cartao));

  return v_flex().gap(10)
    .child(cab)
    .when(Boolean(origem), (el) => el.child(v_flex().id("plugins-origem").min_w(0).text_size(11.5).font_family("Geist Mono").text_color(t.dim)
      .children((origem ?? []).map((l, i) => div().id(`plugins-origem-${i}`).min_w(0).truncate().tooltip(l).child(l)))))
    .when(Boolean(e.falha), (el) => el.child(faixa(t, "plugins-falha", { tipo: "erro", texto: motivoDaFalha(e.falha, appHome()) })))
    .when(Boolean(e.faixa), (el) => el.child(faixa(t, "plugins-aviso", e.faixa ?? { texto: "" })))
    .when(Boolean(ultimo) && !e.faixa, (el) => el.child(faixa(t, "plugins-faixa", ultimo ?? { texto: "" }, () => publicar(CHAVE_DO_ULTIMO, null))))
    .when(terceiros && e.listagem?.ambiente?.git === false, (el) => el.child(nota(t, "plugins-sem-git", "Sem git: os plugins de terceiros ficam indisponíveis até o git ser instalado. Os nossos funcionam sem ele.")))
    .child(h_flex().id("plugins-controles").gap(6).items_center()
      .child(Input.new(e.busca).id("plugins-busca").flex_1().h(28).px(8).rounded(6).border(1).border_color(t.border).bg(t.input).text_size(12).text_color(t.foreground))
      .children(FILTROS.map(([id, rotulo]) => botaoDeTexto(t, { id: `plugins-filtro-${id}`, rotulo, marcado: e.filtro === id, dica: `Mostrar ${rotulo.toLowerCase()}`,
        aoClicar: (_ev, cx) => { e.filtro = id; cx.notify(); } })))
      .child(botaoDeTexto(t, { id: "plugins-verificar", rotulo: e.carregando ? "Lendo…" : "Verificar atualizações", ativo: !e.carregando && !e.ocupado,
        dica: "Comparar os instalados com a cópia local (sem rede). Para trazer versão nova: git pull na cópia e Atualizar…",
        aoClicar: (_ev, cx) => { e.faixa = null; recarregar(e, cx); cx.notify(); } })))
    .when(e.ocupado === "planejando", (el) => el.child(nota(t, "plugins-ocupado", "Preparando a lista de arquivos…")))
    .when(e.carregando && !e.listagem && !e.falha, (el) => el.child(nota(t, "plugins-lendo", "Lendo o catálogo da cópia local…")))
    .when(Boolean(e.listagem), (el) => el
      .when(e.filtro === "instalados" && nenhumInstalado, (x) => x.child(v_flex().id("plugins-vazio").gap(8).p(12).rounded(8).bg(t.raised)
        .child(div().text_size(12).text_color(t.muted).child("Nenhum plugin instalado. O jsmd-herdr funciona completo só com o núcleo; veja os disponíveis para acrescentar recursos."))
        .child(h_flex().child(botaoDeTexto(t, { id: "plugins-ver-disponiveis", rotulo: "Ver disponíveis", dica: "Mostrar os plugins que dá para instalar",
          aoClicar: (_ev, cx) => { e.filtro = "disponiveis"; cx.notify(); } })))))
      .when(buscaVazia, (x) => x.child(nota(t, "plugins-busca-vazia", "Nenhum plugin casa com a busca.")))
      .when(instalados.length > 0, (x) => x.child(grupo("plugins-instalados", "Instalados", instalados)))
      .when(disponiveis.length > 0, (x) => x.child(grupo("plugins-disponiveis", "Disponíveis", disponiveis))));
}

function confirmacao(t, e, cab) {
  const plano = e.plano;
  const tx = textosDoPlano(plano);
  const ocupado = e.ocupado === "aplicando";
  const linhaDeArquivo = (a, i) => h_flex().id(`plano-arquivo-${i}`).h(18).gap(8).items_center().text_size(11).font_family("Geist Mono")
    .tooltip(`${a.caminho}: ${DICA_DA_MARCA[a.marca] ?? a.marca}`)
    .child(div().w(12).flex_none().text_color(t[COR_DA_MARCA[a.marca]] ?? t.muted).child(a.marca))
    .child(div().flex_1().min_w(0).truncate().text_color(t.foreground).child(a.caminho))
    .child(div().flex_none().text_color(t.dim).child(a.hash ?? ""));
  const extras = [
    ...(plano.layout && plano.layout.marca !== "=" ? [{ caminho: `${plano.layout.caminho} (${plano.layout.blocos.join(", ") || "encaixe"})`, marca: plano.layout.marca, hash: "" }] : []),
    ...(plano.indice && plano.indice.marca !== "=" ? [{ caminho: `${plano.indice.caminho} (o mod recarrega)`, marca: plano.indice.marca, hash: "" }] : []),
    ...(plano.teclas ?? []).filter((k) => k.marca !== "=").map((k) => ({ caminho: `keys.json: ${k.tecla} → ${k.comando}`, marca: k.marca, hash: "" })),
  ];
  return v_flex().gap(10)
    .child(tituloDaSecao(t, tx.titulo, "Confira o que muda na casa. Nada foi gravado ainda."))
    .when(Boolean(e.faixa), (el) => el.child(faixa(t, "plugins-aviso", e.faixa ?? { texto: "" })))
    .child(v_flex().id("plano-procedencia").p(10).gap(4).rounded(6).bg(t.surface).border(1).border_color(t.border)
      .children((plano.plugins ?? []).flatMap((p) => procedencia(p)).map((l, i) => div().id(`plano-proc-${i}`).min_w(0).truncate().tooltip(l).text_size(12).text_color(t.foreground).child(l)))
      .child(div().text_size(11.5).text_color(tx.remover ? t.muted : t.ansi3).child(tx.aviso)))
    .child(subtitulo(t, tx.subtitulo))
    .child(v_flex().id("plano-arquivos").max_h(210).overflow_y_scrollbar().p(8).gap(3).rounded(6).bg(t.chrome).border(1).border_color(t.border)
      .children(tx.arquivos.map(linhaDeArquivo))
      .when(!tx.arquivos.length, (el) => el.child(div().text_size(11).text_color(t.muted).child("Nenhum arquivo muda."))))
    .when(extras.length > 0, (el) => el.child(subtitulo(t, "E também")).child(v_flex().id("plano-extras").p(8).gap(3).rounded(6).bg(t.chrome).border(1).border_color(t.border)
      .children(extras.map((a, i) => linhaDeArquivo(a, `x${i}`)))))
    .children((plano.avisos ?? []).map((a, i) => div().id(`plano-aviso-${i}`).text_size(11.5).text_color(t.ansi3).child(a)))
    .child(h_flex().id("plano-acoes").gap(8).justify_end().items_center()
      .when(ocupado, (el) => el.child(div().flex_1().text_size(12).text_color(t.muted).child(tx.remover ? "Removendo arquivos…" : "Instalando e conferindo…")))
      .child(botaoDeTexto(t, { id: "plugins-cancelar", rotulo: "Cancelar", ativo: !ocupado, dica: "Voltar à lista sem alterar arquivos (Esc fecha as configurações)",
        aoClicar: (_ev, cx) => { e.modo = "lista"; e.plano = null; e.faixa = null; cx.notify(); } }))
      .child(botaoDeTexto(t, { id: "plugins-confirmar", rotulo: tx.botao, primario: true, perigo: tx.remover, ativo: !ocupado, dica: tx.dicaDoBotao,
        aoClicar: (_ev, cx) => { confirmar(e, cx); cx.notify(); } })));
}
