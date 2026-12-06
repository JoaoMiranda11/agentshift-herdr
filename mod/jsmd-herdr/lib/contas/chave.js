// A chave de um provedor que lê pela API (o saldo da DeepSeek, D72 revista): mora num arquivo só dela, e a
// configuração guarda só o caminho desse arquivo (`arquivo`), nunca a chave. O núcleo sabe onde o arquivo fica e se a
// permissão está aberta demais; quem lê a chave e chama a API é o plugin do provedor. Puro.
import { DADOS } from "../caminhos.js";

/** Onde a chave mora se a pessoa não escolher outro arquivo: `nome` em `data/jsmd-herdr-mod/` da casa do herdr-app. */
export const arquivoPadraoDaChave = (casaDoApp, nome) => `${String(casaDoApp ?? "").replace(/\/+$/, "")}/${DADOS}/${nome}`;

/** O arquivo da chave: o configurado (com `~/` expandido) ou o padrão. */
export function caminhoDaChave(configurado, casaDoApp, casa, nome) {
  if (typeof configurado !== "string" || !configurado.trim()) return arquivoPadraoDaChave(casaDoApp, nome);
  const c = configurado.trim();
  return c.startsWith("~/") ? `${String(casa ?? "").replace(/\/+$/, "")}/${c.slice(2)}` : c;
}

/** O caminho que a pessoa digitou: vazio volta ao padrão (`caminho` undefined); só absoluto ou `~/…`, numa linha. */
export function validarCaminhoDaChave(texto) {
  if (typeof texto !== "string") return { caminho: undefined, erro: "Use um caminho absoluto (/…) ou que comece com ~/." };
  const c = texto.trim();
  if (!c) return { caminho: undefined, erro: null };
  if (!(c.startsWith("/") || c.startsWith("~/")) || /[\0-\x1f]/.test(c) || c.length > 1024) {
    return { caminho: undefined, erro: "Use um caminho absoluto (/…) ou que comece com ~/." };
  }
  return { caminho: c, erro: null };
}

/** Permissão mais aberta que 0600: algum bit de grupo ou de outros. */
export const permissaoAberta = (modo) => /^[0-7]{3,4}$/.test(String(modo)) && (parseInt(String(modo), 8) & 0o077) !== 0;

/** Dinheiro na moeda que a API devolveu: "110,00 CNY". */
export const formatarSaldo = (valor, moeda) => `${Number(valor).toFixed(2).replace(".", ",")} ${moeda}`;
