import { expect, it } from "vitest";
import { MAX_NOME, nomeCurto, tituloUtil } from "../../mod/agentshift/lib/nome.js";

const programa = { name: "Claude Code", key: "claude" };

it("só tira os prefixos de estado conhecidos, preservando ticket, aspas e emoji", () => {
  for (const prefixo of ["", "✦ ", "[ ! ] ", "[ . ] ", "⠋ - ", "✋️ ", "⏳ ", "[ ! ] ✦ "]) {
    expect(tituloUtil(`  ${prefixo}[JSMD-42] API  `, programa)).toBe("[JSMD-42] API");
  }
  for (const titulo of ['"Login"', "🔧 ajuste", "Corrigir contato@exemplo.org"]) {
    expect(tituloUtil(titulo, programa)).toBe(titulo);
  }
});

it("descarta título vazio, genérico, endereço, caminho e prompt depois da limpeza", () => {
  for (const titulo of [null, "", "✦ ", "[ ! ] ", " CLAUDE CODE ", "Claude", "t7", "/app", "✦ ~/code", "~", "dev@host", "dev@host:~/code", "caixa/t7", "⠋ - /projeto"]) {
    expect(tituloUtil(titulo, programa)).toBeNull();
  }
});

it("o máximo inclui a reticência, conta pontos de código e apara o espaço do corte", () => {
  expect(MAX_NOME).toEqual({ aba: 20, linha: 24 });
  expect(nomeCurto("ab🔧cd", 4)).toBe("ab🔧…");
  expect(nomeCurto("ab  cd", 4)).toBe("ab…");
  expect(nomeCurto("ab🔧c", 4)).toBe("ab🔧c");
  expect(nomeCurto("ab", 1)).toBe("…");
});

it("com a pasta do painel: o título que é só a pasta não é nome, e o \" | pasta\" do Codex sai (medido, fixtures/u0)", () => {
  const codex = { name: "Codex", key: "codex" };
  expect(tituloUtil("projeto", codex, "/tmp/x/projeto")).toBeNull();
  expect(tituloUtil("projeto", codex, "/tmp/x/projeto/")).toBeNull();
  expect(tituloUtil("[U0-42] Responda só com a palavra ok. | projeto", codex, "/tmp/x/projeto")).toBe("[U0-42] Responda só com a palavra ok.");
  expect(tituloUtil("[U0-42] API | projeto", codex)).toBe("[U0-42] API | projeto");
  expect(tituloUtil("projeto", codex)).toBe("projeto");
  expect(tituloUtil("Resposta de confirmação simples", programa, "/tmp/x/projeto")).toBe("Resposta de confirmação simples");
});
