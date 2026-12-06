// Vista `pasta` da M1: o diálogo de criar/editar uma pasta e o menu de um espaço (nova aba, renomear, mover, regra por
// repositório, fechar).
// Abre como overlay (props().overlay é o id). Só lê `cena()` e chama as ações do estado.js; o git roda uma vez pelo
// `pedirRepoDoEspaco`, nunca daqui. Nenhum timer: o `shared` mudando re-renderiza a vista.
import { div } from "gpui-kit";
import { Input, InputState, h_flex, v_flex } from "gpui-base";
import { agents, appHome, checking, closeOverlay, exec, home, machines, openOverlay, pickFolder, props, run, spaces, terminals, theme } from "herdr";
import { esquecer as esquecerArquivada } from "../lib/arquivadas.js";
import { candidatas, idDoArgv, precisaEscolher, programaArquivavel } from "../lib/arquivar.js";
import { marcarArquivarPendente } from "../lib/arquivar-pendente.js";
import { CORES, adicionarRegra, apagarPasta, atribuir, chaveDoEspaco, criarPasta, dobrarEspaco, mudarCor, removerRegra, renomearPasta, soltarAtribuicao } from "../lib/pastas.js";
import { caminhoDoNode } from "../lib/node-do-mod.js";
import { agenteDaAba, estadoDaAba } from "../lib/arvore.js";
import { textoArquivar, textoDaConfirmacao } from "../lib/fechar.js";
import { lerSessoes, MAX_POR_PROGRAMA } from "../lib/sessoes.js";
import { chaveDaPasta, repoDaPasta } from "../lib/repos.js";
import { alternarDobrarFilhos } from "../lib/filhos.js";
import {
  abrirDialogoDaPasta, cena, fecharComPergunta, novoEspaco, focarFilho, gravarSessaoArquivada, marcarFechamentoEspaco, mudarArquivadas, mudarFilhos, mudarPastas,
  pedirRepoDoEspaco, promoverChatFilho, relerRepoDoEspaco, retomarArquivada, voltarChatFilho,
} from "./estado.js";
import { abrirMenuNovo } from "./novo.js";
import { coluna, erroTexto, titulo } from "./pecas-pasta.js";
import { amostraDeCor, botaoDeTexto, itemDeMenu } from "./ui.js";

const nomeDaMaquina = (m) => (m ? m : "esta");
const SCRIPT = "mods/agentshift/scripts/sessoes.mjs";

export class Pasta {
  init(_dado, cx) {
    const p = props() ?? {};
    this.modo = ["espaco", "filho", "filhos-pai", "agente", "aba", "arquivada", "escolher-sessao", "criar"].includes(p.modo) ? p.modo : "pasta";
    this.espaco = this.modo === "espaco" ? p.espaco : null;
    this.espacoDobrado = Boolean(p.dobrado);
    this.arquivando = false; // "Arquivar sessão" procurando o id da sessão
    this.erroArquivar = null; // o que o último "Arquivar sessão" não conseguiu, escrito no menu
    this.podeDobrarEspaco = Boolean(p.podeDobrar);
    this.pastaId = this.modo === "pasta" && typeof p.pasta === "string" ? p.pasta : null;
    this.overlay = p.overlay;
    this.cor = "ansi4";
    this.erro = null;
    this.confirmar = false;
    this.escolhendoMaquina = false;
    this.repoAberto = false;
    this.nome = null;
    if (this.modo === "pasta" && !checking()) {
      const existente = this.pastaId ? cena().estado.pastas.find((x) => x.id === this.pastaId) : null;
      this.nome = InputState.new({ placeholder: "Nome da pasta", value: existente?.nome ?? "" });
      this.nome.on("submit", (_e, cx) => this.salvar(cx));
      this.nome.focus();
    }
  }

  close() {
    this.nome?.release();
  }

  fechar() {
    const id = this.overlay ?? props()?.overlay;
    if (id) closeOverlay(id);
  }

  // Aplica a edição; erro volta para o diálogo, sucesso devolve true.
  aplicar(f, cx) {
    this.erro = mudarPastas(f);
    cx?.notify();
    return this.erro === null;
  }

  salvar(cx) {
    const nome = this.nome?.value() ?? "";
    const ok = this.pastaId
      ? this.aplicar((e) => renomearPasta(e, this.pastaId, nome), cx)
      : this.aplicar((e) => criarPasta(e, { nome, cor: this.cor }), cx);
    if (ok) this.fechar();
  }

  // O `cx` do clique morre no primeiro `await`: a escolha da pasta espera numa tarefa, que tem o seu.
  caminho(cx) {
    cx.spawn(async (cx) => {
      const caminho = await pickFolder({ prompt: "Pasta da regra" });
      if (!caminho) return;
      this.aplicar((e) => adicionarRegra(e, this.pastaId, { tipo: "caminho", caminho, maquina: null }), cx);
    });
  }

  descricao(t, regra, repos) {
    if (regra.tipo === "caminho") {
      const casa = home();
      const c = !regra.maquina && casa && (regra.caminho === casa || regra.caminho.startsWith(`${casa}/`)) ? `~${regra.caminho.slice(casa.length)}` : regra.caminho;
      return `Caminho ${c}${regra.maquina ? ` (${regra.maquina})` : ""}`;
    }
    if (regra.tipo === "repo") return `Repositório ${repos.repos[regra.repo]?.nome || regra.repo}`;
    return `Máquina: ${nomeDaMaquina(regra.maquina)}`;
  }

  render(cx) {
    const t = theme();
    const corpo = this.modo === "espaco" ? this.menuDoEspaco(t, cx)
      : this.modo === "filho" ? this.menuDoFilho(t)
        : this.modo === "filhos-pai" ? this.menuFilhosDoPai(t)
          : this.modo === "agente" ? this.menuDoAgente(t, cx)
            : this.modo === "aba" ? this.menuDaAba(t, cx)
              : this.modo === "arquivada" ? this.menuArquivada(t)
                : this.modo === "escolher-sessao" ? this.menuEscolherSessao(t)
                  : this.modo === "criar" ? this.menuCriar(t)
                  : this.dialogo(t, cx);
    return v_flex().size_full().min_h(0).bg(t.popover).text_color(t.foreground).p(12).gap(8).child(corpo);
  }

  // --- diálogo ---

  dialogo(t, cx) {
    const c = cena();
    const pasta = this.pastaId ? c.estado.pastas.find((x) => x.id === this.pastaId) : null;
    if (this.pastaId && !pasta) {
      return coluna(
        div().text_size(13).child("Esta pasta não existe mais."),
        botaoDeTexto(t, { id: "fechar", rotulo: "Fechar", dica: "Fechar este diálogo", aoClicar: (_e, cx) => this.fechar() }),
      );
    }
    const cor = pasta ? pasta.cor : this.cor;
    const cores = h_flex().id("cores").flex_wrap().gap(4).children(CORES.map((k) => amostraDeCor(t, {
      id: `cor-${k}`, cor: k, marcada: k === cor,
      aoClicar: (_e, cx) => {
        if (pasta) this.aplicar((e) => mudarCor(e, pasta.id, k), cx);
        else {
          this.cor = k;
          cx.notify();
        }
      },
    })));
    const el = v_flex().id("dialogo").size_full().min_h(0).gap(10)
      .child(div().text_size(14).child(pasta ? "Editar pasta" : "Nova pasta"))
      .child(coluna(titulo(t, "Nome"), this.nome ? div().w_full().child(Input.new(this.nome)) : div()))
      .child(coluna(titulo(t, "Cor"), cores));
    if (pasta) el.child(this.regras(t, c, pasta, cx));
    if (this.erro) el.child(erroTexto(t, this.erro));
    const rodape = h_flex().gap(6).flex_none().items_center();
    if (pasta) {
      rodape.child(this.confirmar
        ? botaoDeTexto(t, {
          id: "apagar", rotulo: "Confirmar: apagar", dica: `Apagar a pasta ${pasta.nome} de vez`, primario: true, perigo: true,
          aoClicar: (_e, cx) => {
            if (this.aplicar((e) => apagarPasta(e, pasta.id), cx)) this.fechar();
          },
        })
        : botaoDeTexto(t, {
          id: "apagar", rotulo: "Apagar pasta", dica: `Apagar a pasta ${pasta.nome} (pede confirmação; os espaços não fecham)`, perigo: true,
          aoClicar: (_e, cx) => ((this.confirmar = true), cx.notify()),
        }));
      if (this.confirmar) {
        rodape.child(botaoDeTexto(t, { id: "cancelar-apagar", rotulo: "Cancelar", dica: "Não apagar a pasta",
          aoClicar: (_e, cx) => ((this.confirmar = false), cx.notify()) }));
      }
    }
    rodape.child(div().flex_1())
      .child(botaoDeTexto(t, { id: "fechar", rotulo: "Fechar", dica: pasta ? "Fechar (o que já mudou fica)" : "Fechar sem criar", aoClicar: (_e, cx) => this.fechar() }))
      .child(botaoDeTexto(t, {
        id: pasta ? "salvar" : "criar", rotulo: pasta ? "Salvar" : "Criar", primario: true,
        dica: pasta ? "Salvar o nome e fechar (Enter)" : "Criar a pasta (Enter)", aoClicar: (_e, cx) => this.salvar(cx),
      }));
    if (this.confirmar) el.child(div().id("aviso-apagar").text_size(12).text_color(t.muted).child("Os espaços desta pasta voltam às regras das outras pastas ou ficam fora de pasta."));
    return el.child(rodape);
  }

  regras(t, c, pasta, cx) {
    const lista = pasta.regras.length
      ? pasta.regras.map((r, i) => {
        const texto = this.descricao(t, r, c.repos);
        return h_flex().id(`regra-${i}`).h(26).gap(6).items_center().flex_none()
          .child(div().flex_1().min_w(0).truncate().text_size(12.5).child(texto))
          .child(botaoDeTexto(t, { id: `remover-regra-${i}`, rotulo: "×", dica: `Tirar a regra: ${texto}`,
            aoClicar: (_e, cx) => this.aplicar((e) => removerRegra(e, pasta.id, i), cx) }));
      })
      : [div().text_size(12).text_color(t.dim).child("Sem regras: só os espaços que você puser aqui.")];
    const el = coluna(titulo(t, "Regras"), v_flex().id("regras").gap(2).children(lista))
      .child(h_flex().gap(6).flex_none()
        .child(botaoDeTexto(t, { id: "regra-caminho", rotulo: "Caminho…", dica: "Escolher uma pasta do disco: os espaços abertos nela entram aqui",
          aoClicar: (_e, cx) => this.caminho(cx) }))
        .child(botaoDeTexto(t, { id: "regra-maquina", rotulo: "Máquina…", dica: "Escolher uma máquina: os espaços dela entram aqui", marcado: this.escolhendoMaquina,
          aoClicar: (_e, cx) => ((this.escolhendoMaquina = !this.escolhendoMaquina), cx.notify()) })));
    if (this.escolhendoMaquina) {
      el.child(v_flex().id("maquinas").gap(2).children((machines() ?? []).map((m, i) => {
        const nome = m.name ? m.name : "Esta máquina";
        return botaoDeTexto(t, {
          id: `maquina-${i}`, rotulo: nome, dica: `Os espaços de ${m.name ? m.name : "esta máquina"} entram nesta pasta`,
          aoClicar: (_e, cx) => {
            if (this.aplicar((e) => adicionarRegra(e, pasta.id, { tipo: "maquina", maquina: m.name ?? null }), cx)) this.escolhendoMaquina = false;
          },
        });
      })));
    }
    return el;
  }

  // --- menu do espaço ---

  /** Fecha o popup e faz `f` (abrir outro popup, pedir ao herdr). */
  eDepois(f) {
    return () => {
      this.fechar();
      f();
    };
  }

  /** O menu do `+` ao lado do escopo: o que criar (os dois botões que ficavam no cabeçalho e no escopo). */
  menuCriar(t) {
    return v_flex().id("menu-criar").gap(2)
      .child(itemDeMenu(t, { id: "criar-pasta", rotulo: "Nova pasta", icone: "folder", dica: "Nova pasta: nome, cor e regras", aoClicar: this.eDepois(() => abrirDialogoDaPasta(null)) }))
      .child(itemDeMenu(t, { id: "criar-espaco", rotulo: "Novo espaço", icone: "plus", dica: "Novo espaço aqui (ctrl-shift-n)", aoClicar: this.eDepois(() => novoEspaco()) }));
  }

  /** O menu de um chat filho: ir a ele, promover (ou voltar para baixo do pai) e fechar. */
  menuDoFilho(t) {
    const p = props() ?? {};
    const filho = p.filho ?? {};
    const promovido = Boolean(p.promovido);
    const fechar = () => openOverlay({
      mod: "agentshift", kind: "dialog", width: 380, height: 160,
      props: { view: "confirmar", acao: "terminal.kill", args: { terminal: filho.address }, texto: `Fechar o chat filho "${filho.nome ?? filho.address}"?` },
    });
    return v_flex().id("menu-filho").gap(2)
      .child(itemDeMenu(t, { id: "focar-filho", rotulo: "Focar", dica: "Ir para este chat (o que roda em segundo plano é espiado)",
        aoClicar: this.eDepois(() => focarFilho(filho.address)) }))
      .when(promovido, (el) => el.child(itemDeMenu(t, { id: "voltar-filho", rotulo: "Voltar a chat filho",
        dica: `Agrupar novamente sob ${p.nomePai ?? "o pai"}`, aoClicar: this.eDepois(() => voltarChatFilho(filho.address)) })))
      .when(!promovido, (el) => el.child(itemDeMenu(t, { id: "promover-filho", rotulo: "Promover a chat principal",
        dica: "Promover a chat principal (sobe para o nível do espaço)", aoClicar: this.eDepois(() => promoverChatFilho(filho.address)) })))
      .child(itemDeMenu(t, { id: "fechar-filho-menu", rotulo: "Fechar terminal", icone: "close", perigo: true,
        dica: "Fechar este chat filho", aoClicar: this.eDepois(fechar) }));
  }

  /** O menu do chat que tem filhos: recolher ou expandir os filhos. */
  menuFilhosDoPai(t) {
    const p = props() ?? {};
    const pai = p.pai ?? {};
    const dobrado = Boolean(p.dobrado);
    return v_flex().id("menu-filhos-pai").gap(2).child(itemDeMenu(t, {
      id: "toggle-filhos",
      rotulo: dobrado ? "Expandir chats filhos" : "Recolher chats filhos",
      dica: dobrado ? `Expandir chats filhos (${pai.n ?? 0})` : `Recolher chats filhos (${pai.n ?? 0})`,
      aoClicar: this.eDepois(() => mudarFilhos((e) => alternarDobrarFilhos(e, pai.address))),
    }));
  }

  menuDoEspaco(t, cx) {
    const c = cena();
    const esp = this.espaco;
    const nome = esp.name ?? "";
    const chave = chaveDoEspaco(esp);
    const info = c.info.get(esp.id);
    const atual = info?.pasta ?? null;
    const arrastado = info?.por === "arrasto";
    const age = (f) => (_e, cx) => {
      if (this.aplicar(f, cx)) this.fechar();
    };
    const fecharEspaco = () => {
      marcarFechamentoEspaco(chave);
      const ags = agents() ?? [];
      openOverlay({
        mod: "agentshift", kind: "dialog", width: 380, height: 160,
        props: { view: "confirmar", acao: "space.close", args: { id: esp.id, confirmed: true }, texto: textoDaConfirmacao(ags, { space: esp.id }, nome) },
      });
    };
    const el = v_flex().id("menu").gap(2) // sem rolagem: num popup, o contêiner rolável mede zero e o popup encolhe
      .child(div().px(10).h(24).flex_none().truncate().text_size(11.5).text_color(t.dim).child(nome))
      .child(itemDeMenu(t, { id: "nova-aba", rotulo: "Nova aba…", icone: "plus", dica: "Nova aba neste espaço: terminal, agente, retomar sessão ou worktree",
        aoClicar: this.eDepois(() => abrirMenuNovo({ id: esp.id, folder: esp.folder, machine: esp.machine ?? null })) }))
      .when(this.podeDobrarEspaco, (el) => el.child(itemDeMenu(t, {
        id: "dobrar-espaco-menu",
        rotulo: this.espacoDobrado ? "Expandir espaço" : "Recolher espaço",
        dica: this.espacoDobrado ? "Mostrar agentes e worktrees deste espaço na barra" : "Esconder agentes e worktrees deste espaço na barra",
        aoClicar: age((e) => dobrarEspaco(e, chave, !this.espacoDobrado)),
      })))
      .child(itemDeMenu(t, { id: "renomear", rotulo: "Renomear…", dica: `Dar outro nome ao espaço ${nome} (o herdr pergunta o nome)`,
        aoClicar: this.eDepois(() => run("space.rename", { id: esp.id })) }))
      .child(titulo(t, "Mover para"));
    for (const p of c.estado.pastas) {
      el.child(itemDeMenu(t, { id: `mover-${p.id}`, rotulo: p.nome, ponto: p.cor, marcado: atual === p.id,
        dica: atual === p.id ? `O espaço está na pasta ${p.nome}` : `Pôr o espaço na pasta ${p.nome}`, aoClicar: age((e) => atribuir(e, chave, p.id)) }));
    }
    el.child(itemDeMenu(t, { id: "fora", rotulo: "Fora de pasta", marcado: atual === null && arrastado,
      dica: "Tirar o espaço das pastas, mesmo que uma regra o pegue", aoClicar: age((e) => atribuir(e, chave, null)) }));
    el.child(itemDeMenu(t, { id: "seguir", rotulo: "Seguir as regras", marcado: info ? !arrastado : false,
      dica: "Esquecer onde você o pôs: a pasta passa a ser a das regras (caminho, repositório, máquina)", aoClicar: age((e) => soltarAtribuicao(e, chave)) }));
    el.child(this.repoDoEspaco(t, c, esp, info, cx, age));
    if (info?.caminho) {
      el.child(itemDeMenu(t, { id: "reler-repo", rotulo: "Reler repositório", icone: "refresh",
        dica: "Esquecer o que o mod guardou do repositório desta pasta e ler de novo (virou repositório depois, ou a máquina estava fora do ar)",
        aoClicar: this.eDepois(() => relerRepoDoEspaco(esp.id)) }));
    }
    el.child(itemDeMenu(t, { id: "fechar-espaco", rotulo: "Fechar o espaço", icone: "close", perigo: true,
      dica: `Fechar o espaço ${nome} e tudo o que roda nele (pede confirmação)`, aoClicar: this.eDepois(fecharEspaco) }));
    if (this.erro) el.child(erroTexto(t, this.erro));
    return el;
  }

  /** Grava em Arquivadas e encerra o terminal; com o agente ocupado, pergunta antes (o `confirmar` grava ao confirmar). */
  encerrarEArquivar(dados, estadoAgente) {
    const { terminal, chaveEspaco, programa, id, titulo, pasta, nome } = dados;
    const entrada = { programa, id, titulo, pasta };
    const aviso = textoArquivar(nome, estadoAgente);
    if (aviso) {
      marcarArquivarPendente({ terminal, chaveEspaco, entrada });
      openOverlay({
        mod: "agentshift", kind: "dialog", width: 380, height: 160,
        props: { view: "confirmar", acao: "terminal.kill", args: { terminal }, texto: aviso, rotulo: "Arquivar", dica: "Encerrar e guardar em Arquivadas (Enter)" },
      });
    } else {
      gravarSessaoArquivada(chaveEspaco, entrada);
      run("terminal.kill", { terminal });
    }
    this.fechar();
  }

  /**
   * Arquiva a sessão do agente `ag` (`{ address, nome, espaco, folder, machine, programa, estado }`). O id vem do argv do
   * terminal, se já traz o de retomada; senão da lista de sessões do programa na pasta, casada pelo título (com mais de
   * uma candidata, a pessoa escolhe). Enquanto procura, o menu fica aberto dizendo "Arquivando…"; o que não deu fica
   * escrito nele (sem toast), e o terminal não fecha.
   */
  iniciarArquivar(cx, ag) {
    const term = (terminals() ?? []).find((x) => x?.address === ag.address);
    const chaveEspaco = cena().info.get(ag.espaco)?.chave;
    const programa = term ? programaArquivavel(term.program ?? ag.programa, Boolean(ag.machine)) : null;
    if (!term || !chaveEspaco || !programa) {
      this.erroArquivar = "Não deu para arquivar: o terminal ou o espaço já não existem.";
      return cx.notify();
    }
    const titulo = ag.nome ?? term.name ?? "";
    const pasta = term.cwd ?? ag.folder ?? null;
    const base = { terminal: ag.address, chaveEspaco, programa, titulo, pasta, nome: titulo };
    const idArgv = idDoArgv(term.argv);
    if (idArgv) return this.encerrarEArquivar({ ...base, id: idArgv }, ag.estado);
    if (!pasta) {
      this.erroArquivar = "Sem a pasta do terminal, não dá para achar a sessão gravada.";
      return cx.notify();
    }
    this.arquivando = true;
    this.erroArquivar = null;
    cx.notify();
    cx.spawn(async (cx) => {
      let erro = null;
      try {
        const r = await exec(await caminhoDoNode(), [`${appHome()}/${SCRIPT}`, pasta, "--max", String(MAX_POR_PROGRAMA)], { timeout: 15_000 });
        if (r?.code === 127) erro = "Arquivar sessão precisa do Node.js 18+.";
        else {
          const cands = candidatas(r?.code === 0 ? lerSessoes(r.stdout)?.[programa] ?? [] : [], titulo);
          if (!cands.length) erro = "Sem histórico salvo desta sessão para arquivar.";
          else if (precisaEscolher(cands)) {
            this.fechar();
            openOverlay({
              mod: "agentshift", kind: "popup", width: 280, height: 56 + cands.length * 30,
              props: { view: "pasta", modo: "escolher-sessao", escolha: { ...base, estado: ag.estado, cands } },
            });
            return;
          } else return this.encerrarEArquivar({ ...base, id: cands[0].id }, ag.estado);
        }
      } catch (e) {
        erro = `Não deu para ler as sessões: ${e instanceof Error ? e.message : String(e)}`;
      }
      this.arquivando = false;
      this.erroArquivar = erro;
      cx.notify();
    });
  }

  /** "Arquivar sessão" e o que não deu, nos dois menus (agente e aba). */
  itemArquivar(t, cx, ag) {
    const prog = programaArquivavel(ag.programa, Boolean(ag.machine));
    const dica = prog ? "Encerra o programa e guarda a sessão em Arquivadas para retomar depois"
      : ag.machine ? "Só funciona em espaços desta máquina" : "Disponível só para sessões locais de Claude Code ou Codex";
    return v_flex().gap(2)
      .child(itemDeMenu(t, { id: "arquivar", rotulo: this.arquivando ? "Arquivando…" : "Arquivar sessão", ativo: Boolean(prog) && !this.arquivando,
        dica, aoClicar: (_e, k) => this.iniciarArquivar(k ?? cx, ag) }))
      .when(Boolean(this.erroArquivar), (el) => el.child(div().id("erro-arquivar").px(10).text_size(11.5).text_color(t.ansi1).child(String(this.erroArquivar))));
  }

  /** O menu do botão direito de uma linha de agente na barra. */
  menuDoAgente(t, cx) {
    const ag = props()?.agente ?? {};
    return v_flex().id("menu-agente").gap(2)
      .child(div().px(10).h(24).flex_none().truncate().text_size(11.5).text_color(t.dim).child(ag.nome ?? ""))
      .child(itemDeMenu(t, { id: "focar-agente", rotulo: "Ir para o agente", dica: "Focar este terminal",
        aoClicar: this.eDepois(() => run("agent.focus", { terminal: ag.address })) }))
      .child(div().h(1).flex_none().bg(t.border))
      .child(this.itemArquivar(t, cx, ag))
      .child(itemDeMenu(t, { id: "guardar-aba", rotulo: "Guardar aba",
        dica: "Esconde a aba com o programa rodando (aparece em Guardadas; volta sozinha se precisar de você)",
        aoClicar: this.eDepois(() => run("tab.settle", { id: ag.tab })) }))
      .child(div().h(1).flex_none().bg(t.border))
      .child(itemDeMenu(t, { id: "fechar-terminal", rotulo: "Fechar terminal", icone: "close", perigo: true, dica: "Encerrar este terminal",
        aoClicar: this.eDepois(() => fecharComPergunta({ terminal: ag.address }, "terminal.kill", { terminal: ag.address }, ag.nome)) }));
  }

  /** O menu do botão direito de uma aba do topo. */
  menuDaAba(t, cx) {
    const aba = props()?.aba ?? {};
    const tab = (spaces() ?? []).flatMap((s) => s.tabs ?? []).find((x) => x.id === aba.id);
    const ags = agents() ?? [];
    const agente = tab ? agenteDaAba(tab, ags) : null;
    const itemDe = new Map(cena().fila.itens.map((i) => [i.terminal, i]));
    const ag = agente ? {
      address: agente.address, nome: aba.nome, tab: aba.id, espaco: aba.espaco, folder: aba.folder, machine: aba.machine,
      programa: agente.program, estado: estadoDaAba(tab, ags, itemDe),
    } : null;
    return v_flex().id("menu-aba").gap(2)
      .child(div().px(10).h(24).flex_none().truncate().text_size(11.5).text_color(t.dim).child(aba.nome ?? ""))
      .when(Boolean(ag), (el) => el
        .child(this.itemArquivar(t, cx, ag))
        .child(itemDeMenu(t, { id: "guardar", rotulo: "Guardar aba",
          dica: "Esconde a aba com o programa rodando (aparece em Guardadas; volta sozinha se precisar de você)",
          aoClicar: this.eDepois(() => run("tab.settle", { id: aba.id })) }))
        .child(div().h(1).flex_none().bg(t.border)))
      .child(itemDeMenu(t, { id: "fechar-aba", rotulo: "Fechar aba", icone: "close", perigo: true, dica: "Fechar esta aba",
        aoClicar: this.eDepois(() => fecharComPergunta({ tab: aba.id }, "tab.close", { id: aba.id }, aba.nome)) }));
  }

  /** O menu do botão direito de uma sessão arquivada. */
  menuArquivada(t) {
    const p = props()?.arquivada ?? {};
    const e = p.entrada ?? {};
    return v_flex().id("menu-arquivada").gap(2)
      .child(itemDeMenu(t, { id: "retomar-arq", rotulo: "Retomar sessão",
        dica: `Reabrir esta sessão (${e.programa === "claude" ? "claude --resume" : "codex resume"}) numa aba nova`,
        aoClicar: this.eDepois(() => retomarArquivada(e, { espacoId: p.espacoId, chaveEspaco: p.chaveEspaco })) }))
      .child(itemDeMenu(t, { id: "esquecer-arq", rotulo: "Esquecer",
        dica: "Tirar das arquivadas (o histórico continua disponível em + › Retomar sessão)",
        aoClicar: this.eDepois(() => mudarArquivadas((st) => esquecerArquivada(st, p.chaveEspaco, e.id))) }));
  }

  /** Mais de uma sessão gravada casa com o título: a pessoa escolhe qual arquivar. */
  menuEscolherSessao(t) {
    const e = props()?.escolha ?? {};
    return v_flex().id("escolher-sessao").gap(2)
      .child(div().px(10).py(4).text_size(11.5).text_color(t.dim).child("Qual sessão arquivar?"))
      .children((e.cands ?? []).map((s, i) => itemDeMenu(t, {
        id: `cand-${i}`, rotulo: s.titulo || s.id, dica: `Arquivar a sessão ${s.id}`,
        aoClicar: () => this.encerrarEArquivar({ ...e, id: s.id, titulo: s.titulo || e.titulo }, e.estado),
      })));
  }

  repoDoEspaco(t, c, esp, info, cx, age) {
    const maquina = esp.machine ?? null;
    const caminho = info?.caminho ?? null;
    const achado = () => (caminho ? repoDaPasta(c.repos, maquina, caminho) : null) ?? info?.repo ?? null;
    const entrada = caminho ? c.repos.pastas[chaveDaPasta(maquina, caminho)] : null;
    const el = v_flex().id("repo").gap(2).child(itemDeMenu(t, {
      id: "repo-abrir", rotulo: "Todo este repositório vai para…", realce: this.repoAberto,
      dica: "Criar numa pasta a regra do repositório deste espaço: todos os espaços dele (e as worktrees) vão para ela",
      aoClicar: (_e, cx) => {
        this.repoAberto = true;
        if (!achado() && !entrada) pedirRepoDoEspaco(cena(), esp.id);
        cx.notify();
      },
    }));
    if (!this.repoAberto) return el;
    const repo = achado();
    if (repo) {
      for (const p of c.estado.pastas) {
        el.child(itemDeMenu(t, { id: `repo-pasta-${p.id}`, rotulo: p.nome, ponto: p.cor,
          dica: `Todo espaço deste repositório vai para a pasta ${p.nome}`, aoClicar: age((e) => adicionarRegra(e, p.id, { tipo: "repo", repo: repo.id })) }));
      }
    } else if (entrada?.nao) el.child(div().id("repo-nao").px(10).text_size(12).text_color(t.muted).child("Esta pasta não é um repositório git."));
    else if (entrada) el.child(div().id("repo-sem-id").px(10).text_size(12).text_color(t.muted).child("Repositório sem identificação (mudou de lugar?)."));
    else el.child(div().id("repo-lendo").px(10).text_size(12).text_color(t.muted).child("lendo o repositório…"));
    return el;
  }
}
