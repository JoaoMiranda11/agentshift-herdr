// Um programa parado no diálogo de confiança da pasta, achado pela tela na subida (D77). O codex não informa estado
// nesse diálogo (pesquisa 2.5): o `hc` o vê sem `status`, sem `reported` e sem turno, e o `hc wait` da subida só volta
// no tempo esgotado. A exceção do D77: o mod pode ler a tela dele (`hc read`) SÓ na subida, até ele sair do diálogo;
// depois o relato segue por arquivo. Puro: recebe os terminais (a forma do `terminals()` do herdr) e decide.
//
// Que programas se leem e como o diálogo se reconhece vem dos plugins (`confianca` no contrato, `lib/plugins.js`): o
// do codex traz o `lerDialogo` dele. O claude é do núcleo e tem a regra aqui (`REGRA_DO_CLAUDE`): ele informa `blocked`
// no diálogo (`hc get`: `{state: "blocked", kind: "permission", msg: "trust this folder"}`, `turn: 0`; fatia P,
// pesquisa 6.25), então o candidato dele é o bloqueado sem turno, e a tela diz se o bloqueio é o diálogo.
//
// Estado em `shared` (`agentshift.confianca`): `{ v: 1, terminais: { [endereco]: { desde } } }`, só os terminais
// achados no diálogo. As teclas que confiam não se guardam: quem responde relê a tela na hora (`lerDialogo`).
import { lerDialogoDoClaude } from "./dialogo-de-confianca.js";
import { igual } from "./igual.js";
import { registro } from "./registro.js";

export const CHAVE = "agentshift.confianca";
/** Por quanto tempo, desde que o mod viu o programa na subida, ele ainda lê a tela procurando o diálogo (ms). */
export const PRAZO_DA_SUBIDA_MS = 30_000;
/** Intervalo entre duas leituras da tela do mesmo terminal na subida (ms; o orçamento não deixa menos de 1 s). */
export const INTERVALO_MS = 2_000;
/**
 * Uma leitura que não volta nesse tempo vence e a próxima sai (ms): a cópia que a começou pode ter sido descartada,
 * ou uma recarga largou a tarefa (pesquisa 6.10).
 */
export const PRAZO_DA_LEITURA_MS = 10_000;
/**
 * Teto pela criação do terminal (ms): depois disso, nunca mais se lê, nem com a memória perdida (recarga do mod,
 * terminal que some da lista por um instante). Cobre o codex que subiu com a janela escondida e é visto depois.
 */
export const TETO_DESDE_A_CRIACAO_MS = 5 * 60_000;
const ehObjeto = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const base = (s) => String(s ?? "").split("/").pop();

const CASCAS = new Set(["bash", "sh", "zsh", "fish", "dash"]);
/**
 * O programa que o argv roda. O `terminal.open` do herdr-app embrulha o argv numa casca (medido na 0.1.20):
 * `["/bin/bash", "-ic", "\"$@\"; exec \"$0\" -i", "/bin/bash", <programa>, ...]`; aí o programa é o quinto.
 */
function programaDoArgv(argv) {
  if (!Array.isArray(argv) || !argv.length) return "";
  if (CASCAS.has(base(argv[0])) && /^-[a-z]*c$/.test(String(argv[1] ?? "")) && String(argv[2] ?? "").includes('"$@"')) return base(argv[4]);
  return base(argv[0]);
}

/**
 * A regra do claude, do núcleo. `estado`: o que o programa informa no diálogo (o codex não informa nada: sem `estado`,
 * o candidato é o terminal sem estado; o claude informa `blocked`). Medido no claude 2.1.332: "Is this a project you
 * created or one you trust?", "❯ No, exit" marcada e "Yes, I trust this folder" embaixo (seta para baixo e Enter).
 */
export const REGRA_DO_CLAUDE = Object.freeze({ programa: "claude", plugin: null, lerDialogo: lerDialogoDoClaude, folga: 0, orientacoes: "", estado: "blocked" });

/** As regras de confiança: a do claude (núcleo) e as dos plugins instalados (o codex). */
const regras = () => [REGRA_DO_CLAUDE, ...registro().confianca.filter((c) => c.programa !== REGRA_DO_CLAUDE.programa)];

/** Os programas cujo diálogo de confiança se lê pela tela: o claude e os dos plugins instalados (o codex). */
export const programasLidos = () => regras().map((c) => c.programa);

/** A regra de confiança do programa (do núcleo ou do plugin dele), ou null. */
export const regraDe = (programa) => regras().find((c) => c.programa === programa) ?? null;

/**
 * Qual dos `programas` o terminal roda AGORA, ou null. Com o processo da frente informado, só ele decide (o programa
 * que saiu e devolveu a casca não conta mais); sem ele, o programa do herdr ou o argv, embrulhado ou não.
 */
export function programaDoTerminal(t, programas) {
  if (!ehObjeto(t)) return null;
  const lista = Array.isArray(programas) ? programas : [];
  if (typeof t.foreground?.name === "string" && t.foreground.name) return lista.includes(t.foreground.name) ? t.foreground.name : null;
  if (lista.includes(t.program?.key)) return t.program.key;
  const doArgv = programaDoArgv(t.argv);
  return lista.includes(doArgv) ? doArgv : null;
}

/** O terminal roda o codex agora. */
export const ehCodex = (t) => programaDoTerminal(t, ["codex"]) === "codex";

const statusDe = (t) => (typeof t?.status === "string" ? t.status : t?.status?.state ?? null);

/**
 * Vivo e sem turno, ainda na subida (o diálogo de confiança, se houver, está aqui): sem estado informado (o codex) ou,
 * com a `regra` de um programa que informa estado no diálogo, nesse estado (o claude, `blocked`).
 */
export function naSubida(t, regra = null) {
  if (!ehObjeto(t)) return false;
  const vivo = (t.state === undefined || t.state === "live") && typeof t.exit_code !== "number";
  if (!vivo || (typeof t.turn === "number" ? t.turn : 0) !== 0) return false;
  if (regra?.estado) return statusDe(t) === regra.estado;
  return t.status == null && t.reported !== true;
}

/**
 * Quem o mod pode ler: um terminal na subida que roda um programa com regra de confiança (`programas`: os nomes; o
 * padrão são o claude e os dos plugins instalados).
 */
export function candidato(t, programas = programasLidos()) {
  const lista = Array.isArray(programas) ? programas : programasLidos(); // `filter(candidato)` passa o índice aqui
  const programa = lista.length > 0 ? programaDoTerminal(t, lista) : null;
  return programa !== null && naSubida(t, regraDe(programa));
}

/** O estado normalizado (o que não reconhece, ignora); o mesmo objeto se já estava normalizado. */
export function lerConfianca(raw) {
  /** @type {Record<string, { desde: number }>} */
  const terminais = {};
  if (ehObjeto(raw) && raw.v === 1 && ehObjeto(raw.terminais)) {
    for (const [endereco, e] of Object.entries(raw.terminais)) {
      if (!endereco || !ehObjeto(e)) continue;
      terminais[endereco] = { desde: Number.isFinite(e.desde) ? e.desde : 0 };
    }
  }
  const lido = { v: 1, terminais };
  return igual(raw, lido) ? raw : lido;
}

/** Marca o terminal como parado no diálogo. */
export function comDialogo(raw, endereco, { desde }) {
  const e = lerConfianca(raw);
  return lerConfianca({ v: 1, terminais: { ...e.terminais, [endereco]: { desde } } });
}

/** Tira o terminal. */
export function semDialogo(raw, endereco) {
  const { [endereco]: _fora, ...resto } = lerConfianca(raw).terminais;
  return { v: 1, terminais: resto };
}

/**
 * Tira quem não é mais candidato (informou estado, andou um turno, terminou, a casca voltou à frente no mesmo
 * endereço) ou sumiu da lista. Devolve o mesmo objeto (normalizado) se nada mudou.
 */
export function limparConfianca(raw, terminais, programas = programasLidos()) {
  const e = lerConfianca(raw);
  const porEndereco = new Map((terminais ?? []).filter(ehObjeto).map((t) => [t.address, t]));
  const fica = Object.keys(e.terminais).filter((k) => candidato(porEndereco.get(k), programas));
  if (fica.length === Object.keys(e.terminais).length) return e;
  return { v: 1, terminais: Object.fromEntries(fica.map((k) => [k, e.terminais[k]])) };
}

/**
 * Quem ler agora. `memoria`: Map endereço → { primeiro, ultima, lendoDesde, desistiu } (da ponte, uma para o mod
 * todo); atualizada aqui (entra quem apareceu, quem vai ser lido ganha `ultima`, sai quem não está mais na subida,
 * desiste quem passou do prazo ou do teto). Quem começa a ler marca `lendoDesde`; uma leitura que não voltou em
 * `PRAZO_DA_LEITURA_MS` deixa de contar. `estado`: o normalizado (quem já está no diálogo não se lê mais). Devolve
 * `{ ler, esperar }`: `esperar` = ainda há candidato na subida dentro do prazo, e vale olhar de novo depois do intervalo.
 * @param {Map<string, { primeiro: number, ultima: number | null, lendoDesde: number | null, desistiu: boolean }>} memoria
 */
export function planejarLeituras(memoria, terminais, estado, agora, programas = programasLidos()) {
  const vivos = new Set();
  const ler = [];
  let esperar = false;
  for (const t of terminais ?? []) {
    if (!candidato(t, programas) || typeof t.address !== "string") continue;
    vivos.add(t.address);
    if (estado?.terminais?.[t.address]) continue;
    let m = memoria.get(t.address);
    if (!m) memoria.set(t.address, (m = { primeiro: agora, ultima: null, lendoDesde: null, desistiu: false }));
    if (m.desistiu) continue;
    const passouDoTeto = Number.isFinite(t.created_ms) && agora - t.created_ms > TETO_DESDE_A_CRIACAO_MS;
    if (agora - m.primeiro > PRAZO_DA_SUBIDA_MS || passouDoTeto) {
      m.desistiu = true;
      continue;
    }
    esperar = true;
    const lendo = m.lendoDesde != null && agora - m.lendoDesde < PRAZO_DA_LEITURA_MS;
    if (!lendo && (m.ultima === null || agora - m.ultima >= INTERVALO_MS)) {
      m.ultima = agora;
      ler.push(t.address);
    }
  }
  for (const k of [...memoria.keys()]) if (!vivos.has(k)) memoria.delete(k);
  return { ler, esperar };
}
