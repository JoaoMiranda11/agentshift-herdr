import { describe, expect, it } from "vitest";
import { criarPeriodico } from "../../mod/jsmd-herdr/lib/periodico.js";

function fakeCx() {
  const tarefas: ((cx: any) => Promise<void>)[] = [];
  const cx: any = { notificacoes: 0, notify() { cx.notificacoes++; }, spawn(f: any) { tarefas.push(f); } };
  // roda a próxima tarefa guardada e espera ela terminar
  const rodar = async () => { await tarefas.shift()!(cx); };
  return { cx, tarefas, rodar };
}

// leitura controlável: cada chamada devolve uma promessa que o teste resolve
function leitor() {
  const pendentes: { res(v: unknown): void; rej(e: unknown): void }[] = [];
  let chamadas = 0;
  const ler = () => { chamadas++; return new Promise((res, rej) => pendentes.push({ res, rej })); };
  return { ler, pendentes, get chamadas() { return chamadas; } };
}
const cedo = () => new Promise((r) => setImmediate(r));

describe("criarPeriodico", () => {
  it("intervalo abaixo de 1000 lança", () => {
    expect(() => criarPeriodico({ intervaloMs: 999, ler: async () => 1 })).toThrow();
    expect(() => criarPeriodico({ intervaloMs: Number.NaN, ler: async () => 1 })).toThrow();
    expect(() => criarPeriodico({ intervaloMs: 1000, ler: async () => 1 })).not.toThrow();
  });

  it("à mostra lê a cada intervalo", async () => {
    let n = 0;
    let t = 1000;
    const p = criarPeriodico({ intervaloMs: 5000, ler: async () => ++n, agora: () => t });
    const { cx, tarefas, rodar } = fakeCx();
    p.noRender(cx); // primeira
    expect(tarefas).toHaveLength(1);
    await rodar();
    expect(p.valor).toBe(1);
    expect(p.lidoEm).toBe(1000);
    p.noRender(cx); // sem venceu: nada
    expect(tarefas).toHaveLength(0);
    for (let i = 1; i <= 3; i++) {
      t += 5000;
      p.tique(cx);
      p.noRender(cx);
      await rodar();
      expect(p.valor).toBe(1 + i);
    }
    expect(n).toBe(4);
  });

  it("repetir=false (janela inativa): a primeira e a de evento leem; a que só o timer pediu espera e lê quando puder", async () => {
    let n = 0;
    const p = criarPeriodico({ intervaloMs: 5000, ler: async () => ++n });
    const { cx, tarefas, rodar } = fakeCx();
    p.noRender(cx, false); // a primeira sai sempre
    await rodar();
    expect(n).toBe(1);
    for (let i = 0; i < 10; i++) {
      p.tique(cx);
      p.noRender(cx, false);
    }
    expect(tarefas).toHaveLength(0); // só o timer pediu: espera
    p.invalidar(); // evento (clique, troca de alvo): lê mesmo assim
    p.noRender(cx, false);
    await rodar();
    expect(n).toBe(2);
    p.tique(cx);
    p.noRender(cx, false);
    expect(tarefas).toHaveLength(0);
    p.noRender(cx, true); // a janela voltou: a vencida lê
    await rodar();
    expect(n).toBe(3);
    // um tique em cima de um evento pendente não rebaixa o evento
    p.invalidar();
    p.tique(cx);
    p.noRender(cx, false);
    await rodar();
    expect(n).toBe(4);
  });

  it("escondida: 10 minutos de tiques sem render não leem", async () => {
    const l = leitor();
    const p = criarPeriodico({ intervaloMs: 5000, ler: l.ler });
    const { cx } = fakeCx();
    for (let i = 0; i < 120; i++) p.tique(cx);
    expect(l.chamadas).toBe(0);
  });

  it("ao voltar, uma leitura só", async () => {
    const l = leitor();
    const p = criarPeriodico({ intervaloMs: 5000, ler: l.ler });
    const { cx, tarefas } = fakeCx();
    for (let i = 0; i < 120; i++) p.tique(cx);
    p.noRender(cx);
    p.noRender(cx);
    p.noRender(cx);
    expect(tarefas).toHaveLength(1);
    const t = tarefas[0](cx);
    await cedo();
    expect(l.chamadas).toBe(1);
    l.pendentes[0].res(1);
    await t;
  });

  it("vista sem timer de leitura: a leitura largada por uma recarga do app (nunca volta) é abandonada no desenho, passado o prazo", async () => {
    const l = leitor();
    let t = 0;
    const p = criarPeriodico({ intervaloMs: 60_000, prazoMs: 20_000, ler: l.ler, agora: () => t });
    const { cx, tarefas } = fakeCx();
    p.noRender(cx);
    tarefas.shift()!(cx); // nunca resolve
    await cedo();
    p.invalidar(); // um evento pede leitura nova: com a pendurada voando, espera
    t = 19_000;
    p.noRender(cx);
    expect(tarefas).toHaveLength(0);
    t = 21_000;
    p.noRender(cx); // sem tique: o próprio desenho larga a pendurada e lê de novo
    expect(tarefas).toHaveLength(1);
    const nova = tarefas.shift()!(cx);
    await cedo();
    l.pendentes[1].res("novo");
    await nova;
    expect(p.valor).toBe("novo");
  });

  it("leitura pendurada além do prazo é abandonada no tique, e a próxima render lê de novo", async () => {
    const l = leitor();
    let t = 0;
    const p = criarPeriodico({ intervaloMs: 5000, prazoMs: 20_000, ler: l.ler, agora: () => t });
    const { cx, tarefas } = fakeCx();
    p.noRender(cx);
    const pendurada = tarefas.shift()!(cx); // nunca resolve
    await cedo();
    t = 19_000;
    p.tique(cx);
    p.noRender(cx);
    expect(tarefas).toHaveLength(0); // ainda dentro do prazo: espera
    t = 21_000;
    p.tique(cx);
    expect(p.lendo).toBe(false);
    expect(String(p.erro)).toContain("prazo");
    p.noRender(cx);
    expect(tarefas).toHaveLength(1);
    const nova = tarefas.shift()!(cx);
    await cedo();
    l.pendentes[1].res("novo");
    await nova;
    expect(p.valor).toBe("novo");
    l.pendentes[0].res("velho demais"); // a pendurada chega depois: descartada
    await pendurada;
    expect(p.valor).toBe("novo");
    expect(p.lendo).toBe(false);
  });

  it("armar cria um timer só, com o intervalo do periódico, que só pede desenho", () => {
    const l = leitor();
    const p = criarPeriodico({ intervaloMs: 7000, ler: l.ler });
    const { cx } = fakeCx();
    const criados: { ms: number; f: (cx: any) => void }[] = [];
    cx.timer = { every: (ms: number, f: (cx: any) => void) => (criados.push({ ms, f }), "tarefa") };
    expect(p.armar(cx)).toBe("tarefa");
    expect(criados.map((c) => c.ms)).toEqual([7000]);
    criados[0].f(cx);
    expect(cx.notificacoes).toBe(1);
    expect(l.chamadas).toBe(0); // o timer nunca lê: quem lê é o render
  });

  it("nunca duas leituras ao mesmo tempo", async () => {
    const l = leitor();
    const p = criarPeriodico({ intervaloMs: 1000, ler: l.ler });
    const { cx, tarefas } = fakeCx();
    p.noRender(cx);
    const t = tarefas.shift()!(cx);
    await cedo();
    expect(p.lendo).toBe(true);
    p.tique(cx);
    p.noRender(cx);
    expect(tarefas).toHaveLength(0);
    expect(l.chamadas).toBe(1);
    l.pendentes[0].res("a");
    await t;
    expect(p.lendo).toBe(false);
    expect(p.valor).toBe("a");
  });

  it("resposta atrasada (invalidada) é descartada e a nova vale", async () => {
    const l = leitor();
    const p = criarPeriodico({ intervaloMs: 1000, ler: l.ler });
    const { cx, tarefas } = fakeCx();
    p.noRender(cx);
    const velha = tarefas.shift()!(cx);
    await cedo();
    p.invalidar();
    p.noRender(cx); // ainda lendo: não começa outra
    expect(tarefas).toHaveLength(0);
    l.pendentes[0].res("velha");
    await velha;
    expect(p.valor).toBeUndefined();
    expect(cx.notificacoes).toBeGreaterThan(0);
    p.noRender(cx); // render pedido pelo notify: lê de novo
    expect(tarefas).toHaveLength(1);
    const nova = tarefas.shift()!(cx);
    await cedo();
    l.pendentes[1].res("nova");
    await nova;
    expect(p.valor).toBe("nova");
  });

  it("invalidar força a próxima render a ler", async () => {
    let n = 0;
    const p = criarPeriodico({ intervaloMs: 60000, ler: async () => ++n });
    const { cx, tarefas, rodar } = fakeCx();
    p.noRender(cx);
    await rodar();
    p.noRender(cx);
    expect(tarefas).toHaveLength(0);
    p.invalidar();
    p.noRender(cx);
    await rodar();
    expect(p.valor).toBe(2);
  });

  it("erro preserva o valor e some no próximo sucesso", async () => {
    let falhar = false;
    let n = 0;
    const p = criarPeriodico({ intervaloMs: 1000, ler: async () => { if (falhar) throw new Error("ruim"); return ++n; } });
    const { cx, rodar } = fakeCx();
    p.noRender(cx);
    await rodar();
    expect(p.valor).toBe(1);
    falhar = true;
    p.invalidar();
    p.noRender(cx);
    await rodar();
    expect(p.valor).toBe(1);
    expect((p.erro as unknown as Error).message).toBe("ruim");
    expect(p.lendo).toBe(false);
    falhar = false;
    p.invalidar();
    p.noRender(cx);
    await rodar();
    expect(p.valor).toBe(2);
    expect(p.erro).toBeUndefined();
  });
});
