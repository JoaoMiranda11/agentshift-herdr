// O git das vistas `git` e `branches` (o painel de alterações e a lista de branches). Porte de `as-git/git.js` e
// `as-branches/git.js` da `main`. Módulo puro: quem roda o processo (`exec`) e lê arquivo (`readTextFile`) é passado
// por parâmetro (a ponte é `git-do-mod.js`). Todo `git` roda com `--no-optional-locks` (leitura nunca grava no
// repositório e não briga com o git do usuário), com pathspec literal e sem fsmonitor.
// Uma operação por vez por repositório, em fila: leitura igual à que já espera na fila é a mesma promessa (sem
// repetição), e uma mutação (preparar, commit, trocar de branch...) nunca roda junto de outra coisa no mesmo repositório.

const SEP = "\x1f";
const PRAZO_LEITURA_MS = 20_000;
const PRAZO_ACAO_MS = 60_000;

/** Erro com `tipo`: "sem-git" (não consegui rodar o git), "sem-repo" (a pasta não é repositório) ou "git" (o resto). */
export class ErroGit extends Error {
  constructor(tipo, mensagem) {
    super(mensagem);
    this.tipo = tipo;
  }
}

const SEM_REPO = /not a git repository|não é um repositório git|este diretório não é/i;

// --- parsers (puros) ---

export function parseStatus(raw) {
  const s = { branch: "", upstream: null, ahead: 0, behind: 0, unborn: false, preparados: [], alteracoes: [], conflitos: [] };
  const records = String(raw ?? "").split("\0");
  for (let i = 0; i < records.length; i++) {
    const line = records[i];
    if (line.startsWith("# branch.head ")) s.branch = line.slice(14);
    else if (line.startsWith("# branch.oid ")) s.unborn = line.slice(13) === "(initial)";
    else if (line.startsWith("# branch.upstream ")) s.upstream = line.slice(18);
    else if (line.startsWith("# branch.ab ")) {
      const m = line.match(/\+(\d+) -(\d+)/);
      if (m) { s.ahead = Number(m[1]); s.behind = Number(m[2]); }
    } else if (line.startsWith("? ")) s.alteracoes.push({ path: line.slice(2), status: "?", untracked: true });
    else if (/^[12u] /.test(line)) {
      const count = line[0] === "1" ? 8 : line[0] === "2" ? 9 : 10;
      let pos = 0;
      for (let n = 0; n < count; n++) pos = line.indexOf(" ", pos) + 1;
      const xy = line.split(" ")[1];
      const file = { path: line.slice(pos), original: line[0] === "2" ? records[++i] : undefined };
      if (line[0] === "u") s.conflitos.push({ ...file, status: "U" });
      else {
        if (xy[0] !== ".") s.preparados.push({ ...file, status: xy[0] });
        if (xy[1] !== ".") s.alteracoes.push({ ...file, status: xy[1] });
      }
    }
  }
  return s;
}

/** A saída do `log --format=%h%x00%s%x00`. */
export function parseLog(raw) {
  const partes = String(raw ?? "").split("\0");
  const historico = [];
  for (let i = 0; i + 1 < partes.length; i += 2) historico.push({ hash: partes[i].trim(), subject: partes[i + 1] });
  return historico;
}

export const FORMATO = ["%(refname)", "%(refname:short)", "%(upstream:short)", "%(upstream:track,nobracket)",
  "%(committerdate:unix)", "%(subject)", "%(HEAD)"].join(SEP);

/** As linhas do `for-each-ref` com o FORMATO: locais e remotas (sem o `origin/HEAD`). */
export function parseRefs(raw) {
  const refs = [];
  for (const linha of String(raw ?? "").split("\n")) {
    if (!linha.trim()) continue;
    const [ref, nome, upstream, track, data, assunto, head] = linha.split(SEP);
    if (!ref || (ref.startsWith("refs/remotes/") && ref.endsWith("/HEAD"))) continue;
    const remota = ref.startsWith("refs/remotes/");
    if (!remota && !ref.startsWith("refs/heads/")) continue;
    const ahead = Number(/ahead (\d+)/.exec(track ?? "")?.[1] ?? 0);
    const behind = Number(/behind (\d+)/.exec(track ?? "")?.[1] ?? 0);
    refs.push({
      nome, ref, remota, upstream: upstream || null, ahead, behind, sumiu: /gone/.test(track ?? ""),
      data: Number(data) * 1000 || null, assunto: assunto ?? "", atual: head === "*",
    });
  }
  return refs;
}

/** `worktree list --porcelain` -> [{ path, branch }] (branch sem o `refs/heads/`, null se destacada). */
export function parseWorktrees(raw) {
  const lista = [];
  let atual = null;
  for (const linha of String(raw ?? "").split("\n")) {
    if (linha.startsWith("worktree ")) { atual = { path: linha.slice(9), branch: null }; lista.push(atual); }
    else if (atual && linha.startsWith("branch ")) atual.branch = linha.slice(7).replace(/^refs\/heads\//, "");
  }
  return lista;
}

/** Saída do `rev-parse` com toplevel, git-dir e common-dir: três linhas, senão null. */
export function parseDirs(raw) {
  const l = String(raw ?? "").split("\n").map((x) => x.replace(/\r$/, "")).filter((x) => x.trim() !== "");
  return l.length === 3 ? { root: l[0], gitDir: l[1], comumDir: l[2] } : null;
}

// --- peças puras da vista ---

const dentro = (p, raiz) => Boolean(p && raiz) && (p === raiz || p.startsWith(raiz.endsWith("/") ? raiz : `${raiz}/`));

/**
 * Quem trabalha nesta pasta: os agentes trabalhando ou esperando você cujo painel está dentro da raiz e fora das
 * worktrees aninhadas nela, na mesma máquina. `espacos` diz a máquina de cada espaço.
 */
export function agentesNaPasta(raiz, worktrees = [], agentes = [], paineis = [], espacos = [], maquina = /** @type {any} */ (null)) {
  const outras = worktrees.filter((w) => w !== raiz && dentro(w, raiz));
  const aqui = (cwd) => dentro(cwd, raiz) && !outras.some((w) => dentro(cwd, w));
  const porPainel = new Map((paineis ?? []).map((p) => [p.pane, p]));
  const maquinaDe = new Map((espacos ?? []).map((s) => [s.id, s.machine ?? null]));
  const nomes = [];
  for (const a of agentes ?? []) {
    if (a.status !== "working" && a.status !== "blocked") continue;
    if ((maquinaDe.get(a.space) ?? null) !== (maquina ?? null)) continue;
    if (!aqui(porPainel.get(a.pane)?.cwd)) continue;
    const titulo = String(a.pane_name || a.title || a.program?.name || "agente").replace(/^[^\p{L}\p{N}]+/u, "").trim() || "agente";
    nomes.push(`${titulo} (${a.space_name || "espaço"})`);
  }
  return nomes;
}

/** "3 min", "2 h", "5 d": a idade do último commit. */
export function idade(ms, agora = Date.now()) {
  if (!ms) return "";
  const min = Math.max(0, Math.floor((agora - ms) / 60000));
  if (min < 60) return `${min} min`;
  if (min < 1440) return `${Math.floor(min / 60)} h`;
  if (min < 60 * 24 * 60) return `${Math.floor(min / 1440)} d`;
  return `${Math.floor(min / 43200)} m`;
}

/** Os itens do menu de uma branch. */
export function itensDoMenu(b, atual) {
  const itens = [];
  if (b.remota) itens.push({ id: "trocar", rotulo: `Trocar (cria ${b.nome.slice(b.nome.indexOf("/") + 1)} local)` });
  else if (b.worktree) itens.push({ id: "abrir-worktree", rotulo: "Abrir a worktree desta branch" });
  else if (b.nome !== atual) itens.push({ id: "trocar", rotulo: "Trocar para esta branch" });
  itens.push({ id: "criar", rotulo: "Nova branch a partir desta…" });
  if (!b.remota) itens.push({ id: "renomear", rotulo: "Renomear…" });
  if (!b.remota && b.nome !== atual && !b.worktree) itens.push({ id: "apagar", rotulo: "Apagar…", perigo: true });
  return itens;
}

/** O diff em linhas, cortado em 400 mil caracteres, e a largura que a rolagem horizontal precisa. */
export function linhasDoDiff(texto) {
  const t = String(texto ?? "");
  const cortado = t.length > 400_000 ? `${t.slice(0, 400_000)}\n… prévia limitada a 400 mil caracteres` : t;
  const linhas = cortado.split("\n");
  let maior = 0;
  for (const l of linhas) maior = Math.max(maior, Math.min(l.length, 2000));
  return { linhas, largura: Math.max(500, maior * 8 + 30) };
}

/** A chave de um alvo (repositório da pasta de um espaço): muda quando muda a pasta, a máquina ou o espaço. */
export const chaveDoAlvo = (a) => (a ? JSON.stringify([a.on ?? null, a.cwd, a.space ?? null]) : null);

const caminhos = (file) => (file ? [...new Set([file.path, file.original].filter(Boolean))] : ["."]);

// --- a fila por repositório ---

function criarSerie() {
  const porChave = new Map(); // chave -> { cauda, n, fila: Map<tipo, promessa> (ainda sem começar), mutando }
  const entrada = (chave) => {
    let e = porChave.get(chave);
    if (!e) porChave.set(chave, (e = { cauda: Promise.resolve(), n: 0, fila: new Map(), mutando: 0 }));
    return e;
  };
  return {
    /** Roda `fn` depois de tudo o que já está na fila da chave. Com `tipo`, um pedido igual que ainda não começou é reaproveitado. */
    rodar(chave, tipo, fn, { mutacao = false } = {}) {
      const e = entrada(chave);
      if (tipo && e.fila.has(tipo)) return e.fila.get(tipo);
      e.n++;
      if (mutacao) e.mutando++;
      const p = e.cauda.then(() => {
        if (tipo && e.fila.get(tipo) === p) e.fila.delete(tipo);
        return fn();
      });
      if (tipo) e.fila.set(tipo, p);
      e.cauda = p.then(() => {}, () => {}).then(() => {
        e.n--;
        if (mutacao) e.mutando--;
        if (e.n === 0 && porChave.get(chave) === e) porChave.delete(chave);
      });
      return p;
    },
    mutando: (chave) => (porChave.get(chave)?.mutando ?? 0) > 0,
  };
}

/**
 * Cria o git das vistas. `executar(comando, args, { cwd, on, timeout })` devolve `{ code, stdout, stderr }` (o `exec` do
 * herdr) e rejeita quando o processo não sobe; `lerArquivo(caminho, { on })` devolve o texto ou null.
 */
export function criarGit({ executar, lerArquivo }) {
  const serie = criarSerie();
  // O repositório (git-common-dir) de cada pasta já lida: pastas diferentes do mesmo repositório dividem a fila.
  const comumDe = new Map();
  const bruta = (ctx) => JSON.stringify([ctx.on ?? null, ctx.cwd]);
  const chaveDe = (ctx) => comumDe.get(bruta(ctx)) ?? bruta(ctx);
  const aprender = (ctx, dirs) => {
    const k = JSON.stringify([ctx.on ?? null, dirs.comumDir]);
    comumDe.set(bruta(ctx), k);
    comumDe.set(bruta({ ...ctx, cwd: dirs.root }), k);
  };

  async function git(ctx, args, { aceitar = [], prazo = PRAZO_LEITURA_MS } = {}) {
    let r;
    try {
      r = await executar("git", ["--no-optional-locks", "--literal-pathspecs", "-c", "core.fsmonitor=false", ...args],
        { cwd: ctx.cwd, on: ctx.on ?? null, timeout: prazo });
    } catch (e) {
      throw new ErroGit("sem-git", `Não consegui rodar o git (${String(e?.message ?? e).trim() || "ele não está instalado, a pasta não existe ou a máquina não responde"}).`);
    }
    if (r.code !== 0 && !aceitar.includes(r.code)) {
      const msg = (r.stderr || r.stdout || `Git: saída ${r.code}`).trim();
      throw new ErroGit(SEM_REPO.test(msg) ? "sem-repo" : "git", msg);
    }
    return r;
  }

  async function dirs(ctx) {
    const r = await git(ctx, ["rev-parse", "--path-format=absolute", "--show-toplevel", "--absolute-git-dir", "--git-common-dir"]);
    const d = parseDirs(r.stdout);
    if (!d) throw new ErroGit("sem-repo", "Esta pasta não tem uma árvore de trabalho git.");
    aprender(ctx, d);
    return d;
  }

  const leitura = (ctx, tipo, fn) => serie.rodar(chaveDe(ctx), `${tipo}:${bruta(ctx)}`, fn);
  const acao = (ctx, fn) => serie.rodar(chaveDe(ctx), null, fn, { mutacao: true });
  const forte = { prazo: PRAZO_ACAO_MS };

  const api = {
    /** Há uma mutação na fila deste repositório (os botões ficam parados). */
    ocupado: (ctx) => serie.mutando(chaveDe(ctx)),

    // Roda a cada 3 s: sem procurar não rastreados dentro dos submódulos (o vendor/ do AgentShift são ~700 pastas abertas a
    // cada leitura, e cada abertura acorda o vigia de pastas do herdr-app). Alteração em arquivo rastreado do submódulo aparece.
    lerEstado: (ctx) => leitura(ctx, "estado", async () => {
      const d = await dirs(ctx);
      const local = { ...ctx, cwd: d.root };
      const s = parseStatus((await git(local, ["status", "--porcelain=v2", "--branch", "-z", "--untracked-files=all", "--ignore-submodules=untracked"])).stdout);
      const log = s.unborn ? "" : (await git(local, ["log", "-8", "--format=%h%x00%s%x00", "--no-decorate"])).stdout;
      return { ...s, ...d, historico: parseLog(log) };
    }),

    /** O estado das branches do repositório: a atual, as locais e as remotas sem local correspondente. */
    lerBranches: (ctx) => leitura(ctx, "branches", async () => {
      const d = await dirs(ctx);
      const local = { ...ctx, cwd: d.root };
      const refs = parseRefs((await git(local, ["for-each-ref", "--sort=-committerdate", `--format=${FORMATO}`, "refs/heads", "refs/remotes"])).stdout);
      const worktrees = parseWorktrees((await git(local, ["worktree", "list", "--porcelain"])).stdout);
      const usadaEm = new Map(worktrees.filter((w) => w.branch && w.path !== d.root).map((w) => [w.branch, w.path]));
      const locais = refs.filter((r) => !r.remota).map((r) => ({ ...r, worktree: usadaEm.get(r.nome) ?? null }));
      const seguidas = new Set(locais.map((r) => r.upstream).filter(Boolean));
      const nomesLocais = new Set(locais.map((r) => r.nome));
      const remotas = refs.filter((r) => r.remota && !seguidas.has(r.nome) && !nomesLocais.has(r.nome.slice(r.nome.indexOf("/") + 1)));
      const atual = locais.find((r) => r.atual)?.nome ?? null;
      return { ...d, atual, locais, remotas, worktrees: worktrees.map((w) => w.path) };
    }),

    /** O diff de um arquivo (do disco ou do índice) ou de um commit. Leitura que não repete: cada diff é de uma aba. */
    lerDiff: (ctx, file, staged, commit = /** @type {any} */ (null)) => leitura(ctx, `diff:${commit ?? ""}:${staged ? 1 : 0}:${file?.path ?? ""}`, async () => {
      if (commit) return (await git(ctx, ["show", "--format=fuller", "--no-ext-diff", "--no-textconv", "--no-color", commit, "--"])).stdout;
      if (file?.untracked) {
        const texto = await lerArquivo(`${ctx.cwd}/${file.path}`, { on: ctx.on ?? null });
        if (texto === null) return "Arquivo não encontrado.";
        if (texto.includes("\0")) return "Arquivo binário · sem prévia de texto";
        return `--- /dev/null\n+++ ${file.path}\n${texto.split("\n").map((l) => `+${l}`).join("\n")}`;
      }
      return (await git(ctx, ["diff", ...(staged ? ["--cached"] : []), "--no-ext-diff", "--no-textconv", "--no-color", "--", ...caminhos(file)])).stdout
        || "Nenhuma diferença de texto (arquivo binário, submódulo ou alteração já atualizada).";
    }),

    executar: (ctx, qual, file = /** @type {any} */ (null), message = "") => acao(ctx, async () => {
      switch (qual) {
        case "preparar": return git(ctx, ["add", "--", ...caminhos(file)], forte);
        case "retirar": {
          const head = await git(ctx, ["rev-parse", "--verify", "HEAD"], { aceitar: [128] });
          return head.code === 0 ? git(ctx, ["reset", "-q", "HEAD", "--", ...caminhos(file)], forte)
            : git(ctx, ["rm", "--cached", "-r", "-f", "--", ...caminhos(file)], forte);
        }
        case "commit":
          if (!String(message).trim()) throw new ErroGit("git", "Escreva uma mensagem para o commit.");
          return git(ctx, ["commit", "-m", message], forte);
        case "buscar": return git(ctx, ["fetch", "--prune"], forte);
        case "receber": return git(ctx, ["pull", "--ff-only"], forte);
        case "enviar": return git(ctx, ["push"], forte);
        default: throw new ErroGit("git", "Ação Git desconhecida.");
      }
    }),

    // --- branches: nunca stash, push nem apagar branch remota ---

    /** Recusa um nome que o git não aceita como branch. */
    conferirNome: async (ctx, nome) => {
      const n = String(nome ?? "").trim();
      if (!n) throw new ErroGit("git", "Escreva um nome para a branch.");
      const r = await git(ctx, ["check-ref-format", "--branch", n], { aceitar: [1, 128] });
      if (r.code !== 0) throw new ErroGit("git", `"${n}" não é um nome de branch válido.`);
      return n;
    },
    /** Troca para a branch; uma remota vira local seguindo a remota. Com a árvore suja, o erro do git volta como está. */
    trocar: (ctx, b) => acao(ctx, () => git(ctx, b.remota ? ["switch", "--track", b.nome] : ["switch", b.nome], forte)),
    criar: async (ctx, nome, base, trocarDepois = false) => {
      const n = await api.conferirNome(ctx, nome);
      return acao(ctx, () => git(ctx, trocarDepois ? ["switch", "-c", n, base] : ["branch", n, base], forte));
    },
    renomear: async (ctx, de, para) => {
      const n = await api.conferirNome(ctx, para);
      return acao(ctx, () => git(ctx, ["branch", "-m", de, n], forte));
    },
    /** Os commits que só essa branch tem (fora da atual e da upstream dela): o que se perde de fato ao apagar. */
    soNestaBranch: (ctx, b) => leitura(ctx, `so:${b.nome}`, async () => {
      const fora = ["HEAD", ...(b.upstream && !b.sumiu ? [b.upstream] : [])];
      const r = await git(ctx, ["log", "--format=%h %s", "-20", b.nome, "--not", ...fora, "--"]);
      return r.stdout.split("\n").filter(Boolean);
    }),
    /** `-d`, ou `-D` (forcar) quando o git recusa e você já viu os commits que se perdem. Só branch local. */
    apagar: (ctx, b, forcar = false) => {
      if (b.remota) throw new ErroGit("git", "Branch remota não se apaga daqui.");
      return acao(ctx, () => git(ctx, ["branch", forcar ? "-D" : "-d", b.nome], forte));
    },
  };
  return api;
}
