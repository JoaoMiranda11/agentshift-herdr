// M6-e na janela isolada: o escritório (plugin de pasta própria) instalado e removido pelos cliques do gerenciador, com dez agentes
// FALSOS no core isolado (um `claude` de mentira que só informa o estado pelo OSC 7501 e fica parado). Sem o plugin, o
// topo não tem o botão e o centro não tem o bloco; instalado, passa no `herdr-app check`, o botão e o ctrl-alt-o abrem a
// sala no centro, ⇱ solta a janela flutuante, a troca de layout a fecha e o `keep` a reabre; remover devolve o layout, a
// tecla e a pasta dos mods como estavam. AS_CAPTURAS=<pasta> guarda as capturas lá.
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { instalar, instalarPlugins, removerPlugins } from "../../instalar.ts";
import { abrirJanela, temBancadaDeJanela, type Janela } from "./app.ts";
import { nucleoIsolado, type NucleoIsolado } from "./nucleo.ts";

const dorme = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const ate = async (f: () => Promise<boolean> | boolean, ms = 10_000, oQue = "a condição") => {
  const limite = Date.now() + ms;
  while (!(await f())) {
    if (Date.now() > limite) throw new Error(`${oQue} não chegou a tempo`);
    await dorme(100);
  }
};
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
const herdrApp = () => execFileSync("sh", ["-c", "command -v herdr-app"], { encoding: "utf8" }).trim();

// O agente falso vai pelo caminho absoluto: o herdr-app lança o argv por `bash -ic`, que lê o ~/.bashrc de quem roda o
// teste e poria o `claude` DE VERDADE na frente do PATH (visto na primeira versão deste teste: abriu o diálogo de confiança).
// O agente falso: informa o estado como o Claude Code informa (OSC 7501) e fica parado. O estado vem do nome da pasta em
// que ele roda (`…/3-blocked`): o herdr-app lança o agente conhecido com o argv dele, sem os argumentos que o teste passa.
const AGENTE_FALSO = `
const estado = (process.cwd().split("/").pop() || "").replace(/^\\d+-/, "") || "idle";
const extra = estado === "blocked" ? ":kind=permission:msg=" + Buffer.from("Allow edit?").toString("base64") : "";
process.stdout.write("\\x1b]7501;state=" + estado + extra + ":app=claude-code\\x1b\\\\");
process.stdout.write("agente falso: " + estado + "\\r\\n");
setInterval(() => {}, 1 << 30);
`;

describe.skipIf(!temBancadaDeJanela())("o escritório pelo gerenciador, na janela isolada", () => {
  let nucleo: NucleoIsolado;
  let j: Janela;
  const raiz = mkdtempSync(join(process.env.XDG_RUNTIME_DIR || tmpdir(), "as-esc-"));
  const capturas = process.env.AS_CAPTURAS || join(raiz, "capturas");
  mkdirSync(capturas, { recursive: true });
  const capturar = (nome: string) => j.captura(join(capturas, `${nome}.png`));
  const semErro = async () => expect((await j.status()).errors).toEqual([]);
  const textoDoLayout = () => readFileSync(join(j.casa, "layouts/jsmd-herdr-mod.json"), "utf8");
  const registroP = () => JSON.parse(readFileSync(join(j.casa, "data/jsmd-herdr-mod/plugins.json"), "utf8"));
  const temOverlay = async () => (await j.status()).overlays.length > 0;
  const centro = (): string | null => {
    try {
      const a = JSON.parse(readFileSync(join(j.casa, "layouts/.state/jsmd-herdr-mod.json"), "utf8"))?.nodes?.centro?.active;
      if (typeof a === "string") return a;
    } catch {
      // sem clique ainda
    }
    return "main";
  };
  const fotoDosMods = () => {
    const base = join(j.casa, "mods");
    return Object.fromEntries(readdirSync(base, { recursive: true, withFileTypes: true }).filter((d) => d.isFile() && !/\.d\.ts$|jsconfig\.json$/.test(d.name))
      .map((d) => [join(d.parentPath, d.name).slice(base.length + 1), sha(readFileSync(join(d.parentPath, d.name)))]));
  };
  const teclas = () => JSON.parse(readFileSync(join(j.casa, "keys.json"), "utf8"))["layout:jsmd-herdr-mod"];
  let antes: { layout: string; teclas: any; mods: Record<string, string> };
  let primeiro = ""; // o terminal do primeiro agente (api, esperando você)
  const medida: string[] = [];
  const compartilhado = () => JSON.parse(readFileSync(join(j.casa, "shared.json"), "utf8"));
  let terminais: () => string[] = () => [];

  beforeAll(async () => {
    const bin = join(raiz, "bin");
    mkdirSync(bin, { recursive: true });
    writeFileSync(join(raiz, "agente.mjs"), AGENTE_FALSO);
    writeFileSync(join(bin, "claude"), `#!/bin/sh\nexec node ${join(raiz, "agente.mjs")} "$@"\n`);
    chmodSync(join(bin, "claude"), 0o755);
    for (const p of ["loja/api", "blog/site", "blog/docs"]) mkdirSync(join(raiz, p), { recursive: true });
    nucleo = await nucleoIsolado({ antesNoPath: [bin] });
    j = await abrirJanela({
      nucleo,
      preparar: (casa) => {
        instalar({ casa });
        // o herdr-app acha o `claude` pelo PATH dele (o da janela tem um falso que sai com 127): o agente falso vai lá também
        writeFileSync(join(casa, "bin-falso", "claude"), readFileSync(join(bin, "claude")));
        writeFileSync(join(casa, "keys.json"), JSON.stringify({ "layout:jsmd-herdr-mod": { "ctrl-,": "jsmd-herdr.topo.config" } }, null, 2) + "\n");
        const sh = JSON.parse(readFileSync(join(casa, "shared.json"), "utf8"));
        sh["jsmd-herdr.pastas"] = { v: 1, atribuicoes: {}, pastas: [
          { id: "p-loja", nome: "Loja", cor: "ansi2", dobrada: false, regras: [{ tipo: "caminho", caminho: join(raiz, "loja"), maquina: null }] },
          { id: "p-blog", nome: "Blog", cor: "ansi4", dobrada: false, regras: [{ tipo: "caminho", caminho: join(raiz, "blog"), maquina: null }] },
        ] };
        sh["jsmd-herdr.escopo"] = { v: 1, escopo: null, ultimo: {} };
        writeFileSync(join(casa, "shared.json"), JSON.stringify(sh));
      },
    });
    await j.fazer("layout.switch", { name: "jsmd-herdr-mod" });
    await ate(async () => (await j.status()).layout === "jsmd-herdr-mod", 10_000, "o layout jsmd-herdr-mod");
    // dez agentes: api (4), site (3), docs (3)
    const plano: [string, string, string[]][] = [
      ["api", "loja/api", ["blocked", "working", "done", "idle"]],
      ["site", "blog/site", ["working", "working", "done"]],
      ["docs", "blog/docs", ["idle", "blocked", "working"]],
    ];
    let n = 0;
    const pastaDo = (pasta: string, e: string) => {
      const p = join(raiz, pasta, `${++n}-${e}`);
      mkdirSync(p, { recursive: true });
      return p;
    };
    for (const [nome, pasta, estados] of plano) {
      const novo = JSON.parse(await j.fazer("space.new", { name: nome, folder: pastaDo(pasta, estados[0]), argv: [join(bin, "claude")] }));
      for (const e of estados.slice(1)) await j.fazer("tab.new", { space: novo.space, folder: pastaDo(pasta, e), argv: [join(bin, "claude")], focus: false });
    }
    await ate(async () => JSON.parse((await nucleo.hc(["ls", "--json"])).stdout).terminals.length >= 10, 15_000, "os dez agentes");
    await dorme(2500);
    // os estados que o core viu: 3 esperando, 4 trabalhando, 2 terminados (done) e 1 parado... conforme o plano
    const vistos = JSON.parse((await nucleo.hc(["ls", "--json"])).stdout).terminals.map((t: any) => t.status).sort();
    expect(vistos).toEqual(["blocked", "blocked", "done", "done", "idle", "idle", "working", "working", "working", "working"]);
    const vivos = JSON.parse((await nucleo.hc(["ls", "--json"])).stdout).terminals;
    terminais = () => vivos.map((t: any) => t.address);
    primeiro = vivos.find((t: any) => String(t.cwd).endsWith("/1-blocked")).address;
    antes = { layout: textoDoLayout(), teclas: teclas(), mods: fotoDosMods() };
  }, 120_000);
  afterAll(async () => {
    if (process.env.AS_MEDIDA) writeFileSync(join(process.env.AS_MEDIDA, "escritorio-remover.txt"), medida.join("\n") + "\n");
    await j?.fechar();
    await nucleo?.parar();
    rmSync(raiz, { recursive: true, force: true });
  });

  it("sem o plugin: nem botão no topo, nem bloco no centro, nem tecla, nem mod na casa", async () => {
    expect(antes.layout).not.toContain("escritorio");
    expect(antes.teclas["ctrl-alt-o"]).toBeUndefined();
    expect(existsSync(join(j.casa, "mods/jsmd-herdr-escritorio"))).toBe(false);
    await expect(j.fazer("layout.select", { stack: "centro", child: "escritorio" })).rejects.toThrow();
    await capturar("m6e-1-sem-plugin");
    await semErro();
  });

  it("o gerenciador mostra o escritório (plugin de pasta própria) e o plano antes de gravar", async () => {
    await j.fazer("jsmd-herdr.topo.config:plugins");
    await ate(temOverlay, 5000, "as configurações");
    await dorme(2500);
    await capturar("m6e-2-gerenciador");
    await j.clicarEm(529, 306); // o campo de busca
    for (const letra of "escrit") await j.teclar(letra);
    await dorme(600);
    await capturar("m6e-3-gerenciador-item");
    await j.clicarEm(1012, 421); // Instalar… no cartão filtrado
    await dorme(4000);
    await capturar("m6e-4-gerenciador-plano");
    expect(registroP().plugins.escritorio).toBeUndefined();
    expect(textoDoLayout()).toBe(antes.layout);
  });

  it("Confirmar instala: o MODS do índice, o bloco no centro, a tecla e o botão no topo; o mod passa no check", async () => {
    for (let i = 0; i < 15; i++) await (j.clicarEm as (x: number, y: number, b: number) => Promise<void>)(735, 200, 5);
    await dorme(500);
    await capturar("m6e-4b-plano-fim");
    await j.clicarEm(992, 676); // Confirmar e instalar
    await ate(async () => Boolean(registroP().plugins.escritorio) && textoDoLayout().includes("escritorio"), 30_000, "o escritório instalado");
    await dorme(2500);
    await semErro();
    expect(JSON.parse(readFileSync(join(j.casa, "shared.json"), "utf8"))["jsmd-herdr.plugins.ultimo"]).toMatchObject({ acao: "instalar", ids: ["escritorio"] });
    expect(readFileSync(join(j.casa, "mods/jsmd-herdr/plugins/indice.js"), "utf8")).toContain('export const MODS = ["jsmd-herdr-escritorio"];');
    expect(teclas()["ctrl-alt-o"]).toBe("jsmd-herdr.topo.centro:escritorio");
    await capturar("m6e-5-gerenciador-instalado");
    await j.teclar("escape");
    await ate(async () => !(await temOverlay()), 5000, "as configurações fecharem");
    const r = await j.conferirMod(join(j.casa, "mods", "jsmd-herdr-escritorio"));
    expect(r.stdout + r.stderr).toContain("check passed");
    await capturar("m6e-6-topo-com-botao");
  });

  it("ctrl-alt-o abre a sala no centro, com as dez pessoas; de novo, volta ao main", async () => {
    await j.teclar("ctrl-alt-o");
    await ate(() => centro() === "escritorio", 5000, "o centro no escritório");
    await dorme(1500);
    await capturar("m6e-7-centro");
    await semErro();
    // as dez pessoas, cada uma com a sua mesa (a mesa dura enquanto o agente vive, 5.12b): o mapa que o escritório
    // guarda no shared; os do mesmo espaço na mesma ilha (api 4, site 3, docs 3: ilhas 0, 1 e 2)
    const mesas = compartilhado()["jsmd-herdr-escritorio.assentos"]?.desk ?? {};
    expect(Object.keys(mesas).sort()).toEqual(terminais().sort());
    expect(new Set(Object.values(mesas).map((n: any) => Math.floor(n / 4)))).toEqual(new Set([0, 1, 2]));
    await j.teclar("ctrl-alt-o");
    await ate(() => centro() === "main", 5000, "o centro de volta ao main");
    await j.fazer("jsmd-herdr.topo.centro:escritorio");
    await ate(() => centro() === "escritorio", 5000, "o centro no escritório pelo comando");
    await dorme(800);
  });

  it("clicar numa pessoa enquadra e mostra o cartão; o segundo clique foca o terminal dela e devolve o centro ao main", async () => {
    await j.clicarEm(750, 435); // no balcão, o primeiro da fila (quem espera você no api, o primeiro agente lançado)
    await dorme(1200);
    await capturar("m6e-8-enquadrado");
    await semErro();
    expect(centro()).toBe("escritorio");
    await j.clicarEm(482, 445); // a mesma pessoa, agora enquadrada a 36% da largura (o cartão fica à direita dela)
    await ate(() => centro() === "main", 5000, "o centro de volta ao main");
    await dorme(800);
    await capturar("m6e-8b-terminal-aberto");
    const st = await j.status();
    expect(st.agent).toBe(primeiro);
    await j.fazer("jsmd-herdr.topo.centro:escritorio");
    await ate(() => centro() === "escritorio", 5000, "o centro no escritório");
    await dorme(800);
  });

  it("⇱ solta a janela flutuante; o × dela fecha; ⇱ de novo reabre e o × fecha de novo (a mesma chave)", async () => {
    await j.clicarEm(829, 73); // o botão de modo (⇱), à direita da faixa do escritório
    await ate(temOverlay, 5000, "a janela flutuante");
    await ate(() => centro() === "main", 5000, "o centro de volta ao main");
    await dorme(1200);
    await capturar("m6e-9-janela-flutuante");
    expect((await j.status()).overlays).toEqual(["jsmd-herdr-escritorio"]);
    for (let vez = 1; vez <= 2; vez++) {
      await j.clicarEm(856, 279); // o × da janela (tamanho M, no meio da janela do app)
      await ate(async () => !(await temOverlay()), 5000, `a janela fechar (vez ${vez})`);
      expect(compartilhado()["jsmd-herdr-escritorio.modo"]).toBe("centro");
      await j.fazer("jsmd-herdr.topo.centro:escritorio");
      await ate(() => centro() === "escritorio", 5000, "o centro no escritório");
      await dorme(800);
      await j.clicarEm(829, 73);
      await ate(temOverlay, 5000, `a janela reabrir (vez ${vez})`);
      await dorme(1000);
    }
    await semErro();
  });

  it("com a janela aberta, o clique no botão do topo prende a sala de volta no centro: a janela se fecha", async () => {
    expect((await j.status()).overlays).toEqual(["jsmd-herdr-escritorio"]);
    await j.clicarEm(1168, 21); // o botão do escritório no topo, entre a visão geral e o painel
    await ate(() => centro() === "escritorio", 5000, "o centro no escritório");
    await ate(async () => !(await temOverlay()), 5000, "a janela fechar");
    await dorme(800);
    await capturar("m6e-9b-preso-pelo-topo");
    await semErro();
  });

  it("a troca de layout fecha a janela e a volta a reabre (keep)", async () => {
    await j.clicarEm(829, 73);
    await ate(temOverlay, 5000, "a janela flutuante");
    await dorme(800);
    await j.fazer("layout.switch", { name: "main" });
    await ate(async () => (await j.status()).layout === "main", 5000, "o layout main");
    await dorme(800);
    expect((await j.status()).overlays).toEqual([]);
    await j.fazer("layout.switch", { name: "jsmd-herdr-mod" });
    await ate(async () => (await j.status()).layout === "jsmd-herdr-mod", 5000, "a volta");
    await dorme(1500);
    expect((await j.status()).overlays).toEqual(["jsmd-herdr-escritorio"]);
    await semErro();
  });

  it("Remover… pelo gerenciador com a janela aberta (keep): layout, tecla e mods voltam; depois de reiniciar, nada dele (revisão 7)", async () => {
    expect((await j.status()).overlays).toEqual(["jsmd-herdr-escritorio"]);
    await j.fazer("jsmd-herdr.topo.config:plugins");
    await ate(async () => (await j.status()).overlays.length > 1, 5000, "as configurações");
    await dorme(2500);
    await capturar("m6e-10-gerenciador-instalados");
    await j.clicarEm(1007, 471); // Remover… no cartão do escritório (Instalados)
    await dorme(2500);
    await capturar("m6e-11-plano-remover");
    for (let i = 0; i < 15; i++) await (j.clicarEm as (x: number, y: number, b: number) => Promise<void>)(735, 200, 5);
    await dorme(500);
    await capturar("m6e-11b-plano-remover-fim");
    await j.clicarEm(992, 676); // Confirmar remoção
    await ate(async () => !registroP().plugins.escritorio && !textoDoLayout().includes("escritorio"), 30_000, "o escritório removido");
    await dorme(2500);
    medida.push(`remover com a janela aberta: overlays ${JSON.stringify((await j.status()).overlays)}, erros ${JSON.stringify((await j.status()).errors)}`);
    await capturar("m6e-12-removido-com-janela");
    await semErro();
    expect((await j.status()).overlays).not.toContain("jsmd-herdr-escritorio");
    expect(textoDoLayout()).toBe(antes.layout);
    expect(teclas()).toEqual(antes.teclas);
    expect(fotoDosMods()).toEqual(antes.mods);
    await j.teclar("escape");
    await ate(async () => !(await j.status()).overlays.includes("jsmd-herdr"), 5000, "as configurações fecharem");
    await j.reiniciar();
    await ate(async () => (await j.status()).layout === "jsmd-herdr-mod", 10_000, "o layout depois de reiniciar");
    await dorme(2500);
    medida.push(`reiniciado depois: overlays ${JSON.stringify((await j.status()).overlays)}, erros ${JSON.stringify((await j.status()).errors)}, centro ${centro()}`);
    await capturar("m6e-13-reiniciado-sem-plugin");
    expect((await j.status()).overlays).toEqual([]);
    await semErro();
  });

  it("remover com a sala à mostra no centro, e reiniciar: o centro volta ao main, sem erro (revisão 7)", async () => {
    instalarPlugins({ casa: j.casa, nomes: ["escritorio"] });
    await ate(() => textoDoLayout().includes("escritorio"), 10_000, "o escritório de volta");
    await dorme(2000);
    await j.fazer("jsmd-herdr.topo.centro:escritorio");
    await ate(() => centro() === "escritorio", 5000, "o centro no escritório");
    await dorme(1000);
    removerPlugins({ casa: j.casa, nomes: ["escritorio"] });
    await ate(() => !textoDoLayout().includes("escritorio"), 10_000, "o escritório removido");
    await dorme(2000);
    medida.push(`remover com a sala no centro: centro ${centro()}, overlays ${JSON.stringify((await j.status()).overlays)}, erros ${JSON.stringify((await j.status()).errors)}`);
    await capturar("m6e-14-removido-no-centro");
    await semErro();
    await j.reiniciar();
    await ate(async () => (await j.status()).layout === "jsmd-herdr-mod", 10_000, "o layout depois de reiniciar");
    await dorme(2500);
    medida.push(`reiniciado depois: centro ${centro()}, overlays ${JSON.stringify((await j.status()).overlays)}, erros ${JSON.stringify((await j.status()).errors)}`);
    await capturar("m6e-15-reiniciado");
    await semErro();
    expect(textoDoLayout()).toBe(antes.layout);
  });

  void herdrApp;
});
