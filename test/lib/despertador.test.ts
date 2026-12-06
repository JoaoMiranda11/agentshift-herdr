// O despertador acorda a vista de fora de uma chamada (aviso de vigia, `.then`) com o `cx` da tarefa dele, que vale
// enquanto ela vive (o calço é estrito: o `cx` do `init` já morreu quando o aviso chega).
import { beforeEach, describe, expect, it } from "vitest";
import { criarDespertador } from "../../mod/agentshift/lib/despertador.js";
import { emChamada, novoCx } from "../calco/cx.js";
import { zerar } from "../calco/herdr.js";

beforeEach(() => zerar());

/** Arma no `init` (uma cópia do cx que morre quando ele volta), como a vista faz. */
function armado() {
  const cx = novoCx();
  const d = criarDespertador();
  emChamada(cx, "init", (c: any) => d.armar(c));
  return { cx, d };
}

describe("despertador", () => {
  it("acordar() de fora de uma chamada pede desenho com o cx da tarefa", async () => {
    const { cx, d } = armado();
    await cx.assentar();
    expect(cx.notificacoes).toBe(0);
    expect(d.acordar()).toBe(true);
    await cx.assentar();
    expect(cx.notificacoes).toBe(1);
    d.acordar();
    d.acordar(); // dois avisos na mesma volta viram um desenho
    await cx.assentar();
    expect(cx.notificacoes).toBe(2);
  });
  it("acordar(fn) roda fn com um cx que vale (cx.spawn, timer); rodar(fn) não pede desenho", async () => {
    const { cx, d } = armado();
    let leu = false;
    d.rodar((c: any) => c.spawn(async () => { leu = true; }));
    await cx.assentar();
    expect(leu).toBe(true);
    expect(cx.notificacoes).toBe(0);
    d.acordar((c: any) => c.timer.after(1000, () => {}));
    await cx.assentar();
    expect(cx.timers.at(-1)).toMatchObject({ tipo: "after", ms: 1000 });
    expect(cx.notificacoes).toBe(1);
  });
  it("um pedido com defeito não derruba o despertador", async () => {
    const { cx, d } = armado();
    d.acordar(() => { throw new Error("quebrou"); });
    await cx.assentar();
    d.acordar();
    await cx.assentar();
    expect(cx.notificacoes).toBe(2);
  });
  it("sem armar (herdr-app check) ou depois de soltar, não faz nada; soltar encerra a tarefa", async () => {
    const solto = criarDespertador();
    expect(solto.acordar()).toBe(false);
    expect(solto.armado).toBe(false);
    const { cx, d } = armado();
    await cx.assentar();
    expect(d.armado).toBe(true);
    d.soltar();
    await cx.assentar();
    expect(d.armado).toBe(false);
    expect(d.acordar()).toBe(false);
    await cx.assentar();
    expect(cx.notificacoes).toBe(0);
  });
});
