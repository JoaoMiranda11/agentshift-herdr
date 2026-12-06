// Derivado do herdr-cozy-office (mods/cozy-office/office-view.js, commit 672293e; MIT, Copyright (c) 2026 lcalmsky;
// texto em ../LICENSE-herdr-cozy-office e no THIRD_PARTY.md) e modificado para o jsmd-herdr (5.12b): só a parte pura da
// vista, sem a plataforma: o andar (`stepWalk`), as falas (`sayBoxes`), as cores dos dois tons e a largura do cartão.
// Mudou: a caminhada é só `.transition` (saiu o balanço de cada passo, um `.loop`, e o pulo de quem precisa de você,
// outro `.loop`: parado, nada anima, pesquisa 6.21.8); a fala diz o estado (`FALAS`, do jsmd-herdr), não a última frase
// da sessão, que o escritório não lê; o tom vem da cor de fundo do tema por parâmetro; comentários em português.

// Andar: uma pessoa mandada a um lugar a pelo menos `still` px do mundo anda em linha reta a `speed` px por ms (entre
// min e max ms). A pose nova, a sombra, o halo e a fala aparecem em `fade` ms depois de chegar.
export const WALK = { speed: 0.22, min: 900, max: 4000, still: 40, fade: 160 };

export function walkMs(from, to) {
  const d = Math.hypot(to[0] - from[0], to[1] - from[1]);
  return Math.round(Math.min(WALK.max, Math.max(WALK.min, d / WALK.speed)));
}

/** A memória de andar de uma pessoa (fica na vista, nunca no `shared`): { to: os pés para onde ela foi mandada, slot:
 *  a vez de agora (0 ou 1), at, ms }. Um lugar a `still` px ou menos (quem muda de pose na própria mesa) não é andar. */
export function stepWalk(rec, feet, now) {
  if (!rec) return { to: feet, slot: 0, at: -Infinity, ms: 0 };
  const d = Math.hypot(feet[0] - rec.to[0], feet[1] - rec.to[1]);
  if (d === 0) return rec;
  if (d < WALK.still) return { ...rec, to: feet };
  // mandada de novo no meio do caminho, segue andando na mesma vez
  const walking = now < rec.at + rec.ms;
  return { to: feet, slot: walking ? rec.slot : 1 - rec.slot, at: now, ms: walkMs(rec.to, feet) };
}

/** As cores de cada estado da cena (as do escritório antigo). */
export const STATE_HEX = Object.freeze({ needs: "#E0603F", approve: "#D9805F", working: "#E5B54F", done: "#79A877", idle: "#A39A90" });

/** O que cada estado do jsmd-herdr fala no balão (null: sem balão). */
export const FALAS = Object.freeze({ erro: "Erro", espera: "Espera você", confianca: "Confiar?", pronto: "Terminou", trabalhando: null, ocioso: null });

// As falas: precisa de você e aprovar vêm com o símbolo; terminou com o ✓. Larguras em em (sayText).
export const SAY_LIMIT = { needs: 24, approve: 24, working: 16, done: 16, idle: 12 };
export const SAY_GLYPH = { needs: "say-needs", approve: "say-ask", done: "say-done" };
// px de tela: a ponta tem tailW × tailH, com a ponta no `say` da pessoa e a borda esquerda tailIn px para dentro do
// balão; o balão fica `edge` px dentro da vista e `bob` px abaixo da faixa; o que fica embaixo de outro esmaece.
export const SAY = { tailW: 11, tailH: 7, tailIn: 9, edge: 4, faded: 0.55, bob: 2 };
export const SAY_INK = { text: "#3B2E2A", idle: "#3B2E2A8C", needs: "#B5402F", approve: "#A85A3C" };

const WIDE = /[ᄀ-ᇿ⺀-꓏가-힣豈-﫿︰-﹏＀-￯☀-➿\u{1f000}-\u{1faff}]/u;
const BROAD = /[A-Z0-9mwMW@%&#]/;
/** A largura de um caractere em em, um teto para a Nunito. */
export function sayEm(ch) { return WIDE.test(ch) ? 1 : BROAD.test(ch) ? 0.72 : 0.62; }

/** Uma linha de balão com no máximo `limit` em, cortada no último espaço da janela, com reticências. */
export function sayText(text, limit = 16) {
  const line = String(text ?? "").replace(/\s+/g, " ").trim();
  const chars = [...line];
  let em = 0, fit = 0;
  for (const ch of chars) { if (em + sayEm(ch) > limit) break; em += sayEm(ch); fit++; }
  if (fit === chars.length) return line;
  const head = chars.slice(0, fit).join("");
  const space = head.lastIndexOf(" ");
  return `${(space > 0 ? head.slice(0, space) : head).trimEnd()}…`;
}

/** A letra dos balões a `k` px de tela por px do mundo: 11 px na escala de costume, de 9 a 12. */
export function sayFont(k) { return Math.max(9, Math.min(12, Math.round(7 + 4 * k))); }

/** O tamanho de um balão com a letra fs: [w, h]. */
export function saySize(text, fs, glyph) {
  let em = 0;
  for (const ch of String(text ?? "")) em += sayEm(ch);
  const pad = Math.round(fs * 0.75), mark = glyph ? Math.round(fs * 1.1) + (text ? Math.round(fs * 0.35) : 0) : 0;
  return [Math.ceil(em * fs) + 2 * pad + mark, Math.round(fs * 2)];
}

/**
 * Onde os balões vão, em px de tela, e como se empilham. list: [{ id, state, text, tip: [x, y] }], `tip` o `say` da
 * pessoa na tela. O balão fica sobre a ponta, desliza para caber na vista e desce para ficar abaixo da faixa (`top`);
 * fica de fora se isso o empurrasse mais de meia altura ou se a ponta está fora da vista. Desenhados os calmos primeiro,
 * depois terminou, depois precisa de você e aprovar, e o do ponteiro por último; o que fica embaixo de outro esmaece,
 * menos os de quem precisa de você e o do ponteiro. Devolve [{ id, state, text, glyph, fs, x, y, w, h, tail, lift,
 * opacity }] na ordem de desenho.
 * @param {{ id: string, state: string | null, text?: string, tip: number[] }[]} list
 * @param {{ W: number, H: number, k?: number, top?: number, hovered?: string | null }} o
 */
export function sayBoxes(list, { W, H, k = 1, top = 52, hovered = null }) {
  const fs = sayFont(k);
  const boxes = [];
  for (const it of list) {
    const glyph = it.state ? /** @type {Record<string, string>} */ (SAY_GLYPH)[it.state] ?? null : null;
    const limit = it.state ? /** @type {Record<string, number>} */ (SAY_LIMIT)[it.state] : 0;
    const text = limit ? sayText(it.text, limit) : "";
    if (!text && !glyph) continue;
    const [tx, ty] = it.tip;
    const [w, h] = saySize(text, fs, glyph);
    const want = ty - SAY.tailH - h + 1, y = Math.max(want, top + SAY.bob);
    if (!(tx >= 0 && tx <= W && ty + 1 <= H && y - want <= h / 2)) continue;
    const x = Math.max(SAY.edge, Math.min(tx - SAY.tailIn - SAY.tailW / 2, W - w - SAY.edge));
    const tail = Math.max(h / 2, Math.min(tx - x - SAY.tailW / 2, w - h / 2 - SAY.tailW));
    boxes.push({ id: it.id, state: it.state, text, glyph, fs, x, y, w, h, tail, tx, lift: 0 });
  }
  const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const loud = (b) => b.state === "needs" || b.state === "approve";
  // dois que chamam lado a lado: o da esquerda abre para a esquerda da ponta
  for (const b of boxes) {
    if (!loud(b) || !boxes.some((o) => o !== b && loud(o) && o.tx > b.tx && hit(b, o))) continue;
    b.x = Math.max(SAY.edge, Math.min(b.tx - b.w + b.h / 2 + SAY.tailW / 2, W - b.w - SAY.edge));
    b.tail = Math.max(b.h / 2, Math.min(b.tx - b.x - SAY.tailW / 2, b.w - b.h / 2 - SAY.tailW));
  }
  // sem lugar para abrir (na beira da vista, na janela pequena), o da esquerda sobe por cima do vizinho num cabo maior
  for (const b of boxes) {
    const o = loud(b) && boxes.find((o) => o !== b && loud(o) && o.tx > b.tx && hit(b, o));
    if (!o) continue;
    const y = o.y - b.h - 2;
    if (y < top + SAY.bob || y >= b.y) continue;
    b.lift = b.y - y;
    b.y = y;
  }
  const rank = (b) => (b.id === hovered ? 3 : loud(b) ? 2 : b.state === "done" ? 1 : 0);
  const order = boxes.map((b, n) => ({ b, n })).sort((a, z) => rank(a.b) - rank(z.b) || a.n - z.n).map(({ b }) => b);
  return order.map((b, n) => ({
    ...b, opacity: !loud(b) && b.id !== hovered && order.slice(n + 1).some((o) => hit(b, o)) ? SAY.faded : 1,
  }));
}

/** As cores da sala em cada tom (as do escritório antigo). */
export const TOKENS = Object.freeze({
  light: { stage: "#F3EADA", chip: "#FFF6E6F2", chipText: "#3B2E2A", chipMuted: "#8A7868", line: "#E3D2B8", memo: "#FFFBF4", sign: "#2B3350", signText: "#FFFFFF", hover: "#F1E3CC" },
  dark: { stage: "#1D2032", chip: "#262434F0", chipText: "#F1E8DA", chipMuted: "#A9A2B8", line: "#49445E", memo: "#2E2B3D", sign: "#F4EEDF", signText: "#2B3350", hover: "#34304A" },
});

/** O tom da sala pela cor de fundo do tema (`theme().background`): escuro abaixo de 0,45 de luminância. */
export function tomDoFundo(fundo) {
  const bg = String(fundo ?? "#ffffff").replace("#", "");
  if (!/^[0-9a-f]{6}/i.test(bg)) return "light";
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(bg.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.45 ? "dark" : "light";
}

/** A largura do cartão numa vista de `W` px. */
export function memoWidth(W) {
  return Math.min(300, Math.max(220, W * 0.26));
}

/** Em que fração da largura fica a cabeça enquadrada: 0,36 enquanto o cartão cabe à direita dela, senão o mais à
 *  esquerda que o vão de 46 px e a largura do cartão pedem, nunca a menos de 30 px da borda. */
export function focusAt(W) {
  const w = memoWidth(W);
  return 0.36 * W + 46 + w <= W - 10 ? 0.36 : Math.max(30 / W, (W - 10 - w - 46) / W);
}
