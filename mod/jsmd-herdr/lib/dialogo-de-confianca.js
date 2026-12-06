// O diálogo de confiança da pasta na tela de um programa (D77): é a pergunta de confiança, e que teclas escolhem a opção
// de confiar a partir da marcada. Puro. Serve ao codex (plugin `codex`, medido na pesquisa 6.12: "Trust this folder?",
// "› 1. Trust and continue" já marcada, o Enter confia) e ao claude (regra do núcleo, `lib/confianca.js`: "Do you trust
// the files in this folder?" ou "Is this a project you created or one you trust?", "Yes, I trust this folder"; a tela
// gravada está em `test/fixtures/claude/`).

const PERGUNTA = /trust (this|the files in this) folder|do you trust|project you created or one you trust/i;
const OPCAO = /^\s*([›>❯▶»])?\s*(\d{1,2})[.)]\s+(.+?)\s*$/;
const MARCADA = /^\s*[›>❯▶»]\s+(\S.*?)\s*$/;
const CONFIA = /\btrust\b|\byes\b/i;
const RECUSA = /\b(no|back|exit|quit|cancel|don'?t)\b/i;
/** Opção sem número é uma linha curta (as do claude têm ~25 caracteres); parágrafo não é opção. */
const OPCAO_CURTA = 60;

/**
 * As opções numeradas (`1. Trust and continue`, a do codex), ou, sem nenhuma, o bloco de linhas curtas em volta da
 * marcada (`❯ No, exit` / `Yes, I trust this folder`, a do claude 2.1.332). Sem número, só valem duas opções ou mais e
 * com a pergunta de confiança FORA delas (o prompt do usuário que cita a pergunta não conta).
 * @returns {{ marcada: boolean, texto: string }[]}
 */
function opcoesDe(linhas) {
  const numeradas = [];
  for (const linha of linhas) {
    const m = OPCAO.exec(linha);
    if (m) numeradas.push({ marcada: Boolean(m[1]), texto: m[3] });
  }
  if (numeradas.length) return numeradas;
  const i = linhas.findIndex((l) => MARCADA.test(l));
  if (i < 0) return [];
  const curta = (l) => l.trim() !== "" && l.trim().length <= OPCAO_CURTA;
  let ini = i;
  let fim = i;
  while (ini > 0 && curta(linhas[ini - 1]) && !MARCADA.test(linhas[ini - 1])) ini--;
  while (fim < linhas.length - 1 && curta(linhas[fim + 1]) && !MARCADA.test(linhas[fim + 1])) fim++;
  if (fim === ini || !curta(linhas[i])) return [];
  const fora = [...linhas.slice(0, ini), ...linhas.slice(fim + 1)].join("\n");
  if (!PERGUNTA.test(fora)) return [];
  return linhas.slice(ini, fim + 1).map((l, k) => ({ marcada: ini + k === i, texto: (MARCADA.exec(l)?.[1] ?? l).trim() }));
}

/**
 * O diálogo de confiança na tela, ou null. Devolve as teclas que escolhem a opção de confiar a partir da marcada
 * (setas e Enter) e o texto dela. Sem pergunta de confiança, sem opções ou sem opção de confiar: null.
 * @param {string | null | undefined} texto
 * @returns {{ teclas: string[], opcao: string } | null}
 */
export function lerDialogo(texto) {
  if (typeof texto !== "string" || !PERGUNTA.test(texto)) return null;
  const opcoes = opcoesDe(texto.split(/\r?\n/));
  if (!opcoes.length) return null;
  const alvo = opcoes.findIndex((o) => CONFIA.test(o.texto) && !RECUSA.test(o.texto));
  if (alvo < 0) return null;
  const marcada = Math.max(0, opcoes.findIndex((o) => o.marcada));
  const passos = alvo - marcada;
  const setas = Array.from({ length: Math.abs(passos) }, () => (passos > 0 ? "down" : "up"));
  return { teclas: [...setas, "enter"], opcao: opcoes[alvo].texto };
}

const CONFIA_NA_PASTA = /trust this folder/i;
/** Quantas linhas acima das opções a pergunta pode estar (na tela medida, 7: a pergunta, o aviso e o "Security guide"). */
const PERGUNTA_ACIMA = 8;

/**
 * O diálogo de confiança do claude, só no formato medido (claude 2.1.332, pesquisa 6.25): opções SEM número em volta da
 * marcada, a de confiar dizendo "trust this folder" e a pergunta nas `PERGUNTA_ACIMA` linhas logo acima delas. Opção
 * numerada recusa: o pedido de permissão de ferramenta do claude é numerado ("❯ 1. Yes"), e o comando ou o diff dele
 * pode citar a frase de confiança; o Enter ali aprovaria a ferramenta. Devolve o mesmo que `lerDialogo`, ou null.
 * @param {string | null | undefined} texto
 * @returns {{ teclas: string[], opcao: string } | null}
 */
export function lerDialogoDoClaude(texto) {
  if (typeof texto !== "string") return null;
  const linhas = texto.split(/\r?\n/);
  if (linhas.some((l) => OPCAO.test(l))) return null;
  const i = linhas.findIndex((l) => MARCADA.test(l));
  if (i < 0) return null;
  let ini = i;
  while (ini > 0 && linhas[ini - 1].trim() !== "" && linhas[ini - 1].trim().length <= OPCAO_CURTA) ini--;
  const acima = linhas.slice(Math.max(0, ini - PERGUNTA_ACIMA), ini).join("\n");
  if (!PERGUNTA.test(acima)) return null;
  const d = lerDialogo(texto);
  return d && CONFIA_NA_PASTA.test(d.opcao) ? d : null;
}
