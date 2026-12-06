// Preferências de interface do mod (`agentshift.ui`, v: 1): hoje, o teto da área de Notificações. Puro: quem grava é
// `mudarUi` (vistas/estado.js), por `publicar`.

const V = 1;

/** O estado gravado, corrigido. */
export function lerUi(raw) {
  const r = raw && typeof raw === "object" ? raw : {};
  let tetoNotificacoes = null;
  const t = r.tetoNotificacoes;
  if (t && typeof t === "object") {
    if (typeof t.fracao === "number" && t.fracao > 0 && t.fracao <= 1) tetoNotificacoes = { fracao: t.fracao };
    else if (typeof t.px === "number" && Number.isFinite(t.px) && t.px >= 84) tetoNotificacoes = { px: Math.round(t.px) };
  }
  return { v: V, tetoNotificacoes };
}

/**
 * O teto da área de notificações em px. `alturaBarra` é a altura útil da barra (0 = só percentual).
 * Limites: mínimo 84 px, máximo 70% da barra; barra < 184 px limita a 50%; lista de cima precisa de `minLista` px.
 */
export function tetoNotificacoesPx(alturaBarra, teto, { minLista = 100 } = {}) {
  const minTeto = 84;
  const padrao = 0.4;
  const maxFrac = 0.7;
  if (!alturaBarra || alturaBarra <= 0) return { maxH: `${Math.round(padrao * 100)}%`, px: null };
  let frac = padrao;
  if (teto?.fracao) frac = teto.fracao;
  else if (teto?.px) frac = teto.px / alturaBarra;
  if (alturaBarra < 184) frac = Math.min(frac, 0.5);
  const maxPx = Math.max(minTeto, Math.floor(alturaBarra * maxFrac));
  const sobra = Math.max(0, alturaBarra - minLista);
  const limite = Math.min(maxPx, sobra);
  const px = Math.round(Math.max(minTeto, Math.min(limite, alturaBarra * frac)));
  return { maxH: px, px };
}

export const tetoPadrao = () => ({ fracao: 0.4 });