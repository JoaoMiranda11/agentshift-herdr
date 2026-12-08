// O Remote Control do Claude Code (`claude rc` / `claude remote-control`): um servidor que abre sessões do Claude
// comandadas de outro aparelho. Não informa estado ao herdr (fica fora de `agents()`), então a barra o reconhece pelo
// processo em primeiro plano do terminal. Medido em 2026-12-07 (`hc get`): `foreground: { name: "claude",
// argv: ["claude", "rc"] }`, `status: null`, `reported: false`. O `claude --remote-control` é sessão interativa
// comum (informa estado e já é agente). Puro: as vistas passam o que leram do herdr.

const SUBCOMANDOS = new Set(["rc", "remote-control"]);
// Opções do claude que levam valor: o valor não é o subcomando, e se pula. O resto das opções é sem valor ou
// `--x=valor`. O `-p`/`--print` faz do primeiro argumento a tarefa (`claude -p rc` pergunta "rc"), nunca o rc.
const COM_VALOR = new Set(["--name", "-n", "--model", "--settings", "--add-dir", "--remote-control-session-name-prefix"]);
const IMPRIMIR = new Set(["-p", "--print"]);

/** O terminal vivo cujo programa em primeiro plano é o claude no subcomando do Remote Control. */
export function ehRemoteControl(term) {
  const fg = term?.foreground;
  if (!fg || fg.name !== "claude" || !Array.isArray(fg.argv) || (term.state && term.state !== "live")) return false;
  for (let i = 1; i < fg.argv.length; i++) {
    const arg = String(fg.argv[i]);
    if (IMPRIMIR.has(arg)) return false;
    if (COM_VALOR.has(arg)) {
      i++;
      continue;
    }
    if (arg.startsWith("-")) continue;
    return SUBCOMANDOS.has(arg);
  }
  return false;
}

/**
 * Junta aos agentes uma linha para cada Remote Control com painel (`remoto: true`), no espaço da aba dele. O que já é
 * agente fica como está; sem extra, devolve a própria lista.
 */
export function comRemotos(agentes, terms, paineis, espacos) {
  const ja = new Set((agentes ?? []).map((a) => a?.address));
  const espacoDaAba = new Map();
  for (const s of espacos ?? []) for (const tab of s?.tabs ?? []) espacoDaAba.set(tab.id, s.id);
  const extras = [];
  for (const t of terms ?? []) {
    if (!t || ja.has(t.address) || !ehRemoteControl(t)) continue;
    const p = (paineis ?? []).find((x) => x?.terminal === t.address);
    const space = p ? espacoDaAba.get(p.tab) : null;
    if (!space) continue;
    extras.push({
      address: t.address, pane: p.pane, space, tab: p.tab, program: t.program ?? p.program ?? null, name: null, pane_name: p.name ?? null,
      title: p.title ?? null, status: null, focused: Boolean(p.focused), remoto: true,
    });
  }
  return extras.length ? [...(agentes ?? []), ...extras] : agentes ?? [];
}
