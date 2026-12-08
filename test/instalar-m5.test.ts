// M5 no instalador (D83): o painel oficial do skillshare (`skillshare-mod`, de terceiros) entra pela lista permitida, no
// commit fixado, com o hash de cada arquivo e o da subpasta; o encaixe segue a receita deles (o botão à esquerda da barra
// de cima e a coluna `skillshare-panel` ao lado do painel), e remover devolve a casa byte a byte. Sem rede: o "remoto" é
// um repositório git nu local com os mesmos arquivos (`test/fixtures/skillshare-mod`, a cópia do commit fixado). O teste
// marcado (REAL=1) busca de verdade, numa casa isolada.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { canonicoDoLayout } from "../mod/jsmd-herdr/lib/plugins.js";
import {
  FONTE, LISTA_PERMITIDA, hashDaArvore, instalar, instalarPlugins, listarPlugins, ordemDeGravacao, planejarPlugins, removerPlugins, type Terceiro,
} from "../instalar.ts";

const REAL = process.env.REAL === "1";
const RAIZ = process.env.XDG_RUNTIME_DIR || tmpdir();
const FIXTURE = fileURLToPath(new URL("./fixtures/skillshare-mod", import.meta.url));
const LAYOUT = "layouts/jsmd-herdr-mod.json";
const INDICE = "mods/jsmd-herdr/plugins/indice.js";
const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");
const ENV_GIT = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" };
const git = (dir: string, ...args: string[]) => execFileSync("git", ["-C", dir, ...args], { encoding: "utf8", env: ENV_GIT }).trim();

let apagar: string[] = [];
const pasta = (nome: string) => {
  const p = mkdtempSync(join(RAIZ, `as-${nome}-`));
  apagar.push(p);
  return p;
};
const arquivosDe = (base: string): Map<string, Buffer> => new Map(
  readdirSync(base, { recursive: true, withFileTypes: true }).filter((d) => d.isFile())
    .map((d) => [join(d.parentPath, d.name).slice(base.length + 1), readFileSync(join(d.parentPath, d.name))] as [string, Buffer])
    .sort(([a], [b]) => (a < b ? -1 : 1)),
);
const foto = (base: string) => Object.fromEntries([...arquivosDe(base)].map(([k, v]) => [k, sha(v)]));
const ler = (base: string, rel: string) => readFileSync(join(base, rel), "utf8");
const ENTRADA = LISTA_PERMITIDA.find((t) => t.id === "skillshare")!;

/** O "remoto": um repositório git nu com a subpasta do commit fixado (os arquivos da fixture), e um commit depois. */
function remoto(mexer?: (trabalho: string) => void) {
  const trabalho = pasta("ss-trab");
  cpSync(FIXTURE, join(trabalho, ENTRADA.subpasta), { recursive: true });
  writeFileSync(join(trabalho, "README.md"), "fora da subpasta");
  mexer?.(trabalho);
  git(trabalho, "init", "-q");
  git(trabalho, "add", "-A");
  git(trabalho, "commit", "-qm", "v0.37.1");
  const commit = git(trabalho, "rev-parse", "HEAD");
  writeFileSync(join(trabalho, ENTRADA.subpasta, "version.js"), "depois do fixado");
  git(trabalho, "commit", "-qam", "depois");
  const nu = join(pasta("ss-nu"), "skillshare.git");
  execFileSync("git", ["clone", "-q", "--bare", trabalho, nu], { env: ENV_GIT });
  return { nu, commit };
}
/** A entrada de verdade, só com o repositório e o commit trocados pelos do remoto local (hashes, encaixe e o resto iguais). */
const local = (r: { nu: string; commit: string }, extra: Partial<Terceiro> = {}): Terceiro[] => [{ ...ENTRADA, repositorio: r.nu, commit: r.commit, ...extra }];

let casa: string;
beforeEach(() => {
  casa = pasta("casa");
  instalar({ casa });
  delete process.env.AS_CHECK_FALHA;
  delete process.env.AS_CHECK_LOG;
});
afterEach(() => {
  for (const p of apagar) rmSync(p, { recursive: true, force: true });
  apagar = [];
  delete process.env.AS_CHECK_FALHA;
  delete process.env.AS_CHECK_LOG;
});

const work = (l: any) => l.children.find((c: any) => c.id === "work");
const corpo = (l: any) => work(l).children.find((c: any) => c.id === "work-body");

describe("a entrada da lista permitida (D82, D83)", () => {
  it("repositório público, commit fixo (v0.37.1), a subpasta do mod e o hash de cada arquivo, iguais aos da cópia do commit", () => {
    expect(ENTRADA).toMatchObject({
      repositorio: "https://github.com/runkids/skillshare", commit: "abd93af287c95e0ef39d7352bc5bcb645b72d435", marcador: ".skillshare-skillshare.json",
      subpasta: "herdr/skillshare-mod/mods/skillshare", mod: "skillshare",
    });
    const fixture = arquivosDe(FIXTURE);
    expect(ENTRADA.arquivos).toEqual(Object.fromEntries([...fixture].map(([k, v]) => [k, sha(v)])));
    expect(ENTRADA.hash).toBe(hashDaArvore(fixture));
    expect(ler(FIXTURE, "version.js")).toContain('VERSION = "0.37.1"');
  });

  it("o encaixe: a coluna skillshare-panel da receita deles, escondida; o botão é nosso, nas ferramentas do topo (ajustes de 2026-12-05), com o ícone deles", () => {
    expect(ENTRADA.botoes).toEqual([{ coluna: "skillshare-panel", icone: "mark.svg", dica: expect.stringMatching(/skillshare/) }]);
    expect(ENTRADA.arquivos!["mark.svg"]).toBeTruthy(); // o ícone é um arquivo do commit fixado (MIT, THIRD_PARTY.md)
    expect(ENTRADA.layout).toEqual({
      lado: [{ id: "skillshare-panel", type: "column", hidden: true, children: [{ id: "skillshare", type: "block", content: { mod: "skillshare" } }], size: { px: 400 }, min: 380, max: 720 }],
    });
    expect(ENTRADA.requer).toEqual([expect.objectContaining({ programa: "skillshare" })]);
  });

  it("no catálogo sem rede: forma terceiro, repositório, commit, hash, a lista de arquivos e nenhuma recusa", () => {
    const item: any = listarPlugins({ casa, env: { PATH: "", HOME: pasta("home") } }).disponiveis.find((p: any) => p.id === "skillshare");
    expect(item).toMatchObject({
      forma: "terceiro", mod: "skillshare", instalado: false, nArquivos: 26,
      terceiro: { repositorio: ENTRADA.repositorio, commit: ENTRADA.commit, hash: ENTRADA.hash },
    });
    expect(item.recusas).toBeUndefined();
    expect(item.arquivos).toContain("mods/skillshare/main.js");
  });

  it("entrada cujos hashes por arquivo não somam o hash da subpasta é malformada (recusa sem buscar)", () => {
    const torta = [{ ...ENTRADA, arquivos: { ...ENTRADA.arquivos, "main.js": "0".repeat(64) } }];
    expect(() => planejarPlugins({ casa, acao: "instalar", nomes: ["skillshare"], listaPermitida: torta, git: join(casa, "sem-git") })).toThrow(/lista permitida malformada/);
  });
});

describe("sem o plugin, nada dele existe (L14)", () => {
  it("nem no layout, nem na casa, nem no índice; e o núcleo não cita o skillshare (zero leitura)", () => {
    expect(ler(casa, LAYOUT)).not.toContain("skillshare");
    expect(ler(casa, LAYOUT)).toBe(ler(FONTE, LAYOUT));
    expect(existsSync(join(casa, "mods/skillshare"))).toBe(false);
    expect(ler(casa, INDICE)).toContain("export const MODS = [];");
    const nucleo = arquivosDe(join(FONTE, "mod/jsmd-herdr"));
    expect([...nucleo].filter(([rel, c]) => !rel.endsWith(".d.ts") && c.toString("utf8").toLowerCase().includes("skillshare")).map(([rel]) => rel)).toEqual([]);
  });
});

describe("instalar e remover pelo gerenciador (remoto local, sem rede)", () => {
  it("o plano lista os 26 arquivos novos com o hash, o encaixe no layout e o índice; nada é gravado", () => {
    const r = remoto();
    const antes = foto(casa);
    const p = planejarPlugins({ casa, acao: "instalar", nomes: ["skillshare"], listaPermitida: local(r) });
    expect(p.arquivos).toHaveLength(26);
    expect(p.arquivos.every((a) => a.marca === "+" && a.caminho.startsWith("mods/skillshare/"))).toBe(true);
    expect(p.arquivos.find((a) => a.caminho === "mods/skillshare/main.js")?.hash).toBe(ENTRADA.arquivos!["main.js"].slice(0, 8));
    expect(p.layout).toMatchObject({ marca: "~", blocos: ["lado: skillshare-panel"] });
    expect(p.plugins[0]).toMatchObject({ forma: "terceiro", mod: "skillshare", origem: { tipo: "terceiro", repositorio: r.nu, commit: r.commit, hash: ENTRADA.hash } });
    expect(foto(casa)).toEqual(antes);
  });

  it("instalar grava os arquivos iguais aos do commit, a coluna depois do painel, o MODS e o botão no índice; a barra de cima fica a do base", () => {
    const r = remoto();
    const p = planejarPlugins({ casa, acao: "instalar", nomes: ["skillshare"], listaPermitida: local(r) });
    instalarPlugins({ casa, nomes: ["skillshare"], listaPermitida: local(r), plano: p.assinatura });
    expect(foto(join(casa, "mods/skillshare"))).toEqual(ENTRADA.arquivos);
    const l = JSON.parse(ler(casa, LAYOUT));
    expect(work(l).children[0]).toEqual(work(JSON.parse(ler(FONTE, LAYOUT))).children[0]);
    expect(ler(casa, LAYOUT)).not.toMatch(/topo-linha|skillshare-toggle/);
    expect(corpo(l).children.map((c: any) => c.id)).toEqual(["centro", "painel", "skillshare-panel"]);
    expect(ler(casa, INDICE)).toContain('export const MODS = ["skillshare"];');
    expect(ler(casa, INDICE)).toContain(`export const BOTOES = ${JSON.stringify([{ mod: "skillshare", coluna: "skillshare-panel", icone: "mods/skillshare/mark.svg", dica: ENTRADA.botoes![0].dica }])};`);
    expect(JSON.parse(ler(casa, "data/jsmd-herdr-mod/plugins.json")).plugins.skillshare).toMatchObject({ forma: "terceiro", mod: "skillshare", origem: { tipo: "terceiro", commit: r.commit, hash: ENTRADA.hash } });
  });

  it("remover devolve a casa inteira byte a byte, inclusive o layout (com e sem outro plugin de tela instalado)", () => {
    const r = remoto();
    const antes = foto(casa);
    instalarPlugins({ casa, nomes: ["skillshare"], listaPermitida: local(r) });
    removerPlugins({ casa, nomes: ["skillshare"], listaPermitida: local(r) });
    expect(foto(casa)).toEqual(antes);

    instalarPlugins({ casa, nomes: ["portas"] });
    const layoutComPortas = ler(casa, LAYOUT);
    const comPortas = foto(casa);
    instalarPlugins({ casa, nomes: ["skillshare"], listaPermitida: local(r) });
    expect(ler(casa, LAYOUT)).not.toBe(layoutComPortas);
    removerPlugins({ casa, nomes: ["skillshare"], listaPermitida: local(r) });
    expect(ler(casa, LAYOUT)).toBe(layoutComPortas);
    expect(foto(casa)).toEqual(comPortas);
  });

  it("o mod de fora passa pelo herdr-app check antes de gravar; se falhar, nada é gravado", () => {
    const r = remoto();
    const log = join(pasta("check"), "log");
    process.env.AS_CHECK_LOG = log;
    process.env.AS_CHECK_FALHA = "1";
    const antes = foto(casa);
    expect(() => instalarPlugins({ casa, nomes: ["skillshare"], listaPermitida: local(r) })).toThrow(/herdr-app check/);
    expect(foto(casa)).toEqual(antes);
    expect(readFileSync(log, "utf8")).toMatch(/pasta=.*\/as-conf-[^/]+\/mods\/skillshare/);
  });

  it("um arquivo diferente do fixado (ou um a mais) no commit: recusa dizendo qual, sem gravar nada", () => {
    const antes = foto(casa);
    const mexido = remoto((t) => writeFileSync(join(t, ENTRADA.subpasta, "main.js"), "// trocado\n"));
    expect(() => instalarPlugins({ casa, nomes: ["skillshare"], listaPermitida: local(mexido) })).toThrow(/main\.js/);
    const amais = remoto((t) => writeFileSync(join(t, ENTRADA.subpasta, "extra.js"), "// a mais\n"));
    expect(() => instalarPlugins({ casa, nomes: ["skillshare"], listaPermitida: local(amais) })).toThrow(/extra\.js/);
    expect(foto(casa)).toEqual(antes);
  });
});

describe("correções da revisão (M5)", () => {
  it("1: mods/skillshare/ que já existe e não é deste plugin (instalado por fora) é recusado, mesmo com os arquivos iguais; só com forcar passa", () => {
    const r = remoto();
    cpSync(FIXTURE, join(casa, "mods/skillshare"), { recursive: true }); // igual ao fixado, mas de fora do registro
    const antes = foto(casa);
    expect(() => planejarPlugins({ casa, acao: "instalar", nomes: ["skillshare"], listaPermitida: local(r) })).toThrow(/já instalado por outro meio/);
    expect(() => instalarPlugins({ casa, nomes: ["skillshare"], listaPermitida: local(r) })).toThrow(/já instalado por outro meio/);
    expect(foto(casa)).toEqual(antes);
    // com forcar, o plano não adota nada como "=": tudo é regravado ("~") e só então vira do plugin
    const p = planejarPlugins({ casa, acao: "instalar", nomes: ["skillshare"], listaPermitida: local(r), forcar: true });
    expect(p.arquivos.filter((a) => a.marca === "=")).toEqual([]);
    instalarPlugins({ casa, nomes: ["skillshare"], listaPermitida: local(r), forcar: true });
    expect(Object.keys(JSON.parse(ler(casa, "data/jsmd-herdr-mod/plugins.json")).arquivos).filter((k) => k.startsWith("mods/skillshare/"))).toHaveLength(26);
  });

  it("1: o marcador do gerenciador do skillshare (.skillshare-skillshare.json na casa) também é recusa, mesmo sem a pasta", () => {
    const r = remoto();
    writeFileSync(join(casa, ".skillshare-skillshare.json"), "{}");
    expect(() => instalarPlugins({ casa, nomes: ["skillshare"], listaPermitida: local(r) })).toThrow(/já instalado por outro meio.*\.skillshare-skillshare\.json/s);
    expect(existsSync(join(casa, "mods/skillshare"))).toBe(false);
  });

  it("1: arquivo do plugin de terceiros mudado na casa (o 'Update panel' dele) é recusa ao atualizar, não '⚠ fica'", () => {
    const r = remoto();
    instalarPlugins({ casa, nomes: ["skillshare"], listaPermitida: local(r) });
    writeFileSync(join(casa, "mods/skillshare/version.js"), 'export const VERSION = "0.38.0";\n');
    expect(() => planejarPlugins({ casa, acao: "instalar", nomes: ["skillshare"], listaPermitida: local(r) })).toThrow(/version\.js/);
    expect(ler(casa, "mods/skillshare/version.js")).toContain("0.38.0");
  });

  it("1: o que o herdr grava sozinho na pasta do mod (gpui-kit.d.ts, jsconfig.json) não conta como 'instalado por fora'", () => {
    const r = remoto();
    instalarPlugins({ casa, nomes: ["skillshare"], listaPermitida: local(r) });
    writeFileSync(join(casa, "mods/skillshare/gpui-kit.d.ts"), "// tipos");
    writeFileSync(join(casa, "mods/skillshare/jsconfig.json"), "{}");
    expect(() => planejarPlugins({ casa, acao: "instalar", nomes: ["skillshare"], listaPermitida: local(r) })).not.toThrow();
  });

  it("2: layout editado à mão que ainda cita o mod: remover recusa sem apagar nada (o botão desenharia o erro vermelho)", () => {
    const r = remoto();
    instalarPlugins({ casa, nomes: ["skillshare"], listaPermitida: local(r) });
    const l = JSON.parse(ler(casa, LAYOUT));
    l.children.push({ id: "meu", type: "block", content: { mod: "jsmd-herdr", props: { view: "geral" } } }); // edição da pessoa
    writeFileSync(join(casa, LAYOUT), JSON.stringify(l, null, 2) + "\n");
    const antes = foto(casa);
    expect(() => planejarPlugins({ casa, acao: "remover", nomes: ["skillshare"], listaPermitida: local(r) })).toThrow(/editado à mão.*skillshare/s);
    expect(() => removerPlugins({ casa, nomes: ["skillshare"], listaPermitida: local(r) })).toThrow(/editado à mão/);
    expect(foto(casa)).toEqual(antes);
    // com forcar, sai (o layout editado vai para .antes-<data>)
    removerPlugins({ casa, nomes: ["skillshare"], listaPermitida: local(r), forcar: true });
    expect(existsSync(join(casa, "mods/skillshare"))).toBe(false);
    expect(ler(casa, LAYOUT)).not.toContain("skillshare");
  });

  it("4: a ordem de gravação de um plugin de pasta própria deixa main.js e version.js por último (a recarga de cada arquivo salvo)", () => {
    const rels = ["mods/skillshare/version.js", "mods/skillshare/main.js", "mods/skillshare/model.js", "mods/skillshare/icons/a.svg"];
    expect(ordemDeGravacao(rels, "skillshare", "skillshare")).toEqual(["mods/skillshare/icons/a.svg", "mods/skillshare/model.js", "mods/skillshare/main.js", "mods/skillshare/version.js"]);
    // o embutido segue com o plugin.js por último
    expect(ordemDeGravacao(["mods/jsmd-herdr/plugins/p/plugin.js", "mods/jsmd-herdr/plugins/p/vista.js"], "p")).toEqual(["mods/jsmd-herdr/plugins/p/vista.js", "mods/jsmd-herdr/plugins/p/plugin.js"]);
  });

  it("5: a busca não herda GIT_DIR e afins de quem roda o instalador (o outro repositório fica intacto)", () => {
    const r = remoto();
    const outro = join(pasta("outro"), "outro.git");
    execFileSync("git", ["init", "-q", "--bare", outro]);
    const antesDoOutro = foto(outro);
    const salvo = { GIT_DIR: process.env.GIT_DIR, GIT_WORK_TREE: process.env.GIT_WORK_TREE };
    process.env.GIT_DIR = outro;
    process.env.GIT_WORK_TREE = pasta("arvore");
    try {
      const p = planejarPlugins({ casa, acao: "instalar", nomes: ["skillshare"], listaPermitida: local(r) });
      expect(p.arquivos).toHaveLength(26);
    } finally {
      for (const [k, v] of Object.entries(salvo)) (v === undefined ? delete process.env[k] : (process.env[k] = v));
    }
    expect(foto(outro)).toEqual(antesDoOutro);
  });

  it("7: instalar skillshare, depois Portas, e remover o skillshare dá a mesma casa que só com Portas", () => {
    const r = remoto();
    const so = pasta("so-portas");
    instalar({ casa: so });
    instalarPlugins({ casa: so, nomes: ["portas"] });
    instalarPlugins({ casa, nomes: ["skillshare"], listaPermitida: local(r) });
    instalarPlugins({ casa, nomes: ["portas"] });
    removerPlugins({ casa, nomes: ["skillshare"], listaPermitida: local(r) });
    expect(ler(casa, LAYOUT)).toBe(ler(so, LAYOUT));
    const semData = (f: Record<string, string>) => Object.fromEntries(Object.entries(f).filter(([k]) => !k.startsWith("data/jsmd-herdr-mod/plugins.json") && !k.startsWith("data/jsmd-herdr-mod/instalado.json")));
    expect(semData(foto(casa))).toEqual(semData(foto(so)));
    const reg = (c: string) => Object.keys(JSON.parse(ler(c, "data/jsmd-herdr-mod/plugins.json")).arquivos).sort();
    expect(reg(casa)).toEqual(reg(so));
  });
});

describe("o CLI skillshare que o painel precisa", () => {
  it("o catálogo diz o que falta (o painel abre, mas só mostra erro sem o CLI) e deixa de dizer quando ele está numa das pastas", () => {
    const home = pasta("home");
    const vazia = pasta("path");
    const lista = [{ ...ENTRADA, requer: [{ ...ENTRADA.requer![0], pastas: ["~/.local/bin"] }] }];
    const item = () => listarPlugins({ casa, listaPermitida: lista, env: { PATH: vazia, HOME: home } }).disponiveis.find((p: any) => p.id === "skillshare") as any;
    expect(item().faltam).toEqual(["skillshare"]);
    mkdirSync(join(home, ".local/bin"), { recursive: true });
    writeFileSync(join(home, ".local/bin/skillshare"), "#!/bin/sh\n");
    chmodSync(join(home, ".local/bin/skillshare"), 0o755);
    expect(item().faltam).toEqual([]);
    // no PATH também vale
    rmSync(join(home, ".local"), { recursive: true });
    writeFileSync(join(vazia, "skillshare"), "#!/bin/sh\n");
    chmodSync(join(vazia, "skillshare"), 0o755);
    expect(item().faltam).toEqual([]);
  });
});

describe("o CLI sem configuração (ajustes de 2026-12-05: o painel mostra \"config not found: run 'skillshare init' first\")", () => {
  it("com o CLI achado e sem o config.yaml, o catálogo diz semConfig; vale o SKILLSHARE_CONFIG, o XDG_CONFIG_HOME e o ~/.config (só stat, nada roda)", () => {
    const home = pasta("home");
    const bin = pasta("bin");
    writeFileSync(join(bin, "skillshare"), "#!/bin/sh\nexit 99\n");
    chmodSync(join(bin, "skillshare"), 0o755);
    const item = (env: Record<string, string>) => listarPlugins({ casa, env: { PATH: bin, HOME: home, ...env } }).disponiveis.find((p: any) => p.id === "skillshare") as any;
    expect(ENTRADA.requer![0].config).toMatchObject({ variavel: "SKILLSHARE_CONFIG", arquivo: "skillshare/config.yaml", dica: expect.stringContaining("skillshare init") });
    expect(item({})).toMatchObject({ faltam: [], semConfig: ["skillshare"] });
    mkdirSync(join(home, ".config/skillshare"), { recursive: true });
    writeFileSync(join(home, ".config/skillshare/config.yaml"), "source: x\n");
    expect(item({}).semConfig).toEqual([]);
    const xdg = pasta("xdg");
    expect(item({ XDG_CONFIG_HOME: xdg }).semConfig).toEqual(["skillshare"]); // com o XDG, o ~/.config não conta
    mkdirSync(join(xdg, "skillshare"));
    writeFileSync(join(xdg, "skillshare/config.yaml"), "");
    expect(item({ XDG_CONFIG_HOME: xdg }).semConfig).toEqual([]);
    expect(item({ SKILLSHARE_CONFIG: join(home, "nao-existe.yaml") }).semConfig).toEqual(["skillshare"]);
    // sem o CLI, o que falta é o programa (a configuração não é conferida)
    expect(listarPlugins({ casa, env: { PATH: pasta("vazia"), HOME: pasta("home2") } }).disponiveis.find((p: any) => p.id === "skillshare")).toMatchObject({ faltam: ["skillshare"], semConfig: [] });
  });
});

describe("isolamento (revisão 3): nenhum teste confere o CLI e a configuração do skillshare da pessoa", () => {
  it("toda chamada a listarPlugins nos testes passa env (PATH e HOME descartáveis) ou uma lista sem requisito", () => {
    const pastaDosTestes = fileURLToPath(new URL(".", import.meta.url));
    const sem: string[] = [];
    for (const d of readdirSync(pastaDosTestes, { recursive: true, withFileTypes: true })) {
      if (!d.isFile() || !d.name.endsWith(".ts") || d.parentPath.includes("fixtures")) continue;
      const texto = readFileSync(join(d.parentPath, d.name), "utf8");
      for (const m of texto.matchAll(/listarPlugins\(\{([^}]*)\}/g)) {
        if (m[1].includes("env:") || m[1].includes("${") || /listaPermitida: \[\]/.test(m[1])) continue;
        sem.push(`${join(d.parentPath, d.name).slice(pastaDosTestes.length)}: listarPlugins({${m[1]}})`);
      }
    }
    expect(sem).toEqual([]);
  });
});

describe.skipIf(!REAL)("de verdade (REAL=1): busca no GitHub, no commit fixado, numa casa isolada", () => {
  it("o plano e a instalação conferem os hashes do commit fixado; remover devolve a casa", () => {
    const antes = foto(casa);
    const p = planejarPlugins({ casa, acao: "instalar", nomes: ["skillshare"] });
    expect(p.arquivos).toHaveLength(26);
    instalarPlugins({ casa, nomes: ["skillshare"], plano: p.assinatura });
    expect(foto(join(casa, "mods/skillshare"))).toEqual(ENTRADA.arquivos);
    removerPlugins({ casa, nomes: ["skillshare"] });
    expect(foto(casa)).toEqual(antes);
  }, 180_000);
});

describe("migração do encaixe antigo (o botão deles no topo-linha, M5) para o nosso botão nas ferramentas", () => {
  /**
   * Põe a casa como a M5 a deixava: no registro, o bloco `skillshare-toggle` no encaixe `topo` e sem `botoes`; no layout,
   * a barra de cima numa linha `topo-linha` com o botão deles à esquerda; no índice, sem `BOTOES`. Os hashes guardados
   * (registro do núcleo e dos plugins) acompanham, como se o instalador da M5 os tivesse gravado.
   */
  function instalarComoNaM5(r: { nu: string; commit: string }) {
    instalarPlugins({ casa, nomes: ["skillshare"], listaPermitida: local(r) });
    const toggle = { id: "skillshare-toggle", type: "block", content: { mod: "skillshare", props: { role: "toggle", side: "left" } }, size: { px: 118 } };
    const regP = JSON.parse(ler(casa, "data/jsmd-herdr-mod/plugins.json"));
    regP.plugins.skillshare.layout = { topo: [toggle], ...regP.plugins.skillshare.layout };
    delete regP.plugins.skillshare.botoes;
    const l = JSON.parse(ler(casa, LAYOUT));
    const w = work(l);
    const { size, ...topo } = w.children[0];
    w.children[0] = { id: "topo-linha", type: "row", size, resizable: false, children: [toggle, topo] };
    const textoL = JSON.stringify(l, null, 2) + "\n";
    writeFileSync(join(casa, LAYOUT), textoL);
    regP.layout = { canonico: canonicoDoLayout(textoL) };
    const textoI = ler(casa, INDICE).split("\n").filter((x) => !/BOTOES|botões deles/.test(x)).join("\n");
    writeFileSync(join(casa, INDICE), textoI);
    regP.arquivos[INDICE].hash = sha(textoI);
    writeFileSync(join(casa, "data/jsmd-herdr-mod/plugins.json"), JSON.stringify(regP, null, 2) + "\n");
    const nucleo = JSON.parse(ler(casa, "data/jsmd-herdr-mod/instalado.json"));
    nucleo.arquivos[LAYOUT] = sha(textoL);
    writeFileSync(join(casa, "data/jsmd-herdr-mod/instalado.json"), JSON.stringify(nucleo, null, 2) + "\n");
    expect(ler(casa, LAYOUT)).toContain("topo-linha");
    expect(ler(casa, INDICE)).not.toContain("BOTOES");
  }

  it("reinstalar o núcleo regrava o registro, o layout e o índice com o encaixe de agora (mesmo commit)", () => {
    const r = remoto();
    instalarComoNaM5(r);
    instalar({ casa, listaPermitida: local(r) });
    const reg = JSON.parse(ler(casa, "data/jsmd-herdr-mod/plugins.json"));
    expect(reg.plugins.skillshare.layout.topo).toBeUndefined();
    expect(reg.plugins.skillshare.botoes).toEqual(ENTRADA.botoes);
    expect(ler(casa, LAYOUT)).not.toMatch(/topo-linha|skillshare-toggle/);
    expect(ler(casa, LAYOUT)).toContain("skillshare-panel");
    expect(ler(casa, INDICE)).toContain('"coluna":"skillshare-panel"');
  });

  it("atualizar outro plugin também migra", () => {
    const r = remoto();
    instalarComoNaM5(r);
    instalarPlugins({ casa, nomes: ["portas"], listaPermitida: local(r) });
    expect(ler(casa, INDICE)).toContain('"coluna":"skillshare-panel"');
    expect(JSON.parse(ler(casa, "data/jsmd-herdr-mod/plugins.json")).plugins.skillshare.layout.topo).toBeUndefined();
  });

  it("revisão 1: com outro commit na lista (reinstalar o núcleo antes de atualizar), o encaixe migra igual: layout, índice e nada pendente", () => {
    const r = remoto();
    const r2 = remoto((t) => writeFileSync(join(t, "OUTRO.md"), "outro commit, a mesma subpasta"));
    expect(r2.commit).not.toBe(r.commit);
    instalarComoNaM5(r2); // instalado do commit r2; a lista agora fixa o r
    instalar({ casa, listaPermitida: local(r) });
    expect(ler(casa, LAYOUT)).not.toMatch(/topo-linha|skillshare-toggle/);
    expect(ler(casa, LAYOUT)).toContain("skillshare-panel");
    expect(ler(casa, INDICE)).toContain('"coluna":"skillshare-panel"');
    const reg = JSON.parse(ler(casa, "data/jsmd-herdr-mod/plugins.json"));
    expect(reg.plugins.skillshare.layout.topo).toBeUndefined();
    expect(reg.plugins.skillshare.origem.commit).toBe(r2.commit); // os arquivos seguem os do commit instalado
    const item: any = listarPlugins({ casa, listaPermitida: local(r), env: { PATH: pasta("vazia"), HOME: pasta("home") } }).disponiveis.find((p: any) => p.id === "skillshare");
    expect(item.pendente).toBe(false);
  });

  it("revisão 1: coluna do lado diferente da da lista: o encaixe instalado não é trocado", () => {
    const r = remoto();
    instalarComoNaM5(r);
    const outraColuna = [{ ...ENTRADA, repositorio: r.nu, commit: r.commit, layout: { lado: [{ ...ENTRADA.layout.lado[0], id: "outra-coluna" }] }, botoes: [{ ...ENTRADA.botoes![0], coluna: "outra-coluna" }] }];
    instalar({ casa, listaPermitida: outraColuna });
    expect(JSON.parse(ler(casa, "data/jsmd-herdr-mod/plugins.json")).plugins.skillshare.layout.topo).toHaveLength(1);
  });

  it("revisão 2: o layout da M5 editado à mão fica, e o resumo avisa que o botão antigo continua nele (tire à mão ou --forcar)", () => {
    const r = remoto();
    instalarComoNaM5(r);
    const l = JSON.parse(ler(casa, LAYOUT));
    l.children.push({ id: "meu", type: "block", content: { mod: "jsmd-herdr", props: { view: "geral" } } }); // edição da pessoa
    writeFileSync(join(casa, LAYOUT), JSON.stringify(l, null, 2) + "\n");
    const res = instalar({ casa, listaPermitida: local(r) });
    expect(ler(casa, LAYOUT)).toContain("skillshare-toggle");
    expect(res.preservados).toContain(LAYOUT);
    expect(res.plugins.avisos?.join("\n")).toMatch(/skillshare-toggle.*(à mão|--forcar)/s);
  });

  it("remover depois da migração ainda devolve a casa byte a byte", () => {
    const r = remoto();
    const antes = foto(casa);
    instalarComoNaM5(r);
    instalar({ casa, listaPermitida: local(r) });
    removerPlugins({ casa, nomes: ["skillshare"], listaPermitida: local(r) });
    expect(foto(casa)).toEqual(antes);
  });
});
