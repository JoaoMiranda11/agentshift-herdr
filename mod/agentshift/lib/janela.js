// A janela do sistema e o layout do herdr, lidos num lugar só. Puro: a vista passa o `window()` e o `layout()` que leu.
// Dois sentidos de "janela" moram aqui e não se confundem: a janela do sistema (`janelaAtiva`) e as janelas do painel
// da direita (`JANELAS`, os filhos do `stack` `janelas` do layout).

/** A janela do sistema está ativa e visível. Sem janela (no `init` e no `herdr-app check`), conta como não. */
export const janelaAtiva = (janela) => Boolean(janela) && janela.active !== false && janela.visible !== false;

/** O nó de id `id` na árvore do layout (ao vivo), ou null. */
export function noDoLayout(arvore, id) {
  if (!arvore || typeof arvore !== "object") return null;
  if (arvore.id === id) return arvore;
  for (const f of Array.isArray(arvore.children) ? arvore.children : []) {
    const achado = noDoLayout(f, id);
    if (achado) return achado;
  }
  return null;
}

/** O filho que o `stack` de id `idDoStack` mostra agora, ou null (sem layout, sem o stack). */
export function filhoAtivo(arvore, idDoStack) {
  const a = noDoLayout(arvore, idDoStack)?.active;
  return typeof a === "string" ? a : null;
}

/**
 * As colunas do lado (o encaixe `lado` de um mod à parte com painel próprio): os filhos da área de trabalho
 * (`work-body`) fora do `centro` e do `painel`. Só elas a ação `topo.lado:<id>` mostra e esconde.
 */
export function colunasDoLado(arvore) {
  const filhos = noDoLayout(arvore, "work-body")?.children;
  return (Array.isArray(filhos) ? filhos : []).filter((f) => f && typeof f.id === "string" && f.id !== "centro" && f.id !== "painel").map((f) => f.id);
}

/**
 * Os mods que têm algum bloco fora da área de trabalho (`work-body`): o botão antigo de um mod à parte que ficou num
 * layout editado à mão. O topo não desenha um segundo botão para a mesma coluna.
 */
export function modsForaDaArea(arvore) {
  const mods = new Set();
  const andar = (n) => {
    if (!n || typeof n !== "object" || n.id === "work-body") return;
    if (typeof n.content?.mod === "string") mods.add(n.content.mod);
    for (const f of Array.isArray(n.children) ? n.children : []) andar(f);
  };
  andar(arvore);
  return mods;
}

/** O nó `id` está à mostra: existe e não foi escondido (`layout.hide`/`layout.toggle`). */
export const visivel = (arvore, id) => {
  const no = noDoLayout(arvore, id);
  return Boolean(no) && !no.hidden;
};

/**
 * As janelas do núcleo no painel da direita, na ordem do `stack` `janelas` do layout: id (o filho do stack), nome para
 * pessoa, ícone (um arquivo de `icones/`, que não serve para mais nada no mod), a tecla (fixa: a 6 é a de Portas, que
 * virou plugin na MP-b, e as outras não mudam para quem já as usa) e a posição na faixa. Um plugin com tela soma as
 * dele (`lib/plugins.js`, `janelas`); `todasAsJanelas` junta as duas listas.
 */
export const JANELAS = [
  { id: "git", nome: "Git", icone: "file-text", tecla: "ctrl-alt-1", posicao: 10 },
  { id: "branches", nome: "Branches", icone: "branch", tecla: "ctrl-alt-2", posicao: 20 },
  { id: "worktrees", nome: "Worktrees", icone: "copy", tecla: "ctrl-alt-3", posicao: 30 },
  { id: "arquivos", nome: "Arquivos", icone: "doc", tecla: "ctrl-alt-4", posicao: 40 },
  { id: "contas", nome: "Contas", icone: "sliders", tecla: "ctrl-alt-5", posicao: 50 },
  { id: "entrada", nome: "Entrada", icone: "bandeja", tecla: "ctrl-alt-7", posicao: 70 },
  { id: "epicos", nome: "Épicos", icone: "quadro", tecla: "ctrl-alt-8", posicao: 80 },
];

/** As janelas do núcleo e as dos plugins instalados (`extras`, do registro), pela posição. */
export function todasAsJanelas(extras = []) {
  const todas = [...JANELAS, ...(Array.isArray(extras) ? extras : []).filter((j) => !JANELAS.some((n) => n.id === j.id))];
  return todas.map((j, i) => ({ j, i })).sort((a, b) => a.j.posicao - b.j.posicao || a.i - b.i).map((x) => x.j);
}

/** As janelas que o `stack` `janelas` do layout tem (sem layout, todas): bloco que o layout não tem não vira aba. */
export function janelasDoLayout(arvore, lista) {
  const filhos = noDoLayout(arvore, "janelas")?.children;
  if (!Array.isArray(filhos)) return lista;
  const ids = new Set(filhos.map((f) => f?.id));
  return lista.filter((j) => ids.has(j.id));
}
