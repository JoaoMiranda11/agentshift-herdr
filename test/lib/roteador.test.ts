import { describe, expect, it } from "vitest";
import { ehPara, escolherVista, lerComando } from "../../mod/agentshift/lib/roteador.js";

const nomes = ["git", "arquivos"];
describe("escolherVista", () => {
  it("usa view existente", () => expect(escolherVista({ view: "git" }, nomes)).toBe("git"));
  it("view fora da lista é desconhecida", () => expect(escolherVista({ view: "x" }, nomes)).toBe("desconhecida"));
  it("sem view é desconhecida, mesmo com os props de um aviso (a vista de avisos é da M1)", () => {
    expect(escolherVista({ title: "oi", body: "b", level: "info" }, nomes)).toBe("desconhecida");
  });
  it("sem nada é desconhecida", () => {
    expect(escolherVista({}, nomes)).toBe("desconhecida");
    expect(escolherVista(undefined, nomes)).toBe("desconhecida");
  });
  it("view inválida com title não vira aviso", () => {
    expect(escolherVista({ view: "x", title: "t" }, nomes)).toBe("desconhecida");
  });
});

describe("lerComando", () => {
  it("com argumento", () => expect(lerComando("git.atualizar:/x/y")).toEqual({ vista: "git", acao: "atualizar", arg: "/x/y" }));
  it("arg é tudo depois do primeiro dois-pontos", () => {
    expect(lerComando("git.ir:/a:b:c").arg).toBe("/a:b:c");
  });
  it("sem argumento", () => expect(lerComando("git.atualizar")).toEqual({ vista: "git", acao: "atualizar", arg: undefined }));
  it("sem ponto, vista é null", () => expect(lerComando("atualizar:/x")).toEqual({ vista: null, acao: "atualizar", arg: "/x" }));
  it("ponto dentro do arg não conta", () => expect(lerComando("a:b.c").vista).toBeNull());
});

describe("ehPara", () => {
  it("compara a vista", () => {
    expect(ehPara(lerComando("git.atualizar"), "git")).toBe(true);
    expect(ehPara(lerComando("git.atualizar"), "arquivos")).toBe(false);
    expect(ehPara(lerComando("atualizar"), "git")).toBe(false);
  });
});
