// O instalador só mexe no que é dele (registro com hash em data/jsmd-herdr-mod/instalado.json) e nunca apaga nem
// sobrescreve o que o usuário editou ou o que não instalou.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FONTE, PASTAS_DE_DADOS, desinstalar, instalar, instalarPlugins, pluginsDaFonte } from "../instalar.ts";
import { TECLAS as TECLAS_DO_MOD } from "../mod/jsmd-herdr/lib/teclas.js";
const TECLAS: Record<string, string> = TECLAS_DO_MOD;

const sha = (t: string) => createHash("sha256").update(t).digest("hex");
const RAIZ = process.env.XDG_RUNTIME_DIR || tmpdir();
const REGISTRO = "data/jsmd-herdr-mod/instalado.json";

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
const registro = (casa: string) => JSON.parse(ler(casa, REGISTRO));
/** Todos os arquivos de uma pasta, relativos, em ordem. */
const arvore = (base: string): string[] =>
  existsSync(base) ? readdirSync(base, { recursive: true, withFileTypes: true }).filter((d) => d.isFile()).map((d) => join(d.parentPath, d.name).slice(base.length + 1)).sort() : [];

function fonteBase(): string {
  const f = pasta("fonte");
  escrever(f, "mod/jsmd-herdr/main.js", "main v1");
  escrever(f, "mod/jsmd-herdr/mod.json", '{"name":"jsmd-herdr"}');
  escrever(f, "mod/jsmd-herdr/lib/util.js", "util v1");
  escrever(f, "layouts/jsmd-herdr.json", '{"layout":1}');
  return f;
}

let fonte: string, casa: string;
beforeEach(() => {
  fonte = fonteBase();
  casa = pasta("casa");
});
afterEach(() => {
  for (const p of apagar) rmSync(p, { recursive: true, force: true });
  apagar = [];
});

describe("o Node do mod", () => {
  it("grava o caminho absoluto do Node que rodou, em data/jsmd-herdr-mod/node, e só dentro da casa", () => {
    instalar({ casa, fonte });
    expect(ler(casa, "data/jsmd-herdr-mod/node")).toBe(`${process.execPath}\n`);
    instalar({ casa, fonte, node: "/x/nvm/bin/node" });
    expect(ler(casa, "data/jsmd-herdr-mod/node")).toBe("/x/nvm/bin/node\n");
    expect(arvore(casa).filter((f) => !f.startsWith("mods/") && !f.startsWith("layouts/") && !f.startsWith("data/jsmd-herdr-mod/"))).toEqual([]);
  });
  it("desinstalar tira o arquivo do Node e deixa a casa vazia", () => {
    instalar({ casa, fonte });
    desinstalar({ casa });
    expect(arvore(casa)).toEqual([]);
  });
});

describe("instalar", () => {
  it("instalação limpa: copia mod e layouts e grava o registro com o hash do que instalou", () => {
    const r = instalar({ casa, fonte });
    expect(r).toEqual({
      instalados: ["layouts/jsmd-herdr.json", "mods/jsmd-herdr/lib/util.js", "mods/jsmd-herdr/main.js", "mods/jsmd-herdr/mod.json"],
      atualizados: [],
      preservados: [],
      removidos: [],
      // sem plugin nenhum, o índice vazio é gerado (o núcleo funciona com ele)
      plugins: { instalados: [], atualizados: [], preservados: [], removidos: [], indice: "gravado" },
    });
    expect(ler(casa, "mods/jsmd-herdr/lib/util.js")).toBe("util v1");
    expect(ler(casa, "layouts/jsmd-herdr.json")).toBe('{"layout":1}');
    expect(registro(casa)).toEqual({
      versao: 1,
      arquivos: {
        "layouts/jsmd-herdr.json": sha('{"layout":1}'),
        "mods/jsmd-herdr/lib/util.js": sha("util v1"),
        "mods/jsmd-herdr/main.js": sha("main v1"),
        "mods/jsmd-herdr/mod.json": sha('{"name":"jsmd-herdr"}'),
      },
    });
    // escrita atômica: nada de temporário sobrando
    expect(arvore(casa).filter((f) => f.includes(".tmp"))).toEqual([]);
  });

  it("cria a casa se faltar", () => {
    const nova = join(casa, "a", "b");
    instalar({ casa: nova, fonte });
    expect(existsSync(join(nova, "mods/jsmd-herdr/main.js"))).toBe(true);
  });

  it("reinstalar sem mudança não atualiza nada nem reescreve o arquivo", () => {
    instalar({ casa, fonte });
    const antes = readFileSync(join(casa, REGISTRO));
    const r = instalar({ casa, fonte });
    expect(r).toEqual({ instalados: [], atualizados: [], preservados: [], removidos: [], plugins: { instalados: [], atualizados: [], preservados: [], removidos: [], indice: "igual" } });
    expect(readFileSync(join(casa, REGISTRO)).equals(antes)).toBe(true);
  });

  it("fonte muda: atualiza o arquivo e o hash do registro", () => {
    instalar({ casa, fonte });
    escrever(fonte, "mod/jsmd-herdr/main.js", "main v2");
    escrever(fonte, "mod/jsmd-herdr/novo.js", "novo");
    const r = instalar({ casa, fonte });
    expect(r.atualizados).toEqual(["mods/jsmd-herdr/main.js"]);
    expect(r.instalados).toEqual(["mods/jsmd-herdr/novo.js"]);
    expect(ler(casa, "mods/jsmd-herdr/main.js")).toBe("main v2");
    expect(registro(casa).arquivos["mods/jsmd-herdr/main.js"]).toBe(sha("main v2"));
  });

  it("o usuário editou: preserva; com forcar sobrescreve e guarda a cópia .antes-<data>", () => {
    instalar({ casa, fonte });
    escrever(casa, "mods/jsmd-herdr/main.js", "minha edição");
    escrever(fonte, "mod/jsmd-herdr/main.js", "main v2");
    const r = instalar({ casa, fonte });
    expect(r.preservados).toEqual(["mods/jsmd-herdr/main.js"]);
    expect(r.atualizados).toEqual([]);
    expect(ler(casa, "mods/jsmd-herdr/main.js")).toBe("minha edição");
    // o registro continua com o hash do que foi instalado: segue valendo "editado"
    expect(registro(casa).arquivos["mods/jsmd-herdr/main.js"]).toBe(sha("main v1"));
    expect(instalar({ casa, fonte }).preservados).toEqual(["mods/jsmd-herdr/main.js"]);

    const f = instalar({ casa, fonte, forcar: true });
    expect(f.atualizados).toEqual(["mods/jsmd-herdr/main.js"]);
    expect(f.preservados).toEqual([]);
    expect(ler(casa, "mods/jsmd-herdr/main.js")).toBe("main v2");
    const copias = arvore(join(casa, "mods/jsmd-herdr")).filter((x) => /^main\.js\.antes-/.test(x));
    expect(copias).toHaveLength(1);
    expect(ler(casa, `mods/jsmd-herdr/${copias[0]}`)).toBe("minha edição");
    expect(registro(casa).arquivos["mods/jsmd-herdr/main.js"]).toBe(sha("main v2"));
    // a cópia não entra no registro
    expect(Object.keys(registro(casa).arquivos).some((k) => k.includes("antes-"))).toBe(false);
  });

  it("arquivo estranho na pasta do mod fica intacto ao reinstalar e ao desinstalar", () => {
    instalar({ casa, fonte });
    escrever(casa, "mods/jsmd-herdr/meu-tema.json", "meu");
    escrever(casa, "mods/jsmd-herdr/lib/anotacao.txt", "nota");
    instalar({ casa, fonte });
    expect(ler(casa, "mods/jsmd-herdr/meu-tema.json")).toBe("meu");
    const d = desinstalar({ casa });
    expect(ler(casa, "mods/jsmd-herdr/meu-tema.json")).toBe("meu");
    expect(ler(casa, "mods/jsmd-herdr/lib/anotacao.txt")).toBe("nota");
    expect(d.ficaram).toEqual(["mods/jsmd-herdr/lib/anotacao.txt", "mods/jsmd-herdr/meu-tema.json"]);
    expect(arvore(casa)).toEqual(["mods/jsmd-herdr/lib/anotacao.txt", "mods/jsmd-herdr/meu-tema.json"]);
  });

  it("arquivo igual ao nosso que já estava na casa sem registro é adotado; um diferente nunca é sobrescrito sem forcar", () => {
    escrever(casa, "mods/jsmd-herdr/main.js", "main v1"); // igual
    escrever(casa, "mods/jsmd-herdr/mod.json", "de outra pessoa"); // diferente
    const r = instalar({ casa, fonte });
    expect(r.preservados).toEqual(["mods/jsmd-herdr/mod.json"]);
    expect(r.instalados).not.toContain("mods/jsmd-herdr/main.js");
    expect(ler(casa, "mods/jsmd-herdr/mod.json")).toBe("de outra pessoa");
    expect(registro(casa).arquivos["mods/jsmd-herdr/mod.json"]).toBeUndefined();
    // o que não é nosso nunca é apagado, nem quando sai da fonte
    rmSync(join(fonte, "mod/jsmd-herdr/mod.json"));
    const r2 = instalar({ casa, fonte });
    expect(r2.removidos).toEqual([]);
    expect(ler(casa, "mods/jsmd-herdr/mod.json")).toBe("de outra pessoa");
  });

  it("arquivo some da fonte: removido se intacto (e a pasta vazia some); preservado se editado", () => {
    instalar({ casa, fonte });
    rmSync(join(fonte, "mod/jsmd-herdr/lib/util.js"));
    const r = instalar({ casa, fonte });
    expect(r.removidos).toEqual(["mods/jsmd-herdr/lib/util.js"]);
    expect(existsSync(join(casa, "mods/jsmd-herdr/lib"))).toBe(false);
    expect(registro(casa).arquivos["mods/jsmd-herdr/lib/util.js"]).toBeUndefined();

    escrever(fonte, "mod/jsmd-herdr/extra.js", "extra");
    instalar({ casa, fonte });
    escrever(casa, "mods/jsmd-herdr/extra.js", "extra editado");
    rmSync(join(fonte, "mod/jsmd-herdr/extra.js"));
    const r2 = instalar({ casa, fonte });
    expect(r2.removidos).toEqual([]);
    expect(r2.preservados).toEqual(["mods/jsmd-herdr/extra.js"]);
    expect(ler(casa, "mods/jsmd-herdr/extra.js")).toBe("extra editado");
  });

  it("pasta com arquivo estranho não é removida quando o nosso sai", () => {
    instalar({ casa, fonte });
    escrever(casa, "mods/jsmd-herdr/lib/meu.js", "meu");
    rmSync(join(fonte, "mod/jsmd-herdr/lib/util.js"));
    instalar({ casa, fonte });
    expect(ler(casa, "mods/jsmd-herdr/lib/meu.js")).toBe("meu");
    expect(existsSync(join(casa, "mods/jsmd-herdr/lib/util.js"))).toBe(false);
  });

  it("registro corrompido: nada é meu, nada é sobrescrito sem forcar", () => {
    instalar({ casa, fonte });
    escrever(fonte, "mod/jsmd-herdr/main.js", "main v2");
    writeFileSync(join(casa, REGISTRO), "{ isto não é json");
    const r = instalar({ casa, fonte });
    expect(r.atualizados).toEqual([]);
    expect(r.preservados).toEqual(["mods/jsmd-herdr/main.js"]);
    expect(ler(casa, "mods/jsmd-herdr/main.js")).toBe("main v1");
    // o registro que não deu para ler fica guardado ao lado, para ninguém perder a lista do que era nosso
    const guardados = readdirSync(join(casa, "data/jsmd-herdr-mod")).filter((n) => n.startsWith("instalado.json.ilegivel-"));
    expect(guardados).toHaveLength(1);
    expect(readFileSync(join(casa, "data/jsmd-herdr-mod", guardados[0]), "utf8")).toBe("{ isto não é json");
    // os arquivos iguais foram adotados e o registro voltou a ser válido
    expect(registro(casa).versao).toBe(1);
    expect(registro(casa).arquivos["mods/jsmd-herdr/mod.json"]).toBe(sha('{"name":"jsmd-herdr"}'));
    const f = instalar({ casa, fonte, forcar: true });
    expect(f.atualizados).toEqual(["mods/jsmd-herdr/main.js"]);
  });

  it("registro com caminho fora do que o instalador instala é ignorado (nunca apaga o que não é do mod)", () => {
    escrever(casa, "settings.json", "do usuário");
    escrever(casa, REGISTRO, JSON.stringify({ versao: 1, arquivos: { "settings.json": sha("do usuário"), "../fora.txt": "x", "mods/outro/x.js": "y" } }));
    instalar({ casa, fonte });
    expect(ler(casa, "settings.json")).toBe("do usuário");
    expect(Object.keys(registro(casa).arquivos).sort()).toEqual(["layouts/jsmd-herdr.json", "mods/jsmd-herdr/lib/util.js", "mods/jsmd-herdr/main.js", "mods/jsmd-herdr/mod.json"]);
  });

  it("layout alheio com o mesmo nome fica como está", () => {
    escrever(casa, "layouts/jsmd-herdr.json", "de outro");
    const r = instalar({ casa, fonte });
    expect(r.preservados).toEqual(["layouts/jsmd-herdr.json"]);
    expect(ler(casa, "layouts/jsmd-herdr.json")).toBe("de outro");
    escrever(casa, "layouts/main.json", "do usuário");
    expect(ler(casa, "layouts/main.json")).toBe("do usuário");
  });

  it("falha sem a pasta do mod na fonte", () => {
    expect(() => instalar({ casa, fonte: pasta("vazia") })).toThrow(/mod\/jsmd-herdr/);
  });
});

describe("o editor (mod/jsmd-herdr-editor): plugin de pasta própria, desde a MP-b", () => {
  it("o núcleo não o instala; pelo gerenciador ele entra com dono e hash, atualiza, preserva o editado e desinstala", () => {
    escrever(fonte, "mod/jsmd-herdr-editor/plugin.json", JSON.stringify({ id: "editor", nome: "Editor", forma: "plugin", mod: "jsmd-herdr-editor" }));
    escrever(fonte, "mod/jsmd-herdr-editor/main.js", "editor v1");
    escrever(fonte, "mod/jsmd-herdr-editor/lib/edit.js", "edit v1");
    escrever(fonte, "mod/jsmd-herdr/lib/registro.js", "registro");
    const r = instalar({ casa, fonte });
    expect(r.instalados.some((f) => f.startsWith("mods/jsmd-herdr-editor/"))).toBe(false);
    expect(existsSync(join(casa, "mods/jsmd-herdr-editor"))).toBe(false);
    instalarPlugins({ casa, fonte, nomes: ["editor"] });
    expect(ler(casa, "mods/jsmd-herdr-editor/main.js")).toBe("editor v1");
    escrever(fonte, "mod/jsmd-herdr-editor/main.js", "editor v2");
    escrever(casa, "mods/jsmd-herdr-editor/lib/edit.js", "editado pelo usuário");
    const r2 = instalarPlugins({ casa, fonte, nomes: ["editor"] });
    expect(r2.atualizados).toEqual(["mods/jsmd-herdr-editor/main.js"]);
    expect(r2.preservados).toEqual(["mods/jsmd-herdr-editor/lib/edit.js"]);
    expect(ler(casa, "mods/jsmd-herdr-editor/lib/edit.js")).toBe("editado pelo usuário");
    // o registro do núcleo não fala do editor; o dos plugins o tem, com o hash que instalou (o editado segue "editado")
    expect(Object.keys(registro(casa).arquivos).some((k) => k.startsWith("mods/jsmd-herdr-editor/"))).toBe(false);
    const regP = JSON.parse(ler(casa, "data/jsmd-herdr-mod/plugins.json"));
    expect(regP.arquivos["mods/jsmd-herdr-editor/lib/edit.js"]).toEqual({ dono: "editor", hash: sha("edit v1") });
    expect(regP.arquivos["mods/jsmd-herdr-editor/main.js"]).toEqual({ dono: "editor", hash: sha("editor v2") });
    // o rascunho do editor é do usuário: a desinstalação não toca em data/jsmd-herdr-editor
    escrever(casa, "data/jsmd-herdr-editor/ed-1.json", "{}");
    const d = desinstalar({ casa });
    expect(d.removidos).toContain("mods/jsmd-herdr-editor/main.js");
    expect(d.ficaram).toEqual(["mods/jsmd-herdr-editor/lib/edit.js"]);
    expect(ler(casa, "mods/jsmd-herdr-editor/lib/edit.js")).toBe("editado pelo usuário");
    expect(existsSync(join(casa, "data/jsmd-herdr-editor/ed-1.json"))).toBe(true);
  });

  it("a fonte deste repositório tem o editor como plugin, com mod.json focusable e o link.js", () => {
    const e = pluginsDaFonte(FONTE).get("editor")!;
    expect(e.manifesto).toMatchObject({ forma: "plugin", mod: "jsmd-herdr-editor" });
    expect([...e.arquivos!.keys()]).toEqual(expect.arrayContaining(["mods/jsmd-herdr-editor/main.js", "mods/jsmd-herdr-editor/link.js", "mods/jsmd-herdr-editor/mod.json"]));
    expect(JSON.parse(e.arquivos!.get("mods/jsmd-herdr-editor/mod.json")!.toString())).toMatchObject({ focusable: true, place: "none" });
  });
});

describe("teclas", () => {
  const secao = (casa: string) => JSON.parse(ler(casa, "keys.json"))["layout:jsmd-herdr-mod"];

  it("sem --teclas o keys.json nunca é tocado nem criado", () => {
    instalar({ casa, fonte });
    expect(existsSync(join(casa, "keys.json"))).toBe(false);
    escrever(casa, "keys.json", "{ não é json");
    expect(() => instalar({ casa, fonte })).not.toThrow();
    expect(ler(casa, "keys.json")).toBe("{ não é json");
  });

  it("cria o keys.json do zero com as teclas do jsmd-herdr", () => {
    const r = instalar({ casa, fonte, teclas: true });
    expect(secao(casa)).toEqual(TECLAS);
    expect(r.teclas?.adicionadas.sort()).toEqual(Object.keys(TECLAS).sort());
    expect(r.teclas?.conflitos).toEqual([]);
  });

  it("junta a um keys.json com outras seções, preservando-as", () => {
    escrever(casa, "keys.json", JSON.stringify({ global: { "ctrl-t": "tab.new" }, "layout:outro": { "alt-1": "x" } }));
    instalar({ casa, fonte, teclas: true });
    const k = JSON.parse(ler(casa, "keys.json"));
    expect(k.global).toEqual({ "ctrl-t": "tab.new" });
    expect(k["layout:outro"]).toEqual({ "alt-1": "x" });
    expect(k["layout:jsmd-herdr-mod"]).toEqual(TECLAS);
  });

  it("conflito mantém a tecla do usuário e é relatado", () => {
    escrever(casa, "keys.json", JSON.stringify({ "layout:jsmd-herdr-mod": { "alt-1": "meu.comando" } }));
    const r = instalar({ casa, fonte, teclas: true });
    expect(secao(casa)["alt-1"]).toBe("meu.comando");
    expect(secao(casa)["alt-2"]).toBe(TECLAS["alt-2"]);
    expect(r.teclas?.conflitos).toEqual([{ tecla: "alt-1", atual: "meu.comando", nosso: TECLAS["alt-1"] }]);
    expect(r.teclas?.adicionadas).not.toContain("alt-1");
  });

  it("rodar duas vezes não muda o arquivo na segunda", () => {
    instalar({ casa, fonte, teclas: true });
    const antes = ler(casa, "keys.json");
    const mtime = statSync(join(casa, "keys.json")).mtimeMs;
    const r = instalar({ casa, fonte, teclas: true });
    expect(ler(casa, "keys.json")).toBe(antes);
    expect(statSync(join(casa, "keys.json")).mtimeMs).toBe(mtime);
    expect(r.teclas?.adicionadas).toEqual([]);
  });

  it("JSON inválido falha sem gravar nada (nem o mod, nem o keys.json)", () => {
    escrever(casa, "keys.json", "{ quebrado");
    expect(() => instalar({ casa, fonte, teclas: true })).toThrow(/keys\.json/);
    expect(ler(casa, "keys.json")).toBe("{ quebrado");
    expect(arvore(casa)).toEqual(["keys.json"]);
  });

  it("CLI: --teclas relata o que acrescentou e cada conflito; a casa de verdade continua recusada", () => {
    const CLI = fileURLToPath(new URL("../instalar.ts", import.meta.url));
    escrever(casa, "keys.json", JSON.stringify({ "layout:jsmd-herdr-mod": { "alt-1": "meu.comando" } }));
    const r = spawnSync(process.execPath, [CLI, "--casa", casa, "--fonte", fonte, "--teclas"], { encoding: "utf8" });
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain("acrescentada: alt-2");
    expect(r.stdout).toContain(`alt-1: meu.comando → ${TECLAS["alt-1"]}, mantida a sua`);
    const lar = mkdtempSync(join(tmpdir(), "as-lar-"));
    try {
      const daPessoa = join(lar, ".config", "herdr-app");
      mkdirSync(daPessoa, { recursive: true });
      const n = spawnSync(process.execPath, [CLI, "--casa", daPessoa, "--fonte", fonte, "--teclas"], { encoding: "utf8", env: { ...process.env, HOME: lar } });
      expect(n.status).toBe(2);
      expect(existsSync(join(daPessoa, "keys.json"))).toBe(false);
    } finally {
      rmSync(lar, { recursive: true, force: true });
    }
  });
});

describe("ao lado da instalação antiga (a da main)", () => {
  it("instalar e desinstalar o novo não tocam no layout, no registro, nos mods nem nas teclas da antiga", () => {
    const fonteReal = pasta("fonte-real");
    escrever(fonteReal, "mod/jsmd-herdr/main.js", "main");
    escrever(fonteReal, "layouts/jsmd-herdr-mod.json", '{"novo":1}');
    const antiga: Record<string, string> = {
      "layouts/jsmd-herdr.json": '{"antigo":1}',
      "data/jsmd-herdr/instalado.json": '{"layouts":["jsmd-herdr.json"],"mods":["as-rail"]}',
      "data/jsmd-herdr/cliques/.guardar": "",
      "mods/as-rail/main.js": "rail",
      "keys.json": JSON.stringify({ "layout:jsmd-herdr": { "ctrl-space": "as-rail.vez" } }, null, 2),
    };
    for (const [rel, texto] of Object.entries(antiga)) escrever(casa, rel, texto);
    const r = instalar({ casa, fonte: fonteReal, teclas: true });
    expect(r.instalados).toEqual(["layouts/jsmd-herdr-mod.json", "mods/jsmd-herdr/main.js"]);
    expect(r.teclas?.conflitos).toEqual([]);
    for (const [rel, texto] of Object.entries(antiga)) if (rel !== "keys.json") expect(ler(casa, rel)).toBe(texto);
    expect(JSON.parse(ler(casa, "keys.json"))["layout:jsmd-herdr"]).toEqual({ "ctrl-space": "as-rail.vez" });
    desinstalar({ casa });
    for (const [rel, texto] of Object.entries(antiga)) if (rel !== "keys.json") expect(ler(casa, rel)).toBe(texto);
    expect(existsSync(join(casa, "layouts/jsmd-herdr-mod.json"))).toBe(false);
  });
});

describe("desinstalar", () => {
  it("remove só o que é nosso e intacto, as pastas vazias e o registro; devolve o que ficou", () => {
    instalar({ casa, fonte });
    escrever(casa, "layouts/main.json", "do usuário");
    escrever(casa, "mods/jsmd-herdr/main.js", "editado");
    const d = desinstalar({ casa });
    expect(d.removidos).toEqual(["layouts/jsmd-herdr.json", "mods/jsmd-herdr/lib/util.js", "mods/jsmd-herdr/mod.json", "mods/jsmd-herdr/plugins/indice.js"]);
    expect(d.ficaram).toEqual(["mods/jsmd-herdr/main.js"]);
    expect(arvore(casa)).toEqual(["layouts/main.json", "mods/jsmd-herdr/main.js"]);
    expect(existsSync(join(casa, "mods/jsmd-herdr/lib"))).toBe(false);
    expect(existsSync(join(casa, "data/jsmd-herdr-mod"))).toBe(false);
    expect(existsSync(join(casa, "mods"))).toBe(true);
  });

  it("instalação limpa e desinstalação deixam a casa só com as pastas do herdr", () => {
    instalar({ casa, fonte });
    const d = desinstalar({ casa });
    expect(d.ficaram).toEqual([]);
    expect(arvore(casa)).toEqual([]);
    expect(existsSync(join(casa, "mods/jsmd-herdr"))).toBe(false);
  });

  it("sem registro ou com registro corrompido não remove nada", () => {
    escrever(casa, "mods/jsmd-herdr/main.js", "main v1");
    expect(desinstalar({ casa }).removidos).toEqual([]);
    expect(ler(casa, "mods/jsmd-herdr/main.js")).toBe("main v1");
    instalar({ casa, fonte });
    writeFileSync(join(casa, REGISTRO), "lixo");
    const d = desinstalar({ casa });
    expect(d.removidos).toEqual([]);
    expect(ler(casa, "mods/jsmd-herdr/lib/util.js")).toBe("util v1");
    expect(existsSync(join(casa, REGISTRO))).toBe(true);
  });
});

describe("CLI", () => {
  const CLI = fileURLToPath(new URL("../instalar.ts", import.meta.url));
  const rodar = (...args: string[]) => spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8" });

  it("recusa a casa de verdade do usuário sem --casa-do-usuario", () => {
    const lar = mkdtempSync(join(tmpdir(), "as-lar-"));
    try {
      const daPessoa = join(lar, ".config", "herdr-app");
      mkdirSync(daPessoa, { recursive: true });
      const env = { ...process.env, HOME: lar };
      const r = spawnSync(process.execPath, [CLI, "--casa", daPessoa, "--fonte", fonte], { encoding: "utf8", env });
      expect(r.status).toBe(2);
      expect(r.stderr).toContain("--casa-do-usuario");
      expect(existsSync(join(daPessoa, "mods"))).toBe(false);
      // por um caminho torto também recusa
      const torto = spawnSync(process.execPath, [CLI, "--casa", join(lar, ".config", "x", "..", "herdr-app"), "--fonte", fonte], { encoding: "utf8", env });
      expect(torto.status).toBe(2);
      const sim = spawnSync(process.execPath, [CLI, "--casa", daPessoa, "--casa-do-usuario", "--fonte", fonte], { encoding: "utf8", env });
      expect(sim.status).toBe(0);
      expect(existsSync(join(daPessoa, "mods", "jsmd-herdr", "main.js"))).toBe(true);
    } finally {
      rmSync(lar, { recursive: true, force: true });
    }
  });

  it("sem --casa termina com erro e mostra o uso", () => {
    const r = rodar();
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain("--casa");
    expect(r.stderr).toContain("Uso:");
  });
  it("--casa sem valor e opção desconhecida falham", () => {
    expect(rodar("--casa").status).not.toBe(0);
    const r = rodar("--casa", casa, "--abacate");
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain("--abacate");
    expect(arvore(casa)).toEqual([]);
  });
  it("instala, mostra o resumo em português e desinstala", () => {
    const i = rodar("--casa", casa, "--fonte", fonte);
    expect(i.status, i.stderr).toBe(0);
    expect(i.stdout).toContain("4 instalados");
    expect(ler(casa, "mods/jsmd-herdr/main.js")).toBe("main v1");
    const d = rodar("--casa", casa, "--desinstalar");
    expect(d.status, d.stderr).toBe(0);
    expect(d.stdout).toContain("5 removidos"); // os 4 e o índice dos plugins
    expect(arvore(casa)).toEqual([]);
  });
  it("o resumo conta os preservados e cita a opção --forcar", () => {
    rodar("--casa", casa, "--fonte", fonte);
    escrever(casa, "mods/jsmd-herdr/main.js", "editado");
    escrever(fonte, "mod/jsmd-herdr/main.js", "main v2");
    const r = rodar("--casa", casa, "--fonte", fonte);
    expect(r.stdout).toContain("1 preservado");
    expect(r.stdout).toContain("mods/jsmd-herdr/main.js");
    expect(r.stdout).toContain("--forcar");
  });
});

describe("pastas de dados do mod", () => {
  it("o instalador cria as pastas de data/jsmd-herdr-mod que o mod usa (o mod não cria pasta)", () => {
    const f = pasta("fonte-dados");
    escrever(f, "mod/jsmd-herdr/main.js", "main");
    const c = pasta("casa-dados");
    instalar({ casa: c, fonte: f });
    for (const p of PASTAS_DE_DADOS) expect(existsSync(join(c, "data/jsmd-herdr-mod", p))).toBe(true);
  });
});

describe("pastas de dados ao desinstalar", () => {
  it("vazias saem; com dado da pessoa ficam", () => {
    const f = pasta("fonte-dados2");
    escrever(f, "mod/jsmd-herdr/main.js", "main");
    const c = pasta("casa-dados2");
    instalar({ casa: c, fonte: f });
    escrever(c, "data/jsmd-herdr-mod/epicos/p/login.md", "# épico da pessoa");
    desinstalar({ casa: c });
    expect(ler(c, "data/jsmd-herdr-mod/epicos/p/login.md")).toBe("# épico da pessoa");
    expect(existsSync(join(c, "data/jsmd-herdr-mod/entrada"))).toBe(false);
  });
});

describe("o que o instalador não carrega (pontas da fatia P)", () => {
  // O instalador copia o conteúdo, não a permissão, e de `layouts/` só os `.json`. Hoje nada precisa de mais: os
  // programas de fora rodam por `node <arquivo>` (`node-do-mod.js`) e nenhum layout traz prévia. Se um dia precisar
  // (um `.svg` de prévia ao lado do layout, um script rodado direto), este teste falha e o instalador ganha a cópia.
  const raiz = dirname(fileURLToPath(import.meta.url)) + "/..";
  it("nenhum arquivo do mod pede o bit de execução, e layouts/ só tem .json", () => {
    const r = spawnSync("git", ["ls-files", "-s", "--", "mod", "layouts"], { cwd: raiz, encoding: "utf8" });
    expect(r.status).toBe(0);
    const executaveis = r.stdout.split("\n").filter(Boolean).filter((l) => !l.startsWith("100644 ")).map((l) => l.split("\t")[1]);
    expect(executaveis).toEqual([]);
    expect(readdirSync(join(raiz, "layouts")).filter((n) => !n.endsWith(".json"))).toEqual([]);
  });
});
