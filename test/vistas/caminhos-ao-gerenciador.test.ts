// MP-b: os caminhos até o gerenciador. O botão `#plugins` no topo (B5), à esquerda das configurações; e, só com o
// Claude instalado (B6), uma linha discreta na vista Contas e na equipe que leva à seção Plugins. Com um provedor de
// plugin instalado, a linha não aparece.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import AgentShift from "../../mod/agentshift/main.js";
import { usarPlugins } from "../../mod/agentshift/lib/registro.js";
import { leitorDasContas } from "../../mod/agentshift/lib/contas-do-mod.js";
import { esquecerNode } from "../../mod/agentshift/lib/node-do-mod.js";
import { achar, clicar, estilo, texto } from "../calco/gpui-kit.js";
import { fx, zerar } from "../calco/herdr.js";
import { montar } from "../calco/montar.ts";
import { TODOS } from "../plugins.ts";
import portas from "../../mod/agentshift/plugins/portas/plugin.js";

const ids = (el: any): string[] => (el && typeof el === "object" && el.filhos ? [el.elId, ...el.filhos.flatMap(ids)] : []);

beforeEach(() => {
  zerar();
  esquecerNode();
  leitorDasContas.zerar();
  fx.compartilhado["agentshift.pastas"] = { v: 1, atribuicoes: {}, pastas: [{ id: "p-loja", nome: "Loja", cor: "ansi2", dobrada: false, regras: [] }] };
  fx.compartilhado["agentshift.escopo"] = { v: 1, escopo: "p-loja", ultimo: {} };
});
afterEach(() => usarPlugins(TODOS));

describe("o botão Plugins do topo", () => {
  it("fica na cápsula das ferramentas, logo antes das configurações, com dica; abre as configurações na seção Plugins", () => {
    const m = montar(AgentShift, { props: { view: "topo" } });
    const a = m.render();
    const ferramentas = ids(achar(a, "ferramentas")).filter(Boolean);
    expect(ferramentas.indexOf("plugins")).toBe(ferramentas.indexOf("configuracoes") - 1);
    expect(estilo(achar(a, "plugins"), "tooltip")).toBe("Plugins: instalar, atualizar e remover");
    clicar(a, "plugins", m.cx);
    expect(fx.overlays.at(-1)).toMatchObject({ mod: "agentshift", kind: "dialog", props: { view: "config", secao: "plugins" } });
  });
});

describe("só com o Claude: a linha que leva ao gerenciador (B6)", () => {
  it("Contas: 'Outros provedores entram como plugins.' e o botão abre a seção Plugins", async () => {
    usarPlugins([portas]); // um plugin que não é provedor não conta
    const m = montar(AgentShift, { props: { view: "contas" } });
    await m.assentar();
    const a = m.render();
    expect(texto(achar(a, "contas-plugins-dica"))).toContain("Outros provedores entram como plugins.");
    expect(estilo(achar(a, "contas-instalar-plugins"), "tooltip")).toBe("Abrir o gerenciador de plugins");
    clicar(a, "contas-instalar-plugins", m.cx);
    expect(fx.overlays.at(-1)).toMatchObject({ props: { view: "config", secao: "plugins" } });
  });

  it("Contas com um provedor de plugin: sem a linha", async () => {
    usarPlugins(TODOS);
    const m = montar(AgentShift, { props: { view: "contas" } });
    expect(ids(m.render())).not.toContain("contas-plugins-dica");
  });

  it("Gestor e equipe: 'Só o Claude está instalado nesta máquina.' e o botão troca para a seção Plugins", async () => {
    usarPlugins([]);
    const m = montar(AgentShift, { props: { view: "config", overlay: "o1", secao: "gestor" } });
    await m.assentar();
    const a = m.render();
    expect(texto(achar(a, "gestor-so-claude"))).toContain("Só o Claude está instalado nesta máquina.");
    expect(estilo(achar(a, "gestor-instalar-provedores"), "tooltip")).toBe("Ir para a seção Plugins para instalar ou remover provedores");
    clicar(a, "gestor-instalar-provedores", m.cx);
    expect(m.vista.vista.secao).toBe("plugins");
  });

  it("Gestor e equipe com provedores de plugin: sem a linha", async () => {
    usarPlugins(TODOS);
    const m = montar(AgentShift, { props: { view: "config", overlay: "o1", secao: "gestor" } });
    await m.assentar();
    expect(ids(m.render())).not.toContain("gestor-so-claude");
  });
});
