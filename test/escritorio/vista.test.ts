// A vista do escritório (M6-e, B11; escritório antigo no plugin, 5.12b) com os calços: encaixada no centro e na janela
// flutuante, a sala antiga (a arte de art/ por tom, as pessoas por estado, as placas), o enquadramento, as teclas, a troca
// de modo e o orçamento (nenhum timer de animação; parada, nada anima; escondida, nada lê nem desenha).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Escritorio from "../../mod/jsmd-herdr-escritorio/main.js";
import { achar, clicar, comTexto, estilo, texto, todos } from "../calco/gpui-kit.js";
import { definirLayout, definirProps, definirTema, fx, zerar } from "../calco/herdr.js";
import { montar } from "../calco/montar.ts";

const T0 = 1_000_000_000;
const PROG = (key: string, name = key) => ({ key, name, icon: null, tint: false, tile: null, color: null, shell: false, agent: true });
const aba = (id: string, name: string, index: number) => ({ id, index, name, named: true, active: false });
const esp = (id: string, name: string, folder: string, tabs: any[] = []) => ({ id, index: 1, name, named: true, folder, machine: null, active: false, tabs });
const ag = (address: string, space: string, tab: string, status = "idle") => ({ address, space, tab, status, program: PROG("claude", "Claude Code"), since: T0 - 60_000 });
const MODO = "jsmd-herdr-escritorio.modo";
const DISPENSADOS = "jsmd-herdr-escritorio.dispensados";
const layoutCom = (ativo: string) => ({ id: "root", children: [{ id: "centro", type: "stack", active: ativo, children: [{ id: "main" }, { id: "geral" }, { id: "escritorio" }] }] });

function cena() {
  fx.espacos = [
    esp("s1", "api", "/w/loja/api", [aba("t1", "servidor", 1), aba("t2", "testes", 2)]),
    esp("s2", "site", "/w/blog/site", [aba("t3", "front", 1)]),
  ];
  fx.agentes = [ag("a1", "s1", "t1", "blocked"), ag("a2", "s1", "t2", "working"), ag("a3", "s2", "t3", "done")];
  fx.terminais = fx.agentes.map((a: any) => ({ address: a.address, state: "live", program: a.program }));
  fx.compartilhado["jsmd-herdr.pastas"] = { v: 1, atribuicoes: {}, pastas: [
    { id: "p-loja", nome: "Loja", cor: "ansi2", regras: [{ tipo: "caminho", caminho: "/w/loja" }] },
    { id: "p-blog", nome: "Blog", cor: "ansi4", regras: [{ tipo: "caminho", caminho: "/w/blog" }] },
  ] };
  fx.compartilhado["jsmd-herdr.escopo"] = { v: 1, escopo: null, ultimo: {} };
  fx.compartilhado["jsmd-herdr.fila"] = { v: 1, itens: [
    { terminal: "a1", espaco: "s1", tipo: "bloqueio", desde: T0 - 120_000 },
    { terminal: "a3", espaco: "s2", tipo: "pronto", desde: T0 - 30_000 },
  ], vistos: [] };
  definirLayout(layoutCom("escritorio"));
}

beforeEach(() => {
  zerar();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(T0);
  cena();
});
afterEach(() => vi.useRealTimers());

const docked = () => montar(Escritorio, { props: { modo: "centro" } });
const pip = () => montar(Escritorio, { props: { modo: "pip", overlay: "ov-pip" } });
/** Só o que o escritório gravou no shared. */
const gravados = () => fx.chamadas.setShared.map((c: any) => c.chave);

describe("a sala encaixada no centro", () => {
  it("a sala antiga: a placa da ilha com o nome do espaço, uma pessoa por agente, as falas de quem espera e de quem terminou, e as contagens", () => {
    const m = docked();
    const a = m.render();
    expect(texto(achar(a, "ilha-0"))).toBe("api");
    expect(texto(achar(a, "ilha-1"))).toBe("site");
    expect(texto(achar(a, "placa-Balcão"))).toBe("Balcão");
    expect(texto(achar(a, "placa-Descanso"))).toBe("Descanso");
    for (const t of ["a1", "a2", "a3"]) achar(a, `pessoa-${t}`);
    expect(texto(achar(a, "fala-a1"))).toContain("Espera você");
    expect(texto(achar(a, "fala-a3"))).toContain("Terminou");
    expect(texto(achar(a, "fala-a2"))).toBe(""); // trabalhando: sem fala
    expect(texto(achar(a, "chip-espera"))).toContain("Espera 1");
    expect(texto(achar(a, "chip-trabalhando"))).toContain("Trabalhando 1");
    expect(texto(achar(a, "chip-terminou"))).toContain("Terminou 1");
    expect(estilo(achar(a, "pessoa-a1"), "tooltip")).toBe("servidor · api — espera você (2 min); clique para enquadrar, clique de novo para abrir");
  });

  it("as pessoas por estado, com a arte do escritório antigo: espera acena no balcão com halo, trabalhando senta com o monitor aceso, terminou comemora", () => {
    const a = docked().render();
    const figuras = (id: string): string[] => todos(achar(a, id)).filter((e: any) => e.tipo === "image").map((e: any) => e.arg);
    expect(figuras("pessoa-a1").some((c: any) => /^mods\/jsmd-herdr-escritorio\/art\/dark\/people\/\d+-wave\.svg$/.test(c))).toBe(true);
    expect(figuras("pessoa-a1")).toContain("mods/jsmd-herdr-escritorio/art/fx/halo.svg");
    expect(figuras("pessoa-a2").some((c: string) => /people\/\d+-(sit|back)\.svg$/.test(c))).toBe(true);
    expect(figuras("pessoa-a3").some((c: string) => /people\/\d+-cheer\.svg$/.test(c))).toBe(true);
    const todasAsFiguras = todos(a).filter((e: any) => e.tipo === "image").map((e: any) => e.arg);
    expect(todasAsFiguras).toContain("mods/jsmd-herdr-escritorio/art/dark/room.svg");
    expect(todasAsFiguras).toContain("mods/jsmd-herdr-escritorio/art/fx/say-needs.svg");
  });

  it("tema claro, arte clara; tema escuro, arte escura; o fundo da sala acompanha", () => {
    const escuro = docked().render();
    const figurasDe = (a: any): string[] => todos(a).filter((e: any) => e.tipo === "image").map((e: any) => e.arg as string);
    expect(figurasDe(escuro).filter((c) => c.includes("/art/light/"))).toEqual([]);
    expect(estilo(escuro, "bg")).toBe("#1D2032");
    definirTema({ background: "#fbf7ef" });
    const claro = docked().render();
    expect(figurasDe(claro).filter((c) => c.includes("/art/dark/"))).toEqual([]);
    expect(figurasDe(claro)).toContain("mods/jsmd-herdr-escritorio/art/light/room.svg");
    expect(estilo(claro, "bg")).toBe("#F3EADA");
  });

  it("a letra é a Nunito do escritório antigo (fonts/, OFL)", () => {
    expect(estilo(docked().render(), "font_family")).toBe("Nunito");
  });

  it("toda coisa clicável tem dica", () => {
    const a = docked().render();
    const clicaveis = todos(a).filter((e: any) => e.tratadores.on_click);
    expect(clicaveis.length).toBeGreaterThan(5);
    for (const e of clicaveis) if (e.elId !== "sala") expect(estilo(e, "tooltip"), e.elId).toBeTruthy();
  });

  it("escolher uma pasta na barra (o escopo do núcleo) deixa só os espaços dela", () => {
    const m = docked();
    m.render();
    fx.compartilhado["jsmd-herdr.escopo"] = { v: 1, escopo: "p-blog", ultimo: {} };
    const a = m.render();
    expect(() => achar(a, "pessoa-a1")).toThrow();
    achar(a, "pessoa-a3");
    // a mesa de quem saiu do escopo fica guardada: a ilha do api some, a do site continua a mesma
    expect(() => achar(a, "ilha-0")).toThrow();
    expect(texto(achar(a, "ilha-1"))).toBe("site");
  });

  it("primeiro clique enquadra e mostra o cartão; segundo clique foca o terminal e volta o centro para o main", () => {
    const m = docked();
    clicar(m.render(), "pessoa-a1", m.cx);
    const a = m.render();
    const cartao = achar(a, "cartao");
    expect(texto(cartao)).toContain("servidor");
    expect(texto(cartao)).toContain("api · Claude Code");
    expect(texto(cartao)).toContain("Espera você · 2 min");
    achar(a, "sala-inteira");
    expect(fx.chamadas.run).toEqual([]);
    clicar(a, "pessoa-a1", m.cx);
    expect(fx.chamadas.run).toEqual([
      { nome: "agent.focus", args: { terminal: "a1" } },
      { nome: "layout.select", args: { stack: "centro", child: "main" } },
    ]);
  });

  it("'Abrir terminal' do cartão e 'Sala inteira' saem do enquadramento", () => {
    const m = docked();
    clicar(m.render(), "pessoa-a3", m.cx);
    clicar(m.render(), "sala-inteira", m.cx);
    expect(() => achar(m.render(), "cartao")).toThrow();
    clicar(m.render(), "pessoa-a3", m.cx);
    clicar(m.render(), "abrir-terminal", m.cx);
    expect(fx.chamadas.run.at(0)).toEqual({ nome: "agent.focus", args: { terminal: "a3" } });
  });

  it("os chips Espera e Terminou enquadram o próximo daquele estado", () => {
    const m = docked();
    clicar(m.render(), "chip-terminou", m.cx);
    expect(texto(achar(m.render(), "cartao"))).toContain("front");
    clicar(m.render(), "chip-espera", m.cx);
    expect(texto(achar(m.render(), "cartao"))).toContain("servidor");
  });

  it("⌫ dispensa quem terminou (só no estado do escritório) e 'Desfazer' volta; o aviso some em 6 s", async () => {
    const m = docked();
    clicar(m.render(), "pessoa-a3", m.cx);
    clicar(m.render(), "dispensar", m.cx);
    expect(fx.compartilhado[DISPENSADOS]).toEqual([`a3@${T0 - 30_000}`]);
    let a = m.render();
    expect(texto(achar(a, "chip-terminou"))).toContain("Terminou 0");
    expect(texto(achar(a, "aviso-dispensa"))).toContain("Dispensado");
    clicar(a, "desfazer", m.cx);
    expect(fx.compartilhado[DISPENSADOS]).toEqual([]);
    clicar(m.render(), "pessoa-a3", m.cx);
    clicar(m.render(), "dispensar", m.cx);
    await m.avancar(6000);
    a = m.render();
    expect(() => achar(a, "aviso-dispensa")).toThrow();
    // nada do núcleo é gravado: só o estado próprio
    expect(gravados().every((c: string) => c.startsWith("jsmd-herdr-escritorio."))).toBe(true);
  });

  it("vazio: a sala calma; a busca que não acha ninguém diz isso", () => {
    fx.agentes = [];
    fx.compartilhado["jsmd-herdr.fila"] = { v: 1, itens: [], vistos: [] };
    expect(texto(docked().render())).toContain("Tudo calmo por enquanto");
    cena();
    const m = docked();
    for (const c of "zzz") m.vista.tecla({ keystroke: c, key_char: c, modifiers: {} }, m.cx);
    const a = m.render();
    expect(texto(a)).toContain("Ninguém com esse nome");
    expect(texto(achar(a, "chip-busca"))).toContain("zzz");
  });

  it("teclado: → escolhe, Enter abre, Esc sai do enquadramento e depois volta o centro para o main", () => {
    const m = docked();
    m.vista.tecla({ keystroke: "right", modifiers: {} }, m.cx);
    expect(texto(achar(m.render(), "cartao"))).toContain("servidor");
    m.vista.tecla({ keystroke: "escape", modifiers: {} }, m.cx);
    expect(() => achar(m.render(), "cartao")).toThrow();
    m.vista.tecla({ keystroke: "escape", modifiers: {} }, m.cx);
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "layout.select", args: { stack: "centro", child: "main" } });
    m.vista.tecla({ keystroke: "space", key_char: " ", modifiers: {} }, m.cx);
    m.vista.tecla({ keystroke: "enter", modifiers: {} }, m.cx);
    expect(fx.chamadas.run.at(-2)).toEqual({ nome: "agent.focus", args: { terminal: "a1" } });
  });

  it("mais gente que mesas e vagas: o resto aparece no selo '+N no corredor'", () => {
    fx.espacos[0].tabs = Array.from({ length: 30 }, (_, i) => aba(`t${i}`, `aba${i}`, i));
    fx.agentes = Array.from({ length: 30 }, (_, i) => ag(`x${i}`, "s1", `t${i}`, "working"));
    fx.compartilhado["jsmd-herdr.fila"] = { v: 1, itens: [], vistos: [] };
    const a = docked().render();
    expect(texto(achar(a, "corredor"))).toBe("+6 no corredor");
    // 24 mesas: o mesmo espaço enche as seis ilhas
    for (let n = 0; n < 6; n++) expect(texto(achar(a, `ilha-${n}`))).toBe("api");
  });

  it("os lugares são lembrados no estado próprio (a mesa dura; o estado escolhe a vaga) e quem fica não muda de lugar", () => {
    const m = docked();
    m.render();
    // no shared, só as mesas; a vaga (balcão, descanso) fica na memória da vista
    expect(fx.compartilhado["jsmd-herdr-escritorio.assentos"]).toEqual({ desk: { a1: 0, a2: 1, a3: 4 } });
    fx.agentes = fx.agentes.filter((a: any) => a.address !== "a1");
    fx.compartilhado["jsmd-herdr.fila"] = { v: 1, itens: [fx.compartilhado["jsmd-herdr.fila"].itens[1]], vistos: [] };
    m.render();
    expect(fx.compartilhado["jsmd-herdr-escritorio.assentos"]).toEqual({ desk: { a2: 1, a3: 4 } });
  });

  it("revisão 2: trocar de estado sem ninguém chegar nem sair não publica nada (a vaga não vai ao shared, que acorda todos os mods)", () => {
    const m = docked();
    m.render();
    const antes = fx.chamadas.setShared.length;
    // a1 deixa de esperar e volta a trabalhar; a2 para; a3 vai de terminou a trabalhando
    fx.compartilhado["jsmd-herdr.fila"] = { v: 1, itens: [], vistos: [] };
    fx.agentes = fx.agentes.map((a: any) => ({ ...a, status: a.address === "a2" ? "idle" : "working" }));
    m.render();
    fx.agentes = fx.agentes.map((a: any) => ({ ...a, status: "idle" }));
    m.render();
    expect(fx.chamadas.setShared.length).toBe(antes);
    // a vaga continua lembrada na vista: quem foi ao descanso segue no mesmo lugar ao desenhar de novo
    const lugar = () => estilo(achar(m.render(), "pessoa-a2"), "left");
    expect(lugar()).toBe(lugar());
  });

  it("a busca não troca ninguém de lugar: quem fica à mostra segue na mesma mesa", () => {
    const m = docked();
    m.render();
    const antes = fx.compartilhado["jsmd-herdr-escritorio.assentos"];
    for (const c of "front") m.vista.tecla({ keystroke: c, key_char: c, modifiers: {} }, m.cx);
    const a = m.render();
    expect(() => achar(a, "pessoa-a1")).toThrow();
    achar(a, "pessoa-a3");
    expect(fx.compartilhado["jsmd-herdr-escritorio.assentos"]).toEqual(antes);
  });

  it("enquadrar acende o foco (a luz na cabeça de quem foi escolhido); a roda solta a câmera e o cartão fica", () => {
    const m = docked();
    expect(() => achar(m.render(), "o-luz")).toThrow();
    clicar(m.render(), "pessoa-a1", m.cx);
    let a = m.render();
    const luz = todos(achar(a, "o-luz")).find((e: any) => e.tipo === "image");
    expect(luz.arg).toBe("mods/jsmd-herdr-escritorio/art/fx/spot-dark.svg");
    m.vista.roda({ delta: { x: 0, y: 40 }, modifiers: {} }, m.cx);
    a = m.render();
    expect(() => achar(a, "o-luz")).toThrow();
    achar(a, "cartao");
    m.vista.roda({ delta: { x: 0, y: 40 }, modifiers: { control: true }, local_position: { x: 100, y: 100 } }, m.cx);
    expect(m.vista.olhar.z).toBeGreaterThan(1);
  });

  it("revisão 1: aproximado com Ctrl+roda, o chip 'Sala inteira' e o Esc voltam à sala inteira (o olhar zera)", () => {
    const m = docked();
    m.render();
    m.vista.roda({ delta: { x: 0, y: 40 }, modifiers: { control: true }, local_position: { x: 100, y: 100 } }, m.cx);
    expect(m.vista.olhar).not.toBeNull();
    clicar(m.render(), "pessoa-a1", m.cx);
    clicar(m.render(), "sala-inteira", m.cx);
    expect(m.vista.olhar).toBeNull();
    m.vista.roda({ delta: { x: 0, y: 40 }, modifiers: { control: true }, local_position: { x: 100, y: 100 } }, m.cx);
    clicar(m.render(), "pessoa-a1", m.cx);
    m.vista.tecla({ keystroke: "escape", modifiers: {} }, m.cx);
    expect(m.vista.olhar).toBeNull();
    expect(() => achar(m.render(), "cartao")).toThrow();
  });

  it("quem muda de lugar anda até lá só com .transition (a vez nova surge depois de chegar)", () => {
    const m = docked();
    m.render();
    vi.setSystemTime(T0 + 10_000);
    fx.compartilhado["jsmd-herdr.fila"] = { v: 1, itens: [], vistos: [] };
    fx.agentes = fx.agentes.map((a: any) => (a.address === "a1" ? { ...a, status: "working" } : a));
    const p = achar(m.render(), "pessoa-a1");
    const ida = p.estilos.find((e: any[]) => e[0] === "transition" && e[1] === "left")[2];
    expect(ida.duration).toBeGreaterThanOrEqual(900);
    const vez = achar(p, "pessoa-a1-v1");
    expect(vez.estilos.find((e: any[]) => e[0] === "transition" && e[1] === "opacity")[2]).toMatchObject({ delay: ida.duration });
  });
});

describe("encaixado e flutuante", () => {
  it("⇱ solta: grava o modo, abre a janela (window, key, keep) e devolve o centro ao main", () => {
    const m = docked();
    clicar(m.render(), "modo", m.cx);
    expect(fx.compartilhado[MODO]).toBe("pip");
    expect(fx.overlays.at(-1)).toEqual({
      mod: "jsmd-herdr-escritorio", kind: "window", key: "jsmd-herdr-escritorio-janela", keep: true, width: 480, height: 300, props: { modo: "pip" },
    });
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "layout.select", args: { stack: "centro", child: "main" } });
    // o desenho que vem logo depois (o centro ainda não trocou) não toma a sala de volta
    m.render();
    expect(fx.compartilhado[MODO]).toBe("pip");
  });

  it("abrir o encaixado (botão do topo, ctrl-alt-o) com a janela aberta prende de volta: a janela se fecha sozinha", () => {
    fx.compartilhado[MODO] = "pip";
    const j = pip();
    j.render();
    expect(fx.fechados).toEqual([]);
    docked().render();
    expect(fx.compartilhado[MODO]).toBe("centro");
    j.render();
    expect(fx.fechados).toEqual(["ov-pip"]);
  });

  it("revisão 1: a mesma cópia do centro, depois de soltar e ficar escondida, prende a sala de volta quando é mostrada de novo", () => {
    const m = docked();
    clicar(m.render(), "modo", m.cx);
    expect(fx.compartilhado[MODO]).toBe("pip");
    definirLayout(layoutCom("main"));
    m.esconder(); // escondida: o render não roda (o soltou não tem como zerar por ali)
    vi.setSystemTime(T0 + 5000); // a pessoa volta depois (o botão do topo, ctrl-alt-o)
    definirLayout(layoutCom("escritorio"));
    m.mostrar();
    expect(fx.compartilhado[MODO]).toBe("centro");
    const j = pip();
    j.render();
    expect(fx.fechados).toEqual(["ov-pip"]);
  });

  it("revisão 2: a mesma cópia da janela fecha de novo depois de reaberta (a trava volta), com o id do overlay de agora", () => {
    fx.compartilhado[MODO] = "pip";
    const j = pip();
    clicar(j.render(), "fechar", j.cx);
    expect(fx.fechados).toEqual(["ov-pip"]);
    // a mesma cópia volta (keep, ou a mesma chave aberta de novo), agora com outro id
    fx.compartilhado[MODO] = "pip";
    definirProps({ modo: "pip", overlay: "ov-2" });
    clicar(j.render(), "fechar", j.cx);
    expect(fx.fechados).toEqual(["ov-pip", "ov-2"]);
    fx.compartilhado[MODO] = "pip";
    clicar(j.render(), "modo", j.cx); // ⇲ também
    expect(fx.fechados).toEqual(["ov-pip", "ov-2", "ov-2"]);
  });

  it("revisão 7: o gerenciador publica que vai remover o escritório (antes de gravar): a janela se fecha sozinha", () => {
    fx.compartilhado[MODO] = "pip";
    const j = pip();
    j.render();
    fx.compartilhado["jsmd-herdr.plugins.ultimo"] = { acao: "remover", ids: ["portas"], estado: "aplicando", em: T0 };
    j.render();
    expect(fx.fechados).toEqual([]);
    fx.compartilhado["jsmd-herdr.plugins.ultimo"] = { acao: "remover", ids: ["escritorio"], estado: "aplicando", em: T0 };
    j.render();
    expect(fx.fechados).toEqual(["ov-pip"]);
    expect(fx.compartilhado[MODO]).toBe("centro");
    // o aviso velho (a faixa do resultado fica no shared) não fecha a janela aberta depois
    vi.setSystemTime(T0 + 120_000);
    fx.compartilhado[MODO] = "pip";
    const outra = montar(Escritorio, { props: { modo: "pip", overlay: "ov-3" } });
    outra.render();
    expect(fx.fechados).toEqual(["ov-pip"]);
  });

  it("na janela: tamanho P/M/G reabre na mesma chave; ⇲ prende no centro; × fecha", () => {
    fx.compartilhado[MODO] = "pip";
    let j = pip();
    let a = j.render();
    expect(texto(achar(a, "tamanho"))).toBe("M");
    clicar(a, "tamanho", j.cx);
    expect(fx.compartilhado["jsmd-herdr-escritorio.tamanho"]).toBe("G");
    expect(fx.overlays.at(-1)).toMatchObject({ key: "jsmd-herdr-escritorio-janela", width: 640, height: 400 });
    j = pip();
    clicar(j.render(), "modo", j.cx);
    expect(fx.compartilhado[MODO]).toBe("centro");
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "layout.select", args: { stack: "centro", child: "escritorio" } });
    expect(fx.fechados).toEqual(["ov-pip"]);
    fx.compartilhado[MODO] = "pip";
    j = pip();
    clicar(j.render(), "fechar", j.cx);
    expect(fx.fechados.at(-1)).toBe("ov-pip");
    expect(fx.compartilhado[MODO]).toBe("centro");
  });

  it("na janela, abrir um terminal não mexe no centro; o × do encaixado volta o centro ao main", () => {
    fx.compartilhado[MODO] = "pip";
    const j = pip();
    clicar(j.render(), "pessoa-a2", j.cx);
    clicar(j.render(), "pessoa-a2", j.cx);
    expect(fx.chamadas.run).toEqual([{ nome: "agent.focus", args: { terminal: "a2" } }]);
    const m = docked();
    clicar(m.render(), "fechar", m.cx);
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "layout.select", args: { stack: "centro", child: "main" } });
  });
});

describe("orçamento (v3 4.1, critério da M6)", () => {
  it("nenhum timer de animação: montada e desenhada, nenhum timer; 10 min à mostra, nenhum exec, leitura ou vigia", async () => {
    const m = docked();
    const j = pip();
    m.render();
    j.render();
    for (let i = 0; i < 600; i++) {
      await m.avancar(1000);
      await j.avancar(1000);
    }
    expect(m.cx.timers).toEqual([]);
    expect(j.cx.timers).toEqual([]);
    expect([fx.chamadas.exec, fx.chamadas.hc, fx.chamadas.readTextFile, fx.chamadas.writeTextFile, fx.chamadas.watchFolder].map((x: any[]) => x.length)).toEqual([0, 0, 0, 0, 0]);
  });

  it("parada, a sala não anima: nada de .loop, .frames ou .spin (um .loop à mostra redesenha a janela a 30 qps: +24% de CPU no display virtual, pesquisa 6.21); mudar de lugar desliza com .transition, que só anda quando o alvo muda", () => {
    const a = docked().render();
    const metodos = todos(a).flatMap((e: any) => e.estilos.map((s: any[]) => s[0]));
    for (const m of ["loop", "frames", "spin"]) expect(metodos, m).not.toContain(m);
    expect(metodos).toContain("transition");
  });

  it("o relógio da idade só existe com alguém enquadrado (60 s) e para ao sair", async () => {
    const m = docked();
    clicar(m.render(), "pessoa-a1", m.cx);
    expect(m.cx.timers.map((t: any) => [t.tipo, t.ms, t.cancelado])).toEqual([["every", 60_000, false]]);
    clicar(m.render(), "sala-inteira", m.cx);
    expect(m.cx.timers.map((t: any) => t.cancelado)).toEqual([true]);
  });

  it("escondida 10 min: zero render e zero leitura, mesmo com o núcleo publicando", async () => {
    const m = docked();
    m.render();
    m.esconder();
    const antes = m.renders();
    for (let i = 0; i < 600; i++) {
      fx.compartilhado["jsmd-herdr.fila"] = { ...fx.compartilhado["jsmd-herdr.fila"], n: i };
      await m.avancar(1000);
    }
    expect(m.renders()).toBe(antes);
    expect(fx.chamadas.readTextFile.length + fx.chamadas.exec.length).toBe(0);
  });

  it("no herdr-app check (sem props, sem janela) desenha sem gravar nada", () => {
    fx.checando = true;
    fx.janela = null;
    const m = montar(Escritorio, { props: {} });
    expect(texto(m.render())).toContain("api");
    expect(fx.chamadas.setShared).toEqual([]);
    expect(fx.compartilhado["jsmd-herdr-escritorio.assentos"]).toBeUndefined();
  });
});

describe("textos", () => {
  it("a legenda das teclas só com o escritório focado; os botões dizem o que fazem", () => {
    const a = docked().render();
    expect(comTexto(a, "Escolher")).toEqual([]);
    expect(estilo(achar(a, "modo"), "tooltip")).toBe("Soltar como janela flutuante");
    expect(estilo(achar(a, "fechar"), "tooltip")).toBe("Fechar o escritório");
    // revisão 3: a tecla vem do keys() do herdr (a que a pessoa tem), nunca fixa
    fx.teclas = [{ section: "layout:jsmd-herdr-mod", keys: "ctrl-alt-p", action: "jsmd-herdr.topo.centro:escritorio" }];
    expect(estilo(achar(docked().render(), "fechar"), "tooltip")).toBe("Fechar o escritório (ctrl-alt-p reabre)");
    fx.teclas = [];
    expect(estilo(achar(a, "chip-espera"), "tooltip")).toBe("Ir para quem espera há mais tempo (Espaço)");
    fx.compartilhado[MODO] = "pip";
    const b = pip().render();
    expect(estilo(achar(b, "modo"), "tooltip")).toBe("Prender na área central");
    expect(estilo(achar(b, "arrastar"), "tooltip")).toBe("Arraste para mover o escritório");
  });
});

describe("o nome antigo (agentshift-escritorio)", () => {
  beforeEach(() => zerar());
  it("as chaves do escritório passam ao nome novo ao subir", () => {
    fx.compartilhado["agentshift-escritorio.assentos"] = { desk: { t1: 2 } };
    docked();
    expect(fx.compartilhado["jsmd-herdr-escritorio.assentos"]).toEqual({ desk: { t1: 2 } });
    expect(fx.compartilhado["agentshift-escritorio.assentos"]).toBeNull();
  });
});
