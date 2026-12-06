import { describe, expect, it } from "vitest";
import { acaoDaTecla } from "../../mod/jsmd-herdr-escritorio/lib/teclado.js";

const k = (keystroke: string, key_char?: string, modifiers = {}) => ({ keystroke, key_char, modifiers });
const livre = { busca: "", enquadrado: false };

describe("teclas do escritório focado", () => {
  it("setas, Enter, Espaço e Shift+Espaço", () => {
    expect(acaoDaTecla(k("left"), livre)).toEqual({ tipo: "andar", delta: -1 });
    expect(acaoDaTecla(k("right"), livre)).toEqual({ tipo: "andar", delta: 1 });
    expect(acaoDaTecla(k("enter"), livre)).toEqual({ tipo: "abrir" });
    expect(acaoDaTecla(k("space", " "), livre)).toEqual({ tipo: "pular", grupo: "espera" });
    expect(acaoDaTecla(k("shift-space", " ", { shift: true }), livre)).toEqual({ tipo: "pular", grupo: "pronto" });
  });
  it("digitar filtra; ⌫ apaga a busca e, vazia, dispensa; o espaço no meio da busca é letra", () => {
    expect(acaoDaTecla(k("a", "a"), livre)).toEqual({ tipo: "buscar", texto: "a" });
    expect(acaoDaTecla(k("space", " "), { busca: "ap", enquadrado: false })).toEqual({ tipo: "buscar", texto: "ap " });
    expect(acaoDaTecla(k("backspace"), { busca: "api", enquadrado: false })).toEqual({ tipo: "buscar", texto: "ap" });
    expect(acaoDaTecla(k("backspace"), livre)).toEqual({ tipo: "dispensar" });
    expect(acaoDaTecla(k("ctrl-a", "a", { control: true }), livre)).toBeNull();
  });
  it("Esc limpa a busca, depois sai do enquadramento, depois devolve o foco; ? alterna a ajuda", () => {
    expect(acaoDaTecla(k("escape"), { busca: "x", enquadrado: true })).toEqual({ tipo: "buscar", texto: "" });
    expect(acaoDaTecla(k("escape"), { busca: "", enquadrado: true })).toEqual({ tipo: "sair" });
    expect(acaoDaTecla(k("escape"), livre)).toEqual({ tipo: "devolver" });
    expect(acaoDaTecla(k("shift-?", "?", { shift: true }), livre)).toEqual({ tipo: "ajuda" });
  });
});
