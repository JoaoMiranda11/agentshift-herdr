import { describe, expect, it } from "vitest";
import { criarPresenca } from "../../mod/jsmd-herdr/lib/presenca.js";

function cena(intervaloMs?: number) {
  const eventos: string[] = [];
  const p = criarPresenca({ intervaloMs, aoVoltar: () => eventos.push("voltou"), aoEsconder: () => eventos.push("escondeu") });
  const cx: any = { notificacoes: 0, notify: () => void cx.notificacoes++ };
  // a plataforma: o tique pede desenho; só a cópia à mostra desenha
  const tique = (aMostra: boolean) => {
    p.bater(cx);
    if (aMostra) p.noRender();
  };
  return { p, cx, eventos, tique };
}

describe("criarPresenca", () => {
  it("o primeiro render é a chegada", () => {
    const { p, eventos } = cena();
    expect(p.aMostra).toBe(false);
    p.noRender();
    p.noRender();
    expect(p.aMostra).toBe(true);
    expect(eventos).toEqual(["voltou"]);
  });

  it("à mostra, cada batida pede um desenho e nada muda", () => {
    const { p, cx, eventos, tique } = cena();
    p.noRender();
    for (let i = 0; i < 100; i++) tique(true);
    expect(cx.notificacoes).toBe(100);
    expect(eventos).toEqual(["voltou"]);
  });

  it("duas batidas sem desenho no meio: escondeu, uma vez só; o desenho seguinte é a volta", () => {
    const { p, eventos, tique } = cena();
    p.noRender();
    tique(true);
    tique(false);
    expect(eventos).toEqual(["voltou"]); // a primeira batida sem desenho ainda não prova nada
    tique(false);
    expect(eventos).toEqual(["voltou", "escondeu"]);
    for (let i = 0; i < 100; i++) tique(false);
    expect(eventos).toEqual(["voltou", "escondeu"]);
    expect(p.aMostra).toBe(false);
    p.noRender();
    expect(eventos).toEqual(["voltou", "escondeu", "voltou"]);
  });

  it("vista que nunca desenhou nunca esconde", () => {
    const { eventos, tique } = cena();
    for (let i = 0; i < 10; i++) tique(false);
    expect(eventos).toEqual([]);
  });

  it("armar cria um timer com o intervalo, que só bate; abaixo de 1 s lança", () => {
    const { p, cx } = cena(4000);
    const criados: number[] = [];
    cx.timer = { every: (ms: number, f: (cx: any) => void) => (criados.push(ms), f(cx), "tarefa") };
    expect(p.armar(cx)).toBe("tarefa");
    expect(criados).toEqual([4000]);
    expect(cx.notificacoes).toBe(1);
    expect(() => criarPresenca({ intervaloMs: 500, aoVoltar() {}, aoEsconder() {} })).toThrow();
  });

  it("erro em aoEsconder ou aoVoltar não derruba a batida nem o render", () => {
    const p = criarPresenca({ aoVoltar: () => { throw new Error("x"); }, aoEsconder: () => { throw new Error("y"); } });
    const cx: any = { notify() {} };
    expect(() => p.noRender()).not.toThrow();
    p.bater(cx);
    expect(() => { p.bater(cx); p.bater(cx); }).not.toThrow();
  });
});
