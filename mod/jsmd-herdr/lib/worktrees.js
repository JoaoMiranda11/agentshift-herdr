// Worktrees do Git para a vista `worktrees`: parsing, ligação worktree <-> espaço/agente e as leituras (que recebem o
// `exec` por parâmetro, então o módulo não depende da plataforma). Portado do as-worktrees/git.js da `main`, sem a
// equipe do daemon e sem o editor externo (vem na onda C). Todo `git` roda com `--no-optional-locks`: ler não pode
// criar trava no `.git` de quem está trabalhando.

export function normalizarCaminho(p) {
  if (!p) return "";
  const s = String(p).replace(/\\/g, "/");
  return s.length > 1 ? s.replace(/\/+$/, "") : s;
}

export function dentroDe(caminho, dir) {
  const c = normalizarCaminho(caminho);
  const d = normalizarCaminho(dir);
  if (!c || !d) return false;
  if (d === "/") return c.startsWith("/");
  return c === d || c.startsWith(`${d}/`);
}

/** Interpreta `git worktree list --porcelain` (com ou sem `-z`). A primeira entrada não-bare é a principal. */
export function parseWorktreesPorcelain(out) {
  const raw = String(out ?? "");
  if (!raw.trim()) return [];
  const linhas = raw.includes("\0") ? raw.split("\0") : raw.split(/\r?\n/);
  const entradas = [];
  let atual = null;
  for (const linha of linhas) {
    if (!linha) {
      if (atual) {
        entradas.push(atual);
        atual = null;
      }
      continue;
    }
    const sp = linha.indexOf(" ");
    const k = sp < 0 ? linha : linha.slice(0, sp);
    const v = sp < 0 ? "" : linha.slice(sp + 1);
    if (k === "worktree") {
      if (atual) entradas.push(atual);
      atual = {
        path: normalizarCaminho(v), head: null, branch: null, detached: false, bare: false,
        locked: false, lockReason: null, prunable: false, prunableReason: null, main: false,
      };
    } else if (!atual) {
      continue;
    } else if (k === "HEAD") {
      atual.head = v || null;
    } else if (k === "branch") {
      atual.branch = v.replace(/^refs\/heads\//, "") || null;
    } else if (k === "detached") {
      atual.detached = true;
    } else if (k === "bare") {
      atual.bare = true;
    } else if (k === "locked") {
      atual.locked = true;
      atual.lockReason = v || null;
    } else if (k === "prunable") {
      atual.prunable = true;
      atual.prunableReason = v || null;
    }
  }
  if (atual) entradas.push(atual);
  const primeiro = entradas[0];
  if (primeiro && !primeiro.bare) primeiro.main = true;
  return entradas.filter((w) => w.path && !w.bare);
}

/** Conta arquivos alterados ou não rastreados na saída de `git status --porcelain=v1 -z` (ou sem `-z`). */
export function contarMudancasPorcelain(out) {
  const raw = String(out ?? "");
  if (!raw) return 0;
  if (raw.includes("\0")) {
    const partes = raw.split("\0");
    let n = 0;
    for (let i = 0; i < partes.length; i++) {
      const entrada = partes[i];
      if (!entrada) continue;
      n += 1;
      // Em `-z`, renomeação/cópia (R/C em X ou Y) emite um segundo caminho terminado por NUL.
      if ("RC".includes(entrada[0]) || "RC".includes(entrada[1] ?? " ")) i += 1;
    }
    return n;
  }
  return raw.split(/\r?\n/).filter((l) => l.length >= 3).length;
}

/** A pasta curta: `~` no lugar da casa e, se for funda, só as duas últimas partes (`…/loja/.worktrees`). */
export function pastaCurta(cwd, casa) {
  if (!cwd) return null;
  let p = String(cwd).replace(/\/+$/, "") || "/";
  const c = String(casa ?? "").replace(/\/+$/, "");
  let prefixo = "";
  if (c && p === c) return "~";
  if (c && p.startsWith(`${c}/`)) {
    p = p.slice(c.length + 1);
    prefixo = "~/";
  } else if (p.startsWith("/")) {
    p = p.slice(1);
    prefixo = "/";
  }
  const partes = p.split("/").filter(Boolean);
  return partes.length > 2 ? `…/${partes.slice(-2).join("/")}` : `${prefixo}${partes.join("/")}`;
}

/** Pasta atual de um espaço do herdr (cwd do primeiro painel com cwd, senão `space.folder`). */
export function pastaDoEspaco(espaco, paineis = []) {
  if (!espaco) return "";
  const abas = new Set((espaco.tabs ?? []).map((t) => t.id));
  const cwd = paineis.find((p) => abas.has(p.tab) && p.cwd)?.cwd;
  return normalizarCaminho(cwd || espaco.folder || "");
}

/** `caminho` cai dentro de `wtPath` como a worktree mais profunda entre `todas`. */
export function ehMaisProfunda(caminho, wtPath, todas = []) {
  const c = normalizarCaminho(caminho);
  const w = normalizarCaminho(wtPath);
  if (!dentroDe(c, w)) return false;
  return !todas.some((outra) => {
    const o = normalizarCaminho(typeof outra === "string" ? outra : outra?.path);
    return o && o !== w && o.length > w.length && dentroDe(c, o);
  });
}

/** O espaço do herdr que já está aberto nesta worktree (na mesma máquina), ou null. */
export function espacoDaWorktree(wtPath, todas, on, espacos = [], paineis = []) {
  const maq = on ?? null;
  return (espacos ?? []).find((s) => {
    if ((s.machine ?? null) !== maq) return false;
    const pasta = pastaDoEspaco(s, paineis);
    return Boolean(pasta) && ehMaisProfunda(pasta, wtPath, todas);
  }) ?? null;
}

/** Os agentes (`agents()` do herdr, com o cwd do painel) que rodam dentro desta worktree. */
export function agentesNaWorktree(wtPath, todas, on, agentes = [], paineis = [], espacos = []) {
  const maq = on ?? null;
  const porEspaco = new Map((espacos ?? []).map((s) => [s.id, s]));
  const porPainel = new Map((paineis ?? []).map((p) => [p.pane, p]));
  const achados = [];
  for (const a of agentes ?? []) {
    const sp = porEspaco.get(a.space);
    if ((sp?.machine ?? null) !== maq) continue;
    const cwd = normalizarCaminho(porPainel.get(a.pane)?.cwd || pastaDoEspaco(sp, paineis));
    if (cwd && ehMaisProfunda(cwd, wtPath, todas)) achados.push(a);
  }
  return achados;
}

/** Candidatos únicos `{ folder, on, ativo }` dos espaços abertos (o ativo primeiro). */
export function pastasDosEspacos(espacos = [], paineis = [], foco = null) {
  const vistos = new Set();
  const lista = [];
  const add = (folder, on, ativo = false) => {
    const f = normalizarCaminho(folder);
    if (!f) return;
    const k = `${on ?? ""}::${f}`;
    if (vistos.has(k)) return;
    vistos.add(k);
    lista.push({ folder: f, on: on ?? null, ativo });
  };
  const ativo = (espacos ?? []).find((s) => s.active);
  if (foco) {
    const pane = foco.pane ? (paineis ?? []).find((p) => p.pane === foco.pane) : null;
    const on = foco.pane === null ? (foco.terminal?.includes("/") ? foco.terminal.split("/")[0] : null) : ativo?.machine ?? null;
    add(pane?.cwd || foco.cwd || ativo?.folder, on, true);
  } else if (ativo) {
    add(pastaDoEspaco(ativo, paineis), ativo.machine ?? null, true);
  }
  for (const s of espacos ?? []) add(pastaDoEspaco(s, paineis), s.machine ?? null, Boolean(s.active));
  return lista;
}

/** Onde o usuário está: pasta do painel focado (ou do espaço ativo), a máquina e o espaço. */
export function localizacaoAtual({ espacos = [], paineis = [], foco = null }) {
  const espaco = espacos.find((s) => s.active) ?? null;
  const pane = foco?.pane ? paineis.find((p) => p.pane === foco.pane) : null;
  const on = foco?.pane === null ? (foco.terminal?.includes("/") ? foco.terminal.split("/")[0] : null) : espaco?.machine ?? null;
  const cwd = normalizarCaminho(pane?.cwd || foco?.cwd || pastaDoEspaco(espaco, paineis));
  return { cwd, on: on ?? null, space: espaco?.id ?? null };
}

// --- leituras (o `exec` vem de quem chama) ---

const GIT = ["--no-optional-locks"];
const mensagem = (e) => String(e?.message ?? e);

/** O `git` não subiu (não instalado, pasta que não existe, máquina fora do ar): o texto que a vista mostra. */
export const semGitMsg = (e) => `Não consegui rodar o git (${mensagem(e)}). Ele está instalado e a pasta existe?`;

/** O repositório de uma pasta (`main` é o checkout principal), `null` fora do git. Rejeita se o git não subiu. */
export async function repoDe(exec, folder, on = null) {
  if (!folder) return null;
  const [top, common] = await Promise.all([
    exec("git", [...GIT, "rev-parse", "--show-toplevel"], { cwd: folder, on }),
    exec("git", [...GIT, "rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: folder, on }),
  ]);
  if (top.code !== 0 || common.code !== 0) return null;
  const topPath = normalizarCaminho(top.stdout.trim());
  const commonPath = normalizarCaminho(common.stdout.trim());
  if (!topPath || !commonPath) return null;
  const main = commonPath.endsWith("/.git") ? commonPath.slice(0, -5) : commonPath;
  const partes = main.split("/").filter(Boolean);
  const ultimo = partes.at(-1) ?? main;
  const name = ultimo === ".bare" ? (partes.at(-2) ?? ultimo) : ultimo;
  return { top: topPath, main, common: commonPath, name, linked: topPath !== main };
}

/** Roda `f` sobre os itens, `n` por vez (um repositório com dez worktrees não solta dez `git status` juntos). */
async function emLotes(itens, n, f) {
  const saida = new Array(itens.length);
  let proximo = 0;
  const trabalhador = async () => {
    for (;;) {
      const i = proximo++;
      if (i >= itens.length) return;
      saida[i] = await f(itens[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, itens.length) }, trabalhador));
  return saida;
}

/** As worktrees de um repositório com a contagem de mudanças locais. */
export async function listarWorktreesDoRepo(exec, repo, on = null) {
  let lista;
  try {
    lista = await exec("git", [...GIT, "worktree", "list", "--porcelain", "-z"], { cwd: repo.main, on });
  } catch (e) {
    return { repo, on, worktrees: [], erro: semGitMsg(e) };
  }
  if (lista.code !== 0) return { repo, on, worktrees: [], erro: lista.stderr?.trim() || "Não foi possível listar as worktrees" };
  const brutas = parseWorktreesPorcelain(lista.stdout);
  const worktrees = await emLotes(brutas, 4, async (w) => {
    const base = { ...w, repoMain: repo.main, repoName: repo.name, on };
    if (w.prunable) return { ...base, dirty: 0 };
    const st = await exec(
      "git",
      [...GIT, "-c", "core.fsmonitor=false", "status", "--porcelain=v1", "-z", "--untracked-files=normal", "--ignore-submodules=untracked"],
      { cwd: w.path, on },
    ).catch(() => null);
    return { ...base, dirty: st?.code === 0 ? contarMudancasPorcelain(st.stdout) : null };
  });
  return { repo, on, worktrees, erro: null };
}

/**
 * Uma leitura completa: acha os repositórios dos `candidatos` ({ folder, on, ativo }) e lista as worktrees de cada um.
 * `semGit`: nenhum candidato está num repositório. Rejeita com a mensagem pronta quando o `git` não subiu em nenhum.
 */
export async function lerWorktrees(exec, candidatos) {
  if (!candidatos.length) return { grupos: [], semGit: true };
  let respondeu = false;
  let falha = null;
  const descobertos = await Promise.all(candidatos.map(async (item) => {
    try {
      const repo = await repoDe(exec, item.folder, item.on);
      respondeu = true;
      return { item, repo };
    } catch (e) {
      falha = e;
      return { item, repo: null };
    }
  }));
  if (!respondeu) throw new Error(semGitMsg(falha));
  const vistos = new Set();
  const repos = [];
  for (const { item, repo } of descobertos) {
    if (!repo) continue;
    const k = `${item.on ?? ""}::${repo.main}`;
    if (vistos.has(k)) continue;
    vistos.add(k);
    repos.push({ repo, on: item.on, ativo: item.ativo });
  }
  const grupos = [];
  for (const r of repos) grupos.push({ ...(await listarWorktreesDoRepo(exec, r.repo, r.on)), ativo: r.ativo });
  grupos.sort((a, b) => Number(b.ativo) - Number(a.ativo) || a.repo.name.localeCompare(b.repo.name));
  return { grupos, semGit: repos.length === 0 };
}

/** Remove os registros de worktrees cuja pasta saiu do disco (`git worktree prune`). */
export async function limparPrunable(exec, repoMain, on = null) {
  try {
    const r = await exec("git", ["worktree", "prune"], { cwd: repoMain, on });
    if (r.code !== 0) return { ok: false, erro: (r.stderr || r.stdout || "").trim() || `Saída ${r.code}` };
    return { ok: true, erro: null };
  } catch (e) {
    return { ok: false, erro: semGitMsg(e) };
  }
}

/** As ações de uma worktree, na ordem em que a vista as mostra. `alvo`: { espacoId, prunable, main, branch }. */
export function itensDoMenu(alvo) {
  const itens = [];
  if (!alvo.prunable) {
    itens.push({ id: "abrir-espaco", icone: "folder", rotulo: alvo.espacoId ? "Ir ao espaço" : "Abrir em espaço novo", dica: alvo.espacoId ? "Ir ao espaço que já está nesta worktree" : "Abrir esta worktree num espaço novo" });
    itens.push({ id: "abrir-aba", icone: "terminal", rotulo: "Nova aba", dica: "Abrir uma aba nova nesta worktree, no espaço da frente" });
  }
  itens.push({ id: "copiar-caminho", icone: "copy", rotulo: "Copiar caminho", dica: "Copiar o caminho da worktree" });
  if (alvo.branch) itens.push({ id: "copiar-branch", icone: "branch", rotulo: "Copiar branch", dica: "Copiar o nome da branch" });
  if (alvo.prunable) itens.push({ id: "prune", icone: "close", rotulo: "Limpar registro", dica: "Limpar o registro desta worktree que sumiu do disco (git worktree prune)", perigo: true });
  else if (!alvo.main) itens.push({ id: "remover", icone: "close", rotulo: "Remover…", dica: "Remover esta worktree (abre o diálogo do herdr)", perigo: true });
  return itens;
}
