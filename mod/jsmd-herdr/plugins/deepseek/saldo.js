// Saldo da DeepSeek (decisão do usuário de 2026-12-04, que substitui o "fica fora" do D72). O mod não tem rede: um
// `sh` curto lê a chave de um arquivo só dela e chama o `curl` (`GET https://api.deepseek.com/user/balance`, formato
// em https://api-docs.deepseek.com/api/get-user-balance). A chave nunca vira argumento de processo: o `sh` a lê com o
// `read` (embutido) e o `printf` (embutido) a manda ao `curl` pela entrada padrão (`-H @-`). Ela também não volta ao
// JS: o script imprime marcas, o corpo e o código HTTP, e o corpo de um erro nunca é mostrado (a DeepSeek repete parte
// da chave nele). Módulo puro: quem roda o script é o `plugin.js` daqui, pelo `ctx.rodar` do núcleo.
//
// D63, lido assim: os medidores automáticos não mostram dinheiro; o saldo da DeepSeek é dinheiro de verdade, então
// aparece como saldo, na moeda que a API devolver (CNY ou USD), e nunca como barra de limite.
import { permissaoAberta } from "../../lib/contas/chave.js";

export const URL_DO_SALDO = "https://api.deepseek.com/user/balance";
export const SEGUNDOS_DA_DEEPSEEK = 15;

/** O nome do arquivo padrão da chave, em `data/jsmd-herdr-mod/` da casa do herdr-app. */
export const ARQUIVO_DA_CHAVE = "deepseek.key";

// $1: o arquivo da chave; $2: o tempo limite do curl (s). Sai sempre 0: o que houve vai nas marcas.
// A chave: a primeira linha, sem espaço, tab nem o \r de arquivo do Windows nas pontas (os três no IFS do `read`); só
// [A-Za-z0-9._-] (impede cabeçalho torto). `stat -L -c %a`: o modo do arquivo de verdade, mesmo atrás de um link (o do
// link é sempre 777); é do coreutils (Linux, seção 1 do plano). `curl -q` (tem de ser o primeiro argumento): não lê o
// ~/.curlrc, onde um `--trace-ascii` gravaria o cabeçalho com a chave em disco.
export const SCRIPT_DO_SALDO = [
  'f="$1"; s="$2"',
  '[ -f "$f" ] || { echo "jsmd-herdr-deepseek sem-arquivo"; exit 0; }',
  'm=$(stat -L -c %a "$f" 2>/dev/null) || m="?"',
  '[ -r "$f" ] || { echo "jsmd-herdr-deepseek ilegivel $m"; exit 0; }',
  'cr=$(printf "\\r"); k=""; IFS=" 	$cr" read -r k < "$f" || :',
  'case "$k" in ""|*[!A-Za-z0-9._-]*) k=""; echo "jsmd-herdr-deepseek chave-invalida $m"; exit 0;; esac',
  'command -v curl >/dev/null 2>&1 || { k=""; echo "jsmd-herdr-deepseek sem-curl $m"; exit 0; }',
  'echo "jsmd-herdr-deepseek modo $m"',
  `printf 'Authorization: Bearer %s\\n' "$k" | curl -q -sS --max-time "$s" -H @- -H 'Accept: application/json' -w '\\njsmd-herdr-http %{http_code}\\n' ${URL_DO_SALDO} 2>/dev/null`,
  'r=$?; k=""',
  '[ "$r" -eq 0 ] || echo "jsmd-herdr-curl $r"',
  "exit 0",
].join("\n");

/** O argv do `sh` (para o `comandoLimpo`): o caminho do arquivo vai como argumento, a chave não. */
export const argvDoSaldo = (arquivo) => ["sh", "-c", SCRIPT_DO_SALDO, "sh", String(arquivo), String(SEGUNDOS_DA_DEEPSEEK)];

const numero = (v) => {
  if (typeof v === "number") return Number.isFinite(v) ? v : undefined;
  if (typeof v !== "string" || !/^\s*-?\d+(\.\d+)?\s*$/.test(v)) return undefined;
  return Number(v);
};

/** O corpo do 200 → `{ saldos, disponivel }` ou undefined. Tolerante: o que não reconhece, ignora. */
function lerCorpo(j) {
  if (!j || typeof j !== "object" || !Array.isArray(j.balance_infos)) return undefined;
  const saldos = [];
  for (const b of j.balance_infos) {
    if (!b || typeof b !== "object") continue;
    const moeda = typeof b.currency === "string" ? b.currency.trim().slice(0, 8) : "";
    const total = numero(b.total_balance);
    if (!moeda || total === undefined) continue;
    const concedido = numero(b.granted_balance);
    const recarregado = numero(b.topped_up_balance);
    saldos.push({ moeda, total, ...(concedido !== undefined ? { concedido } : {}), ...(recarregado !== undefined ? { recarregado } : {}) });
  }
  if (!saldos.length) return undefined;
  return { saldos, disponivel: typeof j.is_available === "boolean" ? j.is_available : null };
}

const AVISO_DO_CURL = {
  6: { tipo: "erro", texto: "sem rede: não achou api.deepseek.com" },
  7: { tipo: "erro", texto: "não conectou à api.deepseek.com" },
  28: { tipo: "tempo", texto: "a DeepSeek não respondeu a tempo" },
};

function avisoHttp(codigo) {
  if (codigo === 401 || codigo === 403) return `a DeepSeek recusou a chave (${codigo}): confira o arquivo da chave`;
  if (codigo === 429) return "muitas consultas à DeepSeek (429): tente mais tarde";
  if (codigo >= 500) return `a DeepSeek está fora do ar (${codigo})`;
  return `a DeepSeek respondeu ${codigo}`;
}

/**
 * A saída do script → `{ leitura?, aviso?, permissao? }`. `leitura`: `{ saldos: [{ moeda, total, concedido?,
 * recarregado? }], disponivel, lidoEm }`. `permissao`: o modo do arquivo quando está mais aberto que 0600. Nunca lança.
 * @returns {{ leitura?: { saldos: { moeda: string, total: number, concedido?: number, recarregado?: number }[], disponivel: boolean | null, lidoEm: number }, aviso?: { tipo: string, texto: string }, permissao?: string }}
 */
export function lerSaidaDaDeepseek(stdout, agora) {
  const linhas = String(stdout ?? "").split("\n");
  const marca = /^jsmd-herdr-deepseek (\S+)(?: (\S+))?\s*$/.exec(linhas[0] ?? "");
  if (!marca) return { aviso: { tipo: "erro", texto: "o script do saldo não respondeu" } };
  const [, estado, modo] = marca;
  const permissao = modo && permissaoAberta(modo) ? { permissao: modo } : {};
  if (estado === "sem-arquivo") return { aviso: { tipo: "sem-chave", texto: "sem chave da DeepSeek" } };
  if (estado === "ilegivel") return { aviso: { tipo: "erro", texto: `o arquivo da chave não pode ser lido (permissão ${modo ?? "?"})` } };
  if (estado === "chave-invalida") return { aviso: { tipo: "erro", texto: "o arquivo da chave precisa ter só a chave, numa linha" }, ...permissao };
  if (estado === "sem-curl") return { aviso: { tipo: "ausente", texto: "curl não encontrado: instale o curl para ver o saldo" }, ...permissao };
  if (estado !== "modo") return { aviso: { tipo: "erro", texto: "o script do saldo não respondeu" } };

  const resto = linhas.slice(1);
  const falhou = resto.map((l) => /^jsmd-herdr-curl (\d+)\s*$/.exec(l)).find(Boolean);
  if (falhou) {
    const n = Number(falhou[1]);
    const aviso = AVISO_DO_CURL[n] ?? { tipo: "erro", texto: [35, 51, 58, 59, 60, 77, 83, 90, 91].includes(n) ? `falha de TLS com a api.deepseek.com (${n})` : `o curl saiu com ${n}` };
    return { aviso: { ...aviso }, ...permissao };
  }
  let iHttp = -1;
  for (let i = resto.length - 1; i >= 0; i--) if (/^jsmd-herdr-http \d+\s*$/.test(resto[i])) {
    iHttp = i;
    break;
  }
  if (iHttp < 0) return { aviso: { tipo: "erro", texto: "o script do saldo não respondeu" }, ...permissao };
  const codigo = Number(/\d+/.exec(resto[iHttp])[0]);
  if (codigo !== 200) return { aviso: { tipo: "erro", texto: avisoHttp(codigo) }, ...permissao };
  let j;
  try {
    j = JSON.parse(resto.slice(0, iHttp).join("\n"));
  } catch {
    return { aviso: { tipo: "erro", texto: "a DeepSeek respondeu algo que não é JSON" }, ...permissao };
  }
  const corpo = lerCorpo(j);
  if (!corpo) return { aviso: { tipo: "sem-dado", texto: "a DeepSeek não trouxe saldo" }, ...permissao };
  return { leitura: { ...corpo, lidoEm: agora }, ...permissao };
}
