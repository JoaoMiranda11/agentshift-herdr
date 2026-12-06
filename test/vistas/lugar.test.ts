// De onde as janelas do painel direito tiram a pasta (`lugarDoPainel`): o cwd do terminal em foco do espaço à frente,
// senão o do primeiro terminal da aba ativa, senão a pasta do espaço. Arquivos mostra a raiz do repositório do cwd.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import AgentShift from "../../mod/agentshift/main.js";
import { lugarDoPainel, cena as cenaReal } from "../../mod/agentshift/vistas/estado.js";
import { achar, texto } from "../calco/gpui-kit.js";
import { fx, zerar } from "../calco/herdr.js";
import { montar } from "../calco/montar.ts";
import { aba, espaco } from "./cena.ts";

const WT = "/casa/r/.worktrees/mod";
const painelDe = (id: string, tab: string, cwd: string | null) => ({ pane: id, tab, terminal: `term-${id}`, cwd });
const montadas: any[] = [];

beforeEach(() => {
  zerar();
  fx.espacos = [
    espaco("s1", "mod", { active: true, folder: "/casa", tabs: [aba("t1", "a", { active: true }), aba("t2", "b")] }),
    espaco("s2", "outro", { index: 2, folder: "/outro", tabs: [aba("t3", "c", { active: true })] }),
  ];
  fx.paineis = [painelDe("p0", "t2", "/casa/fora"), painelDe("p1", "t1", `${WT}/src`), painelDe("p2", "t3", "/outro/x")];
  fx.responder = (cmd: string, args: string[], opts: any) => {
    if (cmd === "git" && args.includes("rev-list")) return { code: 0, stdout: "r0\n", stderr: "" };
    if (cmd === "git" && args.includes("--git-common-dir")) {
      const dentro = String(args[1]).startsWith(WT);
      return { code: 0, stdout: dentro ? `/casa/r/.git\n${WT}\n` : "/casa/.git\n/casa\n", stderr: "" };
    }
    if (cmd === "git" && args.includes("--show-toplevel")) return { code: 0, stdout: `${WT}\n${WT}/.git\n/casa/r/.git\n`, stderr: "" };
    if (cmd === "find") return { code: 0, stdout: "f\0f\0leia.md\0", stderr: "" };
    return { code: 0, stdout: "", stderr: "" };
  };
});
afterEach(async () => {
  for (const m of montadas.splice(0)) await m.fechar();
});

describe("lugarDoPainel", () => {
  it("terminal em foco do espaço à frente: o cwd dele", () => {
    fx.focado = { pane: "p1", terminal: "term-p1", space: "s1", cwd: `${WT}/src` };
    expect(lugarDoPainel(cenaReal())).toEqual({ cwd: `${WT}/src`, maquina: null, espaco: "s1" });
  });
  it("foco noutro espaço: ignora e usa o primeiro terminal da aba ativa", () => {
    fx.focado = { pane: "p2", terminal: "term-p2", space: "s2", cwd: "/outro/x" };
    expect(lugarDoPainel(cenaReal()).cwd).toBe(`${WT}/src`);
  });
  it("sem foco: o primeiro painel com terminal da aba ativa (não o de outra aba)", () => {
    fx.focado = null;
    expect(lugarDoPainel(cenaReal()).cwd).toBe(`${WT}/src`);
  });
  it("sem terminal: a pasta do espaço", () => {
    fx.focado = null;
    fx.paineis = [];
    expect(lugarDoPainel(cenaReal()).cwd).toBe("/casa");
  });
});

describe("janelas do painel direito", () => {
  const abrir = async (view: string) => {
    const m = montar(AgentShift, { props: { view } });
    montadas.push(m);
    m.render();
    await m.assentar();
    m.render();
    await m.assentar();
    return m;
  };

  it("Arquivos mostra a raiz do repositório do terminal em foco (a worktree), não a casa", async () => {
    fx.focado = { pane: "p1", terminal: "term-p1", space: "s1", cwd: `${WT}/src` };
    const m = await abrir("arquivos");
    expect(fx.chamadas.exec.some((e: any) => e.comando === "find" && e.args[0] === WT)).toBe(true);
    expect(fx.chamadas.exec.some((e: any) => e.comando === "find" && e.args[0] === "/casa")).toBe(false);
    expect(texto(m.ultimo())).toContain("leia.md");
  });

  it("Git lê o repositório do cwd do terminal em foco", async () => {
    fx.focado = { pane: "p1", terminal: "term-p1", space: "s1", cwd: `${WT}/src` };
    await abrir("git");
    const leituras = fx.chamadas.exec.filter((e: any) => e.args.includes("--show-toplevel"));
    expect(leituras.length).toBeGreaterThan(0);
    expect(leituras.every((e: any) => e.opcoes?.cwd === `${WT}/src` || e.cwd === `${WT}/src`)).toBe(true);
  });
});
