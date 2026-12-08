// MP-b no instalador (D82, D84; plano 4.2 e E1 seção 5): o catálogo com as três formas (embutido, plugin de pasta própria e de
// terceiros), o plano só de leitura com os arquivos e o que muda, a confirmação que aplica exatamente o plano, o layout
// instalado gerado (base + blocos dos plugins, tolerante ao herdr mexer no link_handlers, pesquisa 6.15), a tecla do
// plugin no keys.json, a conferência no herdr-app antes de gravar o índice, a migração de Portas e do editor e a lista
// permitida de terceiros (com um repositório git local no lugar do "remoto": sem rede).
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  FONTE, ErroDoPlano, hashDaArvore, instalar, instalarPlugins, listarPlugins, planejarPlugins, pluginsDaFonte, regravarPlugins, removerPlugins,
  type Terceiro,
} from "../instalar.ts";
import { gerarIndice } from "../mod/jsmd-herdr/lib/plugins.js";

const RAIZ = process.env.XDG_RUNTIME_DIR || tmpdir();
const REGISTRO_P = "data/jsmd-herdr-mod/plugins.json";
const INDICE = "mods/jsmd-herdr/plugins/indice.js";
const LAYOUT = "layouts/jsmd-herdr-mod.json";
const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");

let apagar: string[] = [];
const pasta = (nome: string) => {
  const p = mkdtempSync(join(RAIZ, `as-${nome}-`));
  apagar.push(p);
  return p;
};
const escrever = (base: string, rel: string, texto: string) => {
  mkdirSync(dirname(join(base, rel)), { recursive: true });
  writeFileSync(join(base, rel), texto);
};
const ler = (base: string, rel: string) => readFileSync(join(base, rel), "utf8");
const lerJson = (base: string, rel: string) => JSON.parse(ler(base, rel));
const arvore = (base: string): string[] =>
  existsSync(base) ? readdirSync(base, { recursive: true, withFileTypes: true }).filter((d) => d.isFile()).map((d) => join(d.parentPath, d.name).slice(base.length + 1)).sort() : [];
const foto = (base: string) => Object.fromEntries(arvore(base).map((f) => [f, sha(readFileSync(join(base, f)))]));
const ENV_GIT = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" };
const git = (dir: string, ...args: string[]) => execFileSync("git", ["-C", dir, ...args], { encoding: "utf8", env: ENV_GIT }).trim();

const BASE = {
  id: "root", type: "row", toast: "jsmd-herdr",
  children: [
    { id: "centro", type: "stack", active: "main", children: [{ id: "main", type: "block" }] },
    { id: "janelas", type: "stack", active: "git", children: [{ id: "git", type: "block", content: { mod: "jsmd-herdr", props: { view: "git" } } }] },
  ],
};
const TEXTO_BASE = JSON.stringify(BASE, null, 2) + "\n";
const BLOCO_PORTA = { id: "porta", type: "block", content: { mod: "jsmd-herdr", props: { view: "porta" } } };

/** Uma fonte num repositório git: o núcleo, um plugin com tela (porta), um sem (alfa) e o editor como plugin de pasta própria. */
function fonteCompleta(): string {
  const f = pasta("fonte");
  escrever(f, "mod/jsmd-herdr/main.js", "main v1");
  escrever(f, "mod/jsmd-herdr/lib/registro.js", "import '../plugins/indice.js';");
  escrever(f, "mod/jsmd-herdr/vistas/git.js", "git v1");
  escrever(f, "mod/jsmd-herdr/plugins/alfa/plugin.json", JSON.stringify({ id: "alfa", nome: "Alfa", descricao: "o alfa", forma: "embutido", provedores: ["alfa"], programas: [], delegate: false }));
  escrever(f, "mod/jsmd-herdr/plugins/alfa/plugin.js", "export default { id: 'alfa' };\n");
  escrever(f, "mod/jsmd-herdr/plugins/porta/plugin.json", JSON.stringify({
    id: "porta", nome: "Porta", descricao: "a janela porta", forma: "embutido", provedores: [], programas: [], delegate: false,
    layout: { janelas: [BLOCO_PORTA] }, teclas: { "ctrl-alt-6": "jsmd-herdr.topo.janela:porta" },
    // a casa que tinha este arquivo no núcleo (antes da MP-b) recebe o plugin na reinstalação
    substitui: ["mods/jsmd-herdr/vistas/portas.js"],
  }));
  escrever(f, "mod/jsmd-herdr/plugins/porta/plugin.js", "export default { id: 'porta' };\n");
  escrever(f, "mod/jsmd-herdr/plugins/porta/vista.js", "export class Porta {}\n");
  escrever(f, "mod/jsmd-herdr-editor/plugin.json", JSON.stringify({ id: "editor", nome: "Editor", descricao: "o editor", forma: "plugin", mod: "jsmd-herdr-editor", layout: { link_handlers: ["jsmd-herdr-editor"] } }));
  escrever(f, "mod/jsmd-herdr-editor/main.js", "editor v1");
  escrever(f, "mod/jsmd-herdr-editor/mod.json", "{}");
  escrever(f, LAYOUT, TEXTO_BASE);
  git(f, "init", "-q");
  git(f, "add", "-A");
  git(f, "commit", "-qm", "fonte");
  return f;
}

let fonte: string, casa: string;
beforeEach(() => {
  fonte = fonteCompleta();
  casa = pasta("casa");
  delete process.env.AS_CHECK_FALHA;
  delete process.env.AS_CHECK_LOG;
});
afterEach(() => {
  for (const p of apagar) rmSync(p, { recursive: true, force: true });
  apagar = [];
  delete process.env.AS_CHECK_FALHA;
  delete process.env.AS_CHECK_LOG;
});

const janelasDoLayout = (l: any) => l.children.find((c: any) => c.id === "janelas").children.map((c: any) => c.id);

describe("o núcleo sem o editor e o layout base", () => {
  it("instalar o mod não traz o editor (é plugin de pasta própria) e o layout é o base, sem bloco de plugin nem link_handlers", () => {
    instalar({ casa, fonte });
    expect(existsSync(join(casa, "mods/jsmd-herdr-editor"))).toBe(false);
    expect(ler(casa, LAYOUT)).toBe(TEXTO_BASE);
    expect(ler(casa, INDICE)).toBe(gerarIndice([], []));
  });

  it("o catálogo tem as três formas: embutido, plugin de pasta própria (com os arquivos do mod) e os de terceiros da lista", () => {
    instalar({ casa, fonte });
    const l = listarPlugins({ casa, fonte, env: { PATH: "", HOME: pasta("home") } });
    expect(l.disponiveis.map((p: any) => [p.id, p.forma, p.instalado])).toEqual([["alfa", "embutido", false], ["editor", "plugin", false], ["porta", "embutido", false], ["skillshare", "terceiro", false]]);
    expect(l.disponiveis.find((p: any) => p.id === "editor")!.arquivos).toEqual(["mods/jsmd-herdr-editor/main.js", "mods/jsmd-herdr-editor/mod.json", "mods/jsmd-herdr-editor/plugin.json"]);
    expect(l.ambiente.git).toBe(true);
    expect(l.origem).toMatchObject({ caminho: fonte, commit: git(fonte, "rev-parse", "HEAD"), alterada: false });
  });
});

describe("plano (D82): só leitura, com os arquivos e o que muda", () => {
  it("instalar: cada arquivo com a marca e o hash curto, o layout e o índice que mudam, a tecla; nada é gravado", () => {
    instalar({ casa, fonte });
    escrever(casa, "keys.json", JSON.stringify({ "layout:jsmd-herdr-mod": { "ctrl-,": "jsmd-herdr.topo.config" } }, null, 2) + "\n");
    const antes = foto(casa);
    const p = planejarPlugins({ casa, fonte, acao: "instalar", nomes: ["porta"] });
    expect(foto(casa)).toEqual(antes);
    expect(p.acao).toBe("instalar");
    expect(p.plugins).toEqual([expect.objectContaining({ id: "porta", nome: "Porta", forma: "embutido", origem: expect.objectContaining({ caminho: fonte }) })]);
    expect(p.arquivos.map((a: any) => [a.caminho, a.marca])).toEqual([
      ["mods/jsmd-herdr/plugins/porta/plugin.js", "+"], ["mods/jsmd-herdr/plugins/porta/plugin.json", "+"], ["mods/jsmd-herdr/plugins/porta/vista.js", "+"],
    ]);
    expect(p.arquivos[0].hash).toBe(sha("export default { id: 'porta' };\n").slice(0, 8));
    expect(p.layout).toMatchObject({ caminho: LAYOUT, marca: "~", blocos: ["janelas: porta"] });
    expect(p.indice).toMatchObject({ caminho: INDICE, marca: "~" });
    expect(p.teclas).toEqual([{ tecla: "ctrl-alt-6", comando: "jsmd-herdr.topo.janela:porta", marca: "+" }]);
    expect(p.assinatura).toMatch(/^[0-9a-f]{64}$/);
  });

  it("remover: os arquivos que saem, o editado que fica (⚠), o layout de volta ao base e a tecla que sai", () => {
    instalar({ casa, fonte });
    instalarPlugins({ casa, fonte, nomes: ["porta"] });
    escrever(casa, "mods/jsmd-herdr/plugins/porta/vista.js", "minha edição");
    const p = planejarPlugins({ casa, fonte, acao: "remover", nomes: ["porta"] });
    expect(p.arquivos.map((a: any) => [a.caminho, a.marca])).toEqual([
      ["mods/jsmd-herdr/plugins/porta/plugin.js", "−"], ["mods/jsmd-herdr/plugins/porta/plugin.json", "−"], ["mods/jsmd-herdr/plugins/porta/vista.js", "⚠"],
    ]);
    expect(p.layout).toMatchObject({ marca: "~", blocos: ["janelas: porta"] });
  });

  it("um arquivo igual ao da fonte fica '='; um que a pessoa editou fica '⚠' (não é sobrescrito sem forcar)", () => {
    instalar({ casa, fonte });
    instalarPlugins({ casa, fonte, nomes: ["alfa"] });
    escrever(casa, "mods/jsmd-herdr/plugins/alfa/plugin.js", "editado");
    escrever(fonte, "mod/jsmd-herdr/plugins/alfa/plugin.json", JSON.stringify({ id: "alfa", nome: "Alfa 2", forma: "embutido" }));
    const p = planejarPlugins({ casa, fonte, acao: "instalar", nomes: ["alfa"] });
    expect(p.arquivos.map((a: any) => [a.caminho, a.marca])).toEqual([["mods/jsmd-herdr/plugins/alfa/plugin.js", "⚠"], ["mods/jsmd-herdr/plugins/alfa/plugin.json", "~"]]);
  });

  it("a confirmação aplica o plano; se a cópia local mudou entre o plano e o clique, recusa sem gravar nada (refaça o plano)", () => {
    instalar({ casa, fonte });
    const p = planejarPlugins({ casa, fonte, acao: "instalar", nomes: ["porta"] });
    escrever(fonte, "mod/jsmd-herdr/plugins/porta/vista.js", "export class Porta { v2 }\n");
    const antes = foto(casa);
    expect(() => instalarPlugins({ casa, fonte, nomes: ["porta"], plano: p.assinatura })).toThrow(ErroDoPlano);
    expect(foto(casa)).toEqual(antes);
    const p2 = planejarPlugins({ casa, fonte, acao: "instalar", nomes: ["porta"] });
    expect(p2.assinatura).not.toBe(p.assinatura);
    instalarPlugins({ casa, fonte, nomes: ["porta"], plano: p2.assinatura });
    expect(ler(casa, "mods/jsmd-herdr/plugins/porta/vista.js")).toBe("export class Porta { v2 }\n");
  });

  it("remover com plano velho (a casa mudou) também recusa", () => {
    instalar({ casa, fonte });
    instalarPlugins({ casa, fonte, nomes: ["porta"] });
    const p = planejarPlugins({ casa, fonte, acao: "remover", nomes: ["porta"] });
    escrever(casa, "mods/jsmd-herdr/plugins/porta/vista.js", "editado depois do plano");
    expect(() => removerPlugins({ casa, fonte, nomes: ["porta"], plano: p.assinatura })).toThrow(ErroDoPlano);
    expect(existsSync(join(casa, "mods/jsmd-herdr/plugins/porta/plugin.js"))).toBe(true);
  });
});

describe("plugin com tela: layout gerado e tecla", () => {
  it("instalar põe o bloco na pilha janelas e a tecla na seção do keys.json; remover devolve tudo byte a byte", () => {
    instalar({ casa, fonte });
    escrever(casa, "keys.json", JSON.stringify({ global: { x: "y" }, "layout:jsmd-herdr-mod": { "ctrl-,": "jsmd-herdr.topo.config" } }, null, 2) + "\n");
    const antes = foto(casa);
    instalarPlugins({ casa, fonte, nomes: ["porta"] });
    expect(janelasDoLayout(lerJson(casa, LAYOUT))).toEqual(["git", "porta"]);
    expect(lerJson(casa, "keys.json")["layout:jsmd-herdr-mod"]).toEqual({ "ctrl-,": "jsmd-herdr.topo.config", "ctrl-alt-6": "jsmd-herdr.topo.janela:porta" });
    expect(ler(casa, INDICE)).toBe(gerarIndice(["porta"], []));
    removerPlugins({ casa, fonte, nomes: ["porta"] });
    expect(foto(casa)).toEqual(antes);
  });

  it("o herdr deixa os tipos (gpui-kit.d.ts, jsconfig.json) na pasta do plugin com vista: remover a apaga mesmo assim; arquivo da pessoa fica", () => {
    instalar({ casa, fonte });
    instalarPlugins({ casa, fonte, nomes: ["porta"] });
    escrever(casa, "mods/jsmd-herdr/plugins/porta/gpui-kit.d.ts", "// tipos que o herdr-app gera");
    escrever(casa, "mods/jsmd-herdr/plugins/porta/jsconfig.json", "{}");
    removerPlugins({ casa, fonte, nomes: ["porta"] });
    expect(existsSync(join(casa, "mods/jsmd-herdr/plugins/porta"))).toBe(false);
    instalarPlugins({ casa, fonte, nomes: ["porta"] });
    escrever(casa, "mods/jsmd-herdr/plugins/porta/gpui-kit.d.ts", "// tipos");
    escrever(casa, "mods/jsmd-herdr/plugins/porta/minha-nota.txt", "da pessoa");
    removerPlugins({ casa, fonte, nomes: ["porta"] });
    expect(arvore(join(casa, "mods/jsmd-herdr/plugins/porta"))).toEqual(["gpui-kit.d.ts", "minha-nota.txt"]);
  });

  it.each([
    ["em 4 espaços", JSON.stringify({ global: { x: "y" }, "layout:jsmd-herdr-mod": { "ctrl-,": "jsmd-herdr.topo.config" } }, null, 4) + "\n"],
    ["numa linha só", JSON.stringify({ global: { x: "y" }, "layout:jsmd-herdr-mod": { "ctrl-,": "jsmd-herdr.topo.config" } })],
  ])("keys.json %s: instalar e remover o devolve byte a byte (critério 4 do B5)", (_nome, texto) => {
    instalar({ casa, fonte });
    escrever(casa, "keys.json", texto);
    instalarPlugins({ casa, fonte, nomes: ["porta"] });
    expect(lerJson(casa, "keys.json")["layout:jsmd-herdr-mod"]["ctrl-alt-6"]).toBe("jsmd-herdr.topo.janela:porta");
    removerPlugins({ casa, fonte, nomes: ["porta"] });
    expect(ler(casa, "keys.json")).toBe(texto);
  });

  it("sem keys.json (a pessoa não pediu as teclas), nenhum keys.json é criado", () => {
    instalar({ casa, fonte });
    instalarPlugins({ casa, fonte, nomes: ["porta"] });
    expect(existsSync(join(casa, "keys.json"))).toBe(false);
  });

  it("tecla que a pessoa usa para outra coisa fica dela; ao remover, só sai a que ainda é do plugin", () => {
    instalar({ casa, fonte });
    escrever(casa, "keys.json", JSON.stringify({ "layout:jsmd-herdr-mod": { "ctrl-alt-6": "minha.coisa" } }, null, 2) + "\n");
    instalarPlugins({ casa, fonte, nomes: ["porta"] });
    removerPlugins({ casa, fonte, nomes: ["porta"] });
    expect(lerJson(casa, "keys.json")["layout:jsmd-herdr-mod"]).toEqual({ "ctrl-alt-6": "minha.coisa" });
  });

  it("o herdr regravou o layout e pôs um link_handlers (pesquisa 6.15): ainda é nosso; o link de fora fica", () => {
    instalar({ casa, fonte });
    const l = lerJson(casa, LAYOUT);
    writeFileSync(join(casa, LAYOUT), JSON.stringify({ link_handlers: ["outro-mod"], ...l })); // sem espaços, como o herdr grava
    const r = instalarPlugins({ casa, fonte, nomes: ["porta"] });
    expect(r.layout).toBe("gravado");
    const depois = lerJson(casa, LAYOUT);
    expect(janelasDoLayout(depois)).toEqual(["git", "porta"]);
    expect(depois.link_handlers).toEqual(["outro-mod"]);
  });

  it("layout editado à mão (estrutura): fica, o bloco não entra, e o resumo e o plano avisam", () => {
    instalar({ casa, fonte });
    const l = lerJson(casa, LAYOUT);
    l.children.push({ id: "meu", type: "block" });
    writeFileSync(join(casa, LAYOUT), JSON.stringify(l, null, 2));
    expect(planejarPlugins({ casa, fonte, acao: "instalar", nomes: ["porta"] }).layout.marca).toBe("⚠");
    const r = instalarPlugins({ casa, fonte, nomes: ["porta"] });
    expect(r.layout).toBe("preservado");
    expect(janelasDoLayout(lerJson(casa, LAYOUT))).toEqual(["git"]);
  });

  it("reinstalar o núcleo mantém o bloco do plugin instalado no layout", () => {
    instalar({ casa, fonte });
    instalarPlugins({ casa, fonte, nomes: ["porta"] });
    escrever(fonte, "mod/jsmd-herdr/main.js", "main v2");
    instalar({ casa, fonte });
    expect(janelasDoLayout(lerJson(casa, LAYOUT))).toEqual(["git", "porta"]);
    const r = instalar({ casa, fonte });
    expect([...r.instalados, ...r.atualizados, ...r.removidos]).toEqual([]);
  });
});

describe("em duas fases: o resultado vai ao shared antes do índice (E1 MP-b)", () => {
  it("semIndice grava os arquivos, o registro e a tecla, sem tocar no índice nem no layout; regravarPlugins grava o layout e o índice", () => {
    instalar({ casa, fonte });
    escrever(casa, "keys.json", JSON.stringify({ "layout:jsmd-herdr-mod": {} }, null, 2) + "\n");
    const indice = ler(casa, INDICE);
    const r = instalarPlugins({ casa, fonte, nomes: ["porta"], semIndice: true });
    expect(lerJson(casa, "keys.json")["layout:jsmd-herdr-mod"]).toEqual({ "ctrl-alt-6": "jsmd-herdr.topo.janela:porta" });
    expect(r.instalados).toHaveLength(3);
    expect(r.indice).toBe("adiado");
    expect(ler(casa, INDICE)).toBe(indice);
    expect(ler(casa, LAYOUT)).toBe(TEXTO_BASE);
    expect(lerJson(casa, REGISTRO_P).plugins.porta).toBeTruthy();
    const g = regravarPlugins({ casa, fonte });
    expect(g.indice).toBe("gravado");
    expect(ler(casa, INDICE)).toBe(gerarIndice(["porta"], []));
    expect(janelasDoLayout(lerJson(casa, LAYOUT))).toEqual(["git", "porta"]);
  });
});

describe("instalação pela metade (queda entre as fases)", () => {
  it("--sem-indice sem regravar: a lista marca o plugin como pendente (fora do índice e do layout); regravar resolve", () => {
    instalar({ casa, fonte });
    instalarPlugins({ casa, fonte, nomes: ["porta", "editor"], semIndice: true });
    const l = listarPlugins({ casa, fonte, env: { PATH: "", HOME: pasta("home") } });
    expect(l.disponiveis.filter((p: any) => p.instalado).map((p: any) => [p.id, p.pendente])).toEqual([["editor", true], ["porta", true]]);
    regravarPlugins({ casa, fonte });
    expect(listarPlugins({ casa, fonte, env: { PATH: "", HOME: pasta("home") } }).disponiveis.filter((p: any) => p.instalado).map((p: any) => [p.id, p.pendente])).toEqual([["editor", false], ["porta", false]]);
  });
});

describe("conferência no herdr-app antes de gravar o índice com um plugin novo (E1 seção 8)", () => {
  it("roda o check numa casa isolada, com o índice já com o plugin novo, e apaga a casa depois", () => {
    instalar({ casa, fonte });
    const log = join(pasta("log"), "check.log");
    process.env.AS_CHECK_LOG = log;
    instalarPlugins({ casa, fonte, nomes: ["porta"] });
    const visto = readFileSync(log, "utf8");
    expect(visto).toContain('import p_porta from "./porta/plugin.js";');
    const casaDoCheck = visto.match(/^casa=(.*)$/m)![1];
    expect(casaDoCheck).not.toBe(casa);
    expect(casaDoCheck.split("/").pop()).toMatch(/^as-/);
    expect(existsSync(casaDoCheck)).toBe(false);
  });

  it("check que falha: não instala nada, com o motivo", () => {
    instalar({ casa, fonte });
    const antes = foto(casa);
    process.env.AS_CHECK_FALHA = "1";
    expect(() => instalarPlugins({ casa, fonte, nomes: ["porta"] })).toThrow(/herdr-app check.*cannot resolve module/s);
    expect(foto(casa)).toEqual(antes);
  });

  it("sem herdr-app para conferir: recusa sem gravar (não instala um plugin sem a conferência)", () => {
    instalar({ casa, fonte });
    const antes = foto(casa);
    expect(() => instalarPlugins({ casa, fonte, nomes: ["porta"], herdrApp: join(casa, "nao-existe") })).toThrow(/herdr-app/);
    expect(foto(casa)).toEqual(antes);
  });

  it("o plugin de pasta própria (editor) não passa pelo check do jsmd-herdr: não muda o código do mod", () => {
    instalar({ casa, fonte });
    process.env.AS_CHECK_FALHA = "1";
    instalarPlugins({ casa, fonte, nomes: ["editor"] });
    expect(existsSync(join(casa, "mods/jsmd-herdr-editor/main.js"))).toBe(true);
  });
});

describe("o editor como plugin de pasta própria", () => {
  it("instalar copia o mod, o índice passa a listá-lo em MODS e o layout ganha o link_handlers; remover tira tudo", () => {
    instalar({ casa, fonte });
    const antes = foto(casa);
    instalarPlugins({ casa, fonte, nomes: ["editor"] });
    expect(arvore(join(casa, "mods/jsmd-herdr-editor"))).toEqual(["main.js", "mod.json", "plugin.json"]);
    expect(ler(casa, INDICE)).toBe(gerarIndice([], ["jsmd-herdr-editor"]));
    expect(lerJson(casa, LAYOUT).link_handlers).toEqual(["jsmd-herdr-editor"]);
    const reg = lerJson(casa, REGISTRO_P);
    expect(reg.plugins.editor).toMatchObject({ forma: "plugin", mod: "jsmd-herdr-editor" });
    expect(reg.arquivos["mods/jsmd-herdr-editor/main.js"]).toEqual({ dono: "editor", hash: sha("editor v1") });
    removerPlugins({ casa, fonte, nomes: ["editor"] });
    expect(foto(casa)).toEqual(antes);
  });

  it("o herdr acrescentou o editor ao link_handlers sozinho ao ver o mod (pesquisa 6.15): remover o tira mesmo assim", () => {
    instalar({ casa, fonte });
    instalarPlugins({ casa, fonte, nomes: ["editor"], semIndice: true });
    const l = lerJson(casa, LAYOUT);
    writeFileSync(join(casa, LAYOUT), JSON.stringify({ ...l, link_handlers: ["jsmd-herdr-editor"] }));
    regravarPlugins({ casa, fonte });
    removerPlugins({ casa, fonte, nomes: ["editor"] });
    expect(lerJson(casa, LAYOUT).link_handlers).toBeUndefined();
  });
});

describe("migração da MP-b: a casa que tinha Portas e o editor no núcleo", () => {
  function casaDaMpa() {
    // o núcleo de antes: a vista portas e o editor eram do instalado.json
    const arquivos: Record<string, string> = {
      "mods/jsmd-herdr/main.js": "main v0", "mods/jsmd-herdr/lib/registro.js": "registro v0", "mods/jsmd-herdr/vistas/portas.js": "portas v0",
      "mods/jsmd-herdr-editor/main.js": "editor v1", "mods/jsmd-herdr-editor/mod.json": "{}",
      [LAYOUT]: JSON.stringify({ ...BASE, link_handlers: ["jsmd-herdr-editor"] }, null, 2),
    };
    for (const [rel, t] of Object.entries(arquivos)) escrever(casa, rel, t);
    escrever(casa, "data/jsmd-herdr-mod/instalado.json", JSON.stringify({ versao: 1, arquivos: Object.fromEntries(Object.entries(arquivos).map(([k, v]) => [k, sha(v)])) }));
    escrever(casa, INDICE, gerarIndice([]));
    escrever(casa, REGISTRO_P, JSON.stringify({ versao: 1, origem: null, plugins: {}, arquivos: { [INDICE]: { dono: ":indice", hash: sha(gerarIndice([])) } } }));
  }

  it("reinstalar traz Portas (como plugin) e adota o editor (os arquivos ficam onde estão, agora do plugin); duas vezes não muda nada", () => {
    casaDaMpa();
    const r = instalar({ casa, fonte });
    expect(r.plugins.migrados).toEqual(["editor", "porta"]);
    expect(r.removidos).toContain("mods/jsmd-herdr/vistas/portas.js");
    expect(r.removidos.some((f) => f.startsWith("mods/jsmd-herdr-editor/"))).toBe(false);
    expect(ler(casa, "mods/jsmd-herdr-editor/main.js")).toBe("editor v1");
    const reg = lerJson(casa, REGISTRO_P);
    expect(Object.keys(reg.plugins).sort()).toEqual(["editor", "porta"]);
    expect(reg.arquivos["mods/jsmd-herdr-editor/main.js"].dono).toBe("editor");
    expect(Object.keys(lerJson(casa, "data/jsmd-herdr-mod/instalado.json").arquivos).some((k) => k.startsWith("mods/jsmd-herdr-editor/"))).toBe(false);
    expect(ler(casa, INDICE)).toBe(gerarIndice(["porta"], ["jsmd-herdr-editor"]));
    const l = lerJson(casa, LAYOUT);
    expect(janelasDoLayout(l)).toEqual(["git", "porta"]);
    expect(l.link_handlers).toEqual(["jsmd-herdr-editor"]);
    const depois = foto(casa);
    const r2 = instalar({ casa, fonte });
    expect(r2.plugins.migrados).toBeUndefined();
    expect(foto(casa)).toEqual(depois);
  });
});

describe("queda entre o registro dos plugins e o do núcleo", () => {
  it("a reinstalação não apaga nem recria os arquivos de que o registro dos plugins é dono (o editor), mesmo listados no do núcleo", () => {
    instalar({ casa, fonte });
    instalarPlugins({ casa, fonte, nomes: ["editor"] });
    // o estado de uma queda: o instalado.json ainda com os arquivos do editor (como antes da MP-b), o plugins.json já com eles
    const nucleo = lerJson(casa, "data/jsmd-herdr-mod/instalado.json");
    for (const f of ["main.js", "mod.json", "plugin.json"]) nucleo.arquivos[`mods/jsmd-herdr-editor/${f}`] = sha(readFileSync(join(casa, `mods/jsmd-herdr-editor/${f}`)));
    escrever(casa, "data/jsmd-herdr-mod/instalado.json", JSON.stringify(nucleo));
    const r = instalar({ casa, fonte });
    expect(r.removidos.filter((f) => f.startsWith("mods/jsmd-herdr-editor/"))).toEqual([]);
    expect([...r.plugins.instalados, ...r.plugins.atualizados].filter((f) => f.startsWith("mods/jsmd-herdr-editor/"))).toEqual([]);
    expect(Object.keys(lerJson(casa, "data/jsmd-herdr-mod/instalado.json").arquivos).some((k) => k.startsWith("mods/jsmd-herdr-editor/"))).toBe(false);
    expect(existsSync(join(casa, "mods/jsmd-herdr-editor/main.js"))).toBe(true);
  });
});

describe("terceiros: só da lista permitida, com commit e hash fixos (D82)", () => {
  /** O "remoto": um repositório git nu, local. Devolve o caminho, o commit e o hash da subpasta. */
  function remoto() {
    const trabalho = pasta("terc");
    escrever(trabalho, "herdr/painel-mod/main.js", "painel v1");
    escrever(trabalho, "herdr/painel-mod/mod.json", "{}");
    escrever(trabalho, "README.md", "fora da subpasta");
    git(trabalho, "init", "-q");
    git(trabalho, "add", "-A");
    git(trabalho, "commit", "-qm", "v1");
    const commit = git(trabalho, "rev-parse", "HEAD");
    escrever(trabalho, "herdr/painel-mod/main.js", "painel v2 (depois do fixado)");
    git(trabalho, "commit", "-qam", "v2");
    const nu = join(pasta("nu"), "remoto.git");
    execFileSync("git", ["clone", "-q", "--bare", trabalho, nu], { env: ENV_GIT });
    const hash = hashDaArvore(new Map([["main.js", Buffer.from("painel v1")], ["mod.json", Buffer.from("{}")]]));
    return { nu, commit, hash };
  }
  const entrada = (r: ReturnType<typeof remoto>, extra: Partial<Terceiro> = {}): Terceiro => ({
    id: "painel", nome: "Painel", descricao: "um painel de fora", repositorio: r.nu, commit: r.commit, hash: r.hash, subpasta: "herdr/painel-mod", mod: "painel-mod",
    layout: { janelas: [{ id: "painel", type: "block", content: { mod: "painel-mod" } }] }, ...extra,
  });

  it("no catálogo com o repositório, o commit e o hash; instalar busca o commit fixado, confere o hash e põe o encaixe; remover tira", () => {
    const r = remoto();
    const lista = [entrada(r)];
    instalar({ casa, fonte });
    const antes = foto(casa);
    const item = listarPlugins({ casa, fonte, listaPermitida: lista, env: { PATH: "", HOME: pasta("home") } }).disponiveis.find((p: any) => p.id === "painel");
    expect(item).toMatchObject({ forma: "terceiro", terceiro: { repositorio: r.nu, commit: r.commit, hash: r.hash } });
    const p = planejarPlugins({ casa, fonte, acao: "instalar", nomes: ["painel"], listaPermitida: lista });
    expect(p.arquivos.map((a: any) => [a.caminho, a.marca])).toEqual([["mods/painel-mod/main.js", "+"], ["mods/painel-mod/mod.json", "+"]]);
    instalarPlugins({ casa, fonte, nomes: ["painel"], listaPermitida: lista, plano: p.assinatura });
    expect(ler(casa, "mods/painel-mod/main.js")).toBe("painel v1");
    expect(janelasDoLayout(lerJson(casa, LAYOUT))).toEqual(["git", "painel"]);
    expect(lerJson(casa, REGISTRO_P).plugins.painel).toMatchObject({ forma: "terceiro", mod: "painel-mod", origem: { tipo: "terceiro", repositorio: r.nu, commit: r.commit, hash: r.hash } });
    removerPlugins({ casa, fonte, nomes: ["painel"], listaPermitida: lista });
    expect(foto(casa)).toEqual(antes);
  });

  it("hash diferente do fixado, commit que não existe, entrada torta ou fora da lista: recusa com o motivo, sem gravar nada", () => {
    const r = remoto();
    instalar({ casa, fonte });
    const antes = foto(casa);
    expect(() => instalarPlugins({ casa, fonte, nomes: ["painel"], listaPermitida: [entrada(r, { hash: "0".repeat(64) })] })).toThrow(/hash/);
    expect(() => instalarPlugins({ casa, fonte, nomes: ["painel"], listaPermitida: [entrada(r, { commit: "1".repeat(40) })] })).toThrow(/commit/);
    expect(() => instalarPlugins({ casa, fonte, nomes: ["painel"], listaPermitida: [entrada(r, { mod: "jsmd-herdr" })] })).toThrow(/lista permitida/);
    expect(() => instalarPlugins({ casa, fonte, nomes: ["painel"], listaPermitida: [entrada(r, { subpasta: "../fora" })] })).toThrow(/lista permitida/);
    expect(() => instalarPlugins({ casa, fonte, nomes: ["painel"] })).toThrow(/fora da lista permitida|não tem/);
    expect(foto(casa)).toEqual(antes);
  });

  it("sem git: recusa dizendo que falta o git (só os de terceiros precisam dele)", () => {
    const r = remoto();
    instalar({ casa, fonte });
    expect(() => instalarPlugins({ casa, fonte, nomes: ["painel"], listaPermitida: [entrada(r)], git: join(casa, "sem-git") })).toThrow(/git/);
  });

  it("a lista do instalador tem só o painel do skillshare (M5; a entrada é testada em instalar-m5.test.ts)", async () => {
    const { LISTA_PERMITIDA } = await import("../instalar.ts");
    expect(LISTA_PERMITIDA.map((t) => t.id)).toEqual(["skillshare"]);
  });
});

describe("a fonte deste repositório", () => {
  it("Portas é plugin embutido com bloco e tecla; o editor é plugin de pasta própria; o layout base não cita nenhum dos dois", () => {
    const f = pluginsDaFonte(FONTE);
    expect(f.get("portas")?.manifesto).toMatchObject({ forma: "embutido", layout: { janelas: [{ id: "portas" }] }, teclas: { "ctrl-alt-6": "jsmd-herdr.topo.janela:portas" } });
    expect(f.get("editor")?.manifesto).toMatchObject({ forma: "plugin", mod: "jsmd-herdr-editor", layout: { link_handlers: ["jsmd-herdr-editor"] } });
    const base = ler(FONTE, LAYOUT);
    expect(base).not.toContain("portas");
    expect(base).not.toContain("jsmd-herdr-editor");
  });
});

describe("CLI do gerenciador (--json)", () => {
  const CLI = fileURLToPath(new URL("../instalar.ts", import.meta.url));
  const rodar = (...args: string[]) => spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8" });
  const json = (s: string) => JSON.parse(s.trim().split("\n").pop()!);

  it("--planejar, --plugins com --plano e --sem-indice, --regravar-plugins e --remover-plugins com --plano; plano velho sai com 3", () => {
    expect(rodar("--casa", casa, "--fonte", fonte).status).toBe(0);
    const p = rodar("--casa", casa, "--fonte", fonte, "--planejar", "--plugins", "porta", "--json");
    expect(p.status, p.stderr).toBe(0);
    const plano = json(p.stdout);
    expect(plano.arquivos).toHaveLength(3);
    const velho = rodar("--casa", casa, "--fonte", fonte, "--plugins", "porta", "--plano", "f".repeat(64), "--json");
    expect(velho.status).toBe(3);
    expect(json(velho.stdout)).toMatchObject({ ok: false, codigo: "plano" });
    const i = rodar("--casa", casa, "--fonte", fonte, "--plugins", "porta", "--plano", plano.assinatura, "--sem-indice", "--json");
    expect(i.status, i.stderr).toBe(0);
    expect(json(i.stdout)).toMatchObject({ ok: true, resumo: { indice: "adiado" } });
    const g = rodar("--casa", casa, "--fonte", fonte, "--regravar-plugins", "--json");
    expect(json(g.stdout)).toMatchObject({ ok: true });
    expect(ler(casa, INDICE)).toBe(gerarIndice(["porta"], []));
    const pr = json(rodar("--casa", casa, "--fonte", fonte, "--planejar", "--remover-plugins", "porta", "--json").stdout);
    const rm = rodar("--casa", casa, "--fonte", fonte, "--remover-plugins", "porta", "--plano", pr.assinatura, "--json");
    expect(rm.status, rm.stderr).toBe(0);
    expect(existsSync(join(casa, "mods/jsmd-herdr/plugins/porta"))).toBe(false);
  });

  it("a casa de verdade (com um HOME falso): recusada sem --casa-do-usuario, aceita com ele (o gerenciador passa a flag)", () => {
    const home = pasta("home");
    const real = join(home, ".config", "herdr-app");
    const env = { ...process.env, HOME: home, XDG_CONFIG_HOME: join(home, ".config"), SKILLSHARE_CONFIG: "" };
    const comHome = (...args: string[]) => spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8", env });
    expect(comHome("--casa", real, "--fonte", fonte, "--casa-do-usuario").status).toBe(0);
    expect(comHome("--casa", real, "--fonte", fonte, "--listar-plugins", "--json").status).toBe(2);
    const l = comHome("--casa", real, "--fonte", fonte, "--casa-do-usuario", "--listar-plugins", "--json");
    expect(l.status, l.stderr).toBe(0);
    expect(json(l.stdout).casa).toBe(real);
  });

  it("erro do instalador em JSON: código 2 com o motivo", () => {
    rodar("--casa", casa, "--fonte", fonte);
    const x = rodar("--casa", casa, "--fonte", fonte, "--plugins", "zeta", "--json");
    expect(x.status).toBe(2);
    expect(json(x.stdout)).toMatchObject({ ok: false, codigo: "recusa", erro: expect.stringContaining("zeta") });
  });
});
