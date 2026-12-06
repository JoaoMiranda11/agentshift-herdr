// Arte adaptada de Herdr Pets, sprites.js:6–263 (Giulio Capecchi, MIT, d5ab359; LICENCA-MIT).
// As 18 espécies e o ovo mantêm a grade de 24 px. Uma pose estática, textos em português e raridades do tema.
// ["e",cx,cy,rx,ry,key] ellipse · ["r",x,y,w,h,key] rect · ["p",[[x,y]...],key] polygon · key null erases.
// hatX: the column a hat sits on. eyes: centres of the 3×3 eye cells.
export const ESPECIES = [
  { id: "duck", name: "Pato", hatX: 14, eyes: [[15, 9]], pal: { b: "#f6cf45", l: "#fbe58c", a: "#f08a24", d: "#d9a514" },
    shapes: [["e",10,17,7,5,"b"],["e",14.5,10,4.5,4.5,"b"],["r",18,10,3,2,"a"],["e",9,17,3.5,2.5,"d"],["r",8,22,3,1,"a"],["r",13,22,3,1,"a"]],
    frase: "Quá. Já tentou me explicar o problema?" },
  { id: "goose", name: "Ganso", hatX: 16, eyes: [[17, 7]], pal: { b: "#f4f1ea", l: "#d9d3c4", a: "#f08a24" },
    shapes: [["e",10,18,7,4.5,"b"],["e",8,17.5,4,2.5,"l"],["r",14,8,3,9,"b"],["e",16,8,3.5,3,"b"],["r",19,8,3,2,"a"]],
    frase: "Quem mexeu na minha branch?" },
  { id: "blob", name: "Geleca", hatX: 12, eyes: [[9, 14],[14, 14]], pal: { b: "#7bd389", l: "#c4f3cb" },
    shapes: [["e",12,15,8.5,7,"b"],["e",12,21,9.5,1.5,"b"],["e",8,11,2,1.2,"l"],["r",11,17,2,1,"k"]],
    frase: "Sou 90% café e rastros de erro." },
  { id: "cat", name: "Gato", hatX: 12, eyes: [[9, 12],[14, 12]], pal: { b: "#f0a35a", l: "#fbd3a3", d: "#c9762f", p: "#f08a9a" },
    shapes: [["e",19.5,17,1.5,4,"b"],["e",12,18,6.5,4.5,"b"],["e",12,19,3,2.5,"l"],["e",12,12,6.5,5,"b"],["p",[[6,10],[6.5,4],[10.5,8]],"b"],["p",[[18,10],[17.5,4],[13.5,8]],"b"],["r",11,7,2,2,"d"],["r",11,14,2,1,"p"]],
    frase: "Derrubei seu commit da mesa. De propósito." },
  { id: "dragon", name: "Dragão", hatX: 15, eyes: [[14, 10],[17, 10]], pal: { b: "#5bbf6a", l: "#f1e3a8", a: "#f3e6c4", d: "#3c8d4a" },
    shapes: [["p",[[5,20],[1,15],[3,14],[8,18]],"b"],["p",[[8,14],[4,7],[7,8],[10,6],[11,13]],"d"],["e",12,17,6,5,"b"],["e",13,18,3,3,"l"],["e",15,11,5,4,"b"],["e",19,12,2.5,2,"b"],["p",[[12,8],[11,4],[14,7]],"a"],["p",[[17,8],[18,4],[19.5,8]],"a"],["r",20,11,1,1,"k"],["r",9,21,2,2,"d"],["r",14,21,2,2,"d"]],
    frase: "Só cuspo fogo em teste que falha de vez em quando." },
  { id: "octopus", name: "Polvo", hatX: 12, eyes: [[9, 12],[14, 12]], pal: { b: "#e57bb0", l: "#f7b9d7", d: "#b84d86" },
    shapes: [["e",12,12,7,6.5,"b"],["r",5,15,2,6,"b"],["r",8,16,2,6,"b"],["r",11,16,2,6,"b"],["r",14,16,2,6,"b"],["r",17,15,2,6,"b"],["r",4,20,1,1,"b"],["r",19,20,1,1,"b"],["e",8,8,1.2,1.2,"l"],["e",15,7.5,1,1,"l"],["r",11,15,2,1,"d"]],
    frase: "Oito braços e nenhum conflito de merge." },
  { id: "owl", name: "Coruja", hatX: 12, eyes: [[9, 12],[14, 12]], pal: { b: "#a0724a", l: "#e9d6b4", a: "#f0a830", d: "#6f4b2e" },
    shapes: [["e",5.5,16,1.5,4,"d"],["e",18.5,16,1.5,4,"d"],["e",12,15,7,7.5,"b"],["p",[[6,10],[5,5],[9,8]],"b"],["p",[[18,10],[19,5],[15,8]],"b"],["e",12,18,4,4,"l"],["r",11,17,1,1,"d"],["r",13,19,1,1,"d"],["e",9.5,12.5,2.5,2.5,"w"],["e",14.5,12.5,2.5,2.5,"w"],["p",[[11,14],[13,14],[12,16]],"a"],["r",9,22,2,1,"a"],["r",13,22,2,1,"a"]],
    frase: "Uhu… você leu a documentação?" },
  { id: "penguin", name: "Pinguim", hatX: 12, eyes: [[10, 11],[13, 11]], pal: { b: "#2c3550", l: "#ffffff", a: "#f5a623", d: "#1d2438" },
    shapes: [["e",5.5,16,1.5,4,"d"],["e",18.5,16,1.5,4,"d"],["e",12,15,6.5,7.5,"b"],["e",12,17,4.5,5,"l"],["e",12,11,4,2.5,"l"],["r",11,13,2,1,"a"],["r",8,22,3,1,"a"],["r",13,22,3,1,"a"]],
    frase: "Tudo sob controle. Só esfriou em produção." },
  { id: "turtle", name: "Tartaruga", hatX: 11, eyes: [[20, 14]], pal: { b: "#9ccf6a", d: "#4f8a3c", a: "#d8c27a", s: "#6fae55" },
    shapes: [["r",5,19,3,3,"b"],["r",14,19,3,3,"b"],["r",2,18,2,1,"b"],["e",19.5,15,3,2.5,"b"],["e",11,15,7.5,6,"d"],["r",3,18,16,2,"a"],["e",11,13,2.5,2,"s"],["e",6.5,15.5,1.5,1.5,"s"],["e",15.5,15.5,1.5,1.5,"s"]],
    frase: "Devagar e sempre. O CI também demora." },
  { id: "snail", name: "Caracol", hatX: 10, eyes: [[16, 8],[19, 8]], pal: { b: "#c7d48f", a: "#d98b4a", d: "#9c5a28" },
    shapes: [["e",12,20,9,2,"b"],["e",18,16,2.5,4,"b"],["r",16,8,1,5,"b"],["r",19,8,1,5,"b"],["e",10,14,6,6,"a"],["r",8,11,5,1,"d"],["r",12,11,1,5,"d"],["r",8,15,5,1,"d"],["r",8,12,1,3,"d"],["r",10,13,1,1,"d"]],
    frase: "Já vou. Ainda estou fazendo checkout." },
  { id: "ghost", name: "Fantasma", hatX: 12, eyes: [[9, 12],[14, 12]], pal: { b: "#ecebf7", p: "#f5b0c8" },
    shapes: [["e",12,12,7,6.5,"b"],["r",5,12,14,9,"b"],["e",8,20.8,1.2,1.3,null],["e",12,20.8,1.2,1.3,null],["e",16,20.8,1.2,1.3,null],["r",6,15,2,1,"p"],["r",16,15,2,1,"p"],["e",12,16,1,1.2,"k"]],
    frase: "Bu! Ah, era só uma falha de segmentação." },
  { id: "axolotl", name: "Axolote", hatX: 12, eyes: [[9, 11],[14, 11]], pal: { b: "#f7a9c4", l: "#fcd5e3", d: "#e0628f" },
    shapes: [["p",[[16,19],[21,16],[20,21]],"b"],["e",12,18,5,4,"b"],["e",12,12,7,5,"b"],["r",2,9,4,1,"d"],["r",2,11,4,1,"d"],["r",2,13,4,1,"d"],["r",18,9,4,1,"d"],["r",18,11,4,1,"d"],["r",18,13,4,1,"d"],["r",11,14,2,1,"d"],["e",12,19,2.5,2,"l"]],
    frase: "Eu regenero código perdido. Quase sempre." },
  { id: "capybara", name: "Capivara", hatX: 12, eyes: [[9, 10],[14, 10]], pal: { b: "#b07a4e", l: "#c99a6e", d: "#7a5233" },
    shapes: [["e",12,18,8.5,4.5,"b"],["e",6.5,7,1.5,1.5,"d"],["e",17.5,7,1.5,1.5,"d"],["e",12,11,6,5,"b"],["e",12,14,4,2.2,"l"],["r",10,13,1,1,"d"],["r",13,13,1,1,"d"],["r",7,22,2,1,"d"],["r",15,22,2,1,"d"]],
    frase: "Relaxa. Até esse bug passa." },
  { id: "cactus", name: "Cacto", hatX: 12, eyes: [[10, 11],[13, 11]], pal: { b: "#57a86a", a: "#c8693f", t: "#a5512d", p: "#ff7aa8", d: "#3d7d4c" },
    shapes: [["r",9,8,6,12,"b"],["e",12,8,3,2,"b"],["r",4,9,3,5,"b"],["r",6,12,3,2,"b"],["r",17,7,3,5,"b"],["r",15,10,3,2,"b"],["r",9,15,1,4,"d"],["r",14,15,1,4,"d"],["e",12,6,1.5,1,"p"],["r",7,19,10,4,"a"],["r",6,19,12,1,"t"],["r",11,13,2,1,"k"]],
    frase: "Me abraça. Pensando bem, melhor não." },
  { id: "robot", name: "Robô", hatX: 8, eyes: [[9, 10],[14, 10]], eyeColor: "#59e3ff", pal: { b: "#a9b4c2", d: "#6c7889", v: "#23324a", c: "#59e3ff", r: "#ff5a5a" },
    shapes: [["r",11,3,2,3,"d"],["r",11,2,2,1,"r"],["r",6,6,12,8,"b"],["r",7,8,10,4,"v"],["r",5,8,1,3,"d"],["r",18,8,1,3,"d"],["r",10,14,4,1,"d"],["r",7,15,10,6,"b"],["r",10,16,4,3,"d"],["r",11,17,1,1,"c"],["r",12,17,1,1,"r"],["r",4,15,2,5,"d"],["r",18,15,2,5,"d"],["r",8,21,3,2,"d"],["r",13,21,3,2,"d"]],
    frase: "Bip. Rodei zero testes. Todos passaram." },
  { id: "rabbit", name: "Coelho", hatX: 12, eyes: [[9, 12],[14, 12]], pal: { b: "#f2ede4", p: "#f5a9b8", d: "#d8d0c2" },
    shapes: [["e",9.5,5.5,1.8,4.5,"b"],["e",14.5,5.5,1.8,4.5,"b"],["e",9.5,5.5,.7,3,"p"],["e",14.5,5.5,.7,3,"p"],["e",12,19,6,3.5,"b"],["e",12,13,6,5,"b"],["r",11,15,2,1,"p"]],
    frase: "Já cavei três túneis pelo seu monorepo." },
  { id: "mushroom", name: "Cogumelo", hatX: 12, eyes: [[10, 15],[13, 15]], pal: { b: "#d9473f", l: "#ffffff", s: "#f1e2c4", d: "#c9b48f" },
    shapes: [["e",12,12,9,6.5,"b"],["r",0,13,24,8,null],["r",5,12,14,1,"d"],["r",8,12,8,9,"s"],["e",12,20.5,4.5,1.5,"s"],["e",8,8.5,1.5,1.2,"l"],["e",15.5,7.5,1.2,1,"l"],["e",17,10.5,1,.8,"l"],["r",11,17,2,1,"k"]],
    frase: "Cresço no escuro, como seus TODOs." },
  { id: "chonk", name: "Gatão", hatX: 12, eyes: [[9, 13],[14, 13]], pal: { b: "#c9b39a", l: "#efe3d2", d: "#8f7a63", p: "#f08a9a" },
    shapes: [["e",12,15.5,10,7,"b"],["p",[[5,11],[6,6],[9.5,9]],"b"],["p",[[19,11],[18,6],[14.5,9]],"b"],["e",12,18.5,6,3.5,"l"],["r",11,9,2,2,"d"],["r",11,15,2,1,"p"],["r",7,22,2,1,"d"],["r",15,22,2,1,"d"]],
    frase: "Eu só tenho muitas dependências." },
];

export const RARIDADES = [
  { id: "common", name: "Comum", tema: "muted", stars: 1, weight: 50, floor: 5, outline: "#1b1d2a" },
  { id: "uncommon", name: "Incomum", tema: "ansi2", stars: 2, weight: 27, floor: 15, outline: "#1b1d2a" },
  { id: "rare", name: "Raro", tema: "ansi4", stars: 3, weight: 14, floor: 25, outline: "#1a4aa8" },
  { id: "epic", name: "Épico", tema: "ansi5", stars: 4, weight: 6, floor: 35, outline: "#5a2196", aura: "#a05ae673" },
  { id: "legendary", name: "Lendário", tema: "ansi3", stars: 5, weight: 3, floor: 50, outline: "#7a4f00", aura: "#ffc4288c", sparkle: "#ffe27a" },
];
const RAR = Object.fromEntries(RARIDADES.map((r) => [r.id, r]));
const SP = Object.fromEntries(ESPECIES.map((s) => [s.id, s]));

const HAT_COL = { y: "#ffcf33", r: "#e63946", k: "#1b1d2a", b: "#3d7be0", p: "#8a4fd8", w: "#ffffff", c: "#2fb3a0", a: "#f08a24" };
export const CHAPEUS = {
  crown: { name: "Crown", rows: ["y.y.y", "yyyyy", "yryry"] },
  tophat: { name: "Top hat", rows: [".kkk.", ".kkk.", ".rrr.", "kkkkk"] },
  propeller: { name: "Propeller", rows: ["rrkbb", "..k..", ".ccc.", "ccccc"] },
  halo: { name: "Halo", rows: [".yyy.", "y...y", ".yyy.", "....."], bare: true },
  wizard: { name: "Wizard", rows: ["..p..", ".ppp.", ".pyp.", "ppppp"] },
  beanie: { name: "Beanie", rows: ["..w..", ".rrr.", "rrrrr", "wwwww"] },
  tinyduck: { name: "Tiny duck", rows: ["..yy.", "..yka", "yyyy.", ".yyy."] },
};
export const OLHOS = {
  dot: { glyph: "·", name: "Dot", pattern: ["...", ".k.", "..."] },
  star: { glyph: "✦", name: "Star", pattern: [".y.", "ywy", ".y."] },
  cross: { glyph: "×", name: "Cross", pattern: ["k.k", ".k.", "k.k"] },
  ring: { glyph: "◉", name: "Ring", pattern: ["kkk", "kwk", "kkk"] },
  swirl: { glyph: "@", name: "Swirl", pattern: [".kk", "kwk", "kk."] },
  round: { glyph: "°", name: "Round", pattern: ["...", ".wk", ".kk"] },
};
export const ATRIBUTOS = ["Depuração", "Paciência", "Caos", "Sabedoria", "Ironia"];
export const especieDe = (id) => SP[id];
export const raridadeDe = (id) => RAR[id];

const INK = "#1b1d2a";
const N4 = [[0, -1], [0, 1], [-1, 0], [1, 0]];

const hex2rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const rgb2hex = (r) => "#" + r.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
const mix = (h, t, to) => { const a = hex2rgb(h), b = to === "w" ? [255, 255, 255] : [0, 0, 0]; return rgb2hex(a.map((v, i) => v + (b[i] - v) * t)); };
function girarMatiz(h, deg) {
  let [r, g, b] = hex2rgb(h).map((v) => v / 255);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; let hh = 0, s = 0;
  if (mx !== mn) { const d = mx - mn; s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn);
    hh = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; hh *= 60; }
  if (s < .12) return h; // greys and whites keep their colour
  hh = (hh + deg) % 360; const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((hh / 60) % 2 - 1)), m = l - c / 2;
  const [r1, g1, b1] = hh < 60 ? [c, x, 0] : hh < 120 ? [x, c, 0] : hh < 180 ? [0, c, x] : hh < 240 ? [0, x, c] : hh < 300 ? [x, 0, c] : [c, 0, x];
  return rgb2hex([r1 + m, g1 + m, b1 + m].map((v) => v * 255));
}

function noPoligono(x, y, pts) {
  let ins = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) ins = !ins;
  }
  return ins;
}

const RASTER = {};
function rasterizar(sp) {
  if (RASTER[sp.id]) return RASTER[sp.id];
  const g = Array.from({ length: 24 }, () => Array(24).fill(null));
  for (const s of sp.shapes) {
    const key = s[s.length - 1];
    for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) {
      const px = x + .5, py = y + .5;
      const hit = s[0] === "e" ? ((px - s[1]) / s[3]) ** 2 + ((py - s[2]) / s[4]) ** 2 <= 1
        : s[0] === "r" ? x >= s[1] && x < s[1] + s[3] && y >= s[2] && y < s[2] + s[4]
        : noPoligono(px, py, s[1]);
      if (hit) g[y][x] = key;
    }
  }
  let top = 0;
  for (let y = 0; y < 24; y++) if (g[y][sp.hatX]) { top = y; break; }
  return (RASTER[sp.id] = { g, top });
}

// The egg an agent shows until its first prompt: pear-shaped (narrow top, round belly), cream with
// three amber spots and a highlight, shaded on the right and the bottom, outlined in ink.
export function gradeDoOvo() {
  const TOP = 3, BOTTOM = 21, W = 7.6, TAPER = 0.55, CY = (TOP + BOTTOM) / 2, RY = (BOTTOM - TOP) / 2;
  const inside = (x, y) => {
    const t = (y + 0.5 - CY) / RY;
    if (t < -1 || t > 1) return false;
    return Math.abs(x + 0.5 - 12) <= W * Math.sqrt(1 - t * t) * (1 + TAPER * 0.55 * t);
  };
  const SPOTS = [[10, 9], [11, 9], [14, 13], [15, 13], [9, 16], [10, 16]];
  const g = Array.from({ length: 24 }, (_, y) => Array.from({ length: 24 }, (_, x) => {
    if (!inside(x, y)) return [[0, 1], [1, 0], [0, -1], [-1, 0]].some(([dx, dy]) => inside(x + dx, y + dy)) ? INK : null;
    if (SPOTS.some(([sx, sy]) => sx === x && sy === y)) return "#e0a96d";
    if ((x === 9 && y >= 6 && y <= 8) || (x === 10 && y === 5)) return "#ffffff";
    return x >= 15 || y >= 20 ? "#e6d6b4" : "#fbf3e2";
  }));
  return g;
}

export function gradeDoPet(pet) {
  const sp = SP[pet.especie];
  if (!sp) throw new Error(`espécie desconhecida: ${pet.especie}`);
  const rar = RAR[pet.raridade] ?? RAR.common;
  const { g, top } = rasterizar(sp);
  const pal = { k: INK, w: "#ffffff", ...sp.pal };
  if (pet.shiny) for (const k in pal) if (k !== "k" && k !== "w") pal[k] = girarMatiz(pal[k], 150);
  const out = Array.from({ length: 24 }, () => Array(24).fill(null));
  const inside = (x, y) => y >= 0 && y < 24 && x >= 0 && x < 24;
  const filled = (x, y) => inside(x, y) && g[y][x] !== null;
  const set = (x, y, c) => { if (inside(x, y)) out[y][x] = c; };
  const put = (x, y, c) => { if (inside(x, y) && out[y][x] === null) out[y][x] = c; };

  for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) {
    const key = g[y][x];
    if (key) {
      let c = pal[key] ?? INK;
      if (key === "b") { if (!filled(x, y - 1)) c = mix(c, .28, "w"); else if (!filled(x, y + 1) || !filled(x + 1, y)) c = mix(c, .18, "k"); }
      out[y][x] = c;
    } else if (N4.some(([dx, dy]) => filled(x + dx, y + dy))) out[y][x] = "O";
  }

  const pattern = (OLHOS[pet.olhos] ?? OLHOS.dot).pattern;
  const eyeCol = { k: sp.eyeColor ?? INK, w: "#ffffff", y: "#ffcf33" };
  for (const [ex, ey] of sp.eyes) pattern.forEach((row, j) => [...row].forEach((ch, i) => { if (ch !== ".") set(ex - 1 + i, ey - 1 + j, eyeCol[ch]); }));

  if (pet.chapeu && CHAPEUS[pet.chapeu]) {
    const h = CHAPEUS[pet.chapeu], y0 = top - h.rows.length, cells = [];
    h.rows.forEach((row, j) => [...row].forEach((ch, i) => {
      const x = sp.hatX - 2 + i, y = y0 + j;
      if (ch !== "." && inside(x, y)) { out[y][x] = HAT_COL[ch]; cells.push([x, y]); }
    }));
    if (!h.bare) for (const [x, y] of cells) for (const [dx, dy] of N4) put(x + dx, y + dy, "O");
  }

  for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) if (out[y][x] === "O") out[y][x] = rar.outline;
  if (rar.aura) {
    const isO = (x, y) => inside(x, y) && out[y][x] === rar.outline;
    const ring = [];
    for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) if (out[y][x] === null && N4.some(([dx, dy]) => isO(x + dx, y + dy))) ring.push([x, y]);
    for (const [x, y] of ring) { out[y][x] = rar.aura; }
  }

  const deco = (x, y, c) => { if (inside(x, y) && out[y][x] === null) { out[y][x] = c; } };
  const plus = (x, y, c, core) => { deco(x, y, core); deco(x - 1, y, c); deco(x + 1, y, c); deco(x, y - 1, c); deco(x, y + 1, c); };
  if (rar.sparkle || pet.shiny) {
    const c = pet.shiny ? "#9ff3ff" : rar.sparkle;
    plus(21, 3, c, "#ffffff");
    deco(2, 18, c);
  }
  return out;
}
