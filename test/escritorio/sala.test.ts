// O escritório (M6-e; escritório antigo no plugin, 5.12b): a sala e a cena, puras. A sala lê do núcleo só pastas, escopo e
// fila (B11); a cena (lib/cena.js, de herdr-cozy-office) põe cada pessoa num lugar pelo estado.
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  DO_NUCLEO, PROPRIAS, chaveDeDispensa, destinoDaPessoa, espacosNoEscopo, lerDispensados, montarSala, podarDispensados, proximaDoGrupo, vizinha,
} from "../../mod/agentshift-escritorio/lib/sala.js";
import { ESTADO_DA_CENA, LUGARES, assentar, camera, keepView, layout, lerAssentos, lookIndex, roomView, signPlates } from "../../mod/agentshift-escritorio/lib/cena.js";
import { LOOK, lookCamera, panBy, zoomAt } from "../../mod/agentshift-escritorio/lib/olhar.js";
import { FALAS, STATE_HEX, TOKENS, WALK, focusAt, sayBoxes, stepWalk, tomDoFundo } from "../../mod/agentshift-escritorio/lib/desenho.js";

const PROG = (key: string, name = key) => ({ key, name, icon: null, tint: false, tile: null, color: null, shell: false, agent: true });
const aba = (id: string, name: string, index: number) => ({ id, index, name, named: true, active: false });
const esp = (id: string, name: string, folder: string, tabs: any[] = []) => ({ id, index: 1, name, folder, machine: null, active: false, tabs });
const ag = (address: string, space: string, tab: string, status = "idle", extra = {}) => ({ address, space, tab, status, program: PROG("claude", "Claude Code"), since: 100, ...extra });

const ESPACOS = [
  esp("s1", "api", "/w/loja/api", [aba("t1", "servidor", 1), aba("t2", "testes", 2)]),
  esp("s2", "site", "/w/blog/site", [aba("t3", "front", 1)]),
];
const PASTAS = { v: 1, atribuicoes: {}, pastas: [
  { id: "p-loja", nome: "Loja", cor: "ansi2", regras: [{ tipo: "caminho", caminho: "/w/loja" }] },
  { id: "p-blog", nome: "Blog", cor: "ansi4", regras: [{ tipo: "caminho", caminho: "/w/blog" }] },
] };
const AGENTES = [ag("a2", "s1", "t2", "working"), ag("a1", "s1", "t1", "blocked"), ag("a3", "s2", "t3", "done")];
const FILA = { v: 1, itens: [{ terminal: "a1", espaco: "s1", tipo: "bloqueio", desde: 50 }, { terminal: "a3", espaco: "s2", tipo: "pronto", desde: 70 }], vistos: [] };

describe("o que o escritório lê e grava", () => {
  it("do núcleo, só chaves que já existem (as três da sala e, na janela, o aviso do gerenciador de que vai removê-lo); o estado próprio sob agentshift-escritorio.*", () => {
    expect(Object.values(DO_NUCLEO).sort()).toEqual(["agentshift.escopo", "agentshift.fila", "agentshift.pastas", "agentshift.plugins.ultimo"]);
    for (const c of Object.values(PROPRIAS)) expect(c).toMatch(/^agentshift-escritorio\./);
  });
});

describe("montarSala", () => {
  it("uma ilha por espaço do escopo, pessoas na ordem das abas, com o estado da fila do núcleo", () => {
    const s = montarSala({ agentes: AGENTES, espacos: ESPACOS, pastas: PASTAS, escopo: { escopo: null }, fila: FILA });
    expect(s.nomeDoEscopo).toBe("Todas");
    expect(s.ilhas.map((i) => [i.nome, i.pessoas.map((p) => [p.terminal, p.nome, p.estado])])).toEqual([
      ["api", [["a1", "servidor", "espera"], ["a2", "testes", "trabalhando"]]],
      ["site", [["a3", "front", "pronto"]]],
    ]);
    expect(s.contagem).toEqual({ espera: 1, trabalhando: 1, terminou: 1 });
    expect(s.pessoas.find((p) => p.terminal === "a1")?.desde).toBe(50);
  });

  it("escolher uma pasta na barra deixa só os espaços dela; Todas mostra todos", () => {
    const loja = montarSala({ agentes: AGENTES, espacos: ESPACOS, pastas: PASTAS, escopo: { escopo: "p-loja" }, fila: FILA });
    expect(loja.ilhas.map((i) => i.id)).toEqual(["s1"]);
    expect(loja.nomeDoEscopo).toBe("Loja");
    // escopo de pasta apagada vale Todas, como no núcleo
    expect(montarSala({ agentes: AGENTES, espacos: ESPACOS, pastas: PASTAS, escopo: { escopo: "p-sumiu" }, fila: FILA }).ilhas).toHaveLength(2);
  });

  it("o arrasto (atribuição) também vale para o escopo, como na barra", () => {
    const pastas = { ...PASTAS, atribuicoes: { [JSON.stringify([null, "/w/blog/site"])]: "p-loja" } };
    expect(espacosNoEscopo({ espacos: ESPACOS, pastas, escopo: { escopo: "p-loja" } }).lista.map((s: any) => s.id)).toEqual(["s1", "s2"]);
  });

  it("o codex no diálogo de confiança vem da fila (não é agente para o herdr), no espaço que ela traz", () => {
    const fila = { itens: [{ terminal: "c9", espaco: "s2", tipo: "confianca", desde: 10 }] };
    const s = montarSala({ agentes: [], terminais: [{ address: "c9", program: PROG("codex", "Codex") }], espacos: ESPACOS, pastas: PASTAS, escopo: null, fila });
    expect(s.pessoas).toEqual([expect.objectContaining({ terminal: "c9", estado: "confianca", nome: "Codex", tipo: "confianca" })]);
    expect(s.contagem.espera).toBe(1);
    expect(destinoDaPessoa(s.pessoas[0])).toEqual({ name: "pane.focus", args: { terminal: "c9" } });
    expect(destinoDaPessoa({ terminal: "a1", tipo: "bloqueio", espaco: "s1" })).toEqual({ name: "agent.focus", args: { terminal: "a1" } });
  });

  it("o dispensado sai do 'Terminou' até terminar de novo (outro desde)", () => {
    const chave = chaveDeDispensa(FILA.itens[1]);
    const s = montarSala({ agentes: AGENTES, espacos: ESPACOS, pastas: PASTAS, escopo: null, fila: FILA, dispensados: [chave] });
    expect(s.pessoas.find((p) => p.terminal === "a3")?.estado).toBe("ocioso");
    expect(s.contagem.terminou).toBe(0);
    const outra = { itens: [{ ...FILA.itens[1], desde: 90 }] };
    expect(montarSala({ agentes: AGENTES, espacos: ESPACOS, pastas: PASTAS, escopo: null, fila: outra, dispensados: [chave] }).contagem.terminou).toBe(1);
    expect(podarDispensados([chave, "x@1"], FILA.itens)).toEqual([chave]);
    expect(lerDispensados(["a", 3, "a", null])).toEqual(["a"]);
  });

  it("a busca filtra por nome da pessoa ou do espaço, sem acento nem caixa; sem ninguém, diz que a busca esvaziou", () => {
    const base = { agentes: AGENTES, espacos: ESPACOS, pastas: PASTAS, escopo: null, fila: FILA };
    expect(montarSala({ ...base, busca: "SERVI" }).pessoas.map((p) => p.terminal)).toEqual(["a1"]);
    expect(montarSala({ ...base, busca: "site" }).pessoas.map((p) => p.terminal)).toEqual(["a3"]);
    const nada = montarSala({ ...base, busca: "zzz" });
    expect([nada.pessoas.length, nada.buscaVazia, nada.total]).toEqual([0, true, 3]);
    expect(montarSala({ ...base, agentes: [] }).buscaVazia).toBe(false);
  });

  it("tolera o shared vazio ou torto (o núcleo ainda não publicou)", () => {
    const s = montarSala({ agentes: AGENTES, espacos: ESPACOS, pastas: undefined, escopo: "x", fila: { itens: [null, { terminal: 3 }] } });
    expect(s.ilhas).toHaveLength(2);
    expect(s.contagem).toEqual({ espera: 1, trabalhando: 1, terminou: 0 });
  });
});

describe("navegação entre pessoas", () => {
  const pessoas = [
    { terminal: "a", estado: "pronto", desde: 5 }, { terminal: "b", estado: "espera", desde: 9 },
    { terminal: "c", estado: "erro", desde: 3 }, { terminal: "d", estado: "ocioso", desde: 1 },
  ];
  it("Espaço vai a quem espera há mais tempo e cicla; Shift+Espaço a quem terminou", () => {
    expect(proximaDoGrupo(pessoas, "espera", null)).toBe("c");
    expect(proximaDoGrupo(pessoas, "espera", "c")).toBe("b");
    expect(proximaDoGrupo(pessoas, "espera", "b")).toBe("c");
    expect(proximaDoGrupo(pessoas, "pronto", null)).toBe("a");
    expect(proximaDoGrupo([], "pronto", null)).toBeNull();
  });
  it("as setas andam na ordem da sala, com volta", () => {
    expect(vizinha(pessoas, null, 1)).toBe("a");
    expect(vizinha(pessoas, null, -1)).toBe("d");
    expect(vizinha(pessoas, "d", 1)).toBe("a");
    expect(vizinha(pessoas, "a", -1)).toBe("d");
  });
});

const ses = (id: string, space: string, state: string, spaceName = space) => ({ id, space, spaceName, state });
const pessoaDa = (L: any, id: string) => L.drawables.find((d: any) => d.kind === "person" && d.id === id);

describe("os lugares (assentar, de herdr-cozy-office)", () => {
  it("a sala tem seis ilhas de quatro mesas, cinco lugares no balcão, quatro em pé e cinco sentados no descanso", () => {
    expect(LUGARES).toEqual({ mesas: 24, ilhas: 6, balcao: 5, emPe: 4, sentados: 5 });
  });

  it("quem é do mesmo espaço senta na mesma ilha; outro espaço vai para uma ilha vazia; cheia, a próxima", () => {
    const s = [ses("a1", "s1", "working"), ses("a2", "s1", "working"), ses("b1", "s2", "working"), ...["a3", "a4", "a5"].map((id) => ses(id, "s1", "working"))];
    const m = assentar({ desk: {}, spot: {} }, s);
    const ilha = (id: string) => Math.floor(m.desk[id] / 4);
    expect([ilha("a1"), ilha("a2"), ilha("a3"), ilha("a4")]).toEqual([0, 0, 0, 0]);
    expect(ilha("b1")).toBe(1);
    expect(ilha("a5")).toBe(2); // a ilha 0 encheu; a 1 é de outro espaço, então a primeira vazia
  });

  it("a mesa dura: quem fica não muda quando outro sai; quem fechou sai do mapa; quem saiu do escopo guarda a mesa", () => {
    const m1 = assentar({ desk: {}, spot: {} }, [ses("a1", "s1", "working"), ses("a2", "s1", "working"), ses("a3", "s1", "working")]);
    const m2 = assentar(m1, [ses("a1", "s1", "working"), ses("a3", "s1", "working")], ["a1", "a3", "a2"]);
    expect([m2.desk.a1, m2.desk.a3]).toEqual([m1.desk.a1, m1.desk.a3]);
    expect(m2.desk.a2).toBe(m1.desk.a2); // vivo, fora do escopo: guarda
    const m3 = assentar(m2, [ses("a1", "s1", "working"), ses("a3", "s1", "working")], ["a1", "a3"]);
    expect(m3.desk.a2).toBeUndefined(); // fechou
  });

  it("o estado escolhe a vaga: espera no balcão, terminou em pé no descanso, parado sentado; trabalhando, só a mesa", () => {
    const m = assentar({ desk: {}, spot: {} }, [ses("e", "s", "needs"), ses("c", "s", "approve"), ses("p", "s", "done"), ses("o", "s", "idle"), ses("t", "s", "working")]);
    expect(m.spot).toEqual({ e: "help:0", c: "help:1", p: "stand:0", o: "seat:0" });
    expect(Object.keys(m.desk).sort()).toEqual(["c", "e", "o", "p", "t"]);
  });

  it("lerAssentos aceita só o que tem forma; o mapa da M6-e (terminal -> { espaco, assento }) vale vazio", () => {
    expect(lerAssentos({ desk: { a: 3, b: 99, c: "x" }, spot: { a: "help:1", b: "mesa:2" } })).toEqual({ desk: { a: 3 }, spot: { a: "help:1" } });
    expect(lerAssentos({ a1: { espaco: "s1", assento: 0 } })).toEqual({ desk: {}, spot: {} });
    expect(lerAssentos(null)).toEqual({ desk: {}, spot: {} });
  });
});

describe("a cena (layout, de herdr-cozy-office)", () => {
  const sala = [ses("t", "s1", "working", "api"), ses("e", "s1", "needs", "api"), ses("c", "s2", "approve", "site"), ses("p", "s2", "done", "site"), ses("o", "s2", "idle", "site")];
  const L = layout(sala, assentar({ desk: {}, spot: {} }, sala));

  it("cada estado do AgentShift tem um da cena", () => {
    expect(ESTADO_DA_CENA).toEqual({ erro: "needs", espera: "needs", confianca: "approve", pronto: "done", trabalhando: "working", ocioso: "idle" });
  });

  it("pessoas por estado: trabalhando senta à mesa, espera acena no balcão com halo, confiar acena sem halo, terminou comemora, parado toma café", () => {
    expect(["t", "e", "c", "p", "o"].map((id) => pessoaDa(L, id).pose)).toEqual(["sit", "wave", "wave", "cheer", "cup"]);
    expect(Boolean(pessoaDa(L, "e").halo)).toBe(true);
    expect(pessoaDa(L, "c").halo).toBeNull();
    // em pé, com sombra; sentado, sem
    expect(Boolean(pessoaDa(L, "p").shadow)).toBe(true);
    expect(pessoaDa(L, "t").shadow).toBeNull();
    expect(L.hidden).toBe(0);
  });

  it("o monitor acende só na mesa da frente de quem trabalha; a ilha sem ninguém fica cinza", () => {
    const m = { desk: { t: 1 }, spot: {} }; // mesa 1: a da frente da ilha 0
    const C = layout([ses("t", "s1", "working")], m);
    expect(C.drawables.filter((d: any) => d.name === "screen-on").map((d: any) => d.id)).toEqual(["tela-1"]);
    expect(C.drawables.filter((d: any) => d.kind === "sprite" && /^island/.test(d.name)).map((d: any) => d.name)).toEqual(
      ["island-0", "island-idle", "island-idle", "island-idle", "island-idle", "island-idle"]);
    expect(layout([ses("t", "s1", "working")], { desk: { t: 0 }, spot: {} }).drawables.some((d: any) => d.name === "screen-on")).toBe(false);
  });

  it("cada ilha com alguém tem a placa com os espaços de quem senta nela; as zonas se chamam Balcão e Descanso", () => {
    expect(L.placas.map((g: any) => [g.ilha, g.label])).toEqual([[0, "api"], [1, "site"]]);
    expect(L.signs.map((g: any) => g.label)).toEqual(["Balcão", "Descanso"]);
  });

  it("de trás para a frente, com a sala primeiro; cada desenho tem id estável (a .transition acompanha a câmera)", () => {
    expect(L.drawables[0]).toMatchObject({ kind: "room", id: "sala" });
    const chaves = L.drawables.slice(1).map((d: any) => d.key);
    expect(chaves).toEqual([...chaves].sort((a, b) => a - b));
    const ids = L.drawables.filter((d: any) => d.kind !== "person").map((d: any) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
    const outra = layout(sala.slice(0, 2), assentar({ desk: {}, spot: {} }, sala));
    expect(outra.drawables.find((d: any) => d.id === "enfeite-0")).toEqual(L.drawables.find((d: any) => d.id === "enfeite-0"));
  });

  it("sem lugar (mais gente que mesas e vagas): conta em hidden", () => {
    const muitos = Array.from({ length: 30 }, (_, i) => ses(`w${i}`, `s${i}`, "working"));
    expect(layout(muitos, assentar({ desk: {}, spot: {} }, muitos)).hidden).toBe(6);
  });

  it("o rosto vem do terminal (sempre o mesmo)", () => {
    expect(lookIndex("abc")).toBe(lookIndex("abc"));
    expect(pessoaDa(L, "t").look).toBe(lookIndex("t"));
  });
});

describe("câmera e olhar", () => {
  it("a sala inteira cabe o que guarda as pessoas abaixo da faixa; enquadrar centra a cabeça a 36% da largura", () => {
    const W = 900, H = 600, faixa = 48;
    const c = camera(W, H, null, roomView(), { inset: faixa });
    const k = W / c.w;
    const keep = keepView();
    expect((keep[1] - c.y) * k).toBeGreaterThanOrEqual(faixa - 1);
    expect((keep[3] - c.y) * k).toBeLessThanOrEqual(H + 1);
    const alvo = { head: [500, 300] };
    const f = camera(W, H, alvo, roomView(), { at: focusAt(W) });
    expect(((alvo.head[0] - f.x) * W) / f.w).toBeCloseTo(0.36 * W);
    expect(f.w).toBeLessThan(c.w);
  });

  it("Ctrl+roda aproxima mantendo o ponto do ponteiro; a roda anda; o olhar não sai da sala", () => {
    const W = 900, H = 600, base = camera(W, H, null, roomView(), {});
    const z = zoomAt(null, base, roomView(), W, H, 1.5, [300, 200]);
    const cam = lookCamera(base, z, roomView());
    const antes = [base.x + (300 / W) * base.w, base.y + (200 / H) * base.h];
    expect(cam.x + (300 / W) * cam.w).toBeCloseTo(antes[0]);
    const andou = lookCamera(base, panBy(z, base, roomView(), W, -50, 0), roomView());
    expect(andou.x).toBeGreaterThan(cam.x);
    const longe = lookCamera(base, panBy(z, base, roomView(), W, -1e6, -1e6), roomView());
    expect(longe.x + longe.w).toBeLessThanOrEqual(roomView()[2] + LOOK.pad + 0.01);
  });

  it("as placas ficam dentro da câmera ou saem", () => {
    const g = [{ x: 100, y: 100, foot: 140, label: "api" }];
    expect(signPlates(g, 1, { x: 0, y: 0, w: 500, h: 400 })).toHaveLength(1);
    expect(signPlates(g, 1, { x: 1000, y: 1000, w: 500, h: 400 })).toHaveLength(0);
  });
});

describe("desenho: andar, falas e tons", () => {
  it("andar é só a .transition: a memória troca de vez quando o lugar muda longe; perto, não anda", () => {
    const a = stepWalk(null, [0, 0], 0);
    expect(a.slot).toBe(0);
    const b = stepWalk(a, [500, 0], 1000);
    expect(b).toMatchObject({ slot: 1, at: 1000 });
    expect(b.ms).toBeGreaterThanOrEqual(WALK.min);
    expect(stepWalk(b, [510, 0], 9000).slot).toBe(1);
    expect(WALK).not.toHaveProperty("bob");
  });

  it("as falas dizem o estado; quem espera vem por cima e não esmaece; fora da vista, sem balão", () => {
    expect(FALAS).toMatchObject({ espera: "Espera você", confianca: "Confiar?", pronto: "Terminou", erro: "Erro", trabalhando: null, ocioso: null });
    const caixas = sayBoxes([
      { id: "p", state: "done", text: "Terminou", tip: [200, 200] },
      { id: "e", state: "needs", text: "Espera você", tip: [205, 200] },
      { id: "t", state: "working", text: "", tip: [400, 200] },
      { id: "x", state: "needs", text: "Espera você", tip: [2000, 200] },
    ], { W: 800, H: 500, k: 1, top: 48 });
    expect(caixas.map((b) => b.id)).toEqual(["p", "e"]);
    expect(caixas.find((b) => b.id === "e")?.opacity).toBe(1);
    expect(caixas.find((b) => b.id === "p")?.opacity).toBeLessThan(1);
    expect(caixas.every((b) => b.y >= 48)).toBe(true);
  });

  it("o tom vem do fundo do tema: escuro com fundo escuro, claro com fundo claro; cada tom tem as suas cores", () => {
    expect(tomDoFundo("#101010")).toBe("dark");
    expect(tomDoFundo("#fbf7ef")).toBe("light");
    expect(tomDoFundo(undefined)).toBe("light");
    expect(TOKENS.light.stage).not.toBe(TOKENS.dark.stage);
    expect(Object.keys(TOKENS.light).sort()).toEqual(Object.keys(TOKENS.dark).sort());
    expect(Object.keys(STATE_HEX).sort()).toEqual(["approve", "done", "idle", "needs", "working"]);
  });
});

describe("a arte na GPU (pesquisa 6.27)", () => {
  it("nenhum SVG de art/ pede tamanho próprio maior que o viewBox: com ele a 1,5x e 2x, os dois tons juntos estouravam o atlas da GPU no display virtual", () => {
    const base = join(dirname(fileURLToPath(import.meta.url)), "../../mod/agentshift-escritorio/art");
    const svgs = readdirSync(base, { recursive: true, withFileTypes: true }).filter((d) => d.isFile() && d.name.endsWith(".svg"));
    expect(svgs.length).toBe(366);
    for (const d of svgs) {
      const f = join(d.parentPath, d.name);
      const m = /viewBox="\S+ \S+ (\S+) (\S+)" width="([^"]*)" height="([^"]*)"/.exec(readFileSync(f, "utf8").slice(0, 400));
      expect(m, f).not.toBeNull();
      expect(Number(m![3]), f).toBeLessThanOrEqual(Number(m![1]));
      expect(Number(m![4]), f).toBeLessThanOrEqual(Number(m![2]));
    }
  });
});
