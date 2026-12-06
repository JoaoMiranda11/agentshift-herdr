// As teclas do escritório com ele focado (B11): o que cada tecla faz depende da busca e do enquadramento. Puro: recebe
// o evento do `on_key_down` (`keystroke`, `key_char`, `modifiers`) e o estado, devolve a ação.
//   ←/→ escolhe · Enter abre · Espaço quem espera · Shift+Espaço quem terminou · ⌫ apaga a busca ou dispensa
//   Esc limpa a busca, depois sai do enquadramento, depois devolve o foco · ? ajuda · letras filtram
/**
 * @param {{ keystroke?: string, key?: string, key_char?: string, modifiers?: Record<string, boolean> }} e
 * @param {{ busca: string, enquadrado: boolean }} estado
 * @returns {{ tipo: "andar", delta: number } | { tipo: "abrir" } | { tipo: "pular", grupo: "espera" | "pronto" } | { tipo: "dispensar" }
 *   | { tipo: "buscar", texto: string } | { tipo: "sair" } | { tipo: "devolver" } | { tipo: "ajuda" } | null}
 */
export function acaoDaTecla(e, { busca, enquadrado }) {
  const k = String(e?.keystroke ?? "");
  const m = e?.modifiers ?? {};
  switch (k) {
    case "left": case "up": return { tipo: "andar", delta: -1 };
    case "right": case "down": return { tipo: "andar", delta: 1 };
    case "enter": return { tipo: "abrir" };
    case "space": return busca ? { tipo: "buscar", texto: (busca + " ").slice(0, 40) } : { tipo: "pular", grupo: "espera" };
    case "shift-space": return { tipo: "pular", grupo: "pronto" };
    case "backspace": return busca ? { tipo: "buscar", texto: [...busca].slice(0, -1).join("") } : { tipo: "dispensar" };
    case "escape": return busca ? { tipo: "buscar", texto: "" } : enquadrado ? { tipo: "sair" } : { tipo: "devolver" };
    default: break;
  }
  const c = e?.key_char;
  if (m.control || m.alt || m.platform || m.function || typeof c !== "string" || c.length === 0 || [...c].length !== 1 || c < " ") return null;
  if (c === "?" && !busca) return { tipo: "ajuda" };
  return { tipo: "buscar", texto: (busca + c).slice(0, 40) };
}
