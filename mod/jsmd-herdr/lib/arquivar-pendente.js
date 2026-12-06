// O diálogo `confirmar` grava a sessão antes do `terminal.kill` quando há um arquivamento pendente.
let pendente = null;

export function marcarArquivarPendente(dados) {
  pendente = dados;
}

export function consumirArquivarPendente(terminal) {
  if (!pendente || pendente.terminal !== terminal) return null;
  const p = pendente;
  pendente = null;
  return p;
}

export function cancelarArquivarPendente(terminal) {
  if (pendente?.terminal === terminal) pendente = null;
}