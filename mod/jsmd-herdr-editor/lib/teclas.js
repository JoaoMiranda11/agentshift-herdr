// As teclas do editor. O mod as instala sozinho (`cx.bind_keys`), sem mexer no keys.json do usuário, em dois
// contextos: `mod == jsmd-herdr-editor` (o painel) e `mod == jsmd-herdr-editor > Input` (dentro do texto e dos
// campos, que prendem as teclas deles e só perdem para uma ligação tão funda quanto eles). A ideia é a do
// `fieldkeys.js` do Herdr Power Tools (Apache-2.0, commit 8e61753); o código é nosso.
//
// O herdr larga todas as ligações quando o keys.json muda e põe de volta só as dele: quem usa reinstala quando
// `keys()` muda (`assinatura`).

export const TECLAS = {
  "ctrl-s": "salvar",
  "ctrl-f": "buscar",
  "ctrl-h": "trocar",
  "f3": "busca-seguinte",
  "shift-f3": "busca-anterior",
  "ctrl-shift-v": "previa",
  "ctrl-w": "fechar",
  "ctrl-/": "comentar",
  "alt-up": "linha-acima",
  "alt-down": "linha-abaixo",
  "ctrl-shift-d": "duplicar",
  "ctrl-d": "proxima-igual",
  "alt-f3": "mudanca-seguinte",
  "alt-shift-f3": "mudanca-anterior",
  "ctrl-b": "negrito",
  "ctrl-i": "italico",
  "ctrl-e": "codigo",
  "ctrl-k": "link",
  "ctrl-shift-x": "riscado",
  "ctrl-shift-8": "marcadores",
  "ctrl-shift-7": "numeros",
  "ctrl-shift-9": "tarefas",
  "ctrl-pageup": "aba-anterior",
  "ctrl-pagedown": "aba-seguinte",
};
// Só no painel: dentro do texto, Esc com vários cursores é do próprio editor.
export const TECLAS_DO_PAINEL = { escape: "esc" };

/** A lista para `cx.bind_keys`: cada tecla nos dois contextos (Esc só no painel). */
export function ligacoes(mod) {
  const lista = [];
  for (const [tecla, acao] of Object.entries(TECLAS)) {
    lista.push({ keystroke: tecla, action: `${mod}.${acao}`, context: `mod == ${mod}` });
    lista.push({ keystroke: tecla, action: `${mod}.${acao}`, context: `mod == ${mod} > Input` });
  }
  for (const [tecla, acao] of Object.entries(TECLAS_DO_PAINEL)) lista.push({ keystroke: tecla, action: `${mod}.${acao}`, context: `mod == ${mod}` });
  return lista;
}

/** A tecla de uma ação, para a dica ("Salvar (ctrl-s)"). */
export function teclaDe(acao) {
  for (const [tecla, a] of Object.entries({ ...TECLAS, ...TECLAS_DO_PAINEL })) if (a === acao) return tecla;
  return null;
}

/** A dica de um botão: o que faz e a tecla, quando há. */
export function dica(texto, acao) {
  const t = acao ? teclaDe(acao) : null;
  return t ? `${texto} (${t})` : texto;
}

/** O que muda quando o keys.json muda (`keys()`). */
export const assinatura = (keys) => JSON.stringify(keys ?? []);
