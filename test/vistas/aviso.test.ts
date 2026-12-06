import { beforeEach, describe, expect, it } from "vitest";
import AgentShift from "../../mod/agentshift/main.js";
import { clicar, texto } from "../calco/gpui-kit.js";
import { CORES_DO_TEMA, definirChecando, definirJanela, fx, zerar } from "../calco/herdr.js";
import { montar } from "../calco/montar.ts";
import { cena } from "./cena.ts";

const PROPS = { title: "Claude Code needs you", body: "api · servidor", level: "warning", overlay: "o1" };
const notificar = (props: object = PROPS) => montar(AgentShift, { props });
// `montar` reativa a janela antes do `init`; para a cópia nascer com a janela em segundo plano, o `init` desta
// subclasse a desativa primeiro.
const montarSemJanela = (props: object = PROPS) =>
  montar(class extends AgentShift {
    init(d: unknown, cx: unknown) {
      definirJanela({ active: false });
      return super.init(d, cx);
    }
  } as any, { props });

beforeEach(() => {
  zerar();
  cena();
});

describe("aviso", () => {
  it("o roteador desenha o aviso para a cópia sem view e com title", () => {
    const m = notificar({ title: "x", overlay: "o1" });
    expect(m.vista.nome).toBe("aviso");
    expect(texto(m.render())).toContain("x");
  });

  it("janela ativa: desenha título e corpo e não chama o notify-send", async () => {
    const m = notificar();
    await m.assentar();
    expect(texto(m.render())).toContain("Claude Code needs you");
    expect(texto(m.render())).toContain("api · servidor");
    expect(fx.chamadas.exec).toEqual([]);
    expect(fx.fechados).toEqual([]);
  });

  it("janela inativa: chama o notify-send com os args certos e fecha o overlay", async () => {
    const m = montarSemJanela();
    await m.assentar();
    expect(fx.chamadas.exec).toEqual([
      { comando: "notify-send", args: ["--app-name=AgentShift", "--urgency=normal", "Claude Code needs you", "api · servidor"], opcoes: { timeout: 10_000 } },
    ]);
    expect(fx.fechados).toEqual(["o1"]);
  });

  it("notify-send ausente (rejeita) ou com código 1: o aviso fica e nada lança", async () => {
    fx.responder = () => {
      throw new Error("ENOENT");
    };
    const a = montarSemJanela();
    await a.assentar();
    expect(fx.fechados).toEqual([]);
    expect(texto(a.render())).toContain("Claude Code needs you");
    fx.responder = () => ({ code: 1, stdout: "", stderr: "falhou" });
    const b = montarSemJanela();
    await b.assentar();
    expect(fx.fechados).toEqual([]);
    expect(fx.chamadas.exec).toHaveLength(2);
  });

  it("durante o herdr-app check nada roda", async () => {
    definirChecando(true);
    fx.agentes = [{ address: "t1", space: "s1", status: "blocked" }];
    const m = montarSemJanela();
    await m.assentar();
    expect(fx.chamadas.exec).toEqual([]);
    expect(fx.compartilhado["agentshift.fila"]).toBeUndefined();
  });

  it("o clique roda a ação e fecha o overlay", () => {
    const m = notificar({ ...PROPS, action: { name: "agent.focus", args: { id: "t1" } } });
    clicar(m.render(), "aviso", m.cx);
    expect(fx.chamadas.run).toEqual([{ nome: "agent.focus", args: { id: "t1" } }]);
    expect(fx.fechados).toEqual(["o1"]);
  });

  it("sem ação o clique só fecha", () => {
    const m = notificar();
    clicar(m.render(), "aviso", m.cx);
    expect(fx.chamadas.run).toEqual([]);
    expect(fx.fechados).toEqual(["o1"]);
  });

  it("publica a fila quando há agente bloqueado", async () => {
    fx.agentes = [{ address: "t1", space: "s1", status: "blocked" }];
    const m = notificar();
    await m.assentar();
    expect(fx.compartilhado["agentshift.fila"]).toMatchObject({ itens: [{ terminal: "t1", espaco: "s1", tipo: "bloqueio" }] });
  });

  it("usa o ícone quando vem, a bolinha da level quando não, e só a cor do tema", () => {
    const comIcone = notificar({ ...PROPS, icon: "/x/i.png" }).render();
    expect(comIcone.filhos[0].tipo).toBe("image");
    const t = fx.tema;
    const bolinha = notificar({ ...PROPS, level: "error" }).render().filhos[0];
    expect(bolinha.estilos.find(([n]: any) => n === "bg")[1]).toBe(t.blocked);
    const doTema = new Set(CORES_DO_TEMA.map((c) => fx.tema[c]));
    expect(doTema.has(t.blocked)).toBe(true);
  });

  it("fitHeight mostra o corpo inteiro; sem ele, só a primeira linha", () => {
    const corpo = { ...PROPS, body: "linha 1\nlinha 2" };
    expect(texto(notificar(corpo).render())).toContain("linha 1");
    expect(texto(notificar(corpo).render())).not.toContain("linha 2");
    expect(texto(notificar({ ...corpo, fitHeight: true }).render())).toContain("linha 2");
  });

  it("aviso de login mostra o comando e o botão copia sem fechar o aviso", () => {
    const m = notificar({ title: "t", body: "m1 needs login; run hc machine login m1", level: "warning", overlay: "o1" });
    const a = m.render();
    expect(texto(a)).toContain("m1 needs a login: run");
    expect(texto(a)).toContain("hc machine login m1");
    expect(texto(a)).toContain("Copy");
    clicar(a, "aviso-copiar", m.cx, {});
    expect(m.cx.areaDeTransferencia).toBe("hc machine login m1");
    expect(fx.fechados).toEqual([]);
    expect(texto(m.render())).toContain("Copied");
  });
});
