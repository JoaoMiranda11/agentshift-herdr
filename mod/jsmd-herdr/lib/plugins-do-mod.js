// Ponte do gerenciador de plugins (MP-b): roda o instalador da cópia local (D84: o caminho gravado no registro dos
// plugins, `data/jsmd-herdr-mod/plugins.json`) com o Node que o instalador gravou (`node-do-mod.js`), sempre com
// `--json`. Nenhuma regra de instalação mora aqui: só achar o instalador, chamar e ler a resposta. A falta do Node, do
// registro ou da cópia local vira `{ ok: false, codigo }` para a vista dizer o que fazer.
import { appHome, exec, readTextFile } from "herdr";
import { REGISTRO_DOS_PLUGINS } from "./caminhos.js";
import { caminhoDoNode } from "./node-do-mod.js";
import { jsonDaUltimaLinha } from "./shell.js";

/** Instalar pode buscar de terceiros e rodar o `herdr-app check`: prazo largo (B5: 90 s). */
const PRAZO_MS = 90_000;

/** A cópia local de onde o mod veio, pelo registro dos plugins; null se a casa não o tem. */
export async function lerOrigem() {
  try {
    const r = JSON.parse(String((await readTextFile(`${appHome()}/${REGISTRO_DOS_PLUGINS}`)) ?? ""));
    return r?.origem?.tipo === "local" && typeof r.origem.caminho === "string" ? r.origem : null;
  } catch {
    return null;
  }
}

/**
 * Roda o instalador com `args` (mais `--casa` e `--json`): `{ ok: true, dado }` com o JSON da última linha, ou
 * `{ ok: false, codigo, erro }` (`sem-origem`, `origem-sumiu`, `sem-node`, `plano`, `recusa`, `erro`).
 */
export async function instalador(args) {
  const origem = await lerOrigem();
  if (!origem) return { ok: false, codigo: "sem-origem" };
  const script = `${origem.caminho}/instalar.ts`;
  let existe = null;
  try {
    existe = await readTextFile(script);
  } catch {
    existe = null;
  }
  if (existe === null) return { ok: false, codigo: "origem-sumiu", caminho: origem.caminho };
  let r;
  try {
    // `--casa-do-usuario`: o mod age sobre a casa onde está instalado, inclusive a de verdade (~/.config/herdr-app); a
    // trava do instalador continua valendo para quem o roda à mão.
    r = await exec(await caminhoDoNode(), [script, "--casa", appHome(), "--casa-do-usuario", ...args, "--json"], { timeout: PRAZO_MS });
  } catch (e) {
    return { ok: false, codigo: "sem-node", erro: String(e?.message ?? e) };
  }
  if (r.code === 127) return { ok: false, codigo: "sem-node" };
  const dado = jsonDaUltimaLinha(r.stdout);
  if (r.code === 0 && dado && typeof dado === "object") return { ok: true, dado, origem };
  if (dado && typeof dado === "object" && dado.ok === false) return { ok: false, codigo: dado.codigo ?? "erro", erro: dado.erro };
  return { ok: false, codigo: "erro", erro: String(r.stderr || r.stdout || `o instalador saiu com ${r.code}`).trim().slice(0, 600) };
}

export const listar = () => instalador(["--listar-plugins"]);
/** O plano (só leitura): `acao` "instalar" ou "remover". */
export const planejar = (acao, ids) => instalador(["--planejar", acao === "remover" ? "--remover-plugins" : "--plugins", ids.join(",")]);
/**
 * Instalar ou atualizar o plano mostrado, numa fase só (arquivos, teclas, layout e índice): gravar qualquer arquivo
 * do mod o recarrega e a tarefa que espera o `exec` morre (pesquisa 6.15.7), mas o processo do instalador termina.
 */
export const instalar = (ids, assinatura) => instalador(["--plugins", ids.join(","), "--plano", assinatura]);
/** O layout e o índice do que o registro diz que está instalado (concluir uma instalação pela metade). */
export const regravar = () => instalador(["--regravar-plugins"]);
export const remover = (ids, assinatura) => instalador(["--remover-plugins", ids.join(","), "--plano", assinatura]);
