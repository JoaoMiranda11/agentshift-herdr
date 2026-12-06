// O modelo do épico (M3, D56): ler e escrever o Markdown do épico e as transições de ticket. Puro: quem grava é
// `scripts/tickets.mjs`, o único programa que muda o arquivo (o mod e o gestor o chamam).
//
// Formato (um arquivo por épico, `epicos/<pasta>/<id>.md`):
//
//   ---
//   id: login
//   titulo: Login novo
//   pasta: loja
//   fonte: local
//   criado: "2026-12-02T10:00:00.000Z"
//   ---
//
//   # Login novo
//
//   ## Instruções
//
//   ```instrucoes
//   texto livre do épico
//   ```
//
//   ## Tickets
//
//   ### t1: Tela de login
//
//   - estado: andando
//   - execucao: x1
//   - terminal: w1
//   - historico: {"quando":"…","de":"a-fazer","para":"andando","execucao":"x1"}
//
//   ```descricao
//   texto livre do ticket
//   ```
//
//   ## Propostas
//
//   - proxima: 3
//
//   ### p2: Rota da API
//
//   - depende: p1, t1
//   - criado: 2026-12-04T10:00:00.000Z
//
//   ```descricao
//   texto livre da proposta (o planejador escreveu; o gestor nunca vê)
//   ```
//
// As propostas (M7, D85) moram fora de `## Tickets`: o `resumo` (o `listar` do gestor) não as leva. Cada uma vira
// ticket só pelo clique do usuário (`aprovarProposta`, origem `planejador`). Dependência por id (`depende`): o ticket
// guarda os ids de ticket em `depende` e, enquanto a proposta de que depende não vira ticket, o id dela em
// `depende-pendente`. `proxima` é o número da próxima proposta: um id de proposta nunca volta a ser usado.
//
// A descrição e as instruções vão numa cerca mais longa que qualquer sequência de crases do texto: um texto vindo de
// fora (Entrada, Jira) não consegue fechar a cerca nem criar ticket falso. Parser tolerante: campo, seção ou linha que
// não conhece é guardado e reescrito; o que não dá para ler vira o padrão, sem erro.

export const ESTADOS = ["a-fazer", "andando", "revisao", "pronto", "bloqueado"];
export const ROTULOS = { "a-fazer": "A fazer", andando: "Andando", revisao: "Revisão", pronto: "Pronto", bloqueado: "Bloqueado" };
export const ORIGENS = ["local", "entrada", "planejador"];
/** As origens de um ticket criado direto (`ticket-novo`): "planejador" só vem de `aprovarProposta`, pelo clique. */
export const ORIGENS_DIRETAS = ["local", "entrada"];

const TRANSICOES = {
  "a-fazer": ["andando", "bloqueado"],
  andando: ["revisao", "pronto", "bloqueado", "a-fazer"],
  revisao: ["pronto", "a-fazer", "bloqueado"],
  bloqueado: ["a-fazer"],
  pronto: ["a-fazer"],
};
const COM_RELATO = ["revisao", "pronto"];
const SEM_EXECUCAO = ["a-fazer", "bloqueado"];
const MAX_HISTORICO = 10;
const MAX_TITULO = 200;
const MAX_CAMPO = 1000;
export const MAX_VOLTAS = 2;

const RE_ID = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;
const RE_CAMPO = /^- ([A-Za-z][\w-]*):(?: (.*))?$/;
const RE_TICKET = /^### ([A-Za-z0-9][A-Za-z0-9_.-]{0,63}):(?: (.*))?$/;
const RE_PROPOSTA = /^### (p\d{1,6}):(?: (.*))?$/;
const RE_FRENTE = /^([A-Za-z][\w-]*):(?: (.*))?$/;
const RE_CERCA = /^ {0,3}(`{3,}|~{3,})(.*)$/;

const CAMPOS = ["estado", "responsavel", "origem", "execucao", "terminal", "worktree", "branch", "relato", "voltas", "motivo", "desde", "depende", "depende-pendente", "proposta", "aviso"];
/** Campos de lista (ids separados por vírgula) e o nome deles no objeto. */
const LISTAS = { depende: "depende", "depende-pendente": "dependePendente" };
const MAX_DEPENDENCIAS = 32;
const RE_ID_DE_PROPOSTA = /^p\d{1,6}$/;
const FRENTE = ["id", "titulo", "pasta", "fonte", "criado"];

/** Id de épico, pasta, ticket ou execução: vira nome de arquivo, então nada de barra, ponto no começo ou vazio. */
export const idValido = (s) => typeof s === "string" && RE_ID.test(s);
/** Id de proposta: `p` e um número. */
export const idDeProposta = (s) => typeof s === "string" && RE_ID_DE_PROPOSTA.test(s);

/** "p1, t2 t3" → ["p1", "t2", "t3"] (só ids válidos, sem repetir, no máximo 32). */
export function listaDeIds(v) {
  const vistos = [];
  for (const x of (Array.isArray(v) ? v : String(v ?? "").split(/[\s,]+/))) {
    if (idValido(x) && !vistos.includes(x)) vistos.push(x);
    if (vistos.length >= MAX_DEPENDENCIAS) break;
  }
  return vistos;
}

/** Uma linha só, sem controle, aparada. */
export function linha(v, max = MAX_CAMPO) {
  return String(v ?? "")
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

const semAcento = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");

/** "A fazer", "revisão", "a_fazer" → o id do estado; null se não for estado. */
export function normalizarEstado(s) {
  const n = semAcento(String(s ?? "")).toLowerCase().trim().replace(/[\s_]+/g, "-");
  return ESTADOS.includes(n) ? n : null;
}

export const transicaoValida = (de, para) => (TRANSICOES[de] ?? []).includes(para);

/** Onde mora o relato de uma execução, relativo a `data/jsmd-herdr-mod/`. */
export const caminhoDoRelato = (epico, ticket, execucao) => `relatos/${epico}/${ticket}-${execucao}.md`;

// ---------------------------------------------------------------------------------------------------------------
// Leitura

function ticketVazio(id, titulo) {
  return {
    id, titulo, descricao: "", estado: "a-fazer", responsavel: "", origem: "local", execucao: "", terminal: "",
    worktree: "", branch: "", relato: "", voltas: 0, motivo: "", desde: "", depende: [], dependePendente: [], proposta: "", aviso: "",
    historico: [], extras: [], soltas: [],
  };
}

function propostaVazia(id, titulo) {
  return { id, titulo, descricao: "", depende: [], criado: "", aviso: "", extras: [], soltas: [] };
}

/** Separa `linhas` nas que casam `ehCabeca` fora de cerca. */
function dividir(linhas, ehCabeca) {
  const antes = [];
  const partes = [];
  let cerca = null;
  for (const l of linhas) {
    if (cerca) {
      if (fechaCerca(l, cerca)) cerca = null;
    } else {
      const m = RE_CERCA.exec(l);
      if (m) cerca = m[1];
      else if (ehCabeca(l)) {
        partes.push({ cabeca: l, linhas: [] });
        continue;
      }
    }
    (partes.length ? partes[partes.length - 1].linhas : antes).push(l);
  }
  return { antes, partes };
}

function fechaCerca(l, cerca) {
  const m = RE_CERCA.exec(l);
  return Boolean(m) && m[1][0] === cerca[0] && m[1].length >= cerca.length && m[2].trim() === "";
}

/** Tira as linhas em branco das pontas. */
function aparar(linhas) {
  let a = 0;
  let b = linhas.length;
  while (a < b && linhas[a].trim() === "") a++;
  while (b > a && linhas[b - 1].trim() === "") b--;
  return linhas.slice(a, b);
}

/** O conteúdo da primeira cerca com essa etiqueta e o resto; sem ela, `null`. */
function tirarCerca(linhas, etiqueta) {
  for (let i = 0; i < linhas.length; i++) {
    const m = RE_CERCA.exec(linhas[i]);
    if (!m || m[2].trim() !== etiqueta || m[1][0] !== "`") continue;
    let fim = i + 1;
    while (fim < linhas.length && !fechaCerca(linhas[fim], m[1])) fim++;
    return { texto: linhas.slice(i + 1, fim).join("\n"), resto: [...linhas.slice(0, i), ...linhas.slice(fim + 1)] };
  }
  return null;
}

function valorDaFrente(bruto) {
  const v = (bruto ?? "").trim();
  if (v.startsWith('"')) {
    try {
      const j = JSON.parse(v);
      if (typeof j === "string") return j;
    } catch {
      // aspas tortas: fica o texto como está
    }
  }
  return v;
}

function entradaDoHistorico(bruto) {
  let j;
  try {
    j = JSON.parse(bruto);
  } catch {
    return null;
  }
  if (!j || typeof j !== "object" || Array.isArray(j)) return null;
  const para = normalizarEstado(j.para);
  if (!para) return null;
  return historico(linha(j.quando, 40), normalizarEstado(j.de) ?? linha(j.de, 20), para, linha(j.execucao, 64), linha(j.motivo));
}

function historico(quando, de, para, execucao, motivo) {
  const h = { quando, de, para };
  if (execucao) h.execucao = execucao;
  if (motivo) h.motivo = motivo;
  return h;
}

function lerTicket(id, titulo, linhas) {
  const t = ticketVazio(id, linha(titulo, MAX_TITULO));
  const comDescricao = tirarCerca(linhas, "descricao");
  const corpo = comDescricao ? comDescricao.resto : linhas;
  const vistos = new Set();
  const soltas = [];
  let cerca = null;
  for (const l of corpo) {
    if (cerca) {
      if (fechaCerca(l, cerca)) cerca = null;
      soltas.push(l);
      continue;
    }
    const mc = RE_CERCA.exec(l);
    if (mc) {
      cerca = mc[1];
      soltas.push(l);
      continue;
    }
    const m = RE_CAMPO.exec(l);
    if (!m) {
      soltas.push(l);
      continue;
    }
    const chave = m[1];
    const valor = (m[2] ?? "").trim();
    if (chave === "historico") {
      const h = entradaDoHistorico(valor);
      if (h) t.historico.push(h);
      else t.extras.push([chave, valor]);
      continue;
    }
    if (!CAMPOS.includes(chave) || vistos.has(chave)) {
      t.extras.push([chave, valor]);
      continue;
    }
    vistos.add(chave);
    if (chave === "estado") {
      const e = normalizarEstado(valor);
      if (e) t.estado = e;
      else t.extras.push(["estado-lido", valor]);
    } else if (chave === "origem") {
      if (ORIGENS.includes(valor)) t.origem = valor;
      else t.extras.push(["origem-lida", valor]);
    } else if (LISTAS[chave]) {
      t[LISTAS[chave]] = listaDeIds(valor);
    } else if (chave === "proposta") {
      if (idDeProposta(valor)) t.proposta = valor;
      else t.extras.push(["proposta-lida", valor]);
    } else if (chave === "voltas") {
      const n = Number(valor);
      if (Number.isInteger(n) && n >= 0) t.voltas = n;
      else t.extras.push(["voltas-lidas", valor]);
    } else {
      t[chave] = linha(valor);
    }
  }
  t.historico = t.historico.slice(-MAX_HISTORICO);
  if (comDescricao) {
    t.descricao = comDescricao.texto;
    t.soltas = aparar(soltas);
  } else {
    t.descricao = aparar(soltas).join("\n").trim();
  }
  return t;
}

/**
 * Lê o texto de um épico. Nunca lança: o que não reconhece fica guardado (`extras`, `soltas`, `secoes`) e o que falta
 * vem de `padrao` ({ id, pasta }) ou fica vazio.
 */
export function ler(texto, padrao = {}) {
  const linhas = String(texto ?? "").replace(/\r\n?/g, "\n").split("\n");
  const e = {
    id: padrao.id ?? "", titulo: "", pasta: padrao.pasta ?? "", fonte: "local", criado: "", instrucoes: "",
    extrasFrente: [], intro: [], secoes: [], antesDosTickets: [], tickets: [], proximaProposta: 1, antesDasPropostas: [], propostas: [],
  };
  let corpo = linhas;
  if (linhas[0] === "---") {
    const fim = linhas.indexOf("---", 1);
    if (fim > 0) {
      for (const l of linhas.slice(1, fim)) {
        const m = RE_FRENTE.exec(l);
        if (!m) {
          if (l.trim()) e.extrasFrente.push([null, l]);
          continue;
        }
        const v = valorDaFrente(m[2]);
        if (FRENTE.includes(m[1]) && !(m[1] === "id" && !idValido(v)) && !(m[1] === "pasta" && !idValido(v))) e[m[1]] = linha(v, m[1] === "titulo" ? MAX_TITULO : MAX_CAMPO);
        else e.extrasFrente.push([m[1], (m[2] ?? "").trim()]);
      }
      corpo = linhas.slice(fim + 1);
    }
  }
  const { antes, partes } = dividir(corpo, (l) => l.startsWith("## "));
  const intro = [];
  let tituloVisto = false;
  for (const l of antes) {
    if (!tituloVisto && l.startsWith("# ")) {
      tituloVisto = true;
      if (!e.titulo) e.titulo = linha(l.slice(2), MAX_TITULO);
      continue;
    }
    intro.push(l);
  }
  e.intro = aparar(intro);
  if (!e.titulo) e.titulo = e.id;

  let instrucoesVistas = false;
  let ticketsVistos = false;
  let propostasVistas = false;
  for (const p of partes) {
    const nome = semAcento(p.cabeca.slice(3)).toLowerCase().trim();
    if (!instrucoesVistas && (nome === "instrucoes" || nome === "instrucoes do epico")) {
      instrucoesVistas = true;
      const c = tirarCerca(p.linhas, "instrucoes");
      e.instrucoes = c ? c.texto : aparar(p.linhas).join("\n").trim();
    } else if (!ticketsVistos && nome === "tickets") {
      ticketsVistos = true;
      lerTickets(e, p.linhas);
    } else if (!propostasVistas && nome === "propostas") {
      propostasVistas = true;
      lerPropostas(e, p.linhas);
    } else {
      e.secoes.push({ cabeca: p.cabeca, linhas: aparar(p.linhas) });
    }
  }
  return e;
}

function lerTickets(e, linhas) {
  const { antes, partes } = dividir(linhas, (l) => l.startsWith("### "));
  const antesDosTickets = [...antes];
  const blocos = [];
  for (const p of partes) {
    const m = RE_TICKET.exec(p.cabeca);
    if (m && idValido(m[1])) blocos.push({ id: m[1], titulo: m[2] ?? "", linhas: p.linhas });
    else if (blocos.length) blocos[blocos.length - 1].linhas.push(p.cabeca, ...p.linhas);
    else antesDosTickets.push(p.cabeca, ...p.linhas);
  }
  e.antesDosTickets = aparar(antesDosTickets);
  e.tickets = blocos.map((b) => lerTicket(b.id, b.titulo, b.linhas));
}

function lerProposta(id, titulo, linhas) {
  const p = propostaVazia(id, linha(titulo, MAX_TITULO));
  const comDescricao = tirarCerca(linhas, "descricao");
  const corpo = comDescricao ? comDescricao.resto : linhas;
  const vistos = new Set();
  const soltas = [];
  let cerca = null;
  for (const l of corpo) {
    if (cerca) {
      if (fechaCerca(l, cerca)) cerca = null;
      soltas.push(l);
      continue;
    }
    const mc = RE_CERCA.exec(l);
    if (mc) {
      cerca = mc[1];
      soltas.push(l);
      continue;
    }
    const m = RE_CAMPO.exec(l);
    if (!m) {
      soltas.push(l);
      continue;
    }
    const chave = m[1];
    const valor = (m[2] ?? "").trim();
    if (!CAMPOS_DA_PROPOSTA.includes(chave) || vistos.has(chave)) {
      p.extras.push([chave, valor]);
      continue;
    }
    vistos.add(chave);
    if (chave === "depende") p.depende = listaDeIds(valor);
    else p[chave] = linha(valor);
  }
  if (comDescricao) {
    p.descricao = comDescricao.texto;
    p.soltas = aparar(soltas);
  } else {
    p.descricao = aparar(soltas).join("\n").trim();
  }
  return p;
}

const CAMPOS_DA_PROPOSTA = ["depende", "criado", "aviso"];
const RE_PROXIMA = /^- proxima: (\d{1,6})$/;

function lerPropostas(e, linhas) {
  const { antes, partes } = dividir(linhas, (l) => l.startsWith("### "));
  const antesDasPropostas = [];
  for (const l of antes) {
    const m = RE_PROXIMA.exec(l.trim());
    if (m) e.proximaProposta = Math.max(1, Number(m[1]));
    else antesDasPropostas.push(l);
  }
  const blocos = [];
  for (const p of partes) {
    const m = RE_PROPOSTA.exec(p.cabeca);
    if (m && !blocos.some((b) => b.id === m[1])) blocos.push({ id: m[1], titulo: m[2] ?? "", linhas: p.linhas });
    else if (blocos.length) blocos[blocos.length - 1].linhas.push(p.cabeca, ...p.linhas);
    else antesDasPropostas.push(p.cabeca, ...p.linhas);
  }
  e.antesDasPropostas = aparar(antesDasPropostas);
  e.propostas = blocos.map((b) => lerProposta(b.id, b.titulo, b.linhas));
  // O contador nunca fica para trás de um id que já existe (arquivo editado à mão).
  for (const p of e.propostas) e.proximaProposta = Math.max(e.proximaProposta, Number(p.id.slice(1)) + 1);
}

// ---------------------------------------------------------------------------------------------------------------
// Escrita

/** Cerca mais longa que qualquer sequência de crases do texto. */
function cercar(etiqueta, texto) {
  let maior = 0;
  for (const m of texto.matchAll(/`+/g)) maior = Math.max(maior, m[0].length);
  const cerca = "`".repeat(Math.max(3, maior + 1));
  return [`${cerca}${etiqueta}`, ...texto.split("\n"), cerca];
}

const valorSeguroNaFrente = (v) => /^[A-Za-z0-9/][^:#"'\n]*$/.test(v) && v === v.trim();

function escreverTicket(t) {
  const out = [`### ${t.id}: ${linha(t.titulo, MAX_TITULO)}`, ""];
  for (const c of CAMPOS) {
    const v = c === "voltas" ? (t.voltas ? String(t.voltas) : "") : LISTAS[c] ? listaDeIds(t[LISTAS[c]]).join(", ") : linha(t[c]);
    if (v) out.push(`- ${c}: ${v}`);
  }
  for (const [k, v] of t.extras) out.push(v ? `- ${k}: ${v}` : `- ${k}:`);
  for (const h of t.historico) out.push(`- historico: ${JSON.stringify(h)}`);
  if (t.descricao) out.push("", ...cercar("descricao", t.descricao));
  if (t.soltas.length) out.push("", ...t.soltas);
  return out;
}

function escreverProposta(p) {
  const campos = [];
  for (const c of CAMPOS_DA_PROPOSTA) {
    const v = c === "depende" ? listaDeIds(p.depende).join(", ") : linha(p[c]);
    if (v) campos.push(`- ${c}: ${v}`);
  }
  for (const [k, v] of p.extras) campos.push(v ? `- ${k}: ${v}` : `- ${k}:`);
  const out = [`### ${p.id}: ${linha(p.titulo, MAX_TITULO)}`];
  if (campos.length) out.push("", ...campos);
  if (p.descricao) out.push("", ...cercar("descricao", p.descricao));
  if (p.soltas.length) out.push("", ...p.soltas);
  return out;
}

/** O texto do épico. `ler(escrever(e))` devolve `e`. */
export function escrever(e) {
  const out = ["---"];
  for (const k of FRENTE) {
    const v = linha(e[k], k === "titulo" ? MAX_TITULO : MAX_CAMPO);
    if (v) out.push(`${k}: ${valorSeguroNaFrente(v) ? v : JSON.stringify(v)}`);
  }
  for (const [k, v] of e.extrasFrente) out.push(k === null ? v : v ? `${k}: ${v}` : `${k}:`);
  out.push("---", "", `# ${linha(e.titulo, MAX_TITULO)}`);
  if (e.intro.length) out.push("", ...e.intro);
  if (e.instrucoes) out.push("", "## Instruções", "", ...cercar("instrucoes", e.instrucoes));
  for (const s of e.secoes) {
    out.push("", s.cabeca);
    if (s.linhas.length) out.push("", ...s.linhas);
  }
  out.push("", "## Tickets");
  if (e.antesDosTickets.length) out.push("", ...e.antesDosTickets);
  for (const t of e.tickets) out.push("", ...escreverTicket(t));
  const propostas = e.propostas ?? [];
  if (propostas.length || (e.proximaProposta ?? 1) > 1 || e.antesDasPropostas?.length) {
    out.push("", "## Propostas", "", `- proxima: ${e.proximaProposta ?? 1}`);
    if (e.antesDasPropostas?.length) out.push("", ...e.antesDasPropostas);
    for (const p of propostas) out.push("", ...escreverProposta(p));
  }
  return out.join("\n") + "\n";
}

// ---------------------------------------------------------------------------------------------------------------
// Criação

export function novoEpico({ id, titulo, pasta, instrucoes = "", fonte = "local", agora }) {
  return {
    id, titulo: linha(titulo, MAX_TITULO) || id, pasta, fonte: linha(fonte) || "local", criado: agora ?? "",
    instrucoes: String(instrucoes ?? "").replace(/\r\n?/g, "\n").trim(),
    extrasFrente: [], intro: [], secoes: [], antesDosTickets: [], tickets: [], proximaProposta: 1, antesDasPropostas: [], propostas: [],
  };
}

/** Troca as instruções do épico (as do usuário; vazio tira). Devolve `{ epico, mudou }`. */
export function definirInstrucoes(e, instrucoes) {
  const novo = String(instrucoes ?? "").replace(/\r\n?/g, "\n").trim();
  if (novo === e.instrucoes) return { epico: e, mudou: false };
  return { epico: { ...e, instrucoes: novo }, mudou: true };
}

/** Troca o título do épico (o id e o arquivo ficam). Vazio é erro. Devolve `{ epico, mudou }` ou `{ erro }`. */
export function definirTitulo(e, titulo) {
  const novo = linha(titulo, MAX_TITULO);
  if (!novo) return { erro: "título vazio" };
  if (novo === e.titulo) return { epico: e, mudou: false };
  return { epico: { ...e, titulo: novo }, mudou: true };
}

function proximoId(e) {
  let maior = 0;
  for (const t of e.tickets) {
    const m = /^t(\d+)$/.exec(t.id);
    if (m) maior = Math.max(maior, Number(m[1]));
  }
  return `t${maior + 1}`;
}

/** Ticket novo em "a fazer". Devolve `{ epico, ticket }` ou `{ erro }`. */
export function novoTicket(e, { titulo, descricao = "", origem = "local", responsavel = "", agora = "" }) {
  const tit = linha(titulo, MAX_TITULO);
  if (!tit) return { erro: "o ticket precisa de título" };
  if (origem === "planejador") return { erro: "a origem planejador só vem de aprovar uma proposta (o clique do usuário na janela)" };
  if (!ORIGENS_DIRETAS.includes(origem)) return { erro: `origem desconhecida: ${origem} (use ${ORIGENS_DIRETAS.join(" ou ")})` };
  const t = ticketVazio(proximoId(e), tit);
  t.descricao = String(descricao ?? "").replace(/\r\n?/g, "\n").trim();
  t.origem = origem;
  t.responsavel = linha(responsavel);
  t.desde = agora;
  return { epico: { ...e, tickets: [...e.tickets, t] }, ticket: t };
}

// ---------------------------------------------------------------------------------------------------------------
// Propostas (M7, D85). O planejador propõe; cada proposta vira ticket só pelo clique do usuário, uma por uma.

const MAX_PROPOSTAS = 200;

/**
 * Onde aponta um id de dependência: `{ tipo: "proposta", id }` (proposta viva), `{ tipo: "ticket", id }` (ticket, ou a
 * proposta que já virou esse ticket: o ticket guarda `proposta`), ou null (não existe, ou foi descartada).
 */
export function resolverDependencia(e, id) {
  if ((e.propostas ?? []).some((p) => p.id === id)) return { tipo: "proposta", id };
  if (e.tickets.some((t) => t.id === id)) return { tipo: "ticket", id };
  const virou = idDeProposta(id) ? e.tickets.find((t) => t.proposta === id) : null;
  return virou ? { tipo: "ticket", id: virou.id } : null;
}

/** Proposta nova (do planejador). `depende`: ids de propostas ou de tickets que já existem. Devolve `{ epico, proposta }` ou `{ erro }`. */
export function novaProposta(e, { titulo, descricao = "", depende = [], agora = "" }) {
  const tit = linha(titulo, MAX_TITULO);
  if (!tit) return { erro: "a proposta precisa de título" };
  const propostas = e.propostas ?? [];
  if (propostas.length >= MAX_PROPOSTAS) return { erro: `o épico já tem ${propostas.length} propostas esperando: aprove ou descarte antes de propor mais` };
  const brutos = Array.isArray(depende) ? depende : String(depende ?? "").split(/[\s,]+/).filter(Boolean);
  const invalidos = brutos.filter((x) => !idValido(x));
  if (invalidos.length) return { erro: `dependência inválida: ${invalidos.join(", ")}` };
  // Cortar calado deixaria o ticket começar com dependência que não está pronta: acima do teto, recusa.
  if (new Set(brutos).size > MAX_DEPENDENCIAS) return { erro: `dependências demais (${new Set(brutos).size}; no máximo ${MAX_DEPENDENCIAS}): divida a proposta` };
  const deps = [];
  for (const id of listaDeIds(brutos)) {
    const r = resolverDependencia(e, id);
    if (!r) return { erro: `a dependência ${id} não existe no épico ${e.id} (use o id de uma proposta ou de um ticket que já existe)` };
    if (!deps.includes(r.id)) deps.push(r.id);
  }
  const n = Math.max(1, e.proximaProposta ?? 1);
  const p = propostaVazia(`p${n}`, tit);
  p.descricao = String(descricao ?? "").replace(/\r\n?/g, "\n").trim();
  p.depende = deps;
  p.criado = agora;
  return { epico: { ...e, proximaProposta: n + 1, propostas: [...propostas, p] }, proposta: p };
}

/**
 * Aprova a proposta: vira ticket "a fazer" com `origem: planejador`. As dependências que já são ticket vão em
 * `depende`; as que ainda são proposta ficam em `depende-pendente` e se ligam quando ela virar ticket. Quem esperava
 * por esta proposta (ticket pendente ou outra proposta) passa a apontar o ticket novo. Devolve `{ epico, ticket }` ou
 * `{ erro }`.
 */
export function aprovarProposta(e, id, { agora = "" } = {}) {
  const propostas = e.propostas ?? [];
  const p = propostas.find((x) => x.id === id);
  if (!p) return { erro: `a proposta ${id} não existe no épico ${e.id}` };
  const depende = [];
  const pendente = [];
  for (const d of p.depende) {
    const r = resolverDependencia(e, d);
    if (r?.tipo === "ticket") depende.includes(r.id) || depende.push(r.id);
    else if (r?.tipo === "proposta") pendente.includes(r.id) || pendente.push(r.id);
  }
  const t = ticketVazio(proximoId(e), linha(p.titulo, MAX_TITULO));
  t.descricao = p.descricao;
  t.origem = "planejador";
  t.proposta = p.id;
  t.depende = depende;
  t.dependePendente = pendente;
  t.aviso = p.aviso;
  t.desde = agora;
  const tickets = e.tickets.map((x) => (x.dependePendente.includes(id)
    ? { ...x, dependePendente: x.dependePendente.filter((d) => d !== id), depende: listaDeIds([...x.depende, t.id]) }
    : x));
  const restantes = propostas.filter((x) => x.id !== id).map((x) => (x.depende.includes(id)
    ? { ...x, depende: listaDeIds(x.depende.map((d) => (d === id ? t.id : d))) }
    : x));
  return { epico: { ...e, tickets: [...tickets, t], propostas: restantes }, ticket: t };
}

/**
 * Descarta a proposta (some do épico). Quem dependia dela (ticket pendente ou outra proposta) perde a dependência e
 * ganha um aviso na linha. Devolve `{ epico, avisados }` (ids) ou `{ erro }`.
 */
export function descartarProposta(e, id) {
  const propostas = e.propostas ?? [];
  if (!propostas.some((x) => x.id === id)) return { erro: `a proposta ${id} não existe no épico ${e.id}` };
  const aviso = `a dependência ${id} foi descartada antes de virar ticket`;
  const avisados = [];
  const tickets = e.tickets.map((x) => {
    if (!x.dependePendente.includes(id)) return x;
    avisados.push(x.id);
    return { ...x, dependePendente: x.dependePendente.filter((d) => d !== id), aviso };
  });
  const restantes = propostas.filter((x) => x.id !== id).map((x) => {
    if (!x.depende.includes(id)) return x;
    avisados.push(x.id);
    return { ...x, depende: x.depende.filter((d) => d !== id), aviso };
  });
  return { epico: { ...e, tickets, propostas: restantes }, avisados };
}

/**
 * As dependências do ticket que ainda não estão em "pronto": `[{ id, estado }]` (`estado: "proposta"` para a pendente;
 * `"sumiu"` para o id que não é ticket do épico).
 */
export function dependenciasAbertas(e, ticket) {
  const abertas = [];
  for (const id of ticket?.depende ?? []) {
    const d = e.tickets.find((t) => t.id === id);
    // Um id que não é ticket (apagado à mão, digitado errado) não conta como pronto.
    if (!d) abertas.push({ id, estado: "sumiu" });
    else if (d.estado !== "pronto") abertas.push({ id, estado: d.estado });
  }
  for (const id of ticket?.dependePendente ?? []) abertas.push({ id, estado: "proposta" });
  return abertas;
}

// ---------------------------------------------------------------------------------------------------------------
// Transições. Cada uma devolve `{ epico, mudou }` (épico novo; o de entrada não muda) ou `{ erro }`.

function comTicket(e, id) {
  const i = e.tickets.findIndex((t) => t.id === id);
  if (i < 0) return { erro: `o ticket ${id} não existe no épico ${e.id}` };
  return { i, t: { ...e.tickets[i], historico: [...e.tickets[i].historico] } };
}

const trocar = (e, i, t) => ({ ...e, tickets: e.tickets.map((x, j) => (j === i ? t : x)) });

function transitar(t, para, { agora, execucao = t.execucao, motivo = "" }) {
  t.historico = [...t.historico, historico(agora ?? "", t.estado, para, execucao, linha(motivo))].slice(-MAX_HISTORICO);
  t.estado = para;
  t.desde = agora ?? "";
  t.motivo = linha(motivo);
}

/** a fazer → andando, com o id de execução. Uma execução por ticket: outra execução é recusada; a mesma, sem efeito. */
export function iniciar(e, id, { execucao, terminal, worktree, branch, responsavel, agora }) {
  if (!idValido(execucao)) return { erro: `execução inválida: ${JSON.stringify(execucao ?? "")}` };
  const term = linha(terminal);
  if (!term) return { erro: "falta o terminal da execução" };
  const achado = comTicket(e, id);
  if (achado.erro) return achado;
  const { i, t } = achado;
  if (t.estado === "andando") {
    if (t.execucao === execucao) return { epico: e, mudou: false };
    return { erro: `o ticket ${id} já tem execução viva (${t.execucao || "sem id"}, terminal ${t.terminal || "?"}); reconcilie antes` };
  }
  if (t.estado !== "a-fazer") return { erro: `o ticket ${id} está ${t.estado}; só começa de a-fazer` };
  // Dependência que não está pronta segura o ticket (M7): o gestor que ignorar a orientação é recusado aqui, antes de
  // lançar o trabalhador (o protocolo registra antes de lançar).
  const abertas = dependenciasAbertas(e, t);
  if (abertas.length) {
    const palavra = (d) => (d.estado === "proposta" ? "proposta ainda não aprovada" : d.estado === "sumiu" ? "não existe no épico" : d.estado);
    return { erro: `o ticket ${id} depende de ${abertas.map((d) => `${d.id} (${palavra(d)})`).join(", ")}: só começa quando todas estiverem em pronto` };
  }
  transitar(t, "andando", { agora, execucao });
  t.aviso = "";
  t.execucao = execucao;
  t.terminal = term;
  t.relato = "";
  if (worktree !== undefined && linha(worktree)) t.worktree = linha(worktree);
  if (branch !== undefined && linha(branch)) t.branch = linha(branch);
  if (responsavel !== undefined && linha(responsavel)) t.responsavel = linha(responsavel);
  return { epico: trocar(e, i, t), mudou: true };
}

/** Aponta o relato da execução corrente (o arquivo já foi gravado por quem chama). Repetir não muda nada. */
export function registrarRelato(e, id, { execucao }) {
  const achado = comTicket(e, id);
  if (achado.erro) return achado;
  const { i, t } = achado;
  // Pronto é fim: um relato novo (repetido ou atrasado) não reescreve o resultado que o gestor já aceitou.
  if (t.estado === "pronto") return { erro: `o ticket ${id} já está pronto: o relato não muda mais` };
  if (!t.execucao || t.execucao !== execucao) {
    return { erro: `a execução ${execucao} não é a corrente do ticket ${id} (${t.execucao || "nenhuma"}, estado ${t.estado})` };
  }
  const caminho = caminhoDoRelato(e.id, t.id, execucao);
  if (t.relato === caminho) return { epico: e, mudou: false };
  t.relato = caminho;
  return { epico: trocar(e, i, t), mudou: true };
}

/**
 * Muda o estado. `temRelato`: o relato da execução corrente está gravado (quem chama confere o arquivo). Revisão e
 * pronto exigem relato. Com `execucao`, só move se ela for a corrente (trabalhador velho não mexe no ticket).
 */
export function mover(e, id, { para: bruto, execucao, motivo, temRelato, agora }) {
  const para = normalizarEstado(bruto);
  if (!para) return { erro: `estado desconhecido: ${bruto} (use ${ESTADOS.join(", ")})` };
  const achado = comTicket(e, id);
  if (achado.erro) return achado;
  const { i, t } = achado;
  if (execucao !== undefined && execucao !== t.execucao) {
    return { erro: `a execução ${execucao} não é a corrente do ticket ${id} (${t.execucao || "nenhuma"})` };
  }
  if (para === t.estado) return { epico: e, mudou: false };
  if (para === "andando") return { erro: "para andar, use iniciar (com o id de execução)" };
  if (!transicaoValida(t.estado, para)) return { erro: `transição inválida: ${t.estado} → ${para}` };
  if (COM_RELATO.includes(para)) {
    if (!t.execucao || !temRelato) return { erro: `o ticket ${id} não tem relato gravado da execução corrente; use relatar antes de ${para}` };
    t.relato = caminhoDoRelato(e.id, t.id, t.execucao);
  }
  const de = t.estado;
  transitar(t, para, { agora, motivo });
  if (SEM_EXECUCAO.includes(para)) {
    t.execucao = "";
    t.terminal = "";
    t.relato = "";
  }
  if (de === "bloqueado" && para === "a-fazer") t.voltas = 0;
  return { epico: trocar(e, i, t), mudou: true };
}

// ---------------------------------------------------------------------------------------------------------------
// Reconciliação com os terminais do `hc` e as worktrees

const vivo = (term) => term && typeof term === "object" && term.state !== "finished" && typeof term.exit_code !== "number";
const semBarraNoFim = (p) => (p.length > 1 ? p.replace(/\/+$/, "") : p);

/**
 * Confere o épico com o que está vivo. `terminais`: a lista de `hc ls --json` (ou `terminals()`, com `labels`);
 * `worktrees`: caminhos existentes (ou null para não conferir); `relatosGravados`: Set de "<ticket>-<execucao>" com
 * arquivo de relato. Ticket andando com terminal morto: com relato vai a revisão; sem relato volta a fazer (ou
 * bloqueado depois de `maxVoltas` voltas). Execução que ficou registrada fora de "andando" é limpa. Devolve
 * `{ epico, mudancas, orfaos }`; `orfaos` são terminais vivos com o rótulo deste épico que nenhum ticket andando usa.
 */
export function reconciliar(e, { terminais, worktrees = null, relatosGravados, maxVoltas = MAX_VOLTAS, agora }) {
  const vivos = new Set();
  for (const term of terminais) {
    if (!vivo(term)) continue;
    if (typeof term.address === "string") vivos.add(term.address);
    if (typeof term.name === "string") vivos.add(term.name);
  }
  const wts = worktrees ? new Set(worktrees.map(semBarraNoFim)) : null;
  const mudancas = [];
  const tickets = e.tickets.map((orig) => {
    const t = { ...orig, historico: [...orig.historico] };
    const de = t.estado;
    let motivo = "";
    if (t.estado === "andando" && !(t.terminal && vivos.has(t.terminal))) {
      const terminal = t.terminal || "?";
      if (t.execucao && relatosGravados.has(`${t.id}-${t.execucao}`)) {
        motivo = `o terminal ${terminal} terminou com relato`;
        t.relato = caminhoDoRelato(e.id, t.id, t.execucao);
        transitar(t, "revisao", { agora, motivo });
      } else {
        const n = t.voltas + 1;
        const para = t.voltas >= maxVoltas ? "bloqueado" : "a-fazer";
        motivo = para === "bloqueado" ? `o terminal ${terminal} sumiu sem relato; voltou ${n} vezes` : `o terminal ${terminal} sumiu sem relato`;
        transitar(t, para, { agora, motivo });
        t.voltas = n;
        t.execucao = "";
        t.terminal = "";
        t.relato = "";
      }
    }
    if (SEM_EXECUCAO.includes(t.estado) && (t.execucao || t.terminal || t.relato)) {
      if (!motivo) motivo = "execução órfã limpa";
      t.execucao = "";
      t.terminal = "";
      t.relato = "";
    }
    if (wts && SEM_EXECUCAO.includes(t.estado) && t.worktree && !wts.has(semBarraNoFim(t.worktree))) {
      if (!motivo) motivo = `a worktree ${t.worktree} não existe mais`;
      t.worktree = "";
      t.branch = "";
    }
    if (!motivo) return orig;
    mudancas.push({ ticket: t.id, de, para: t.estado, motivo });
    return t;
  });
  const novo = mudancas.length ? { ...e, tickets } : e;
  const emUso = new Set();
  const execucoesVivas = new Set();
  for (const t of novo.tickets) {
    if (t.estado !== "andando") continue;
    if (t.terminal) emUso.add(t.terminal);
    if (t.execucao) execucoesVivas.add(t.execucao);
  }
  const orfaos = [];
  for (const term of terminais) {
    if (!vivo(term) || !term.labels || term.labels["jsmd-herdr.epico"] !== e.id) continue;
    // O gestor e o planejador não usam ticket e não são órfãos.
    if (term.labels["jsmd-herdr.papel"] === "gestor" || term.labels["jsmd-herdr.papel"] === "planejador") continue;
    const exec = term.labels["jsmd-herdr.execucao"];
    if (emUso.has(term.address) || emUso.has(term.name) || (exec && execucoesVivas.has(exec))) continue;
    orfaos.push(term.address ?? term.name);
  }
  return { epico: novo, mudancas, orfaos };
}

// ---------------------------------------------------------------------------------------------------------------
// Leitura para a vista e o gestor

/** O que a vista e o gestor leem: tudo menos descrição, instruções e o que não é do modelo. */
export function resumoDoTicket(t) {
  const { descricao: _d, extras: _x, soltas: _s, historico: h, ...resto } = t;
  return { ...resto, historico: h };
}

/** O resumo do épico (o `listar`): sem descrições, sem o texto das instruções (só se há) e SEM as propostas (M7). */
export function resumo(e) {
  return {
    id: e.id, titulo: e.titulo, pasta: e.pasta, fonte: e.fonte, criado: e.criado, temInstrucoes: Boolean(e.instrucoes),
    tickets: e.tickets.map(resumoDoTicket),
  };
}

/** A linha de uma proposta para a janela (sem a descrição). */
export function resumoDaProposta(p) {
  return { id: p.id, titulo: p.titulo, depende: [...p.depende], criado: p.criado, aviso: p.aviso };
}
