import { describe, expect, it } from "vitest";
import { contar, corDoTipo, destino, espacoDoTerminal, idade, ordenar, reconciliar } from "../../mod/agentshift/lib/fila.js";

const ag = (address: string, status: string, space = "s1") => ({ address, status, space });
const T0 = 1_000_000;
const base = { agentes: [] as any[], terminais: [] as any[], focado: null as any, agora: T0 };
const vazia = { v: 1, itens: [] as any[] };

describe("reconciliar", () => {
  it("blocked vira bloqueio; erro vem de terminais", () => {
    const r = reconciliar(vazia, { ...base, agentes: [ag("t1", "blocked"), ag("t2", "blocked")], terminais: [{ address: "t2", status: "error" }, { address: "t1", status: "idle" }] });
    expect(r.itens).toEqual([
      { terminal: "t1", espaco: "s1", tipo: "bloqueio", desde: T0 },
      { terminal: "t2", espaco: "s1", tipo: "erro", desde: T0 },
    ]);
    expect(r.v).toBe(1);
  });
  it("terminal em erro entra como erro com o agente em qualquer estado", () => {
    const r = reconciliar(vazia, { ...base, agentes: [ag("t1", "working"), ag("t2", "idle", "s2")], terminais: [{ address: "t1", status: "error" }, { address: "t2", status: "error" }] });
    expect(r.itens).toEqual([
      { terminal: "t1", espaco: "s1", tipo: "erro", desde: T0 },
      { terminal: "t2", espaco: "s2", tipo: "erro", desde: T0 },
    ]);
  });
  it("terminal em erro que não é de agente usa o endereço e o espaço de terminals(); desde se mantém", () => {
    const a = reconciliar(vazia, { ...base, terminais: [{ address: "t9", space: "s4", status: "error" }, { address: "t8", space: "s4", status: "idle" }] });
    expect(a.itens).toEqual([{ terminal: "t9", espaco: "s4", tipo: "erro", desde: T0 }]);
    const b = reconciliar(a, { ...base, agora: T0 + 5, terminais: [{ address: "t9", space: "s4", status: "error" }] });
    expect(b).toBe(a);
    expect(reconciliar(a, { ...base, terminais: [{ address: "t9", space: "s4", status: "idle" }] }).itens).toEqual([]);
  });
  it("done vira pronto, com o espaço do agente", () => {
    const r = reconciliar(vazia, { ...base, agentes: [ag("t1", "done", "s7")] });
    expect(r.itens).toEqual([{ terminal: "t1", espaco: "s7", tipo: "pronto", desde: T0 }]);
  });
  it("done virando idle por outro cliente: o pronto fica", () => {
    const f = { v: 1, itens: [{ terminal: "t1", espaco: "s1", tipo: "pronto", desde: 5 }] };
    const r = reconciliar(f, { ...base, agentes: [ag("t1", "idle")] });
    expect(r).toBe(f);
  });
  it("foco limpa o pronto (por terminal ou por agent)", () => {
    const f = { v: 1, itens: [{ terminal: "t1", espaco: "s1", tipo: "pronto", desde: 5 }] };
    expect(reconciliar(f, { ...base, agentes: [ag("t1", "done")], focado: { terminal: "t1" } }).itens).toEqual([]);
    expect(reconciliar(f, { ...base, agentes: [ag("t1", "idle")], focado: { agent: "t1" } }).itens).toEqual([]);
    // done já com foco nunca entra na fila; fica como visto
    expect(reconciliar(vazia, { ...base, agentes: [ag("t1", "done")], focado: { terminal: "t1" } })).toEqual({ v: 1, itens: [], vistos: ["t1"] });
  });
  it("visto continua visto: done que segue done depois do foco não volta à fila (o done só vira idle com a janela ativa)", () => {
    const f = { v: 1, itens: [{ terminal: "t1", espaco: "s1", tipo: "pronto", desde: 5 }] };
    const focou = reconciliar(f, { ...base, agentes: [ag("t1", "done")], focado: { terminal: "t1" } });
    expect(focou.itens).toEqual([]);
    expect(focou.vistos).toEqual(["t1"]);
    const saiu = reconciliar(focou, { ...base, agentes: [ag("t1", "done")], focado: { terminal: "t9" } });
    expect(saiu).toBe(focou);
    // trabalhou de novo: o próximo done volta a ser "pronto"
    const trabalhou = reconciliar(saiu, { ...base, agentes: [ag("t1", "working")], focado: { terminal: "t9" } });
    expect(trabalhou.vistos).toEqual([]);
    expect(reconciliar(trabalhou, { ...base, agentes: [ag("t1", "done")], focado: { terminal: "t9" }, agora: T0 + 1 }).itens)
      .toEqual([{ terminal: "t1", espaco: "s1", tipo: "pronto", desde: T0 + 1 }]);
  });
  it("visto de terminal que sumiu é esquecido", () => {
    const f = { v: 1, itens: [], vistos: ["t1", "t2"] };
    expect(reconciliar(f, { ...base, agentes: [ag("t2", "done")] }).vistos).toEqual(["t2"]);
  });
  it("foco não limpa bloqueio", () => {
    const r = reconciliar(vazia, { ...base, agentes: [ag("t1", "blocked")], focado: { terminal: "t1" } });
    expect(r.itens).toHaveLength(1);
  });
  it("voltar a working limpa o pronto", () => {
    const f = { v: 1, itens: [{ terminal: "t1", espaco: "s1", tipo: "pronto", desde: 5 }] };
    expect(reconciliar(f, { ...base, agentes: [ag("t1", "working")] }).itens).toEqual([]);
  });
  it("bloqueio sai quando deixa de estar blocked; pronto vira bloqueio ao bloquear", () => {
    const f = { v: 1, itens: [{ terminal: "t1", espaco: "s1", tipo: "bloqueio", desde: 5 }] };
    expect(reconciliar(f, { ...base, agentes: [ag("t1", "working")] }).itens).toEqual([]);
    expect(reconciliar(f, { ...base, agentes: [ag("t1", "idle")] }).itens).toEqual([]);
    const p = { v: 1, itens: [{ terminal: "t1", espaco: "s1", tipo: "pronto", desde: 5 }] };
    expect(reconciliar(p, { ...base, agentes: [ag("t1", "blocked")] }).itens).toEqual([{ terminal: "t1", espaco: "s1", tipo: "bloqueio", desde: T0 }]);
  });
  it("terminal que some sai", () => {
    const f = { v: 1, itens: [{ terminal: "t1", espaco: "s1", tipo: "bloqueio", desde: 5 }, { terminal: "t2", espaco: "s1", tipo: "pronto", desde: 6 }] };
    expect(reconciliar(f, { ...base, agentes: [ag("t1", "blocked")] }).itens.map((i: any) => i.terminal)).toEqual(["t1"]);
  });
  it("desde é preservado com o mesmo tipo e trocado quando o tipo muda", () => {
    const f = { v: 1, itens: [{ terminal: "t1", espaco: "s1", tipo: "bloqueio", desde: 5 }] };
    const igualTipo = reconciliar(f, { ...base, agentes: [ag("t1", "blocked")] });
    expect(igualTipo).toBe(f);
    const erro = reconciliar(f, { ...base, agentes: [ag("t1", "blocked")], terminais: [{ address: "t1", status: "error" }] });
    expect(erro.itens).toEqual([{ terminal: "t1", espaco: "s1", tipo: "erro", desde: T0 }]);
  });
  it("espaço atualizado quando o terminal muda de espaço", () => {
    const f = { v: 1, itens: [{ terminal: "t1", espaco: "s1", tipo: "bloqueio", desde: 5 }] };
    expect(reconciliar(f, { ...base, agentes: [ag("t1", "blocked", "s2")] }).itens[0].espaco).toBe("s2");
  });
  it("nada mudou devolve a mesma referência", () => {
    const f = { v: 1, itens: [{ terminal: "t1", espaco: "s1", tipo: "bloqueio", desde: 5 }, { terminal: "t2", espaco: "s1", tipo: "pronto", desde: 6 }] };
    expect(reconciliar(f, { ...base, agentes: [ag("t1", "blocked"), ag("t2", "done"), ag("t3", "working")] })).toBe(f);
    expect(reconciliar(vazia, { ...base, agentes: [ag("t3", "working")] })).toBe(vazia);
  });
  it("fila malformada ou ausente é tratada como vazia", () => {
    expect(reconciliar(null, { ...base, agentes: [ag("t1", "done")] }).itens).toHaveLength(1);
    expect(reconciliar({}, { ...base, agentes: [] })).toEqual({ v: 1, itens: [], vistos: [] });
  });
  it("não muta o recebido", () => {
    const f = Object.freeze({ v: 1, itens: Object.freeze([]) });
    expect(() => reconciliar(f, { ...base, agentes: [ag("t1", "done")] })).not.toThrow();
  });
});

// herdr-app 0.1.19: `since` é quando o core viu o estado do agente mudar (ms; null em cores antigos com agente remoto).
// Com ele, a idade não recomeça quando a fila nasce depois do estado (app aberto, mod recarregado).
describe("reconciliar com since do agente", () => {
  const comDesde = (address: string, status: string, since: number | null, space = "s1") => ({ address, status, space, since });
  it("bloqueio e pronto novos usam o since", () => {
    const r = reconciliar(vazia, { ...base, agentes: [comDesde("t1", "blocked", T0 - 300_000), comDesde("t2", "done", T0 - 60_000)] });
    expect(r.itens).toEqual([
      { terminal: "t1", espaco: "s1", tipo: "bloqueio", desde: T0 - 300_000 },
      { terminal: "t2", espaco: "s1", tipo: "pronto", desde: T0 - 60_000 },
    ]);
  });
  it("mesmo tipo com since mais novo (desbloqueou e bloqueou de novo entre duas leituras) troca o desde", () => {
    const f = { v: 1, itens: [{ terminal: "t1", espaco: "s1", tipo: "bloqueio", desde: 5 }] };
    expect(reconciliar(f, { ...base, agentes: [comDesde("t1", "blocked", T0 - 10)] }).itens[0].desde).toBe(T0 - 10);
  });
  it("since igual ao desde guardado devolve a mesma referência", () => {
    const f = { v: 1, itens: [{ terminal: "t1", espaco: "s1", tipo: "bloqueio", desde: 5 }] };
    expect(reconciliar(f, { ...base, agentes: [comDesde("t1", "blocked", 5)] })).toBe(f);
  });
  it("since null, ausente ou inválido cai no comportamento antigo", () => {
    expect(reconciliar(vazia, { ...base, agentes: [comDesde("t1", "blocked", null)] }).itens[0].desde).toBe(T0);
    expect(reconciliar(vazia, { ...base, agentes: [{ ...comDesde("t1", "done", null), since: "ontem" }] }).itens[0].desde).toBe(T0);
    const f = { v: 1, itens: [{ terminal: "t1", espaco: "s1", tipo: "bloqueio", desde: 5 }] };
    expect(reconciliar(f, { ...base, agentes: [comDesde("t1", "blocked", null)] })).toBe(f);
  });
  it("since no futuro (relógio de outra máquina adiantado) vira agora", () => {
    expect(reconciliar(vazia, { ...base, agentes: [comDesde("t1", "blocked", T0 + 90_000)] }).itens[0].desde).toBe(T0);
  });
  it("pronto que segue depois do idle (visto em outro cliente) mantém o desde do pronto", () => {
    const f = { v: 1, itens: [{ terminal: "t1", espaco: "s1", tipo: "pronto", desde: 5 }] };
    expect(reconciliar(f, { ...base, agentes: [comDesde("t1", "idle", T0 - 10)] })).toBe(f);
  });
  it("erro não usa o since do agente (o erro vem do terminal)", () => {
    const r = reconciliar(vazia, { ...base, agentes: [comDesde("t1", "blocked", T0 - 500)], terminais: [{ address: "t1", status: "error" }] });
    expect(r.itens[0]).toEqual({ terminal: "t1", espaco: "s1", tipo: "erro", desde: T0 });
  });
});

describe("ordenar", () => {
  it("erro, depois bloqueio/confianca, depois pronto; mais antigo antes em cada grupo", () => {
    const itens = [
      { terminal: "a", tipo: "pronto", desde: 1 },
      { terminal: "b", tipo: "erro", desde: 9 },
      { terminal: "c", tipo: "pronto", desde: 0 },
      { terminal: "d", tipo: "bloqueio", desde: 3 },
      { terminal: "e", tipo: "confianca", desde: 2 },
    ];
    expect(ordenar(itens).map((i: any) => i.terminal)).toEqual(["b", "e", "d", "c", "a"]);
    expect(itens[0].terminal).toBe("a");
  });
});

describe("contar e corDoTipo", () => {
  it("agrupa erros, espera e finalizados", () => {
    const itens = [
      { tipo: "erro" }, { tipo: "bloqueio" }, { tipo: "confianca" }, { tipo: "pronto" }, { tipo: "pronto" },
    ];
    expect(contar(itens)).toEqual({ erro: 1, espera: 2, pronto: 2 });
  });
  it("cores do tema por tipo", () => {
    const t = { ansi1: "r", ansi3: "y", ansi4: "b" };
    expect(corDoTipo(t, "erro")).toBe("r");
    expect(corDoTipo(t, "bloqueio")).toBe("y");
    expect(corDoTipo(t, "pronto")).toBe("b");
  });
});

describe("idade", () => {
  const m = 60_000, h = 60 * m, d = 24 * h;
  it("bordas", () => {
    expect(idade(0, 59_000)).toBe("agora");
    expect(idade(0, 60_000)).toBe("1 min");
    expect(idade(0, 59 * m)).toBe("59 min");
    expect(idade(0, 60 * m)).toBe("1 h");
    expect(idade(0, 23 * h)).toBe("23 h");
    expect(idade(0, 24 * h)).toBe("1 d");
    expect(idade(0, 3 * d + h)).toBe("3 d");
  });
  it("futuro vira agora", () => {
    expect(idade(100, 50)).toBe("agora");
  });
});

describe("destino", () => {
  it("foca o terminal", () => {
    expect(destino({ terminal: "t4" })).toEqual({ name: "agent.focus", args: { terminal: "t4" } });
  });
});

describe("codex no diálogo de confiança da pasta (D77)", () => {
  const conf = (terminal: string, espaco: string | null, desde = T0 - 5000) => ({ terminal, espaco, desde });
  it("entra como confianca, com o desde de quando o terminal nasceu; fica junto dos bloqueios, antes dos prontos", () => {
    const r = reconciliar(vazia, { ...base, agentes: [ag("a9", "done")], confianca: [conf("t5", "s1"), conf("t6", null)] });
    expect(r.itens).toEqual([
      { terminal: "a9", espaco: "s1", tipo: "pronto", desde: T0 },
      { terminal: "t5", espaco: "s1", tipo: "confianca", desde: T0 - 5000 },
      { terminal: "t6", espaco: null, tipo: "confianca", desde: T0 - 5000 },
    ]);
    expect(ordenar(r.itens).map((i) => i.terminal)).toEqual(["t5", "t6", "a9"]);
    // de novo, igual: o mesmo objeto (não publica)
    expect(reconciliar(r, { ...base, agentes: [ag("a9", "done")], confianca: [conf("t5", "s1"), conf("t6", null)] })).toBe(r);
  });
  it("sai quando o terminal deixa o diálogo; se virar agente bloqueado, é bloqueio comum", () => {
    const r = reconciliar(vazia, { ...base, confianca: [conf("t5", "s1")] });
    expect(reconciliar(r, { ...base }).itens).toEqual([]);
    expect(reconciliar(r, { ...base, agentes: [ag("t5", "blocked")] }).itens).toEqual([{ terminal: "t5", espaco: "s1", tipo: "bloqueio", desde: T0 }]);
  });
  it("desde no futuro (relógio de outra máquina) fica no agora", () => {
    expect(reconciliar(vazia, { ...base, confianca: [conf("t5", null, T0 + 999)] }).itens[0].desde).toBe(T0);
  });
  it("o destino: num painel, pane.focus; em segundo plano, terminal.peek; agente segue agent.focus", () => {
    expect(destino({ terminal: "t5", espaco: "s1", tipo: "confianca" })).toEqual({ name: "pane.focus", args: { terminal: "t5" } });
    expect(destino({ terminal: "t6", espaco: null, tipo: "confianca" })).toEqual({ name: "terminal.peek", args: { terminal: "t6" } });
    expect(destino({ terminal: "a1", espaco: "s1", tipo: "bloqueio" })).toEqual({ name: "agent.focus", args: { terminal: "a1" } });
  });
  it("espacoDoTerminal: pelo painel que o mostra", () => {
    const paineis = [{ terminal: "t5", tab: "tb2" }, { terminal: null, tab: "tb1" }];
    const espacos = [{ id: "s1", tabs: [{ id: "tb1" }] }, { id: "s2", tabs: [{ id: "tb2" }] }];
    expect(espacoDoTerminal("t5", paineis, espacos)).toBe("s2");
    expect(espacoDoTerminal("t9", paineis, espacos)).toBeNull();
  });
});
