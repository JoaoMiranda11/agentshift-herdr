// Portas que escutam e consumo de CPU e memória por espaço, para a vista `portas`.
// Derivado do herdr-orca (mods/live-ports/scan.js e mods/resources/measure.js; Apache-2.0, Copyright 2026 VladTemp27;
// LICENSE e NOTICE em mod/jsmd-herdr/licencas/orca-*) e do as-portas/varredura.js da `main`, modificado: sem a máquina `jsmd-herdr`
// do daemon nem o rótulo `jsmd-herdr.projeto`; o `exec` e o `readTextFile` vêm por parâmetro; comando que falta
// (`ss`, `lsof`, `ps`) vira aviso na leitura, nunca erro. Só esta máquina. Nunca mata processo.

const texto = (v) => (typeof v === "string" && v.trim() ? v.trim() : null);
const base = (comm) => String(comm).split("/").pop() || comm;
const mensagem = (e) => String(e?.message ?? e);
/** Terminal desta máquina: o endereço de terminal de outra máquina tem `maquina/`. */
const daqui = (endereco) => !String(endereco ?? "").includes("/");

export const fmtMem = (kb) => (kb >= 1024 * 1024 ? `${(kb / 1024 / 1024).toFixed(1).replace(".", ",")} GB` : `${Math.round(kb / 1024)} MB`);
export const fmtCpu = (p) => (p < 0.05 ? "0%" : p < 10 ? `${p.toFixed(1).replace(".", ",")}%` : `${Math.round(p)}%`);
/** 0 normal, 1 atenção, 2 alto (os limites do orca). */
export const nivelCpu = (p) => (p >= 60 ? 2 : p >= 30 ? 1 : 0);
export const nivelMem = (kb, total) => (!total ? 0 : kb >= total * 0.5 ? 2 : kb >= total * 0.3 ? 1 : 0);
export const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

// Registros do `lsof -F`: p<pid>, c<comando>, n<endereço>.
export function lerLsof(out) {
  const vistos = new Map();
  let pid = null;
  let nome = null;
  for (const linha of String(out ?? "").split(/\r?\n/)) {
    const tag = linha[0];
    const valor = linha.slice(1);
    if (tag === "p") pid = Number(valor);
    else if (tag === "c") nome = valor;
    else if (tag === "n") {
      const m = valor.match(/^(.*):(\d+)$/);
      if (!m || !pid) continue;
      const porta = Number(m[2]);
      const k = `${pid}:${porta}`;
      if (!vistos.has(k)) vistos.set(k, { pid, porta, nome, host: m[1] });
    }
  }
  return [...vistos.values()].sort((a, b) => a.porta - b.porta || a.pid - b.pid);
}

// Linhas do `ss -ltnpH` reescritas como registros do lsof, para um leitor só. Sem `users:` (processo de outro
// usuário), a linha não tem dono e sai.
export function lerSs(out) {
  const registros = [];
  for (const linha of String(out ?? "").split(/\r?\n/)) {
    const local = linha.trim().split(/\s+/)[3];
    if (!local) continue;
    for (const m of linha.matchAll(/\("([^"]*)",pid=(\d+)/g)) registros.push(`p${m[2]}`, `c${m[1]}`, `n${local}`);
  }
  return lerLsof(registros.join("\n"));
}

// `ps -axo pid=,ppid=,pcpu=,rss=,comm=`: o comm vem por último e pode ter espaço.
export function lerPs(out) {
  const procs = new Map();
  const filhos = new Map();
  for (const linha of String(out ?? "").split("\n")) {
    const m = linha.match(/^\s*(\d+)\s+(\d+)\s+([\d.]+)\s+(\d+)\s+(.*)$/);
    if (!m) continue;
    const p = { pid: +m[1], ppid: +m[2], cpu: +m[3], rss: +m[4], comm: m[5].trim() };
    procs.set(p.pid, p);
    if (!filhos.has(p.ppid)) filhos.set(p.ppid, []);
    filhos.get(p.ppid).push(p.pid);
  }
  return { procs, filhos };
}

/** MemTotal do /proc/meminfo, em kB (0 se não achou). */
export function memoriaTotal(meminfo) {
  const m = String(meminfo ?? "").match(/^MemTotal:\s+(\d+)\s*kB/m);
  return m ? Number(m[1]) : 0;
}

/** Quantos núcleos: as linhas `cpuN` do /proc/stat (1 se não achou). */
export function nucleos(stat) {
  return Math.max(1, (String(stat ?? "").match(/^cpu\d+\s/gm) ?? []).length);
}

/**
 * Os terminais vivos desta máquina com pid e o espaço de cada um (`{ id, nome }`). O espaço vem do rótulo
 * `herdr.space`, ou do pai (subagente). Sem espaço, vai para "Fora de um espaço".
 */
export function terminaisDaqui(terminais, espacos) {
  const nomes = new Map((espacos ?? []).map((s) => [s.id, s.name]));
  const porEndereco = new Map((terminais ?? []).map((t) => [t.address, t]));
  const espacoDe = (t, vistos = new Set()) => {
    if (!t || vistos.has(t.address)) return null;
    vistos.add(t.address);
    const proprio = texto(t.labels?.["herdr.space"]);
    if (proprio) return proprio;
    return t.parent ? espacoDe(porEndereco.get(t.parent), vistos) : null;
  };
  const r = [];
  for (const t of terminais ?? []) {
    if (!daqui(t.address) || (t.state ?? "live") !== "live" || !Number.isInteger(t.pid)) continue;
    const id = espacoDe(t);
    r.push({
      endereco: t.address, pid: t.pid, programa: t.program?.name ?? null,
      espaco: id ? { id, nome: nomes.get(id) ?? id } : { id: "fora", nome: "Fora de um espaço" },
    });
  }
  return r;
}

/** O terminal de quem `pid` descende (ele mesmo incluído), subindo pelo ppid; null se nenhum. */
function terminalAcima(pid, procs, donos) {
  const vistos = new Set();
  let p = pid;
  while (p && !vistos.has(p)) {
    if (donos.has(p)) return donos.get(p);
    vistos.add(p);
    p = procs.get(p)?.ppid;
  }
  return null;
}

const LOOPBACK = /^(127\.|\[::1\]$|::1$|localhost$)/;
const TODAS = new Set(["*", "0.0.0.0", "[::]", "::", "[::ffff:0.0.0.0]"]);

/** Dá para abrir no navegador daqui: escuta no loopback ou em todas as interfaces. */
export function abrivel(host) {
  const h = String(host ?? "").replace(/%[^\]]*$/, "");
  return TODAS.has(h) || LOOPBACK.test(h);
}

/** O endereço que o clique abre, ou null (porta que escuta só numa interface de fora). */
export const urlDa = (p) => (p.abrivel ? `http://localhost:${p.porta}` : null);

/** A ordem dos grupos: a dos espaços do herdr, depois os de fora deles pelo nome. */
function ordenar(grupos, espacos) {
  const ordem = new Map((espacos ?? []).map((s, i) => [s.id, i]));
  const n = (g) => ordem.get(g.id) ?? Number.MAX_SAFE_INTEGER;
  return grupos.sort((a, b) => n(a) - n(b) || a.nome.localeCompare(b.nome));
}

/** As portas por espaço e quantas escutam fora dos terminais do herdr. */
export function portasPorEspaco(ouvintes, ps, terms, espacos) {
  const donos = new Map(terms.map((t) => [t.pid, t]));
  const grupos = new Map();
  let fora = 0;
  for (const o of ouvintes) {
    const t = terminalAcima(o.pid, ps.procs, donos);
    if (!t) {
      fora++;
      continue;
    }
    if (!grupos.has(t.espaco.id)) grupos.set(t.espaco.id, { ...t.espaco, portas: [] });
    grupos.get(t.espaco.id).portas.push({
      porta: o.porta, host: o.host, pid: o.pid, nome: o.nome ?? `PID ${o.pid}`, terminal: t.endereco, abrivel: abrivel(o.host),
    });
  }
  return { espacos: ordenar([...grupos.values()], espacos), fora };
}

// Soma uma árvore a partir de `raiz`, pulando pids já contados (um terminal dentro da árvore de outro).
function somarArvore(raiz, { procs, filhos }, contados) {
  const acc = { cpu: 0, rss: 0, maior: null };
  const pilha = [raiz];
  while (pilha.length) {
    const pid = pilha.pop();
    const p = procs.get(pid);
    if (!p || contados.has(pid)) continue;
    contados.add(pid);
    acc.cpu += p.cpu;
    acc.rss += p.rss;
    if (!acc.maior || p.rss > acc.maior.rss) acc.maior = { nome: base(p.comm), rss: p.rss };
    for (const k of filhos.get(pid) ?? []) pilha.push(k);
  }
  return acc;
}

const somar = (a, b) => {
  a.cpu += b.cpu;
  a.rss += b.rss;
  if (b.maior && (!a.maior || b.maior.rss > a.maior.rss)) a.maior = b.maior;
};

/** CPU (em % da máquina inteira) e memória (kB) de tudo o que roda nos terminais, por espaço, mais o próprio herdr. */
export function recursosPorEspaco(ps, terms, espacos, cores = 1) {
  const contados = new Set();
  const grupos = new Map();
  for (const t of terms) {
    const s = somarArvore(t.pid, ps, contados);
    if (!grupos.has(t.espaco.id)) grupos.set(t.espaco.id, { ...t.espaco, cpu: 0, rss: 0, maior: null, terminais: 0 });
    const g = grupos.get(t.espaco.id);
    somar(g, s);
    g.terminais++;
  }
  // A janela e os herdr-core, sem os terminais já contados.
  const herdr = { cpu: 0, rss: 0, maior: null };
  for (const p of ps.procs.values()) {
    if (/\/Herdr\.app\/Contents\/MacOS\/|herdr-core|herdr-app$/.test(p.comm)) somar(herdr, somarArvore(p.pid, ps, contados));
  }
  const pct = (cpu) => cpu / Math.max(1, cores);
  const lista = ordenar([...grupos.values()], espacos).map((g) => ({ ...g, cpu: pct(g.cpu) }));
  const total = { cpu: pct(herdr.cpu), rss: herdr.rss };
  for (const g of lista) {
    total.cpu += g.cpu;
    total.rss += g.rss;
  }
  return { espacos: lista, herdr: { ...herdr, cpu: pct(herdr.cpu) }, total };
}

/** A memória total e os núcleos desta máquina (Linux, por /proc; noutro sistema, sem total). */
export async function lerMaquina(readTextFile, plataforma) {
  if (plataforma !== "linux") return { memoria: 0, nucleos: 1 };
  const [meminfo, stat] = await Promise.all([
    readTextFile("/proc/meminfo").catch(() => null),
    readTextFile("/proc/stat").catch(() => null),
  ]);
  return { memoria: memoriaTotal(meminfo), nucleos: nucleos(stat) };
}

const AVISO_PS = "O comando ps não foi encontrado: sem ele não dá para medir CPU e memória nem ligar as portas aos espaços.";
const avisoPortas = (cmds) => `O comando ${cmds} não foi encontrado: as portas que escutam não aparecem.`;

// Roda um comando; "não subiu" volta como `{ ausente }` em vez de rejeitar.
async function tentar(exec, cmd, args) {
  try {
    return { r: await exec(cmd, args, { timeout: 5000 }) };
  } catch (e) {
    return { ausente: mensagem(e) };
  }
}

// No Linux, o `ss` (iproute2) e, sem ele, o `lsof`; no macOS, o `lsof`. Nenhum dos dois: aviso.
async function ouvintes(exec, plataforma) {
  if (plataforma === "linux") {
    const a = await tentar(exec, "ss", ["-ltnpH"]);
    if (a.r?.code === 0) return { lista: lerSs(a.r.stdout) };
    if (a.r) return { lista: [], aviso: `O ss falhou (saída ${a.r.code}): as portas que escutam não aparecem.` };
  }
  const b = await tentar(exec, "lsof", ["-nP", "-iTCP", "-sTCP:LISTEN", "-F", "pcn"]);
  if (b.r) return { lista: lerLsof(b.r.stdout) };
  return { lista: [], aviso: avisoPortas(plataforma === "linux" ? "ss (nem o lsof)" : "lsof") };
}

/**
 * Uma rodada: as portas e os recursos por espaço desta máquina, mais `avisos` (comando que falta). `portas` ou
 * `recursos` nulos dizem que aquela parte não pôde ser medida.
 */
export async function varrer({ exec, plataforma, terminais, espacos, cores }) {
  if (plataforma === "windows") {
    return { portas: null, recursos: null, avisos: ["Portas e recursos ainda não funcionam no Windows."] };
  }
  const [ps, lis] = await Promise.all([tentar(exec, "ps", ["-axo", "pid=,ppid=,pcpu=,rss=,comm="]), ouvintes(exec, plataforma)]);
  const avisos = lis.aviso ? [lis.aviso] : [];
  if (!ps.r || ps.r.code !== 0) {
    return { portas: null, recursos: null, avisos: [ps.r ? `O ps falhou (saída ${ps.r.code}).` : AVISO_PS, ...avisos] };
  }
  const tabela = lerPs(ps.r.stdout);
  const terms = terminaisDaqui(terminais, espacos);
  return {
    portas: lis.aviso ? null : portasPorEspaco(lis.lista, tabela, terms, espacos),
    recursos: recursosPorEspaco(tabela, terms, espacos, cores),
    avisos,
  };
}
