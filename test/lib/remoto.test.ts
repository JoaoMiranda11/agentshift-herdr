import { describe, expect, it } from "vitest";
import { comRemotos, ehRemoteControl } from "../../mod/jsmd-herdr/lib/remoto.js";

// Medido em 2026-12-07 na janela do usuário (`hc get` de um `claude rc` aberto num bash): `argv: ["/bin/bash"]`,
// `foreground: { argv: ["claude", "rc"], name: "claude" }`, `status: null`, `reported: false`, `title` do prompt do bash.
const claude = { key: "claude", name: "Claude Code", icon: "/x/claude.svg", tint: false, tile: null, color: null, shell: false, agent: true };
const termRc = (extra = {}) => ({
  address: "t19m", argv: ["/bin/bash"], state: "live", status: null, reported: false, title: "eu@maquina: ~", program: claude,
  foreground: { argv: ["claude", "rc"], cwd: "/home/eu", name: "claude", pid: 1 }, labels: {}, ...extra,
});

describe("ehRemoteControl", () => {
  it("o claude em primeiro plano com o subcomando rc ou remote-control, mesmo com opções antes", () => {
    expect(ehRemoteControl(termRc())).toBe(true);
    expect(ehRemoteControl(termRc({ foreground: { name: "claude", argv: ["/home/eu/.local/bin/claude", "remote-control"] } }))).toBe(true);
    expect(ehRemoteControl(termRc({ foreground: { name: "claude", argv: ["claude", "--verbose", "rc", "--name", "x"] } }))).toBe(true);
    // revisão do PR #5: opção com valor antes do subcomando pula o valor
    expect(ehRemoteControl(termRc({ foreground: { name: "claude", argv: ["claude", "--name", "celular", "rc"] } }))).toBe(true);
    expect(ehRemoteControl(termRc({ foreground: { name: "claude", argv: ["claude", "--remote-control-session-name-prefix", "dev", "rc"] } }))).toBe(true);
    expect(ehRemoteControl(termRc({ foreground: { name: "claude", argv: ["claude", "--model=haiku", "rc"] } }))).toBe(true);
  });
  it("não: a sessão interativa (mesmo com --remote-control), outro programa, rc como texto da tarefa, sem foreground", () => {
    expect(ehRemoteControl(termRc({ foreground: { name: "claude", argv: ["claude"] } }))).toBe(false);
    expect(ehRemoteControl(termRc({ foreground: { name: "claude", argv: ["claude", "--remote-control"] } }))).toBe(false);
    expect(ehRemoteControl(termRc({ foreground: { name: "claude", argv: ["claude", "explique o rc"] } }))).toBe(false);
    expect(ehRemoteControl(termRc({ foreground: { name: "claude", argv: ["claude", "-p", "rc"] } }))).toBe(false);
    expect(ehRemoteControl(termRc({ foreground: { name: "claude", argv: ["claude", "--print", "--model", "haiku", "rc"] } }))).toBe(false);
    expect(ehRemoteControl(termRc({ foreground: { name: "claude", argv: ["claude", "--name", "rc"] } }))).toBe(false);
    expect(ehRemoteControl(termRc({ foreground: { name: "codex", argv: ["codex", "rc"] } }))).toBe(false);
    expect(ehRemoteControl(termRc({ foreground: null }))).toBe(false);
    expect(ehRemoteControl(termRc({ state: "finished" }))).toBe(false);
    expect(ehRemoteControl(null)).toBe(false);
  });
});

describe("comRemotos", () => {
  const painel = { pane: "p1", terminal: "t19m", tab: "tb1", title: "eu@maquina: ~", focused: true, cwd: "/home/eu", program: claude };
  const espacos = [{ id: "sp1", tabs: [{ id: "tb1" }] }];
  it("o rc com painel vira linha de agente marcada `remoto`, no espaço da aba dele", () => {
    expect(comRemotos([], [termRc()], [painel], espacos)).toEqual([{
      address: "t19m", pane: "p1", space: "sp1", tab: "tb1", program: claude, name: null, pane_name: null, title: "eu@maquina: ~",
      status: null, focused: true, remoto: true,
    }]);
  });
  it("o painel nomeado (pane.rename) dá o pane_name", () => {
    expect(comRemotos([], [termRc()], [{ ...painel, name: "celular" }], espacos)[0].pane_name).toBe("celular");
  });
  it("o que já é agente, o rc sem painel (em segundo plano) ou sem espaço ficam de fora; a lista original não muda", () => {
    const agentes = [{ address: "t19m" }];
    expect(comRemotos(agentes, [termRc()], [painel], espacos)).toBe(agentes);
    expect(comRemotos([], [termRc()], [], espacos)).toEqual([]);
    expect(comRemotos([], [termRc()], [painel], [])).toEqual([]);
    expect(comRemotos(undefined, undefined, undefined, undefined)).toEqual([]);
  });
});
