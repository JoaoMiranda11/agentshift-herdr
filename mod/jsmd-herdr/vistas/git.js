// Vista `git` do painel direito: o repositório do espaço à frente (alterações preparadas e não, commits recentes,
// commit, buscar, receber, enviar). Porte do `as-git` da `main`. A mesma vista faz três papéis, pelo `props().role`:
// `painel` (padrão), `menu` (popup do botão direito e do botão de ações) e `diff` (a comparação numa aba).
// Nada muda sem um clique. Leitura só à mostra (`Leitora`), `git` pela fila por repositório (`lib/git.js`).
import { div, svg } from "gpui-kit";
import { Input, InputState, Scrollbar, h_flex, v_flex, v_virtual_list } from "gpui-base";
import { checking, closeOverlay, notify, openOverlay, props, run, shared, theme } from "herdr";
import { CHAVE as CHAVE_EDITOR, lerConfig as lerEditorExterno, nomeDoPadrao } from "../lib/editor-externo.js";
import { AbrirCom, abrirExterno } from "./abrir-com.js";
import { SEM_EDITOR_REMOTO, abrirNoEditor, editorInstalado } from "./estado.js";
import { gitDoMod } from "../lib/git-do-mod.js";
import { linhasDoDiff } from "../lib/git.js";
import { botao, botaoDeTexto, icone, itemDeMenu } from "./ui.js";
import { Leitora, alvoDaCena, avisarMudanca, mensagemDaAcao, menuDe, separador, textoDoProblema, textoVazio } from "./pecas-git.js";

const nomeDoArquivo = (file) => file.path.split("/").pop();

/** Abre a comparação numa aba do espaço. `spec`: o alvo mais `file`/`staged` ou `commit`. */
function abrirDiff(spec) {
  const nome = spec.commit ? `Commit ${spec.commit}` : `${nomeDoArquivo(spec.file)} · ${spec.staged ? "Preparado" : "Diff"}`;
  run("tab.new", { space: spec.space, name: nome, mod: "jsmd-herdr", props: { ...spec, view: "git", role: "diff" } });
}

/** Primeira linha mudada (no arquivo novo) de um diff unificado, ou null. */
function primeiraLinhaMudada(linhas) {
  let n = null;
  for (const l of linhas ?? []) {
    const h = /^@@ -\d+(?:,\d+)? \+(\d+)/.exec(l);
    if (h) { n = Number(h[1]); continue; }
    if (n === null || l.startsWith("---") || l.startsWith("+++")) continue;
    if (l.startsWith("+")) return n;
    if (l.startsWith("-")) return n; // remoção pura: a linha onde ela estava
    if (!l.startsWith("\\")) n++;
  }
  return null;
}

const caminhoAbsoluto = (cwd, rel) => `${String(cwd).replace(/\/+$/, "")}/${rel}`;

function abrirMenu(spec, altura) {
  openOverlay({ mod: "jsmd-herdr", kind: "popup", width: 290, height: altura, props: { ...spec, view: "git", role: "menu" } });
}

export class Git {
  init(p, cx) {
    const dado = p ?? {};
    this.role = ["menu", "diff", "abrir-com"].includes(dado.role) ? dado.role : "painel";
    this.spec = dado;
    if (this.role === "abrir-com") {
      this.parte = new AbrirCom();
      this.parte.init(dado, cx);
      return;
    }
    this.erroAcao = "";
    this.ocupadoLocal = false;
    this.chaveDaVista = null;
    if (this.role === "menu") return;
    if (this.role === "painel" && !checking()) {
      this.mensagem = InputState.new({ placeholder: "Mensagem do commit…" });
      this.mensagem.on("change", (_e, cx) => cx?.notify());
    }
    const diff = this.role === "diff";
    this.leitora = new Leitora({
      // O diff de um commit não muda: lido uma vez, sem vigia. O do arquivo muda com o disco: vigia a pasta à mostra.
      vigiar: !(diff && dado.commit),
      pastasDe: diff ? (_d, alvo) => (alvo.on ? [] : [alvo.cwd]) : undefined,
      ler: (alvo) => (diff ? gitDoMod.lerDiff(alvo, dado.file, dado.staged, dado.commit) : gitDoMod.lerEstado(alvo)),
    });
    this.leitora.armar(cx);
  }

  close(cx) {
    this.parte?.close?.(cx);
    this.leitora?.fechar();
    this.mensagem?.release();
  }

  /** Roda uma ação do git; ao acabar, todas as cópias à mostra releem. `aoOk` roda se deu certo. */
  agir(cx, alvo, fazer, aoOk) {
    if (this.ocupadoLocal || gitDoMod.ocupado(alvo)) return;
    this.ocupadoLocal = true;
    this.erroAcao = "";
    cx.notify();
    cx.spawn(async (c) => {
      try {
        await fazer();
        this.leitora?.mutou();
        aoOk?.();
      } catch (e) {
        this.erroAcao = mensagemDaAcao(e);
      } finally {
        this.ocupadoLocal = false;
        c.notify();
      }
    });
  }

  render(cx) {
    const t = theme();
    if (this.parte) return this.parte.render(cx);
    if (this.role === "menu") return this.menu(t, cx);
    if (this.role === "diff") return this.diff(t, cx);
    return this.painel(t, cx);
  }

  // --- o painel ---

  painel(t, cx) {
    const alvo = alvoDaCena();
    const r = this.leitora.noRender(cx, alvo);
    const chave = alvo ? `${alvo.on}|${alvo.cwd}` : null;
    if (chave !== this.chaveDaVista) {
      this.chaveDaVista = chave;
      this.erroAcao = "";
      this.mensagem?.set_value("");
    }
    const s = r?.dado ?? null;
    const problema = !alvo || r?.erro || this.leitora.p.erro ? textoDoProblema(alvo, r?.erro ?? this.leitora.p.erro) : null;
    const alvoDoRepo = alvo && s ? { ...alvo, cwd: s.root } : alvo;
    const parado = this.ocupadoLocal || (alvo ? gitDoMod.ocupado(alvo) : false);
    const preparados = s?.preparados.length ?? 0;
    const podeCommit = preparados > 0 && !s?.conflitos.length && Boolean(this.mensagem?.value().trim()) && !parado;

    const grupo = (titulo, arquivos, preparado, conflito = false) => v_flex().gap(2).mb(10)
      .child(h_flex().h(28).px(7).items_center().gap(6)
        .child(div().font_weight(700).text_color(conflito ? t.blocked : t.muted).child(titulo))
        .child(div().px(6).rounded(5).bg(t.raised).text_color(t.muted).child(String(arquivos.length)))
        .child(div().flex_1())
        .when(!conflito && arquivos.length > 0 && !parado, (el) => el.child(botao(t, {
          id: preparado ? "git-unstage-all" : "git-stage-all", icone: preparado ? "close" : "plus", tamanho: 24,
          dica: preparado ? "Retirar todos dos preparados" : "Preparar todas as alterações para o commit",
          aoClicar: (_e, c) => this.agir(c, alvoDoRepo, () => gitDoMod.executar(alvoDoRepo, preparado ? "retirar" : "preparar")),
        }))))
      .children(arquivos.map((file) => {
        const id = `git-file-${conflito ? "conflict" : preparado ? "index" : "work"}-${file.path}`;
        const spec = { ...alvoDoRepo, file, staged: preparado };
        return h_flex().id(id).h(30).px(8).gap(8).items_center().rounded(6).cursor_pointer().hover((h) => h.bg(t.hover))
          .tooltip(`${file.original ? `${file.original} → ${file.path}` : file.path}: abrir a comparação (botão direito: mais ações)`)
          .on_click(() => abrirDiff(spec))
          .on_mouse_down("right", (_e, c) => { c.stop_propagation(); abrirMenu(spec, spec.on || file.status === "D" ? 190 : 250); })
          .child(div().w(15).flex_none().font_weight(700).text_color(conflito ? t.blocked : preparado ? t.working : t.accent).child(file.status))
          .child(div().flex_1().min_w(0).truncate().child(file.path))
          .when(!conflito && !parado, (el) => el.child(botao(t, {
            id: `${id}-stage`, icone: preparado ? "close" : "plus", tamanho: 22,
            dica: preparado ? "Retirar dos preparados" : "Preparar para o commit",
            aoClicar: (_e, c) => { c.stop_propagation(); this.agir(c, alvoDoRepo, () => gitDoMod.executar(alvoDoRepo, preparado ? "retirar" : "preparar", file)); },
          })));
      }))
      .when(!arquivos.length, (el) => el.child(div().px(8).py(6).text_color(t.dim).child(preparado ? "Use + para escolher o que vai no commit" : "Nenhuma alteração pendente")));

    return v_flex().id("git").size_full().min_h(0).overflow_hidden().bg(t.chrome).text_color(t.foreground).text_size(12)
      .child(h_flex().h(40).flex_none().px(10).gap(6).items_center().border_b(1).border_color(t.border)
        .child(svg(icone("branch")).size(14).flex_none().text_color(t.accent))
        .child(div().id("git-branch").flex_1().min_w(0).truncate().font_weight(700).text_color(t.accent)
          .child(s ? (s.branch === "(detached)" ? "HEAD destacado" : s.branch || "sem commits") : "Git"))
        .child(botao(t, { id: "git-refresh", icone: "refresh", dica: "Reler o estado do Git", tamanho: 24,
          aoClicar: (_e, cx) => { this.erroAcao = ""; this.leitora.invalidar(); cx.notify(); } }))
        .child(botao(t, { id: "git-menu", icone: "chevron-down", rotulo: "Ações", tamanho: 24,
          dica: "Ações do Git: buscar, receber, enviar, preparar tudo",
          aoClicar: () => s && !parado && abrirMenu({ ...alvoDoRepo, upstream: s.upstream, ahead: s.ahead, alteracoes: s.alteracoes.length, preparados }, 370) })))
      .when(Boolean(s), (el) => el.child(v_flex().px(12).py(8).gap(4).flex_none().border_b(1).border_color(t.border)
        .child(div().text_size(11).text_color(t.muted).child(s.upstream || (s.unborn ? "Primeiro commit deste repositório" : "Sem branch remota rastreada")))
        .when(Boolean(s.upstream), (e) => e.child(h_flex().gap(12)
          .child(div().text_color(s.ahead ? t.accent : t.dim).child(`↑ ${s.ahead} para enviar`))
          .child(div().text_color(s.behind ? t.blocked : t.dim).child(`↓ ${s.behind} para receber`))))
        .child(div().text_size(10).text_color(t.dim).child("Remoto conforme a última busca"))))
      .child(v_flex().id("git-scroll").flex_1().min_h(0).overflow_y_scrollbar().p(6)
        .when(Boolean(problema), (el) => el.child(textoVazio(t, "git-problema", problema)))
        .when(!problema && !s, (el) => el.child(textoVazio(t, "git-lendo", "Lendo o Git…")))
        .when(!problema && Boolean(s), (el) => el
          .when(Boolean(s.conflitos.length), (e) => e.child(grupo("Conflitos", s.conflitos, false, true)))
          .child(grupo("Preparados", s.preparados, true))
          .child(grupo("Alterações", s.alteracoes, false))
          .child(div().px(7).py(8).text_color(t.muted).font_weight(700).child("Commits recentes"))
          .children(s.historico.map((commit) => div().id(`git-log-${commit.hash}`).px(8).py(6).rounded(6)
            .cursor_pointer().hover((h) => h.bg(t.hover)).tooltip(`${commit.subject}: abrir o que este commit mudou`)
            .on_click(() => abrirDiff({ ...alvoDoRepo, commit: commit.hash }))
            .child(h_flex().gap(8).child(div().text_color(t.accent).child(commit.hash)).child(div().flex_1().min_w(0).truncate().child(commit.subject)))))))
      .when(Boolean(s), (el) => el.child(v_flex().flex_none().p(10).gap(7).border_t(1).border_color(t.border)
        .when(Boolean(this.erroAcao), (e) => e.child(div().id("git-erro").text_color(t.blocked).child(this.erroAcao)))
        .when(Boolean(this.mensagem), (e) => e.child(div().h(32).px(8).flex().items_center().rounded(6).border(1).border_color(t.border).bg(t.input)
          .child(Input.new(this.mensagem).flex_1().text_size(12))))
        .child(botaoDeTexto(t, {
          id: "git-commit", primario: true, ativo: podeCommit,
          rotulo: parado ? "Executando…" : `Criar commit · ${preparados} preparados`,
          dica: podeCommit ? "Criar o commit só com o que está preparado" : s.conflitos.length ? "Resolva os conflitos antes de criar o commit" : "Prepare arquivos e escreva a mensagem para criar o commit",
          aoClicar: (_e, c) => {
            const mensagem = this.mensagem.value();
            this.agir(c, alvoDoRepo, () => gitDoMod.executar(alvoDoRepo, "commit", null, mensagem), () => this.mensagem.set_value(""));
          },
        }))));
  }

  // --- o menu (popup) ---

  menu(t, cx) {
    const s = this.spec;
    const alvo = { cwd: s.cwd, on: s.on ?? null, space: s.space };
    const fechar = () => closeOverlay(s.overlay ?? props()?.overlay);
    const parado = this.ocupadoLocal || gitDoMod.ocupado(alvo);
    const publicarVersao = avisarMudanca;
    const padrao = nomeDoPadrao(lerEditorExterno(shared(CHAVE_EDITOR)));
    // `cx` do clique, não o do render (que morre quando ele volta).
    const agir = (cx, qual, file = null) => this.agirNoMenu(cx, alvo, () => gitDoMod.executar(alvo, qual, file), publicarVersao, fechar);
    const item = (id, rotulo, dica, aoClicar, ativo = true) => itemDeMenu(t, { id: `git-menu-${id}`, rotulo, dica, aoClicar, ativo: ativo && !parado });
    const itens = s.file
      ? [
        item("diff", "Abrir comparação", "Abre a comparação deste arquivo numa aba", () => { abrirDiff(s); fechar(); }),
        ...(editorInstalado() ? [item("editor", "Abrir no editor", "Abrir na aba do editor", () => { abrirNoEditor({ caminho: caminhoAbsoluto(s.cwd, s.file.path), maquina: s.on ?? null }); fechar(); })] : []),
        ...(s.on || s.file.status === "D" ? [] : [
          item("externo", padrao ? `Abrir com ${padrao}` : "Abrir com o editor externo", "Abrir o arquivo no editor externo padrão (configurações, Editor externo)", () => {
            fechar();
            abrirExterno({ caminho: caminhoAbsoluto(s.cwd, s.file.path) }, "padrao").then((r) => r.erro && notify({ title: "Abrir no editor externo", body: r.erro, level: "error" }));
          }),
          item("abrir-com", "Abrir com…", "Escolher entre os editores externos instalados", () => {
            fechar();
            openOverlay({ mod: "jsmd-herdr", kind: "popup", width: 260, height: 320, props: { view: "git", role: "abrir-com", caminho: caminhoAbsoluto(s.cwd, s.file.path) } });
          }),
        ]),
        item("preparar", s.staged ? "Retirar dos preparados" : "Preparar para commit",
          s.staged ? "Tira este arquivo do que vai no commit" : "Põe este arquivo no que vai no commit", (_e, cx) => agir(cx, s.staged ? "retirar" : "preparar", s.file)),
        item("copiar", "Copiar caminho relativo", "Copia o caminho deste arquivo para a área de transferência", (_e, c) => { c.write_to_clipboard(s.file.path); fechar(); }),
      ]
      : [
        item("atualizar", "Atualizar painel", "Relê o estado do Git agora", () => { publicarVersao(); fechar(); }),
        item("preparar", "Preparar todas as alterações", "Põe todas as alterações no que vai no commit", (_e, cx) => agir(cx, "preparar"), s.alteracoes > 0),
        item("retirar", "Retirar todos dos preparados", "Tira tudo do que vai no commit", (_e, cx) => agir(cx, "retirar"), s.preparados > 0),
        separador(t),
        item("buscar", "Buscar atualizações remotas", "Roda git fetch --prune", (_e, cx) => agir(cx, "buscar")),
        item("receber", "Receber commits (sem merge)", "Roda git pull --ff-only: só avança, nunca faz merge", (_e, cx) => agir(cx, "receber"), Boolean(s.upstream)),
        item("enviar", `Enviar ${s.ahead || 0} commits`, "Roda git push da branch atual", (_e, cx) => agir(cx, "enviar"), Boolean(s.upstream) && s.ahead > 0),
      ];
    return menuDe(t, { titulo: s.file?.path || "Ações do Git", itens, erro: this.erroAcao || null, ocupado: this.ocupadoLocal });
  }

  // O menu não lê nada: só age e avisa as outras cópias pela versão compartilhada.
  agirNoMenu(cx, alvo, fazer, publicarVersao, fechar) {
    if (this.ocupadoLocal || gitDoMod.ocupado(alvo)) return;
    this.ocupadoLocal = true;
    this.erroAcao = "";
    cx.notify();
    cx.spawn(async (c) => {
      try {
        await fazer();
        publicarVersao();
        fechar();
      } catch (e) {
        this.erroAcao = mensagemDaAcao(e);
      } finally {
        this.ocupadoLocal = false;
        c.notify();
      }
    });
  }

  // --- a comparação numa aba ---

  diff(t, cx) {
    const s = this.spec;
    const alvo = { cwd: s.cwd, on: s.on ?? null, space: s.space };
    const r = this.leitora.noRender(cx, alvo);
    if (r?.dado !== undefined && r.dado !== this.diffTexto) {
      this.diffTexto = r.dado;
      this.diffLinhas = linhasDoDiff(r.dado);
    }
    const problema = r?.erro ? textoDoProblema(alvo, r.erro, "a comparação") : null;
    const d = this.diffLinhas;
    const cor = (linha) => {
      const mais = linha.startsWith("+") && !linha.startsWith("+++");
      const menos = linha.startsWith("-") && !linha.startsWith("---");
      return { mais, menos, texto: mais ? t.ansi2 : menos ? t.ansi1 : linha.startsWith("@@") ? t.accent : t.foreground };
    };
    return v_flex().id("git-diff").size_full().min_h(0).overflow_hidden().bg(t.background).text_color(t.foreground).text_size(12)
      .child(h_flex().h(42).px(14).gap(8).flex_none().items_center().border_b(1).border_color(t.border)
        .child(div().flex_1().min_w(0).truncate().child(s.commit ? `Commit ${s.commit}` : s.file.path))
        .child(div().text_color(t.muted).child(s.commit ? "Histórico" : s.staged ? "Índice · preparado para commit" : "Disco · alteração não preparada"))
        .when(!s.commit && s.file?.status !== "D", (el) => el.child(botaoDeTexto(t, {
          id: "git-editor", rotulo: editorInstalado() ? "Abrir no editor" : "Abrir no editor externo",
          // sem o editor, o externo é desta máquina: arquivo de outra fica parado, com o motivo na dica
          ativo: editorInstalado() || !s.on,
          dica: editorInstalado() ? "Abrir na aba do editor" : s.on ? SEM_EDITOR_REMOTO : "Abrir no editor externo padrão (configurações, Editor externo)",
          aoClicar: () => abrirNoEditor({ caminho: caminhoAbsoluto(s.cwd, s.file.path), linha: primeiraLinhaMudada(d?.linhas), maquina: s.on ?? null }),
        }))))
      .when(Boolean(problema), (el) => el.child(textoVazio(t, "git-diff-problema", problema)))
      .child(d
        ? div().relative().flex_1().min_h(0)
          .child(div().id("git-diff-x").size_full().overflow_x_scrollbar()
            .child(div().min_w(d.largura).h_full().child(v_virtual_list("git-diff-lines", d.linhas.length, 22,
              (i) => String(i), (faixa) => d.linhas.slice(faixa.start, faixa.end).map((linha) => {
                const c = cor(linha);
                return div().h(22).px(14).font_family("monospace").text_size(13).w_full()
                  .when(c.mais || c.menos, (e) => e.bg(`${c.texto}1a`))
                  .text_color(c.texto).child(linha.replace(/\t/g, "    "));
              })).size_full())))
          .child(Scrollbar.vertical("git-diff-lines").viewport_from_layout().absolute().inset_0())
        : problema ? div() : textoVazio(t, "git-diff-lendo", "Carregando a comparação…"));
  }
}
