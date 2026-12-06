// O que o mod diz ao shell e lê dos programas de fora. Puro.

/** Cita uma palavra para o shell só quando precisa (aspas simples; a aspa dentro vira `'\''`). */
export const citar = (s) => (/^[\w@%+=:,./-]+$/.test(String(s)) ? String(s) : `'${String(s).replace(/'/g, `'\\''`)}'`);

/** Uma linha de comando com cada palavra citada. */
export const linhaDeComando = (argv) => argv.map(citar).join(" ");

/** O JSON da última linha não vazia de uma saída (o `hc --json` e o programa de tickets respondem assim), ou null. */
export function jsonDaUltimaLinha(saida) {
  const linha = String(saida ?? "").trim().split("\n").filter(Boolean).at(-1) ?? "";
  try {
    return JSON.parse(linha);
  } catch {
    return null;
  }
}
