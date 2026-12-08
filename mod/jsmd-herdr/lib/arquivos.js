// A janela Arquivos (porte do `fs.js`, do `icones.js` e das contas do `main.js` do `as-arquivos` antigo): a árvore da
// pasta do espaço, o que uma vigia de pasta pede para reler, as marcas do git, as operações de arquivo e o menu.
// Sem dependência da plataforma: quem usa passa `exec` e `escrever` (writeTextFile) para `criarFs`.

export const LIMITES = {
  porPasta: 500, // itens mostrados por pasta
  total: 5000, // itens na árvore inteira
  marcasGit: 5000,
  profundidade: 40,
  previaMax: 1024 * 1024, // o readTextFile do herdr lê até 1 MiB
  previaTexto: 400_000, // caracteres que o editor da prévia recebe
  lote: 200, // lote de vigia com mais caminhos que isto vale por "tudo"
};

// --- nomes e caminhos ---

export const nomeDoArquivo = (caminho) => String(caminho ?? "").replace(/\/+$/, "").split("/").pop() ?? "";

export function pastaDe(caminho) {
  const s = String(caminho ?? "").replace(/\/+$/, "");
  const i = s.lastIndexOf("/");
  return i > 0 ? s.slice(0, i) : i === 0 ? "/" : "";
}

export const juntar = (pasta, nome) => `${String(pasta).replace(/\/+$/, "")}/${nome}`;

/** O nome do item novo ou renomeado: sem barra, sem "." nem "..", sem NUL. null se não serve. */
export function validarNomeItem(nome) {
  const s = String(nome ?? "").trim();
  if (!s || s === "." || s === ".." || s.includes("/") || s.includes("\\") || s.includes("\0")) return null;
  return s;
}

/** Caminho curto para ler: a casa vira `~`. */
export function caminhoCurto(caminho, casa) {
  const s = String(caminho ?? "");
  const c = String(casa ?? "").replace(/\/+$/, "");
  if (c && s === c) return "~";
  if (c && s.startsWith(`${c}/`)) return `~${s.slice(c.length)}`;
  return s;
}

// --- ícone por nome de arquivo (o desenho está em icones/arquivos/<id>.svg) ---

const POR_NOME = {
  makefile: "make", gnumakefile: "make",
  dockerfile: "docker", containerfile: "docker",
  "docker-compose.yml": "docker", "docker-compose.yaml": "docker",
  license: "license", "license.md": "license", "license.txt": "license",
  licence: "license", "licence.md": "license", "licence.txt": "license",
  copying: "license", "copying.md": "license", unlicense: "license", notice: "license",
  "package.json": "node", "composer.json": "php",
  "cargo.toml": "rust", "go.mod": "go", "go.sum": "go",
  gemfile: "ruby", rakefile: "ruby",
  pipfile: "python", "pyproject.toml": "python", "requirements.txt": "python",
  ".gitignore": "git", ".gitattributes": "git", ".gitmodules": "git", ".gitkeep": "git", ".mailmap": "git",
  ".npmrc": "node", ".nvmrc": "node", ".yarnrc": "node",
  ".editorconfig": "config",
  ".bashrc": "shell", ".zshrc": "shell", ".profile": "shell", ".bash_profile": "shell", ".envrc": "shell",
};

const POR_EXT = {
  ts: "typescript", tsx: "typescript", mts: "typescript", cts: "typescript",
  js: "javascript", jsx: "javascript", mjs: "javascript", cjs: "javascript",
  py: "python", pyi: "python", pyw: "python",
  rs: "rust", go: "go",
  sh: "shell", bash: "shell", zsh: "shell", fish: "shell",
  md: "markdown", mdx: "markdown", markdown: "markdown",
  json: "json", jsonc: "json",
  html: "html", htm: "html",
  css: "css", scss: "css", sass: "css", less: "css",
  yml: "yaml", yaml: "yaml", toml: "toml",
  svg: "svg",
  png: "image", jpg: "image", jpeg: "image", gif: "image", webp: "image", ico: "image", avif: "image",
  sql: "sql",
  c: "c", h: "c",
  cpp: "cpp", cc: "cpp", cxx: "cpp", hpp: "cpp", hh: "cpp", hxx: "cpp",
  rb: "ruby", php: "php", java: "java",
  kt: "kotlin", kts: "kotlin",
  swift: "swift", lua: "lua", cs: "csharp",
  vue: "vue", svelte: "svelte",
  xml: "xml", pdf: "pdf",
  zip: "archive", gz: "archive", tgz: "archive", tar: "archive", bz2: "archive", xz: "archive", "7z": "archive", rar: "archive",
  ini: "config", cfg: "config", conf: "config", properties: "config",
  env: "env",
};

/** Id do ícone da linguagem, ou null para o arquivo genérico. */
export function iconeDoArquivo(nome) {
  const n = String(nome ?? "").trim().toLowerCase();
  if (!n || n === "." || n === "..") return null;
  if (POR_NOME[n]) return POR_NOME[n];
  if (n === ".env" || n.startsWith(".env.")) return "env";
  if (/^tsconfig(\..*)?\.json$/.test(n)) return "typescript";
  if (/^jsconfig(\..*)?\.json$/.test(n)) return "javascript";
  if (n.endsWith(".lock") || n.endsWith(".lockb") || n.includes("-lock.")) return "lock";
  const ponto = n.lastIndexOf(".");
  if (ponto <= 0) return null;
  return POR_EXT[n.slice(ponto + 1)] ?? null;
}

export const caminhoDoIcone = (id) => `mods/jsmd-herdr/icones/arquivos/${id}.svg`;

// --- linguagem e cores da prévia ---

const LANG = {
  ts: "js", tsx: "js", mts: "js", cts: "js", jsx: "js", mjs: "js", cjs: "js", js: "js",
  toml: "yaml", yml: "yaml", yaml: "yaml",
  json: "json", jsonc: "json",
  html: "html", htm: "html", svelte: "html", vue: "html", xml: "html", svg: "html",
  css: "css", scss: "css",
  py: "python",
  sh: "bash", bash: "bash", zsh: "bash",
  md: "markdown", markdown: "markdown", mdx: "markdown",
  sql: "sql", rs: "rust", go: "go",
  c: "c", h: "c", cpp: "cpp", cc: "cpp", hpp: "cpp",
};
const NOMES_LANG = { makefile: "bash", dockerfile: "bash", ".bashrc": "bash", ".zshrc": "bash", ".gitignore": "txt" };

/** A linguagem que o `EditorState` do herdr entende. */
export function linguagemDe(caminho) {
  const nome = nomeDoArquivo(caminho).toLowerCase();
  if (NOMES_LANG[nome]) return NOMES_LANG[nome];
  const ponto = nome.lastIndexOf(".");
  const ext = ponto > 0 ? nome.slice(ponto + 1) : "";
  return LANG[ext] ?? (ext || "txt");
}

/** As cores semânticas do realce, tiradas do tema (valores hex concretos). */
export function syntaxDoTema(t) {
  const x = t ?? {};
  return {
    keyword: x.ansi5 ?? "#c099ff", string: x.ansi2 ?? "#9ece6a", comment: x.dim ?? "#6e6880", function: x.ansi4 ?? "#7aa2f7",
    type: x.ansi3 ?? "#e0af68", number: x.ansi1 ?? "#f7768e", constant: x.ansi6 ?? "#7dcfff",
  };
}

// --- leitura de pasta e de git ---

/** Entradas de `find -printf '%y\0%Y\0%f\0'`: `{ name, dir, link }`. `.git` não entra. */
export function lerListagem(stdout) {
  const partes = String(stdout ?? "").split("\0");
  const out = [];
  for (let i = 0; i + 2 < partes.length; i += 3) {
    const tipo = partes[i];
    const alvo = partes[i + 1];
    const name = partes[i + 2];
    if (!name || name === ".git") continue;
    out.push({ name, dir: tipo === "d" || alvo === "d", link: tipo === "l" });
  }
  return out;
}

/**
 * Ordena (pastas primeiro, depois por nome) e corta no que ainda cabe: no máximo `porPasta` e o que sobra do `total`
 * (`usadas` = itens das outras pastas já lidas). `cortou` diz se algo ficou de fora.
 */
export function ordenarEntradas(entradas, usadas = 0, limites = LIMITES) {
  const cabe = Math.max(0, Math.min(limites.porPasta, limites.total - usadas));
  const lista = entradas
    .slice(0, cabe)
    .sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name));
  return { lista, cortou: entradas.length > cabe };
}

/**
 * Marcas do `git status --porcelain=v1 -z`: `marcas[caminho absoluto] = "M" | "A" | "D" | "U"` e os ignorados.
 * Pasta nova inteira (`src/`) vale sem a barra do fim, como a árvore a procura.
 */
export function lerStatus(stdout, raiz, limite = LIMITES.marcasGit) {
  const marcas = {};
  const ignorados = new Set();
  let n = 0;
  for (const entrada of String(stdout ?? "").split("\0").filter(Boolean)) {
    const xy = entrada.slice(0, 2);
    const arquivo = `${raiz}/${entrada.slice(3)}`.replace(/\/$/, "");
    if (xy === "!!") {
      ignorados.add(arquivo);
      continue;
    }
    if (n++ >= limite) continue;
    const conflito = xy.includes("U") || xy === "AA" || xy === "DD";
    marcas[arquivo] = conflito ? "U" : xy === "??" || xy.includes("A") ? "A" : xy.includes("D") ? "D" : "M";
  }
  return { marcas, ignorados };
}

/** `rel` (ou uma pasta acima dele) está na lista de ignorados do git? */
export function ehIgnorado(ignorados, raiz, rel) {
  if (!ignorados || ignorados.size === 0) return false;
  for (let p = rel; p; p = p.slice(0, Math.max(0, p.lastIndexOf("/")))) {
    if (ignorados.has(`${raiz}/${p}`)) return true;
  }
  return false;
}

// --- o que reler quando a vigia dispara ---

/**
 * O que um lote da vigia pede: `{ tudo }` se o lote tem a raiz (ou é grande demais; a plataforma manda a raiz quando
 * perde a conta), senão as pastas visíveis (a raiz `""` e as abertas) onde algo mudou, e se o git mudou.
 * Caminho dentro de `.git` só pede o git; fora da raiz é ignorado.
 */
export function pastasAfetadas(raiz, caminhos, abertas, limites = LIMITES) {
  const r = String(raiz ?? "").replace(/\/+$/, "");
  const lote = Array.isArray(caminhos) ? caminhos : [];
  const pastas = new Set();
  let git = false;
  if (lote.length > limites.lote) return { tudo: true, pastas, git: true };
  for (const bruto of lote) {
    const q = String(bruto ?? "").replace(/\/+$/, "");
    if (q === r) return { tudo: true, pastas, git: true };
    if (!q.startsWith(`${r}/`)) continue;
    const rel = q.slice(r.length + 1);
    git = true; // qualquer mudança pode mexer nas marcas
    if (rel === ".git" || rel.startsWith(".git/")) continue;
    const pai = rel.includes("/") ? rel.slice(0, rel.lastIndexOf("/")) : "";
    if (pai === "" || abertas.has(pai)) pastas.add(pai);
  }
  return { tudo: false, pastas, git };
}

/** Junta dois pedidos de leitura num só. */
export function juntarPedidos(a, b) {
  return { tudo: a.tudo || b.tudo, pastas: new Set([...a.pastas, ...b.pastas]), git: a.git || b.git };
}
export const pedidoVazio = () => ({ tudo: false, pastas: new Set(), git: false });
export const pedidoVale = (p) => p.tudo || p.git || p.pastas.size > 0;

// --- a árvore desenhada ---

/**
 * As linhas da árvore, em ordem: `{ caminho, nome, dir, link, fundo, aberta, marca, ignorada }`. `entradas` = Map(pasta
 * relativa -> entradas ordenadas), `abertas` = Set das pastas abertas. Para no `total`.
 */
export function linhasDaArvore({ entradas, abertas, marcas, ignorados, raiz }, limites = LIMITES) {
  const out = [];
  const descer = (prefixo, fundo) => {
    if (fundo > limites.profundidade) return;
    for (const e of entradas.get(prefixo) ?? []) {
      if (out.length >= limites.total) return;
      const caminho = prefixo ? `${prefixo}/${e.name}` : e.name;
      const aberta = e.dir && abertas.has(caminho);
      out.push({
        caminho, nome: e.name, dir: e.dir, link: e.link, fundo, aberta,
        marca: marcas?.[`${raiz}/${caminho}`] ?? null,
        ignorada: ehIgnorado(ignorados, raiz, caminho),
      });
      if (aberta) descer(caminho, fundo + 1);
    }
  };
  descer("", 0);
  return out;
}

// --- menu de botão direito ---

const DICAS_DO_MENU = {
  editor: "Abrir na aba do editor",
  externo: "Abrir o arquivo no editor externo padrão (configurações, Editor externo)",
  "abrir-com": "Escolher entre os editores externos instalados",
  previa: "Ver o conteúdo do arquivo aqui no painel",
  terminal: "Abrir um terminal novo nesta pasta",
  "abrir-gerenciador": "Abrir esta pasta no gerenciador de arquivos do sistema",
  "abrir-padrao": "Abrir o arquivo com o programa padrão do sistema",
  "mostrar-pasta": "Mostrar a pasta deste arquivo no gerenciador de arquivos do sistema",
  "copiar-abs": "Copiar o caminho completo",
  "copiar-rel": "Copiar o caminho a partir da raiz da árvore",
  "novo-arquivo": "Criar um arquivo vazio",
  "nova-pasta": "Criar uma pasta",
  renomear: "Mudar o nome",
  excluir: "Excluir (vai para a lixeira quando o sistema tem uma)",
};

/**
 * Itens do menu de um arquivo ou pasta. `alvo` = { dir, on, rel, raiz, padrao? (nome do editor externo padrão) }. Sem "abrir no editor": o editor chega na onda C.
 * Fora desta máquina (`on`) não há gerenciador de arquivos nem criação de arquivo (o herdr só escreve aqui).
 */
export function itensDoMenu(alvo) {
  const local = !alvo.on;
  const itens = [];
  const mais = (id, rotulo, icone, extra = {}) => itens.push({ id, rotulo, icone, dica: DICAS_DO_MENU[id], ...extra });
  const sep = () => itens.push({ sep: true });
  if (alvo.dir) {
    mais("terminal", "Novo terminal aqui", "terminal");
    if (local) mais("abrir-gerenciador", "Abrir no gerenciador de arquivos", "folder");
    sep();
    mais("copiar-abs", "Copiar caminho", "copy");
    if (alvo.rel) mais("copiar-rel", "Copiar caminho relativo", "copy");
    sep();
    if (local) mais("novo-arquivo", "Novo arquivo…", "arquivos/arquivo-novo");
    mais("nova-pasta", "Nova pasta…", "arquivos/pasta-nova");
    if (!alvo.raiz) {
      mais("renomear", "Renomear…", "arquivos/lapis");
      mais("excluir", "Excluir…", "arquivos/lixeira", { perigo: true });
    }
  } else {
    // Sem o editor (um plugin de pasta própria), o item não existe: o externo abre o arquivo.
    if (!alvo.semEditor) mais("editor", "Abrir no editor", "file-text");
    if (local) {
      mais("externo", alvo.padrao ? `Abrir com ${alvo.padrao}` : "Abrir com o editor externo", "link");
      mais("abrir-com", "Abrir com…", "link");
    }
    mais("previa", "Ver prévia", "file-text");
    if (local) {
      mais("abrir-padrao", "Abrir com o app padrão", "link");
      mais("mostrar-pasta", "Mostrar na pasta", "folder");
    }
    sep();
    mais("copiar-abs", "Copiar caminho", "copy");
    if (alvo.rel) mais("copiar-rel", "Copiar caminho relativo", "copy");
    sep();
    if (local) mais("novo-arquivo", "Novo arquivo nesta pasta…", "arquivos/arquivo-novo");
    mais("renomear", "Renomear…", "arquivos/lapis");
    mais("excluir", "Excluir…", "arquivos/lixeira", { perigo: true });
  }
  return itens;
}

/** Altura do popup do menu. */
export function alturaDoMenu(itens) {
  let h = 10 + 26 + 6;
  for (const it of itens) h += it.sep ? 9 : 30;
  return Math.min(540, h);
}

// --- operações de arquivo (o `exec` e o `escrever` vêm de quem usa) ---

export function criarFs({ exec, escrever, casa, plataforma = () => "linux" }) {
  const rodar = (cmd, args, opcoes) => exec(cmd, args, opcoes);
  return {
    /** Entradas diretas de uma pasta (GNU `find`, sem shell: trata espaços, acentos e links). */
    async listarPasta(caminho, on) {
      const r = await rodar("find", [caminho, "-mindepth", "1", "-maxdepth", "1", "-printf", "%y\\0%Y\\0%f\\0"], { on });
      if (r.code !== 0) throw new Error(r.stderr.trim() || "Não foi possível listar esta pasta");
      return lerListagem(r.stdout);
    },

    /**
     * Marcas do git e ignorados, sem criar trava no `.git`. `--ignored=matching` não desce nas pastas ignoradas e
     * `--ignore-submodules=untracked` não varre os submódulos (medido: de ~2.400 para ~380 aberturas no repositório).
     */
    async statusGit(cwd, on, limite = LIMITES.marcasGit) {
      const topo = await rodar("git", ["rev-parse", "--show-toplevel"], { cwd, on }).catch(() => null);
      if (!topo || topo.code !== 0) return { marcas: {}, ignorados: new Set() };
      const raiz = topo.stdout.trim();
      const st = await rodar(
        "git",
        ["--no-optional-locks", "-c", "core.fsmonitor=false", "status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=normal", "--ignored=matching", "--ignore-submodules=untracked"],
        { cwd, on },
      ).catch(() => null);
      if (st?.code !== 0) return { marcas: {}, ignorados: new Set() };
      return lerStatus(st.stdout, raiz, limite);
    },

    /** Tamanho em bytes de um arquivo (null se não deu para saber). */
    async tamanho(caminho, on) {
      const r = await rodar("find", [caminho, "-maxdepth", "0", "-printf", "%s"], { on }).catch(() => null);
      const n = r?.code === 0 ? Number(r.stdout) : NaN;
      return Number.isFinite(n) ? n : null;
    },

    async criarArquivo(pasta, nome) {
      const limpo = validarNomeItem(nome);
      if (!limpo) throw new Error("Nome de arquivo inválido.");
      const destino = juntar(pasta, limpo);
      await escrever(destino, "", null); // null: só cria; arquivo que já existe é recusado
      return destino;
    },

    async criarPasta(pasta, nome, on) {
      const limpo = validarNomeItem(nome);
      if (!limpo) throw new Error("Nome de pasta inválido.");
      const destino = juntar(pasta, limpo);
      const r = await rodar("mkdir", ["--", destino], { on });
      if (r.code !== 0) throw new Error(r.stderr.trim() || "Não foi possível criar a pasta.");
      return destino;
    },

    async renomearItem(origem, novoNome, on) {
      const limpo = validarNomeItem(novoNome);
      if (!limpo) throw new Error("Nome inválido.");
      const base = origem.replace(/\/+$/, "");
      const i = base.lastIndexOf("/");
      if (i <= 0) throw new Error("Caminho inválido.");
      const destino = `${base.slice(0, i)}/${limpo}`;
      if (destino === base) return destino;
      const existe = await rodar("test", ["-e", destino], { on }).catch(() => null);
      if (existe?.code === 0) throw new Error(`Já existe "${limpo}" nesta pasta.`);
      const r = await rodar("mv", ["-n", "--", base, destino], { on });
      if (r.code !== 0) throw new Error(r.stderr.trim() || "Não foi possível renomear.");
      return destino;
    },

    /** Lixeira do sistema (`gio trash`) quando há; senão apaga de vez. Nunca a casa nem a raiz do disco. */
    async excluirItem(alvo, on) {
      const limpo = String(alvo ?? "").replace(/\/+$/, "");
      const c = String(casa() ?? "").replace(/\/+$/, "");
      if (!limpo || limpo === "/" || limpo === c) throw new Error("Operação recusada para este caminho.");
      if (!on && plataforma() !== "macos") {
        const lixeira = await rodar("gio", ["trash", "--", limpo]).catch(() => null);
        if (lixeira?.code === 0) return { lixeira: true };
      }
      const r = await rodar("rm", ["-rf", "--", limpo], { on });
      if (r.code !== 0) throw new Error(r.stderr.trim() || "Não foi possível excluir.");
      return { lixeira: false };
    },

    /** Abre com o programa padrão do sistema (só aqui, nunca em outra máquina). */
    async abrirNoSistema(alvo) {
      const r = await rodar(plataforma() === "macos" ? "open" : "xdg-open", [alvo]);
      if (r.code !== 0) throw new Error(r.stderr.trim() || `Saída ${r.code}`);
    },
  };
}
