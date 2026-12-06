// Derivado do herdr-cozy-office (mods/cozy-office/place.js, commit 672293e; MIT, Copyright (c) 2026 lcalmsky; texto em
// ../LICENSE-herdr-cozy-office e no THIRD_PARTY.md) e modificado para o AgentShift (escritório antigo no plugin, 5.12b):
// - `layout` recebe o mapa de lugares já feito (`assign` roda à parte, sobre a sala sem a busca, para filtrar não trocar
//   ninguém de lugar) e não põe na cena a bolha de símbolo (a fala é desenhada pela vista, `desenho.js`);
// - cada desenho da cena leva um `id` estável (a ilha, a mesa, o enfeite), para a `.transition` acompanhar a câmera;
// - halo e sombra vão dentro da pessoa (`halo`, `shadow`), que é desenhada com eles;
// - cada ilha com alguém tem uma placa com o nome dos espaços de quem senta nela (`placas`);
// - as placas das zonas em português; os estados do AgentShift viram os da cena por `ESTADO_DA_CENA`;
// - `lerAssentos` e `assentar` (novos) leem e podam o mapa de lugares (as mesas vão para `agentshift-escritorio.assentos`;
//   as vagas do estado ficam na memória da vista, para a troca de estado não publicar).
// Os nomes exportados que vieram de lá (`world`, `assign`, `camera`, `signPlates`...) ficaram como no original.
// Puro: não importa a plataforma.
import S from "./cena-dados.js";

/** Coordenadas de chão (c, i) e altura (z, em andares de mesa) para px do mundo (o canto da figura da sala é 0,0). */
export function world(c, i, z = 0) {
  const { cx, cy, ix, iy } = S.proj;
  return [c * cx + i * ix - S.room[0], c * cy + i * iy - z * S.T - S.room[1]];
}
/** Quão perto de quem olha fica um ponto do chão: maior é mais perto. A cena se desenha de trás para a frente. */
export const depth = (c, i) => c * S.proj.dc + i * S.proj.di;
export const roomSize = () => [S.room[2] - S.room[0], S.room[3] - S.room[1]];
/** A sala sem a sombra no chão, em px do mundo. */
export const roomView = () => [S.view[0] - S.room[0], S.view[1] - S.room[1], S.view[2] - S.room[0], S.view[3] - S.room[1]];
/** Todo lugar onde alguém pode ficar, com a cabeça e a fala por cima: o que a sala inteira enquadra. */
export const keepView = () => [S.keep[0] - S.room[0], S.keep[1] - S.room[1], S.keep[2] - S.room[0], S.keep[3] - S.room[1]];

/** Quantas mesas, lugares no balcão, em pé e sentados no descanso a sala tem. */
export const LUGARES = Object.freeze({ mesas: S.desks.length, ilhas: S.islands.length, balcao: S.help.spots.length, emPe: S.lounge.stand.length, sentados: S.lounge.seats.length });
/** As poses que os desenhos de pessoa têm (`art/<tom>/people/<rosto>-<pose>.svg`) e quantos rostos. */
export const POSES = Object.freeze([...S.poses]);
export const ROSTOS = S.looks;

/** O estado da sala do AgentShift (`sala.js`, ESTADOS) para o da cena: quem espera você vai ao balcão, quem terminou
 *  comemora no descanso, quem está parado toma café, quem trabalha senta à mesa. */
export const ESTADO_DA_CENA = Object.freeze({ erro: "needs", espera: "needs", confianca: "approve", pronto: "done", trabalhando: "working", ocioso: "idle" });

export function lookIndex(id) {
  let h = 2166136261;
  for (const ch of String(id)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return (h >>> 0) % S.looks;
}

function spriteAt(name, c, i, z, key, id) {
  const bb = S.sprites[name], [x, y] = world(c, i, z);
  return { kind: "sprite", name, id, x: x + bb[0], y: y + bb[1], w: bb[2] - bb[0], h: bb[3] - bb[1], key };
}
function fxAt(name, x, y) {
  const bb = S.fx[name];
  return { kind: "fx", name, x: x + bb[0], y: y + bb[1], w: bb[2] - bb[0], h: bb[3] - bb[1] };
}
/** A sombra de quem está em pé com os pés em [x, y] (px do mundo): a de quem anda. */
export const shadowBox = ([x, y]) => fxAt("shadow", x, y);
// Uma placa: o ponto da placa (x, y) e o pé do poste, em px do mundo.
function signAt(at, extra) {
  const [x, y] = world(at.c, at.i, at.z), [, foot] = world(at.c, at.i, at.z0);
  return { x, y, foot, ...extra };
}

const ON_CHAIR = new Set(["sit", "back", "cup"]);
const SPOT_KIND = { needs: "help", approve: "help", done: "stand", idle: "seat" };
const SPOT_KEY = /^(help|stand|seat):(\d+)$/;
const SEAT_POSE = (d) => (d.side === "far" ? "sit" : "back");
// A placa da ilha fica na ponta esquerda dela, no alto de um poste, acima das cabeças da fileira de trás.
const PLACA_DA_ILHA = { dc: 0, di: -0.1, z: 2.0, z0: 1.0 };

/**
 * A cena. sessions: [{ id, space, spaceName, state: needs|approve|working|done|idle }], na ordem da sala; seats: o
 * mapa de `assign` (feito sobre a sala inteira, sem a busca). Devolve os desenhos de trás para a frente (a sala
 * primeiro), as pessoas por id (pés, cabeça, ponto da fala), as placas das zonas e das ilhas, quantos ficaram sem lugar
 * (`hidden`) e a caixa da sala.
 * @param {{ id: string, space?: string, spaceName?: string, state: string }[]} sessions
 * @param {{ desk?: Record<string, number>, spot?: Record<string, string> } | null} seats
 * @returns {{ drawables: any[], people: Record<string, { id: string, feet: number[], head: number[], say: number[], state: string, pose: string }>, signs: any[], placas: any[], hidden: number, bounds: number[] }}
 */
export function layout(sessions, seats) {
  /** @type {any[]} */
  const out = [];
  /** @type {Record<string, any>} */
  const people = {};
  const desk = seats?.desk ?? {}, spot = seats?.spot ?? {};
  const deskOf = (id) => {
    const n = desk[id];
    return Number.isInteger(n) && n >= 0 && n < S.desks.length ? n : -1;
  };
  const spotOf = (s, kind) => {
    const m = typeof spot[s.id] === "string" ? SPOT_KEY.exec(spot[s.id]) : null;
    return m && m[1] === kind ? Number(m[2]) : -1;
  };
  let hidden = 0;

  const person = (s, pose, c, i, z, key, o = {}) => {
    const [fx, fy] = world(c, i, z), bb = S.people;
    const halo = o.halo ? fxAt("halo", fx, fy) : null;
    const shadow = (o.shadow ?? !ON_CHAIR.has(pose)) ? fxAt("shadow", fx, fy) : null;
    out.push({ kind: "person", id: s.id, look: lookIndex(s.id), pose, x: fx + bb[0], y: fy + bb[1], w: bb[2] - bb[0], h: bb[3] - bb[1], key, feet: [fx, fy], halo, shadow });
    const head = [fx, fy - (pose === "cup" ? S.head.seat : S.head.stand)];
    // `say`: onde a ponta da fala termina, sobre a cabeça
    const say = [head[0] + 2, head[1] - (S.head.top - S.head.stand) - 3];
    people[s.id] = { id: s.id, feet: [fx, fy], head, say, state: s.state, pose };
  };

  // A ilha guarda as mesas e as cadeiras; a que não tem ninguém numa mesa fica cinza. A placa diz de quem é.
  const daIlha = new Map();
  for (const s of sessions) {
    const n = deskOf(s.id);
    if (n < 0) continue;
    const ilha = S.desks[n].island;
    if (!daIlha.has(ilha)) daIlha.set(ilha, []);
    const nomes = daIlha.get(ilha);
    const nome = String(s.spaceName ?? s.space ?? "");
    if (nome && !nomes.includes(nome)) nomes.push(nome);
  }
  S.islands.forEach((is, n) => out.push(spriteAt(daIlha.has(n) ? `island-${n}` : "island-idle", is.c, is.i, 0, depth(is.c + S.IW / 2, is.i + S.ID / 2), `ilha-${n}`)));
  S.desks.forEach((d, n) => {
    if (d.side === "far") { out.push(spriteAt("chair-far", d.c, d.i, 0, depth(d.c, d.i) - 0.05, `cadeira-${n}`)); return; }
    // o encosto da cadeira da frente fica na frente de quem senta nela
    out.push(spriteAt("chair-seat", d.c, d.i, 0, depth(d.c, d.i) - 0.05, `cadeira-${n}`));
    out.push(spriteAt("chair-back-near", d.c, d.i, 0, depth(d.c, d.i + 0.3), `encosto-${n}`));
  });

  for (const s of sessions) {
    const n = deskOf(s.id);
    const d = n >= 0 ? S.desks[n] : null;
    const antes = out.length;
    if (s.state === "working") {
      if (d) {
        person(s, SEAT_POSE(d), d.c, d.i, 0, depth(d.c, d.i));
        if (d.side === "near") {
          const is = S.islands[d.island];
          out.push(spriteAt("screen-on", is.c + d.sc, is.i, 0, depth(is.c + S.IW / 2, is.i + S.ID / 2) + 0.01, `tela-${n}`));
        }
      }
    } else if (s.state === "needs" || s.state === "approve") {
      const k = spotOf(s, "help");
      if (k >= 0 && k < S.help.spots.length) {
        const sp = S.help.spots[k];
        person(s, "wave", sp.c, sp.i, 0, depth(sp.c, sp.i), { halo: s.state === "needs" });
      } else if (d) {
        // em pé na própria mesa, os móveis escondem os pés: sem halo e sem sombra
        person(s, "wave", d.c, d.i, 0, depth(d.c, d.i), { shadow: false });
      }
    } else if (s.state === "done") {
      const k = spotOf(s, "stand");
      if (k >= 0 && k < S.lounge.stand.length) {
        const sp = S.lounge.stand[k];
        person(s, "cheer", sp.c, sp.i, 0, depth(sp.c, sp.i));
      } else if (d) person(s, SEAT_POSE(d), d.c, d.i, 0, depth(d.c, d.i));
    } else if (s.state === "idle") {
      const k = spotOf(s, "seat");
      if (k >= 0 && k < S.lounge.seats.length) {
        const sp = S.lounge.seats[k];
        person(s, "cup", sp.c, sp.i, sp.z ?? 0, sp.key ?? depth(sp.c, sp.i));
      } else if (d) person(s, "cup", d.c, d.i, 0.45, depth(d.c, d.i));
    }
    if (out.length === antes) hidden++;
  }

  S.decor.forEach((d, n) => out.push(spriteAt(d.s, d.c, d.i, d.z, d.key, `enfeite-${n}`)));
  out.sort((a, b) => a.key - b.key);
  const [rw, rh] = roomSize();
  out.unshift({ kind: "room", name: "room", id: "sala", x: 0, y: 0, w: rw, h: rh, key: -1e9 });
  const signs = [
    signAt(S.help.sign, { label: "Balcão", zone: true }),
    signAt(S.lounge.sign, { label: "Descanso", zone: true }),
  ];
  const placas = [...daIlha].sort(([a], [b]) => a - b).map(([n, nomes]) => {
    const is = S.islands[n];
    return signAt({ c: is.c + PLACA_DA_ILHA.dc, i: is.i + PLACA_DA_ILHA.di, z: PLACA_DA_ILHA.z, z0: PLACA_DA_ILHA.z0 }, { label: nomes.join(" · "), ilha: n });
  });
  return { drawables: out, people, signs, placas, hidden, bounds: roomView() };
}

/** As placas para uma vista a `k` px de tela por px do mundo: o texto, o tamanho da letra, a largura e a altura da
 *  placa, o quanto ela desliza (`dx`) do poste e o tamanho do poste, em px de tela, cada uma com o índice `n`. A placa
 *  fica dentro de `cam` (o retângulo da câmera, em px do mundo) deslizando para o lado; a que, assim, sairia de cima do
 *  poste é deixada de fora.
 * @param {any[]} signs @param {number} k @param {{ x: number, y: number, w: number, h: number } | null} [cam] */
export function signPlates(signs, k, cam = null) {
  const fs = Math.max(9, Math.min(13, Math.round(8 + 2.6 * k))), h = fs + 6;
  const cw = fs * 0.6, pad = fs * 1.5;
  const out = signs.map((g, n) => {
    const text = String(g.label ?? ""), w = text.length * cw + pad;
    return { ...g, n, text, fs, h, w, dx: Math.max(0, w / 2 - 48 * k), post: Math.max(0, (g.foot - g.y) * k) };
  });
  out.sort((a, b) => a.n - b.n);
  return out.filter((g) => {
    if (!cam) return true;
    const m = 4, px = (g.x - cam.x) * k, y = (g.y - cam.y) * k - g.h;
    const cx = Math.max(m + g.w / 2, Math.min(cam.w * k - m - g.w / 2, px + g.dx));
    g.dx = cx - px;
    return Math.abs(g.dx) <= g.w / 2 - g.h / 2 && y >= m && y + g.h <= cam.h * k - m;
  });
}

const FOCUS_W = 660;
/**
 * O retângulo da câmera, em px do mundo, para uma vista de `vw` × `vh` px de tela.
 * focus: uma pessoa de layout().people para enquadrar. Senão, a sala inteira, que nunca anda com as pessoas: mostra a
 * largura toda da sala e cabe o que keepView() guarda na faixa livre abaixo dos chips (uma vista larga corta os cantos
 * do fundo e da frente em vez de encolher a sala). bounds: a sala, de onde a câmera não sai enquanto é menor que ela.
 * o.inset: os px que a vista guarda no alto para a faixa dela. o.at: em que fração da largura fica a cabeça
 * enquadrada (0,36): numa vista estreita ela vai para a esquerda, para o cartão caber à direita.
 * @param {number} vw @param {number} vh @param {{ head: number[] } | null} focus @param {number[] | null} bounds
 * @param {{ inset?: number, at?: number }} [o]
 */
export function camera(vw, vh, focus, bounds, o = {}) {
  const aspect = vh / vw;
  if (focus) {
    const w = FOCUS_W, h = w * aspect, at = Number.isFinite(o.at) ? o.at : 0.36;
    return { x: focus.head[0] - w * at, y: focus.head[1] + 14 - h * 0.5, w, h };
  }
  const b = bounds && Number.isFinite(bounds[0]) ? bounds : roomView();
  const keep = keepView(), pad = 8;
  const clamp = (v, lo, hi) => (hi < lo ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v)));
  const inset = Number.isFinite(o.inset) ? o.inset : 52;
  const band = Math.max(1, vh - inset);
  let w = Math.max(b[2] - b[0], keep[2] - keep[0]) + pad * 2;
  w = Math.max(w, ((keep[3] - keep[1]) + pad * 2) * vw / band);
  const h = w * aspect;
  const k = vw / w;
  let y = (keep[1] + keep[3]) / 2 - (inset + band / 2) / k;
  if (h >= b[3] - b[1] + pad * 2) y = (b[1] + b[3]) / 2 - h / 2;
  if (keep[1] < y + inset / k) y = keep[1] - inset / k;
  else if (keep[3] > y + vh / k) y = keep[3] - vh / k;
  return { x: clamp((keep[0] + keep[2]) / 2 - w / 2, b[0] - pad, b[2] + pad - w), y, w, h };
}

const SPOT_LIMIT = { help: "help", stand: "stand", seat: "seats" };
const countOf = (v) => (Number.isFinite(v) && v > 0 ? Math.trunc(v) : 0);
/** As vagas da sala, no formato que `assign` recebe. */
export const VAGAS = Object.freeze({ desks: S.desks, help: S.help.spots.length, stand: S.lounge.stand.length, seats: S.lounge.seats.length });

/**
 * Lugares que duram: cada sessão guarda a mesa enquanto vive, e o estado escolhe uma vaga (balcão, em pé ou sentado no
 * descanso). sessions: [{ id, space, state }] na ordem da sala; scene: { desks: [{ island }], help, stand, seats }, as
 * mesas ilha por ilha; prev: um resultado anterior. Puro. Devolve { desk: { [id]: n }, spot: { [id]: "help:k" |
 * "stand:k" | "seat:k" }, hidden: [id] }. O mapa das mesas guarda também a de quem sumiu desta leitura (para quem pisca
 * pegar a mesa de volta); essa mesa só é dada a outro quando não há mais nenhuma livre. Quem chega senta na ilha de
 * alguém do mesmo espaço, senão numa ilha vazia, senão em qualquer mesa.
 * @param {any[]} sessions @param {any} scene @param {any} [prev]
 * @returns {{ desk: Record<string, number>, spot: Record<string, string>, hidden: string[] }}
 */
export function assign(sessions, scene, prev) {
  const list = Array.isArray(sessions) ? sessions : [];
  const desks = Array.isArray(scene?.desks) ? scene.desks : [];
  const islands = desks.map((d, n) => (Number.isFinite(d?.island) ? d.island : n));
  const deskCount = desks.length;
  const prevDesk = prev?.desk && typeof prev.desk === "object" ? prev.desk : {};
  const prevSpot = prev?.spot && typeof prev.spot === "object" ? prev.spot : {};

  const order = [], present = new Set();
  for (const s of list) {
    if (!s || s.id === undefined || s.id === null) continue;
    const id = String(s.id);
    if (present.has(id)) continue;
    present.add(id); order.push(s);
  }

  /** @type {Record<string, number>} */
  const desk = {};
  const held = new Map(), reserved = new Map(), waiting = [];
  for (const s of order) {
    const n = prevDesk[s.id];
    if (Number.isInteger(n) && n >= 0 && n < deskCount && !held.has(n)) { desk[s.id] = n; held.set(n, s); }
    else waiting.push(s);
  }
  for (const id of Object.keys(prevDesk)) {
    if (present.has(id)) continue;
    const n = prevDesk[id];
    if (!Number.isInteger(n) || n < 0 || n >= deskCount || held.has(n) || reserved.has(n)) continue;
    desk[id] = n; reserved.set(n, id);
  }

  const lowestOn = (cands, pred) => {
    let best = null;
    for (const n of cands) {
      if (!pred(n)) continue;
      if (best === null || islands[n] < islands[best] || (islands[n] === islands[best] && n < best)) best = n;
    }
    return best;
  };
  const chooseDesk = (cands, s) => {
    const same = new Set(), used = new Set();
    for (const [n, o] of held) {
      used.add(islands[n]);
      if (o.space === s.space) same.add(islands[n]);
    }
    return lowestOn(cands, (n) => same.has(islands[n]))
      ?? lowestOn(cands, (n) => !used.has(islands[n]))
      ?? cands.reduce((a, n) => (a === null || n < a ? n : a), null);
  };

  for (const s of waiting) {
    const free = [];
    for (let n = 0; n < deskCount; n++) if (!held.has(n) && !reserved.has(n)) free.push(n);
    let n = chooseDesk(free, s), gone = null;
    if (n === null) {
      n = chooseDesk([...reserved.keys()], s);
      if (n !== null) gone = reserved.get(n);
    }
    if (n === null) continue;
    if (gone !== null) { delete desk[gone]; reserved.delete(n); }
    desk[s.id] = n; held.set(n, s);
  }

  /** @type {Record<string, string>} */
  const spot = {};
  /** @type {Record<string, any[]>} */
  const groups = { help: [], stand: [], seat: [] };
  for (const s of order) { const kind = SPOT_KIND[s.state]; if (kind) groups[kind].push(s); }
  for (const kind of ["help", "stand", "seat"]) {
    const limit = countOf(scene?.[SPOT_LIMIT[kind]]);
    const used = new Set(), left = [];
    for (const s of groups[kind]) {
      const m = typeof prevSpot[s.id] === "string" ? SPOT_KEY.exec(prevSpot[s.id]) : null;
      const k = m && m[1] === kind ? Number(m[2]) : NaN;
      if (Number.isInteger(k) && k >= 0 && k < limit && !used.has(k)) { spot[s.id] = `${kind}:${k}`; used.add(k); }
      else left.push(s);
    }
    for (const s of left) {
      let k = 0;
      while (k < limit && used.has(k)) k++;
      if (k < limit) { spot[s.id] = `${kind}:${k}`; used.add(k); }
    }
  }

  // só as chaves próprias: um id como "constructor" não conta como lugar
  const owns = (map, id) => Object.prototype.hasOwnProperty.call(map, String(id));
  const hidden = order.filter((s) => !owns(desk, s.id) && !owns(spot, s.id)).map((s) => s.id);
  return { desk, spot, hidden };
}

const objeto = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/**
 * Um mapa de lugares, só com o que tem forma: `{ desk: { terminal: n }, spot: { terminal: "help:k" | "stand:k" |
 * "seat:k" } }` (o `agentshift-escritorio.assentos` guarda só o `desk`). O formato da M6-e (terminal -> { espaco,
 * assento }) vale vazio.
 * @returns {{ desk: Record<string, number>, spot: Record<string, string> }}
 */
export function lerAssentos(raw) {
  /** @type {{ desk: Record<string, number>, spot: Record<string, string> }} */
  const saida = { desk: {}, spot: {} };
  if (!objeto(raw)) return saida;
  if (objeto(raw.desk))
    for (const [t, n] of Object.entries(raw.desk)) if (Number.isInteger(n) && n >= 0 && n < S.desks.length) saida.desk[t] = n;
  if (objeto(raw.spot))
    for (const [t, v] of Object.entries(raw.spot)) if (typeof v === "string" && SPOT_KEY.test(v)) saida.spot[t] = v;
  return saida;
}

/**
 * Os lugares de agora, a gravar: `assign` sobre a sala inteira (sem a busca), a partir do mapa anterior sem quem
 * fechou (`vivos`: os terminais que ainda existem; quem saiu do escopo fica, para a volta). Sem `hidden`.
 * @param {{ desk: Record<string, number>, spot: Record<string, string> }} anterior
 * @param {{ id: string, space: string, state: string }[]} sessoes @param {string[] | null} [vivos]
 * @returns {{ desk: Record<string, number>, spot: Record<string, string> }}
 */
export function assentar(anterior, sessoes, vivos = null) {
  const v = vivos ? new Set(vivos) : null;
  const podar = (m) => Object.fromEntries(Object.entries(m ?? {}).filter(([t]) => !v || v.has(t)));
  const r = assign(sessoes, VAGAS, { desk: podar(anterior?.desk), spot: podar(anterior?.spot) });
  return { desk: r.desk, spot: r.spot };
}
