// Derivado do herdr-cozy-office (mods/cozy-office/zoom.js, commit 672293e; MIT, Copyright (c) 2026 lcalmsky; texto em
// ../LICENSE-herdr-cozy-office e no THIRD_PARTY.md) e modificado para o jsmd-herdr (5.12b): ficaram `lookCamera`,
// `lookOf`, `zoomAt` e `panBy` (o escritório aproxima com Ctrl+roda e anda com a roda); saíram o pinça, o ⌘+roda e os
// comandos de passo (`panStep`, `pinchFactor`, `wheelFactor`); comentários em português. Puro.
//
// O olhar da pessoa sobre a sala: um zoom e um centro por cima da câmera de `cena.js`. Sem olhar (null), a câmera dela.
// look: { z, c: [x, y] }, z contra a largura da câmera base (1 é a base, mais é mais perto) e c o ponto do mundo no meio
// da vista. A vista nunca sai da sala (com folga, e crescida para caber a câmera base).

export const LOOK = {
  minW: 320, // a vista mais estreita, em px do mundo: mais ou menos uma ilha
  pad: 8,
  live: 400, // ms depois de uma roda em que a cena acompanha sem suavizar
};

function bounds(base, room) {
  const p = LOOK.pad;
  const r = room && room.every?.(Number.isFinite) ? room : [base.x, base.y, base.x + base.w, base.y + base.h];
  return [Math.min(r[0] - p, base.x), Math.min(r[1] - p, base.y), Math.max(r[2] + p, base.x + base.w), Math.max(r[3] + p, base.y + base.h)];
}

/** Os limites do zoom para esta câmera base: da sala inteira à vista até LOOK.minW px do mundo de largura. */
export function zoomRange(base, room) {
  const R = bounds(base, room), aspect = base.h / base.w;
  const fit = Math.max(R[2] - R[0], (R[3] - R[1]) / aspect);
  return { lo: Math.min(1, base.w / fit), hi: Math.max(1, base.w / LOOK.minW) };
}

const clamp = (v, lo, hi) => (hi < lo ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v)));

/** A câmera que um olhar dá, em px do mundo: a proporção da base, w = base.w / z, dentro da sala.
 * @param {{ x: number, y: number, w: number, h: number }} base @param {{ z: number, c: number[] } | null} look @param {number[]} room */
export function lookCamera(base, look, room) {
  if (!look) return base;
  const { lo, hi } = zoomRange(base, room);
  const z = clamp(Number(look.z) || 1, lo, hi);
  const R = bounds(base, room);
  const w = base.w / z, h = base.h / z;
  const cx = Number(look.c?.[0]), cy = Number(look.c?.[1]);
  const x = clamp((Number.isFinite(cx) ? cx : base.x + base.w / 2) - w / 2, R[0], R[2] - w);
  const y = clamp((Number.isFinite(cy) ? cy : base.y + base.h / 2) - h / 2, R[1], R[3] - h);
  return { x, y, w, h };
}

/** O olhar que mostra `cam` (uma câmera da proporção da base): como o enquadramento ou a base viram olhar. */
export function lookOf(cam, base) {
  return { z: base.w / cam.w, c: [cam.x + cam.w / 2, cam.y + cam.h / 2] };
}

function settle(base, look, room) {
  return lookOf(lookCamera(base, look, room), base);
}

/**
 * Zoom por `factor` mantendo parado o ponto do mundo sob o ponto de tela `at` ([x, y] em px de uma vista W × H); sem
 * `at`, o meio da vista. Sem olhar ainda, parte de `from` (a câmera mostrada agora, o enquadramento).
 * @param {{ z: number, c: number[] } | null} look @param {{ x: number, y: number, w: number, h: number }} base
 * @param {number[]} room @param {number} W @param {number} H @param {number} factor @param {number[] | null} [at]
 * @param {{ x: number, y: number, w: number, h: number } | null} [from]
 */
export function zoomAt(look, base, room, W, H, factor, at = null, from = null) {
  const f = Number(factor);
  if (!(f > 0) || !Number.isFinite(f)) return look;
  const cur = look ? lookCamera(base, look, room) : from ?? base;
  const { lo, hi } = zoomRange(base, room);
  const z = clamp((base.w / cur.w) * f, lo, hi);
  const [px, py] = at && Number.isFinite(at[0]) && Number.isFinite(at[1]) ? at : [W / 2, H / 2];
  const wx = cur.x + (px / W) * cur.w, wy = cur.y + (py / H) * cur.h;
  const w = base.w / z, h = base.h / z;
  return settle(base, { z, c: [wx - (px / W) * w + w / 2, wy - (py / H) * h + h / 2] }, room);
}

/** Anda a vista dx, dy px de tela de uma vista de W px de largura: a sala segue o ponteiro.
 * @param {{ z: number, c: number[] } | null} look @param {{ x: number, y: number, w: number, h: number }} base
 * @param {number[]} room @param {number} W @param {number} dx @param {number} dy
 * @param {{ x: number, y: number, w: number, h: number } | null} [from] */
export function panBy(look, base, room, W, dx, dy, from = null) {
  const cur = look ? lookCamera(base, look, room) : from ?? base;
  const k = W / cur.w;
  const start = look ?? lookOf(cur, base);
  return settle(base, { z: base.w / cur.w, c: [start.c[0] - dx / k, start.c[1] - dy / k] }, room);
}
