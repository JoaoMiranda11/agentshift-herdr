// MP-b: o gerenciador de plugins (B5), seção "Plugins" das configurações, com os calços. A vista só chama o instalador
// (pela ponte `lib/plugins-do-mod.js`, com o Node gravado): lista, mostra o plano com os arquivos antes de confirmar
// (D82), aplica exatamente o plano (`--plano`) e, num plugin que regrava o índice, põe o resultado no `shared` antes
// (E1 MP-b), para a cópia que nasce da recarga mostrar. Sem Node, sem a cópia local ou durante a checagem, diz o que
// falta e não quebra.
import { homedir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import JsmdHerdr from "../../mod/jsmd-herdr/main.js";
import { esquecerNode } from "../../mod/jsmd-herdr/lib/node-do-mod.js";
import { SECOES } from "../../mod/jsmd-herdr/vistas/config.js";
import { achar, clicar, estilo, texto } from "../calco/gpui-kit.js";
import { contagem, definirChecando, fx, zerar } from "../calco/herdr.js";
import { montar } from "../calco/montar.ts";

const CASA = "/casa/.config/herdr-app";
const ORIGEM = "/repos/jsmd-herdr";
const COMMIT = "0123456789abcdef0123456789abcdef01234567";
const ULTIMO = "jsmd-herdr.plugins.ultimo";
const todos = (el: any): any[] => (el && typeof el === "object" && el.filhos ? [el, ...el.filhos.flatMap(todos)] : []);

const item = (id: string, nome: string, extra: Record<string, unknown> = {}) => ({
  id, nome, descricao: `o ${nome}`, forma: "embutido", provedores: [], programas: [], delegate: false, arquivos: [], nArquivos: 3, instalado: false, estado: null, ...extra,
});
const LISTAGEM = {
  casa: CASA,
  origem: { tipo: "local", caminho: ORIGEM, commit: COMMIT, alterada: false },
  instalada: { tipo: "local", caminho: ORIGEM, commit: COMMIT, alterada: false },
  ambiente: { git: true },
  disponiveis: [
    item("codex", "Codex", { instalado: true, estado: "atualizado", nArquivos: 5 }),
    item("editor", "Editor", { forma: "plugin", mod: "jsmd-herdr-editor", nArquivos: 30 }),
    item("portas", "Portas"),
  ],
  instalados: [],
};
const PLANO = {
  acao: "instalar", ids: ["portas"],
  plugins: [{ id: "portas", nome: "Portas", forma: "embutido", origem: { tipo: "local", caminho: ORIGEM, commit: COMMIT, alterada: false } }],
  arquivos: [
    { caminho: "mods/jsmd-herdr/plugins/portas/plugin.js", marca: "+", hash: "aaaa1111" },
    { caminho: "mods/jsmd-herdr/plugins/portas/vista.js", marca: "+", hash: "bbbb2222" },
  ],
  layout: { caminho: "layouts/jsmd-herdr-mod.json", marca: "~", blocos: ["janelas: portas"] },
  indice: { caminho: "mods/jsmd-herdr/plugins/indice.js", marca: "~" },
  teclas: [{ tecla: "ctrl-alt-6", comando: "jsmd-herdr.topo.janela:portas", marca: "+" }],
  avisos: [],
  assinatura: "a".repeat(64),
};

let chamadas: string[][] = [];
let respostas: Record<string, any> = {};
const linha = (dado: unknown, code = 0) => ({ code, stdout: `aviso qualquer\n${JSON.stringify(dado)}\n`, stderr: "" });

beforeEach(() => {
  zerar();
  esquecerNode();
  chamadas = [];
  fx.arquivos[`${CASA}/data/jsmd-herdr-mod/node`] = "/opt/node/bin/node\n";
  fx.arquivos[`${CASA}/data/jsmd-herdr-mod/plugins.json`] = JSON.stringify({ versao: 1, origem: LISTAGEM.origem, plugins: {}, arquivos: {} });
  fx.arquivos[`${ORIGEM}/instalar.ts`] = "// o instalador";
  respostas = {
    listar: linha(LISTAGEM),
    planejar: linha(PLANO),
    aplicar: linha({ ok: true, resumo: { instalados: ["x"], atualizados: [], preservados: [], removidos: [], indice: "adiado" } }),
    regravar: linha({ ok: true, resumo: { instalados: [], atualizados: [], preservados: [], removidos: [], indice: "gravado" } }),
    remover: linha({ ok: true, resumo: { instalados: [], atualizados: [], preservados: [], removidos: ["x"], indice: "gravado" } }),
  };
  fx.responder = (cmd: string, args: string[]) => {
    if (cmd !== "/opt/node/bin/node") return { code: 0, stdout: "", stderr: "" };
    chamadas.push(args);
    if (args.includes("--listar-plugins")) return respostas.listar;
    if (args.includes("--planejar")) return respostas.planejar;
    if (args.includes("--regravar-plugins")) return respostas.regravar;
    if (args.includes("--remover-plugins")) return respostas.remover;
    if (args.includes("--plugins")) return respostas.aplicar;
    return { code: 2, stdout: "", stderr: "?" };
  };
});

const abrir = async () => {
  const m = montar(JsmdHerdr, { props: { view: "config", secao: "plugins", overlay: "o1" } });
  await m.assentar();
  m.render();
  return m;
};
/** A posição, na ordem de todas as chamadas, do primeiro `setShared` da chave e do primeiro `exec` com o argumento. */
const posShared = (chave: string) => fx.ordem.findIndex((x: any) => x.nome === "setShared" && x.dados.chave === chave);
const posExec = (arg: string) => fx.ordem.findIndex((x: any) => x.nome === "exec" && x.dados.args.includes(arg));

describe("a seção Plugins", () => {
  it("existe na navegação, acima de Herdr, com o ícone plugins", () => {
    const i = SECOES.findIndex((s) => s.id === "plugins");
    expect(SECOES[i]).toMatchObject({ nome: "Plugins", icone: "plugins" });
    expect(SECOES[i + 1].id).toBe("herdr");
  });

  it("lista pelo instalador da cópia local, com o Node gravado, e mostra origem e commit (D84)", async () => {
    const m = await abrir();
    expect(chamadas).toEqual([[`${ORIGEM}/instalar.ts`, "--casa", CASA, "--casa-do-usuario", "--listar-plugins", "--json"]]);
    const t = texto(m.render());
    expect(t).toContain("Instalados (1)");
    expect(t).toContain("Disponíveis (2)");
    expect(t).toContain(ORIGEM);
    expect(t).toContain("0123456");
    expect(t).toContain("pasta própria");
    expect(t).toContain("embutido");
  });

  it("cada cartão: nome, forma, estado, commit e número de arquivos, e o botão da ação", async () => {
    const m = await abrir();
    const a = m.render();
    expect(texto(achar(a, "plugin-codex"))).toMatch(/Codex.*embutido.*instalado/s);
    expect(texto(achar(a, "plugin-codex"))).toContain("commit 0123456 · 5 arquivos");
    expect(texto(achar(a, "plugin-portas"))).toContain("Instalar…");
    expect(texto(achar(a, "plugin-codex"))).toContain("Remover…");
    expect(estilo(achar(a, "plugin-portas-instalar"), "tooltip")).toBe("Ver os arquivos e confirmar a instalação de Portas");
  });

  it("parada, não roda nada além da primeira listagem (10 min)", async () => {
    const m = await abrir();
    await m.avancar(10 * 60_000);
    expect(contagem("exec")).toBe(1);
    expect(contagem("writeTextFile") + contagem("setShared")).toBe(0);
  });

  it("busca e filtro: Instalados sem nenhum mostra o estado vazio com 'Ver disponíveis'", async () => {
    respostas.listar = linha({ ...LISTAGEM, disponiveis: LISTAGEM.disponiveis.map((p) => ({ ...p, instalado: false, estado: null })) });
    const m = await abrir();
    clicar(m.render(), "plugins-filtro-instalados", m.cx);
    const a = m.render();
    expect(texto(a)).toContain("Nenhum plugin instalado.");
    clicar(a, "plugins-ver-disponiveis", m.cx);
    expect(texto(m.render())).toContain("Portas");
  });

  it("Verificar atualizações lê de novo (sem rede: compara com a cópia local)", async () => {
    const m = await abrir();
    const a = m.render();
    expect(estilo(achar(a, "plugins-verificar"), "tooltip")).toMatch(/cópia local.*git pull/);
    clicar(a, "plugins-verificar", m.cx);
    await m.assentar();
    expect(chamadas.filter((c) => c.includes("--listar-plugins"))).toHaveLength(2);
  });

  it("todo clicável tem dica", async () => {
    const m = await abrir();
    const sem = todos(m.render()).filter((e) => e.tratadores?.on_click && !e.estilos.some(([n]: string[]) => n === "tooltip"));
    expect(sem.map((e) => e.elId)).toEqual([]);
  });
});

describe("a origem não mexe na altura (os botões não mudam de lugar com o caminho da cópia)", () => {
  it("na lista e no plano, o caminho e o commit vão em linhas de uma só linha (truncate), com o texto inteiro na dica", async () => {
    const m = await abrir();
    const umaLinha = (el: any) => {
      expect(el.estilos.some(([n]: any[]) => n === "truncate"), el.elId).toBe(true);
      expect(estilo(el, "tooltip"), el.elId).toBe(texto(el));
    };
    const lista = achar(m.render(), "plugins-origem");
    expect(lista.filhos.map((f: any) => texto(f))).toEqual([`Origem: cópia local ${ORIGEM}`, "commit 0123456"]);
    lista.filhos.forEach(umaLinha);
    clicar(m.render(), "plugin-portas-instalar", m.cx);
    await m.assentar();
    const a = m.render();
    expect(texto(achar(a, "plano-proc-0"))).toBe(`Origem: cópia local ${ORIGEM}`);
    expect(texto(achar(a, "plano-proc-1"))).toBe("commit 0123456");
    for (const i of [0, 1, 2]) umaLinha(achar(a, `plano-proc-${i}`));
  });
});

describe("confirmar antes de gravar (D82)", () => {
  it("Instalar… pede o plano (só leitura) e mostra os arquivos com a marca, o layout, a tecla e a origem; nada é aplicado", async () => {
    const m = await abrir();
    clicar(m.render(), "plugin-portas-instalar", m.cx);
    await m.assentar();
    expect(chamadas.at(-1)).toEqual([`${ORIGEM}/instalar.ts`, "--casa", CASA, "--casa-do-usuario", "--planejar", "--plugins", "portas", "--json"]);
    const t = texto(m.render());
    expect(t).toContain("Confirmar instalação: Portas");
    expect(t).toContain("Arquivos que serão gravados (2)");
    expect(t).toContain("mods/jsmd-herdr/plugins/portas/vista.js");
    expect(t).toContain("layouts/jsmd-herdr-mod.json");
    expect(t).toContain("ctrl-alt-6");
    expect(t).toContain(`Origem: cópia local ${ORIGEM}`);
    expect(t).toContain("commit 0123456");
    expect(t).toContain("Plugins rodam com os mesmos poderes do jsmd-herdr");
    expect(chamadas.some((c) => c.includes("--plano"))).toBe(false);
  });

  it("Cancelar volta à lista sem tocar em nada", async () => {
    const m = await abrir();
    clicar(m.render(), "plugin-portas-instalar", m.cx);
    await m.assentar();
    const n = chamadas.length;
    clicar(m.render(), "plugins-cancelar", m.cx);
    expect(texto(m.render())).toContain("Disponíveis (2)");
    expect(chamadas).toHaveLength(n);
  });

  it("Confirmar publica o resultado no shared ANTES de qualquer gravação e aplica o plano numa fase só (a recarga mata a tarefa, pesquisa 6.15.7)", async () => {
    const m = await abrir();
    clicar(m.render(), "plugin-portas-instalar", m.cx);
    await m.assentar();
    clicar(m.render(), "plugins-confirmar", m.cx);
    await m.assentar();
    const aplicar = chamadas.find((c) => c.includes("--plugins") && c.includes("--plano"));
    expect(aplicar).toEqual([`${ORIGEM}/instalar.ts`, "--casa", CASA, "--casa-do-usuario", "--plugins", "portas", "--plano", "a".repeat(64), "--json"]);
    expect(fx.compartilhado[ULTIMO]).toMatchObject({ acao: "instalar", ids: ["portas"], nomes: ["Portas"], estado: "aplicando" });
    expect(posShared(ULTIMO)).toBeGreaterThan(-1);
    expect(posShared(ULTIMO)).toBeLessThan(fx.ordem.findIndex((x: any) => x.nome === "exec" && x.dados.args.includes("--plano")));
    expect(chamadas.some((c) => c.includes("--regravar-plugins"))).toBe(false);
  });

  it("Atualizar… (plugin já importado) também publica antes e aplica numa fase só", async () => {
    respostas.listar = linha({ ...LISTAGEM, disponiveis: LISTAGEM.disponiveis.map((p) => (p.id === "codex" ? { ...p, estado: "atualizacao" } : p)) });
    respostas.planejar = linha({ ...PLANO, ids: ["codex"], plugins: [{ id: "codex", nome: "Codex", forma: "embutido", origem: LISTAGEM.origem }], arquivos: [{ caminho: "mods/jsmd-herdr/plugins/codex/uso.js", marca: "~", hash: "dddd4444" }], teclas: [] });
    const m = await abrir();
    clicar(m.render(), "plugin-codex-atualizar", m.cx);
    await m.assentar();
    expect(texto(m.render())).toContain("Confirmar atualização: Codex");
    clicar(m.render(), "plugins-confirmar", m.cx);
    await m.assentar();
    expect(fx.compartilhado[ULTIMO]).toMatchObject({ acao: "atualizar", ids: ["codex"], estado: "aplicando" });
    expect(posShared(ULTIMO)).toBeLessThan(fx.ordem.findIndex((x: any) => x.nome === "exec" && x.dados.args.includes("--plano")));
    expect(chamadas.find((c) => c.includes("--plano"))).not.toContain("--sem-indice");
  });

  it("a cópia local mudou entre o plano e o clique (3): refaz o plano e avisa, sem aplicar", async () => {
    respostas.aplicar = linha({ ok: false, codigo: "plano", erro: "mudou" }, 3);
    const m = await abrir();
    clicar(m.render(), "plugin-portas-instalar", m.cx);
    await m.assentar();
    clicar(m.render(), "plugins-confirmar", m.cx);
    await m.assentar();
    expect(chamadas.filter((c) => c.includes("--planejar"))).toHaveLength(2);
    expect(chamadas.some((c) => c.includes("--regravar-plugins"))).toBe(false);
    expect(texto(m.render())).toContain("A cópia local mudou desde o plano");
    expect(fx.compartilhado[ULTIMO] ?? null).toBeNull();
  });

  it("recusa do instalador (check falhou): o motivo aparece na vista, sem notify e sem regravar", async () => {
    respostas.aplicar = linha({ ok: false, codigo: "recusa", erro: "o herdr-app check do mod com o plugin falhou; nada foi gravado" }, 2);
    const m = await abrir();
    clicar(m.render(), "plugin-portas-instalar", m.cx);
    await m.assentar();
    clicar(m.render(), "plugins-confirmar", m.cx);
    await m.assentar();
    expect(texto(m.render())).toContain("o herdr-app check do mod com o plugin falhou");
    expect(fx.compartilhado[ULTIMO]).toMatchObject({ estado: "falhou" });
    expect(contagem("notify")).toBe(0);
    expect(chamadas.some((c) => c.includes("--regravar-plugins"))).toBe(false);
  });

  it("Remover… mostra os arquivos que saem; confirmar publica o resultado e só então remove", async () => {
    respostas.planejar = linha({ ...PLANO, acao: "remover", ids: ["codex"], plugins: [{ id: "codex", nome: "Codex", forma: "embutido", origem: LISTAGEM.origem }], arquivos: [{ caminho: "mods/jsmd-herdr/plugins/codex/plugin.js", marca: "−", hash: "cccc3333" }], teclas: [] });
    const m = await abrir();
    clicar(m.render(), "plugin-codex-remover", m.cx);
    await m.assentar();
    const t = texto(m.render());
    expect(t).toContain("Confirmar remoção: Codex");
    expect(t).toContain("Arquivos que serão apagados (1)");
    expect(t).toContain("Suas configurações em data/jsmd-herdr-mod/ são preservadas");
    clicar(m.render(), "plugins-confirmar", m.cx);
    await m.assentar();
    expect(posShared(ULTIMO)).toBeGreaterThan(-1);
    expect(posShared(ULTIMO)).toBeLessThan(fx.ordem.findIndex((x: any) => x.nome === "exec" && x.dados.args.includes("--remover-plugins") && x.dados.args.includes("--plano")));
    expect(chamadas.find((c) => c.includes("--remover-plugins") && c.includes("--plano"))).toEqual([`${ORIGEM}/instalar.ts`, "--casa", CASA, "--casa-do-usuario", "--remover-plugins", "codex", "--plano", "a".repeat(64), "--json"]);
  });
});

describe("o plugin de terceiros (M5: o painel do skillshare)", () => {
  const REPO = "https://github.com/runkids/skillshare";
  const COMMIT_SS = "abd93af287c95e0ef39d7352bc5bcb645b72d435";
  const HASH = "b55f26e68db72be0a9d06b6cf3b290742422c6e314958bdc946700f1be6e0ab7";
  const SS = item("skillshare", "Painel do skillshare", {
    forma: "terceiro", mod: "skillshare", nArquivos: 26, terceiro: { repositorio: REPO, commit: COMMIT_SS, hash: HASH },
    requer: [{ programa: "skillshare", dica: "o painel roda o CLI skillshare" }], faltam: [],
  });
  const comSS = (extra: Record<string, unknown> = {}) => linha({ ...LISTAGEM, disponiveis: [...LISTAGEM.disponiveis, { ...SS, ...extra }] });

  it("o cartão mostra o repositório (✓ permitido), o commit e o hash fixados, e o chip 'de terceiros'", async () => {
    respostas.listar = comSS();
    const m = await abrir();
    const c = achar(m.render(), "plugin-skillshare");
    expect(texto(c)).toContain("de terceiros");
    expect(texto(c)).toContain("commit abd93af · 26 arquivos");
    expect(texto(c)).toContain(`Repositório: ${REPO} ✓ permitido`);
    expect(texto(c)).toContain("hash sha256:b55f26e68db7");
    expect(estilo(achar(c, "plugin-skillshare-procedencia"), "tooltip")).toContain(HASH);
  });

  it("com o CLI e sem configuração: o cartão manda rodar skillshare init (o painel deles só diz config not found)", async () => {
    respostas.listar = comSS({ semConfig: ["skillshare"], requer: [{ programa: "skillshare", dica: "x", config: { arquivo: "skillshare/config.yaml", dica: "rode `skillshare init` num terminal" } }] });
    const m = await abrir();
    expect(texto(achar(m.render(), "plugin-skillshare"))).toContain("O programa skillshare está instalado, mas sem configuração: rode `skillshare init` num terminal.");
    respostas.listar = comSS({ semConfig: [] });
    const m2 = await abrir();
    expect(texto(achar(m2.render(), "plugin-skillshare"))).not.toContain("sem configuração");
  });

  it("sem o CLI que ele precisa: o cartão avisa (e ainda deixa instalar); com o CLI, nada", async () => {
    respostas.listar = comSS({ faltam: ["skillshare"] });
    const m = await abrir();
    const c = achar(m.render(), "plugin-skillshare");
    expect(texto(c)).toContain("Precisa do programa skillshare, que não foi achado: o painel roda o CLI skillshare");
    expect(texto(c)).toContain("Instalar…");
    respostas.listar = comSS();
    const m2 = await abrir();
    expect(texto(achar(m2.render(), "plugin-skillshare"))).not.toContain("Precisa do programa");
  });

  it("Instalar… mostra a procedência de terceiros no plano: repositório ✓ permitido, commit e hash inteiros, e o encaixe", async () => {
    respostas.listar = comSS();
    respostas.planejar = linha({
      ...PLANO, ids: ["skillshare"],
      plugins: [{ id: "skillshare", nome: "Painel do skillshare", forma: "terceiro", mod: "skillshare", origem: { tipo: "terceiro", repositorio: REPO, commit: COMMIT_SS, hash: HASH } }],
      arquivos: [{ caminho: "mods/skillshare/main.js", marca: "+", hash: "5d8eca6a" }],
      layout: { caminho: "layouts/jsmd-herdr-mod.json", marca: "~", blocos: ["topo: skillshare-toggle", "lado: skillshare-panel"] },
      indice: { caminho: "mods/jsmd-herdr/plugins/indice.js", marca: "~" }, teclas: [],
    });
    const m = await abrir();
    clicar(m.render(), "plugin-skillshare-instalar", m.cx);
    await m.assentar();
    const t = texto(m.render());
    expect(t).toContain("Confirmar instalação: Painel do skillshare");
    expect(t).toContain(`Repositório: ${REPO} ✓ permitido`);
    expect(t).toContain(`Commit: ${COMMIT_SS}`);
    expect(t).toContain(`Hash: sha256:${HASH}`);
    expect(t).toContain("Forma: plugin de pasta própria em mods/skillshare/");
    expect(t).toContain("topo: skillshare-toggle, lado: skillshare-panel");
    expect(t).toContain("mods/skillshare/main.js");
  });
});

describe("o resultado sobrevive à recarga", () => {
  it("a cópia nova (depois da recarga) lê o shared, confere na lista e diz que instalou; fechar a faixa limpa", async () => {
    fx.compartilhado[ULTIMO] = { acao: "instalar", ids: ["portas"], nomes: ["Portas"], estado: "aplicando", em: Date.now() };
    respostas.listar = linha({ ...LISTAGEM, disponiveis: LISTAGEM.disponiveis.map((p) => (p.id === "portas" ? { ...p, instalado: true, estado: "atualizado" } : p)) });
    const m = await abrir();
    const a = m.render();
    expect(texto(a)).toContain("Plugin Portas instalado.");
    clicar(a, "plugins-faixa-fechar", m.cx);
    expect(fx.compartilhado[ULTIMO]).toBeNull();
  });

  it("se a lista não confirma (o plugin não entrou), diz que não terminou", async () => {
    fx.compartilhado[ULTIMO] = { acao: "instalar", ids: ["portas"], nomes: ["Portas"], estado: "aplicando", em: Date.now() };
    const m = await abrir();
    expect(texto(m.render())).toContain("A instalação de Portas não terminou");
  });
});

describe("a casa de verdade e a instalação pela metade", () => {
  it("a ponte passa --casa-do-usuario: o mod age na casa onde está instalado, mesmo a de verdade (~/.config/herdr-app)", async () => {
    const real = join(homedir(), ".config", "herdr-app");
    fx.casa = real;
    fx.arquivos[`${real}/data/jsmd-herdr-mod/node`] = "/opt/node/bin/node\n";
    fx.arquivos[`${real}/data/jsmd-herdr-mod/plugins.json`] = fx.arquivos[`${CASA}/data/jsmd-herdr-mod/plugins.json`];
    await abrir();
    expect(chamadas[0]).toEqual([`${ORIGEM}/instalar.ts`, "--casa", real, "--casa-do-usuario", "--listar-plugins", "--json"]);
  });

  it("plugin no registro mas fora do índice ou do layout (queda entre as fases): a faixa diz que não terminou e o cartão oferece concluir", async () => {
    fx.compartilhado[ULTIMO] = { acao: "instalar", ids: ["portas"], nomes: ["Portas"], estado: "aplicando", em: Date.now() };
    respostas.listar = linha({ ...LISTAGEM, disponiveis: LISTAGEM.disponiveis.map((p) => (p.id === "portas" ? { ...p, instalado: true, estado: "atualizado", pendente: true } : p)) });
    const m = await abrir();
    const a = m.render();
    expect(texto(a)).toContain("A instalação de Portas não terminou");
    expect(texto(achar(a, "plugin-portas"))).toContain("Concluir instalação");
    expect(estilo(achar(a, "plugin-portas-concluir"), "tooltip")).toMatch(/layout e o índice/);
    clicar(a, "plugin-portas-concluir", m.cx);
    await m.assentar();
    expect(chamadas.at(-2) ?? []).toBeTruthy();
    expect(chamadas.some((c) => c.includes("--regravar-plugins"))).toBe(true);
    expect(posShared(ULTIMO)).toBeLessThan(posExec("--regravar-plugins"));
  });
});

describe("o que falta vira mensagem, nunca erro", () => {
  it("sem Node: diz o que fazer e os botões ficam parados", async () => {
    fx.responder = () => {
      throw new Error("ENOENT");
    };
    const m = await abrir();
    const t = texto(m.render());
    expect(t).toContain("Node não encontrado");
    expect(t).toContain("node instalar.ts --casa");
  });

  it("a cópia local não existe mais: diz o caminho e como reinstalar de uma cópia nova; não roda nada", async () => {
    delete fx.arquivos[`${ORIGEM}/instalar.ts`];
    const m = await abrir();
    const t = texto(m.render());
    expect(t).toContain(`A cópia local do jsmd-herdr (${ORIGEM}) não existe mais`);
    expect(t).toContain("git clone");
    expect(contagem("exec")).toBe(0);
  });

  it("sem o registro dos plugins (a casa não sabe a origem): manda reinstalar da cópia local", async () => {
    delete fx.arquivos[`${CASA}/data/jsmd-herdr-mod/plugins.json`];
    const m = await abrir();
    expect(texto(m.render())).toContain("não sabe de onde o jsmd-herdr veio");
    expect(contagem("exec")).toBe(0);
  });

  it("durante o herdr-app check: só uma nota, sem exec nem leitura", async () => {
    definirChecando(true);
    const m = await abrir();
    expect(texto(m.render())).toContain("Plugins indisponíveis durante a checagem do herdr-app.");
    expect(contagem("exec") + contagem("readTextFile")).toBe(0);
  });
});
