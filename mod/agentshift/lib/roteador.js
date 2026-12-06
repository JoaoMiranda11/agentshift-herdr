// Escolhe a vista pelo props e lê comandos "<vista>.<ação>[:arg]".
export function escolherVista(props, nomes) {
  const view = props?.view;
  if (typeof view === "string" && nomes.includes(view)) return view;
  return "desconhecida";
}

export function lerComando(texto) {
  const t = String(texto ?? "");
  const dois = t.indexOf(":");
  const cabeca = dois === -1 ? t : t.slice(0, dois);
  const arg = dois === -1 ? undefined : t.slice(dois + 1);
  const ponto = cabeca.indexOf(".");
  if (ponto === -1) return { vista: null, acao: cabeca, arg };
  return { vista: cabeca.slice(0, ponto), acao: cabeca.slice(ponto + 1), arg };
}

export const ehPara = (comando, vista) => comando.vista === vista;
