// Cópia de mod/agentshift/lib/igual.js (um mod não importa arquivo de outro; test/copias.test.ts confere que não diverge).
// Igualdade profunda de valores JSON; undefined em propriedade vale o mesmo que ausente.
export function igual(a, b) {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  const arrA = Array.isArray(a);
  if (arrA !== Array.isArray(b)) return false;
  if (arrA) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!igual(a[i], b[i])) return false;
    return true;
  }
  const chavesA = Object.keys(a).filter((k) => a[k] !== undefined);
  const chavesB = Object.keys(b).filter((k) => b[k] !== undefined);
  if (chavesA.length !== chavesB.length) return false;
  for (const k of chavesA) if (!igual(a[k], b[k])) return false;
  return true;
}
