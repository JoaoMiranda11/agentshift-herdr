import { describe, expect, it } from "vitest";
import { efeitoDoArrasto, lerAlvo, realceDoArrasto } from "../../mod/jsmd-herdr/lib/arrasto.js";

// Três espaços: a e b na pasta P (a máquina local), c na pasta Q; r na pasta P, mas noutra máquina; f fora de pasta
// por escolha (arrasto para "fora").
const espacos: Record<string, any> = {
  a: { chave: "ka", pasta: "P", por: "caminho", maquina: null, index: 1 },
  b: { chave: "kb", pasta: "P", por: "caminho", maquina: null, index: 4 },
  c: { chave: "kc", pasta: "Q", por: "arrasto", maquina: null, index: 2 },
  r: { chave: "kr", pasta: "P", por: "maquina", maquina: "nuvem", index: 1 },
  f: { chave: "kf", pasta: null, por: "arrasto", maquina: null, index: 3 },
};
const cena = { pastas: [{ id: "P" }, { id: "Q" }, { id: "R" }], espaco: (id: string) => espacos[id] ?? null };
const espaco = (id: string) => ({ tipo: "espaco", id });

describe("lerAlvo", () => {
  it("lê os alvos e recusa o resto", () => {
    expect(lerAlvo("pasta:p-1")).toEqual({ tipo: "pasta", id: "p-1" });
    expect(lerAlvo("espaco:sp:9")).toEqual({ tipo: "espaco", id: "sp:9" });
    expect(lerAlvo("agente:term-1")).toEqual({ tipo: "agente", id: "term-1" });
    expect(lerAlvo("aba:t7")).toEqual({ tipo: "aba", id: "t7" });
    expect(lerAlvo("fora")).toEqual({ tipo: "fora" });
    for (const x of ["", "pasta:", "espaco", "outra:x", null, undefined]) expect(lerAlvo(x as any)).toBeNull();
  });
});

describe("efeitoDoArrasto", () => {
  it("espaço sobre cabeçalho de outra pasta atribui; sobre a própria, nada", () => {
    expect(efeitoDoArrasto(espaco("a"), { tipo: "pasta", id: "Q" }, cena)).toEqual({ acao: "atribuir", chave: "ka", pasta: "Q" });
    expect(efeitoDoArrasto(espaco("a"), { tipo: "pasta", id: "P" }, cena)).toBeNull();
  });

  it("espaço sobre 'Fora de pasta' atribui null (vence a regra); quem já está fora por escolha, nada", () => {
    expect(efeitoDoArrasto(espaco("a"), { tipo: "fora" }, cena)).toEqual({ acao: "atribuir", chave: "ka", pasta: null });
    expect(efeitoDoArrasto(espaco("f"), { tipo: "fora" }, cena)).toBeNull();
  });

  it("espaço sobre espaço do mesmo grupo e mesma máquina reordena pelo index do alvo", () => {
    expect(efeitoDoArrasto(espaco("a"), espaco("b"), cena)).toEqual({ acao: "moverEspaco", id: "a", index: 4 });
  });

  it("espaço de outra máquina no mesmo grupo não reordena; de outro grupo atribui à pasta do alvo", () => {
    expect(efeitoDoArrasto(espaco("r"), espaco("a"), cena)).toBeNull();
    expect(efeitoDoArrasto(espaco("a"), espaco("c"), cena)).toEqual({ acao: "atribuir", chave: "ka", pasta: "Q" });
    expect(efeitoDoArrasto(espaco("c"), espaco("f"), cena)).toEqual({ acao: "atribuir", chave: "kc", pasta: null });
  });

  it("sobre si mesmo, alvo desconhecido ou sem arrasto: nada", () => {
    expect(efeitoDoArrasto(espaco("a"), espaco("a"), cena)).toBeNull();
    expect(efeitoDoArrasto(espaco("a"), espaco("zz"), cena)).toBeNull();
    expect(efeitoDoArrasto(espaco("zz"), { tipo: "pasta", id: "Q" }, cena)).toBeNull();
    expect(efeitoDoArrasto(null, { tipo: "fora" }, cena)).toBeNull();
    expect(efeitoDoArrasto(espaco("a"), null, cena)).toBeNull();
  });

  it("pasta sobre outra pasta reordena para o índice dela; sobre si, espaço ou fora, nada", () => {
    expect(efeitoDoArrasto({ tipo: "pasta", id: "R" }, { tipo: "pasta", id: "P" }, cena)).toEqual({ acao: "moverPasta", id: "R", indice: 0 });
    expect(efeitoDoArrasto({ tipo: "pasta", id: "P" }, { tipo: "pasta", id: "P" }, cena)).toBeNull();
    expect(efeitoDoArrasto({ tipo: "pasta", id: "P" }, espaco("c"), cena)).toBeNull();
    expect(efeitoDoArrasto({ tipo: "pasta", id: "P" }, { tipo: "fora" }, cena)).toBeNull();
  });
});

describe("realceDoArrasto", () => {
  it("espaço descendo sobre outro do grupo: linha depois do alvo; subindo: antes", () => {
    expect(realceDoArrasto(espaco("a"), espaco("b"), cena)).toEqual({ tipo: "linha", alvo: "espaco:b", lado: "depois" });
    expect(realceDoArrasto(espaco("b"), espaco("a"), cena)).toEqual({ tipo: "linha", alvo: "espaco:a", lado: "antes" });
  });

  it("espaço que muda de pasta realça a pasta que o recebe (null: fora)", () => {
    expect(realceDoArrasto(espaco("a"), { tipo: "pasta", id: "Q" }, cena)).toEqual({ tipo: "pasta", pasta: "Q" });
    expect(realceDoArrasto(espaco("a"), espaco("c"), cena)).toEqual({ tipo: "pasta", pasta: "Q" });
    expect(realceDoArrasto(espaco("a"), { tipo: "fora" }, cena)).toEqual({ tipo: "pasta", pasta: null });
  });

  it("pasta sobre pasta: linha do lado para onde ela vai", () => {
    expect(realceDoArrasto({ tipo: "pasta", id: "R" }, { tipo: "pasta", id: "P" }, cena)).toEqual({ tipo: "linha", alvo: "pasta:P", lado: "antes" });
    expect(realceDoArrasto({ tipo: "pasta", id: "P" }, { tipo: "pasta", id: "Q" }, cena)).toEqual({ tipo: "linha", alvo: "pasta:Q", lado: "depois" });
  });

  it("onde soltar não faz nada, nada realça", () => {
    expect(realceDoArrasto(espaco("a"), { tipo: "pasta", id: "P" }, cena)).toBeNull();
    expect(realceDoArrasto(espaco("r"), espaco("a"), cena)).toBeNull();
    expect(realceDoArrasto(null, { tipo: "fora" }, cena)).toBeNull();
  });
});

const cenaAg = {
  agente: (id: string) => ({ s1: { espaco: "s1", chave: "k1", indice: 0 }, s2: { espaco: "s1", chave: "k1", indice: 1 }, s3: { espaco: "s2", chave: "k2", indice: 0 } })[id],
  agentesNoEspaco: (esp: string) => (esp === "s1" ? ["s1", "s2"] : ["s3"]),
};
const ag = (id: string) => ({ tipo: "agente", id });

describe("agente e aba", () => {
  it("agente no mesmo espaço reordena; outro espaço sem `cena.espaco` não faz nada", () => {
    expect(efeitoDoArrasto(ag("s1"), { tipo: "agente", id: "s2" }, cenaAg)).toEqual({
      acao: "moverAgente", espaco: "s1", chave: "k1", ordem: ["s2", "s1"],
    });
    expect(efeitoDoArrasto(ag("s1"), { tipo: "agente", id: "s3" }, cenaAg)).toBeNull();
  });
  it("HERDR-115: agente sobre outro espaço, ou sobre agente de outro espaço, muda o chat de espaço e realça o espaço", () => {
    const cena2 = {
      ...cenaAg,
      espaco: (id: string) => ({ s1: { maquina: null }, s2: { maquina: null }, r1: { maquina: "pc2" } } as any)[id] ?? null,
    };
    expect(efeitoDoArrasto(ag("s1"), { tipo: "espaco", id: "s2" }, cena2)).toEqual({ acao: "moverParaEspaco", terminal: "s1", espaco: "s2" });
    expect(efeitoDoArrasto(ag("s1"), { tipo: "agente", id: "s3" }, cena2)).toEqual({ acao: "moverParaEspaco", terminal: "s1", espaco: "s2" });
    expect(realceDoArrasto(ag("s1"), { tipo: "espaco", id: "s2" }, cena2)).toEqual({ tipo: "espaco", espaco: "s2" });
    expect(realceDoArrasto(ag("s1"), { tipo: "agente", id: "s3" }, cena2)).toEqual({ tipo: "espaco", espaco: "s2" });
    // o próprio espaço, espaço de outra máquina ou que não existe: nada
    expect(efeitoDoArrasto(ag("s1"), { tipo: "espaco", id: "s1" }, cena2)).toBeNull();
    expect(efeitoDoArrasto(ag("s1"), { tipo: "espaco", id: "r1" }, cena2)).toBeNull();
    expect(efeitoDoArrasto(ag("s1"), { tipo: "espaco", id: "x" }, cena2)).toBeNull();
    // no mesmo espaço continua só reordenando
    expect(efeitoDoArrasto(ag("s1"), { tipo: "agente", id: "s2" }, cena2)).toMatchObject({ acao: "moverAgente" });
  });
  const cenaAba = { aba: (id: string) => ({ a: { index: 1 }, b: { index: 2 }, c: { index: 3 } })[id] };
  it("janela do painel sobre outra: a ordem inteira, com a arrastada no lugar do alvo", () => {
    const cenaJanelas = { janelas: ["arquivos", "git", "worktrees"] };
    expect(efeitoDoArrasto({ tipo: "janela", id: "arquivos" }, { tipo: "janela", id: "worktrees" }, cenaJanelas)).toEqual({ acao: "moverJanela", ordem: ["git", "worktrees", "arquivos"] });
    expect(efeitoDoArrasto({ tipo: "janela", id: "worktrees" }, { tipo: "janela", id: "arquivos" }, cenaJanelas)).toEqual({ acao: "moverJanela", ordem: ["worktrees", "arquivos", "git"] });
    expect(efeitoDoArrasto({ tipo: "janela", id: "git" }, { tipo: "janela", id: "git" }, cenaJanelas)).toBeNull();
    expect(efeitoDoArrasto({ tipo: "janela", id: "git" }, { tipo: "aba", id: "t1" }, cenaJanelas)).toBeNull();
    expect(realceDoArrasto({ tipo: "janela", id: "arquivos" }, { tipo: "janela", id: "worktrees" }, cenaJanelas)).toEqual({ tipo: "linha", alvo: "janela:worktrees", lado: "depois" });
    expect(realceDoArrasto({ tipo: "janela", id: "worktrees" }, { tipo: "janela", id: "git" }, cenaJanelas)).toEqual({ tipo: "linha", alvo: "janela:git", lado: "antes" });
    expect(lerAlvo("janela:git")).toEqual({ tipo: "janela", id: "git" });
  });

  it("aba sobre aba chama tab.move pelo index do alvo", () => {
    expect(efeitoDoArrasto({ tipo: "aba", id: "a" }, { tipo: "aba", id: "c" }, cenaAba)).toEqual({ acao: "moverAba", id: "a", index: 3 });
  });
});
