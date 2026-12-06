// Vista `branches` do painel direito: as branches do repositório do espaço à frente, locais e remotas, com ahead e
// behind contra a upstream e a worktree que usa cada uma. Porte do `as-branches` da `main`. Um clique seleciona; dois
// trocam (ou abrem a worktree onde a branch já está); o botão direito abre o menu (trocar, nova a partir desta,
// renomear, apagar). Apagar mostra antes os commits que só a branch tem. Trocar com um agente trabalhando nesta
// pasta pede confirmação. Nunca stash, push nem apagar branch remota.
// Três papéis pelo `props().role`: `painel` (padrão), `menu` (popup) e `acao` (diálogo: criar, renomear, apagar, trocar).
import { div, svg } from "gpui-kit";
import { Input, InputState, h_flex, v_flex } from "gpui-base";
import { agents, checking, closeOverlay, notify, openOverlay, panes, props, run, spaces, theme } from "herdr";
import { gitDoMod } from "../lib/git-do-mod.js";
import { agentesNaPasta, idade, itensDoMenu } from "../lib/git.js";
import { botao, botaoDeTexto, icone, itemDeMenu } from "./ui.js";
import { Leitora, alvoDaCena, avisarMudanca, mensagemDaAcao, menuDe, textoDoProblema, textoVazio } from "./pecas-git.js";


function abrirDialogo(spec, altura, modal = false) {
  openOverlay({ mod: "agentshift", kind: "dialog", ...(modal ? { modal: true } : {}), width: modal ? 440 : 420, height: altura, props: { view: "branches", role: "acao", ...spec } });
}

// Troca de branch a partir do painel ou do menu: a worktree onde ela já está abre numa aba; com agente nesta pasta,
// um diálogo pergunta antes; senão, troca.
function pedirTroca(ctx, dados, b, cx, aoTerminar) {
  if (!b.remota && b.worktree) {
    run("tab.new", { ...(ctx.space ? { space: ctx.space } : {}), folder: b.worktree });
    return;
  }
  const quem = agentesNaPasta(dados.root, dados.worktrees, agents() ?? [], panes() ?? [], spaces() ?? [], ctx.on ?? null);
  if (quem.length) {
    abrirDialogo({ acao: "trocar", ctx, branch: b, agentes: quem }, 230 + 18 * Math.min(quem.length, 6));
    return;
  }
  cx.spawn(async (c) => {
    let erro = null;
    try {
      await gitDoMod.trocar(ctx, b);
      avisarMudanca();
    } catch (e) {
      erro = mensagemDaAcao(e);
      notify({ title: "Não deu para trocar de branch", body: erro, level: "error", timeout: 8000 });
    }
    aoTerminar?.(erro, c);
  });
}

export class Branches {
  init(p, cx) {
    const dado = p ?? {};
    this.role = dado.role === "menu" || dado.role === "acao" ? dado.role : "painel";
    this.spec = dado;
    this.sel = null;
    this.chaveDaVista = null;
    if (this.role === "painel") {
      if (!checking()) {
        this.busca = InputState.new({ placeholder: "Buscar branch…" });
        this.busca.on("change", (_e, cx) => cx?.notify());
      }
      this.leitora = new Leitora({ ler: (alvo) => gitDoMod.lerBranches(alvo) });
      this.leitora.armar(cx);
    } else if (this.role === "acao") this.iniciarAcao(dado, cx);
  }

  close() {
    this.leitora?.fechar();
    this.busca?.release();
    this.entrada?.release();
  }

  render(cx) {
    const t = theme();
    if (this.role === "menu") return this.menu(t);
    if (this.role === "acao") return this.acao(t);
    return this.painel(t, cx);
  }

  // --- o painel ---

  painel(t, cx) {
    const alvo = alvoDaCena();
    const r = this.leitora.noRender(cx, alvo);
    const chave = alvo ? `${alvo.on}|${alvo.cwd}` : null;
    if (chave !== this.chaveDaVista) {
      this.chaveDaVista = chave;
      this.sel = null;
    }
    const dados = r?.dado ?? null;
    const problema = !alvo || r?.erro || this.leitora.p.erro ? textoDoProblema(alvo, r?.erro ?? this.leitora.p.erro, "as branches") : null;
    const ctx = alvo && dados ? { ...alvo, cwd: dados.root } : alvo;
    const agora = Date.now();
    const filtro = String(this.busca?.value?.() ?? "").trim().toLowerCase();
    const casa = (b) => !filtro || b.nome.toLowerCase().includes(filtro);
    const locais = (dados?.locais ?? []).filter(casa);
    const remotas = (dados?.remotas ?? []).filter(casa);
    const secao = (nome, n) => div().h(22).flex_none().px(8).mt(6).text_size(10.5).font_weight(700).text_color(t.muted).child(`${nome} · ${n}`);

    const linha = (b) => {
      const atual = !b.remota && b.nome === dados.atual;
      const dica = [b.nome, b.upstream ? `segue ${b.upstream}${b.sumiu ? " (sumiu da remota)" : ""}` : null,
        b.worktree ? `em uso na worktree ${b.worktree}` : null, b.assunto,
        atual ? "branch atual" : b.worktree ? "clique duplo abre a worktree" : "clique duplo troca para ela"].filter(Boolean).join(" · ");
      return h_flex().id(`br-${b.remota ? "r" : "l"}-${b.nome}`).h(28).flex_none().px(8).gap(7).items_center().rounded(6).cursor_pointer()
        .text_size(12.5).tooltip(dica).hover((h) => h.bg(t.hover))
        .when(this.sel === b.nome, (el) => el.bg(t.selected))
        .on_mouse_down("left", (e, c) => {
          if ((e?.click_count ?? 1) >= 2) { if (!atual) pedirTroca(ctx, dados, b, c, () => this.leitora.invalidar()); }
          else { this.sel = b.nome; c.notify(); }
        })
        .on_mouse_down("right", (_e, c) => { c.stop_propagation(); this.sel = b.nome; this.abrirMenu(ctx, dados, b); c.notify(); })
        .child(div().w(12).flex_none().text_size(11).text_color(t.working).when(atual, (el) => el.child("✓")))
        .child(div().flex_1().min_w(0).truncate().font_weight(atual ? 700 : 500).text_color(b.remota ? t.muted : t.foreground).child(b.nome))
        .when(b.ahead > 0, (el) => el.child(div().flex_none().text_size(10).text_color(t.muted).child(`↑${b.ahead}`)))
        .when(b.behind > 0, (el) => el.child(div().flex_none().text_size(10).text_color(t.blocked).child(`↓${b.behind}`)))
        .when(b.sumiu, (el) => el.child(div().flex_none().text_size(10).text_color(t.dim).child("sem remota")))
        .when(Boolean(b.worktree), (el) => el.child(svg(icone("copy")).size(12).flex_none().text_color(t.muted)))
        .child(div().w(38).flex_none().text_size(10).text_color(t.dim).child(idade(b.data, agora)));
    };

    return v_flex().id("branches").size_full().min_h(0).overflow_hidden().bg(t.chrome).text_color(t.foreground)
      .child(h_flex().h(40).flex_none().px(10).gap(6).items_center().border_b(1).border_color(t.border)
        .child(svg(icone("branch")).size(14).flex_none().text_color(t.accent))
        .child(div().flex_1().min_w(0).truncate().font_weight(700).text_size(12.5)
          .child(dados ? (dados.atual ? `em ${dados.atual}` : "HEAD destacado") : "Branches"))
        .when(Boolean(dados), (el) => el.child(botao(t, {
          id: "br-nova", icone: "plus", tamanho: 24, dica: "Nova branch a partir da selecionada (ou da atual)",
          aoClicar: () => abrirDialogo({ acao: "criar", ctx, base: this.sel ?? dados.atual ?? "HEAD" }, 200),
        })))
        .child(botao(t, { id: "br-atualizar", icone: "refresh", tamanho: 24, dica: "Reler as branches",
          aoClicar: (_e, cx) => { this.leitora.invalidar(); cx.notify(); } })))
      .when(Boolean(this.busca), (el) => el.child(div().id("br-busca").mx(8).mt(8).h(28).px(8).flex().items_center().rounded(6).flex_none()
        .bg(t.input).border(1).border_color(t.border).child(Input.new(this.busca).flex_1().text_size(12))))
      .child(v_flex().id("br-lista").flex_1().min_h(0).overflow_y_scroll().p(6)
        .when(Boolean(problema), (el) => el.child(textoVazio(t, "br-erro", problema)))
        .when(!problema && !dados, (el) => el.child(textoVazio(t, "br-lendo", "Lendo as branches…")))
        .when(!problema && Boolean(dados), (el) => el
          .child(secao("Locais", locais.length))
          .children(locais.map(linha))
          .when(remotas.length > 0, (e2) => e2.child(secao("Remotas", remotas.length)).children(remotas.map(linha)))));
  }

  abrirMenu(ctx, dados, b) {
    const itens = itensDoMenu(b, dados.atual);
    openOverlay({ mod: "agentshift", kind: "popup", width: 260, height: 44 + itens.length * 30,
      props: { view: "branches", role: "menu", ctx, dados: { root: dados.root, worktrees: dados.worktrees, atual: dados.atual }, branch: b, itens } });
  }

  // --- o menu (popup) ---

  menu(t) {
    const p = this.spec;
    const fechar = () => closeOverlay(p.overlay ?? props()?.overlay);
    const b = p.branch;
    const dicas = {
      trocar: b?.remota ? "Cria uma branch local que segue esta e troca para ela" : "Troca para esta branch",
      "abrir-worktree": "Abre a worktree onde esta branch está, numa aba",
      criar: "Cria uma branch nova a partir desta",
      renomear: "Muda o nome desta branch",
      apagar: "Apaga esta branch local (mostra antes o que se perde)",
    };
    const executar = (it, cx) => {
      fechar();
      if (it.id === "trocar" || it.id === "abrir-worktree") pedirTroca(p.ctx, p.dados, b, cx);
      else if (it.id === "criar") abrirDialogo({ acao: "criar", ctx: p.ctx, base: b.nome }, 200);
      else if (it.id === "renomear") abrirDialogo({ acao: "renomear", ctx: p.ctx, branch: b }, 200);
      else if (it.id === "apagar") abrirDialogo({ acao: "apagar", ctx: p.ctx, branch: b }, 340, true);
    };
    return v_flex().id("br-menu").w_full().p(5).bg(t.popover).text_color(t.foreground).text_size(12.5)
      .on_key_down((e) => { if (e.key === "escape") fechar(); })
      .child(menuDe(t, {
        titulo: b?.nome ?? "",
        itens: (p.itens ?? []).map((it) => itemDeMenu(t, { id: `br-menu-${it.id}`, rotulo: it.rotulo, perigo: it.perigo, dica: dicas[it.id] ?? it.rotulo, aoClicar: (_e, cx) => executar(it, cx) })),
      }));
  }

  // --- o diálogo de ação ---

  iniciarAcao(spec, cx) {
    this.erro = "";
    this.ocupado = false;
    this.perdidos = null;
    this.handle = cx.focus_handle();
    if (checking()) return;
    if (spec.acao === "criar" || spec.acao === "renomear") {
      this.entrada = InputState.new({ placeholder: "nome-da-branch", value: spec.acao === "renomear" ? spec.branch.nome : "" });
      this.entrada.on("submit", (_e, cx) => this.confirmar(cx));
      this.entrada.focus();
    } else this.handle.focus();
    if (spec.acao === "apagar") {
      cx.spawn(async (c) => {
        try { this.perdidos = await gitDoMod.soNestaBranch(spec.ctx, spec.branch); } catch (e) { this.erro = mensagemDaAcao(e); }
        c.notify();
      });
    }
  }

  confirmar(cx, extra = {}) {
    if (this.ocupado) return;
    const p = this.spec;
    this.ocupado = true;
    this.erro = "";
    cx.notify();
    cx.spawn(async (c) => {
      try {
        if (p.acao === "criar") await gitDoMod.criar(p.ctx, this.entrada.value(), p.base, Boolean(extra.trocar));
        else if (p.acao === "renomear") await gitDoMod.renomear(p.ctx, p.branch.nome, this.entrada.value());
        // Primeiro `-d`; se o git recusa (não mesclada na upstream), o diálogo já mostrou o que se perde (ou que nada
        // se perde: tudo está na atual), e o "Apagar" confirmado vira `-D`.
        else if (p.acao === "apagar") await gitDoMod.apagar(p.ctx, p.branch).catch(() => gitDoMod.apagar(p.ctx, p.branch, true));
        else if (p.acao === "trocar") await gitDoMod.trocar(p.ctx, p.branch);
        avisarMudanca();
        closeOverlay(p.overlay ?? props()?.overlay);
      } catch (e) {
        this.erro = mensagemDaAcao(e);
        this.ocupado = false;
        c.notify();
      }
    });
  }

  acao(t) {
    const p = this.spec;
    const fechar = () => closeOverlay(p.overlay ?? props()?.overlay);
    const nome = p.branch?.nome ?? p.base ?? "";
    const titulo = { criar: `Nova branch a partir de ${p.base}`, renomear: `Renomear ${nome}`, apagar: `Apagar ${nome}?`, trocar: `Trocar para ${nome}?` }[p.acao];
    const perdidos = this.perdidos ?? [];
    const espera = this.perdidos == null && !this.erro;
    const corpo = v_flex().gap(8)
      .when((p.acao === "criar" || p.acao === "renomear") && Boolean(this.entrada), (el) => el.child(div().id("br-entrada").h(32).px(10).flex().items_center()
        .rounded(6).bg(t.input).border(1).border_color(t.border).child(Input.new(this.entrada).flex_1().text_size(12.5))))
      .when(p.acao === "trocar", (el) => el
        .child(div().text_size(12).text_color(t.muted).child("Tem agente trabalhando nesta pasta; trocar a branch muda os arquivos debaixo dele:"))
        .children((p.agentes ?? []).slice(0, 6).map((a, i) => div().id(`br-agente-${i}`).text_size(12).font_weight(600).child(`• ${a}`))))
      .when(p.acao === "apagar" && espera, (el) => el.child(div().text_size(12).text_color(t.muted).child("Conferindo os commits…")))
      .when(p.acao === "apagar" && !espera && !perdidos.length, (el) => el.child(div().text_size(12).text_color(t.muted)
        .child("Todos os commits dela já estão em outra branch. A branch remota, se houver, fica.")))
      .when(p.acao === "apagar" && perdidos.length > 0, (el) => el
        .child(div().text_size(12).text_color(t.blocked)
          .child(`Estes commits só existem nela e se perdem (${p.branch.upstream && !p.branch.sumiu ? `fora de ${p.branch.upstream}` : "fora da branch atual"}):`))
        .child(v_flex().id("br-perdidos").p(8).rounded(6).bg(t.raised).border(1).border_color(t.border).max_h(150).overflow_y_scroll()
          .children(perdidos.map((l, i) => div().id(`br-perdido-${i}`).truncate().text_size(11).child(l)))));
    const ok = {
      criar: { rotulo: "Criar", dica: "Cria a branch e fica onde está" },
      renomear: { rotulo: "Renomear", dica: "Muda o nome da branch" },
      trocar: { rotulo: "Trocar mesmo assim", dica: "Troca de branch com o agente trabalhando nesta pasta", perigo: true },
      apagar: { rotulo: perdidos.length ? "Apagar mesmo assim" : "Apagar", dica: perdidos.length ? "Apaga a branch e perde os commits listados" : "Apaga a branch local", perigo: true },
    }[p.acao] ?? { rotulo: "Confirmar", dica: "Confirmar" };
    const livre = !this.ocupado && (p.acao !== "apagar" || this.perdidos != null);
    return v_flex().id("br-acao").size_full().p(16).gap(10).bg(t.popover).text_color(t.foreground)
      .track_focus(this.handle).tab_index(0)
      .on_key_down((e) => { if (e.key === "escape") fechar(); })
      .child(div().text_size(14).font_weight(700).truncate().child(titulo ?? "Branch"))
      .child(corpo)
      .when(Boolean(this.erro), (el) => el.child(div().id("br-acao-erro").text_size(11.5).text_color(t.blocked).child(this.erro)))
      .child(h_flex().flex_1().items_end().justify_end().gap(8)
        .child(botaoDeTexto(t, { id: "br-cancelar", rotulo: "Cancelar", dica: "Fecha sem fazer nada (Esc)", aoClicar: fechar }))
        .when(p.acao === "criar", (el) => el.child(botaoDeTexto(t, {
          id: "br-criar-trocar", rotulo: "Criar e trocar", dica: "Cria a branch e troca para ela", ativo: !this.ocupado,
          aoClicar: (_e, c) => this.confirmar(c, { trocar: true }),
        })))
        .child(botaoDeTexto(t, { id: "br-confirmar", rotulo: ok.rotulo, dica: ok.dica, primario: true, perigo: Boolean(ok.perigo), ativo: livre, aoClicar: (_e, c) => this.confirmar(c) })));
  }
}
