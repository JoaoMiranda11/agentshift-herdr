import { beforeEach, describe, expect, it } from "vitest";
import { abrirNoEditor } from "../../mod/jsmd-herdr/vistas/estado.js";
import { fx, zerar } from "../calco/herdr.js";
import { aba, espaco } from "./cena.ts";

beforeEach(() => {
  zerar();
  fx.espacos = [espaco("s1", "api", { active: true, tabs: [aba("t1", "x", { active: true }), aba("t2", "editor")] }), espaco("s2", "outro", { tabs: [aba("t9", "ed")] })];
});

describe("abrirNoEditor", () => {
  it("sem editor no espaço à frente: aba nova do editor nesse espaço, com id nosso e a linha", () => {
    fx.paineis = [{ pane: "p9", terminal: null, mod: "jsmd-herdr-editor", tab: "t9" }]; // editor de OUTRO espaço não conta
    abrirNoEditor({ caminho: "/r/app.ts", linha: 42 }, 1000);
    const c = fx.chamadas.run.at(-1);
    expect(c.nome).toBe("tab.new");
    expect(c.args).toMatchObject({ mod: "jsmd-herdr-editor", name: "app.ts", space: "s1", props: { caminho: "/r/app.ts", linha: 42, maquina: null } });
    expect(c.args.props.id).toMatch(/^ed-/);
  });

  it("com editor no espaço: pede a ele pelo shared e seleciona a aba dele", () => {
    fx.paineis = [{ pane: "p2", terminal: null, mod: "jsmd-herdr-editor", tab: "t2" }];
    abrirNoEditor({ caminho: "/r/a.md" }, 5000);
    expect(fx.compartilhado["jsmd-herdr-editor.pedido"]).toEqual({ tab: "t2", caminho: "/r/a.md", linha: null, coluna: null, maquina: null, em: 5000 });
    expect(fx.chamadas.run.at(-1)).toEqual({ nome: "tab.select", args: { id: "t2" } });
  });
});
