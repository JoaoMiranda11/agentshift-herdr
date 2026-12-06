import { describe, expect, it } from "vitest";
import { alcancados, precisaConfirmar, textoDaConfirmacao } from "../../mod/agentshift/lib/fechar.js";

const ag = (address: string, tab: string, space: string, status: string) => ({ address, tab, space, status });
const agentes = [ag("a1", "t1", "s1", "working"), ag("a2", "t1", "s1", "idle"), ag("a3", "t2", "s1", "blocked"), ag("a4", "t3", "s2", "done"), ag("a5", "t4", "s2", "idle")];

describe("precisaConfirmar", () => {
  it("terminal: só quando ele trabalha ou espera você", () => {
    expect(precisaConfirmar(agentes, { terminal: "a1" })).toBe(true);
    expect(precisaConfirmar(agentes, { terminal: "a3" })).toBe(true);
    expect(precisaConfirmar(agentes, { terminal: "a2" })).toBe(false);
    expect(precisaConfirmar(agentes, { terminal: "a4" })).toBe(false);
    expect(precisaConfirmar(agentes, { terminal: "sem-agente" })).toBe(false);
  });
  it("aba: se algum agente dela está ocupado", () => {
    expect(precisaConfirmar(agentes, { tab: "t1" })).toBe(true);
    expect(precisaConfirmar(agentes, { tab: "t3" })).toBe(false);
    expect(precisaConfirmar(agentes, { tab: "t4" })).toBe(false);
    expect(precisaConfirmar([], { tab: "t1" })).toBe(false);
  });
  it("espaço inteiro sempre pergunta, até sem agentes", () => {
    expect(precisaConfirmar(agentes, { space: "s2" })).toBe(true);
    expect(precisaConfirmar([], { space: "s9" })).toBe(true);
  });
  it("entrada torta não quebra", () => {
    expect(precisaConfirmar(undefined, { tab: "t1" })).toBe(false);
    expect(precisaConfirmar(agentes, {})).toBe(false);
    expect(alcancados(agentes, { tab: "t1" }).map((a: any) => a.address)).toEqual(["a1", "a2"]);
  });
});

describe("textoDaConfirmacao", () => {
  it("diz o alvo, quantos agentes terminam e quantos trabalham ou esperam", () => {
    expect(textoDaConfirmacao(agentes, { tab: "t1" }, "servidor")).toBe('Fechar a aba "servidor"? Isto encerra 2 agentes (1 trabalhando).');
    expect(textoDaConfirmacao(agentes, { terminal: "a3" })).toBe("Fechar o terminal? Isto encerra 1 agente (1 esperando você).");
    expect(textoDaConfirmacao(agentes, { space: "s1" }, "api")).toBe('Fechar o espaço "api"? Isto encerra 3 agentes (1 trabalhando, 1 esperando você).');
  });
  it("sem agentes, avisa que o que roda termina", () => {
    expect(textoDaConfirmacao([], { space: "s9" }, "x")).toBe('Fechar o espaço "x"? Tudo o que roda nele termina.');
  });
});
