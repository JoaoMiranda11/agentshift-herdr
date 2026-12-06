// 5.12b na janela isolada: a sala do escritório antigo (herdr-cozy-office) no plugin, com dez agentes FALSOS no core
// isolado (o `claude` de mentira que só informa o estado pelo OSC 7501 e fica parado). O plugin vai instalado antes de a
// janela abrir. Confere o que dá para ler de fora (a arte e as licenças na casa, o check, o mapa de mesas no shared, a
// janela flutuante abrindo e fechando, nenhum erro no `status`) e grava capturas para olhar como quem usa (placas, falas,
// tons): a sala no centro em tema claro e escuro, a janela flutuante nos dois tons, a busca que não acha ninguém e a sala
// vazia (todos os agentes fechados). O desenho em si (placas, falas, arte por tom) é conferido nos calços (vista.test.ts).
// AS_CAPTURAS=<pasta> guarda as capturas lá.
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { instalar, instalarPlugins } from "../../instalar.ts";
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

// O agente falso vai pelo caminho absoluto (o `bash -ic` do herdr-app leria o ~/.bashrc e acharia o claude de verdade).
// O estado vem do nome da pasta em que ele roda (`…/3-blocked`).
const AGENTE_FALSO = `
const estado = (process.cwd().split("/").pop() || "").replace(/^\\d+-/, "") || "idle";
const extra = estado === "blocked" ? ":kind=permission:msg=" + Buffer.from("Allow edit?").toString("base64") : "";
process.stdout.write("\\x1b]7501;state=" + estado + extra + ":app=claude-code\\x1b\\\\");
process.stdout.write("agente falso: " + estado + "\\r\\n");
setInterval(() => {}, 1 << 30);
`;

describe.skipIf(!temBancadaDeJanela())("a sala do escritório antigo no plugin, na janela isolada", () => {
  let nucleo: NucleoIsolado;
  let j: Janela;
  const raiz = mkdtempSync(join(process.env.XDG_RUNTIME_DIR || tmpdir(), "as-esc-cena-"));
  const capturas = process.env.AS_CAPTURAS || join(raiz, "capturas");
  mkdirSync(capturas, { recursive: true });
  const capturar = (nome: string) => j.captura(join(capturas, `${nome}.png`));
  const semErro = async () => expect((await j.status()).errors).toEqual([]);
  const temOverlay = async () => (await j.status()).overlays.length > 0;
  const centro = (): string | null => {
    try {
      const a = JSON.parse(readFileSync(join(j.casa, "layouts/.state/agentshift-mod.json"), "utf8"))?.nodes?.centro?.active;
      if (typeof a === "string") return a;
    } catch {
      // sem clique ainda
    }
    return "main";
  };
  let vivos: string[] = [];
  const mesas = (): Record<string, number> => JSON.parse(readFileSync(join(j.casa, "shared.json"), "utf8"))["agentshift-escritorio.assentos"]?.desk ?? {};
  // claro ou escuro pelo `appearance` do settings.json da casa (o herdr-app relê o arquivo; o `app.theme` só troca a
  // metade do tema do tom que já está à mostra)
  const aparencia = async (tom: "light" | "dark") => {
    const arq = join(j.casa, "settings.json");
    const atual = existsSync(arq) ? JSON.parse(readFileSync(arq, "utf8")) : {};
    writeFileSync(arq, JSON.stringify({ ...atual, appearance: tom }, null, 2) + "\n");
    await dorme(1500);
  };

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
        instalarPlugins({ casa, nomes: ["escritorio"] });
        writeFileSync(join(casa, "bin-falso", "claude"), readFileSync(join(bin, "claude")));
        const sh = JSON.parse(readFileSync(join(casa, "shared.json"), "utf8"));
        sh["agentshift.pastas"] = { v: 1, atribuicoes: {}, pastas: [
          { id: "p-loja", nome: "Loja", cor: "ansi2", dobrada: false, regras: [{ tipo: "caminho", caminho: join(raiz, "loja"), maquina: null }] },
          { id: "p-blog", nome: "Blog", cor: "ansi4", dobrada: false, regras: [{ tipo: "caminho", caminho: join(raiz, "blog"), maquina: null }] },
        ] };
        sh["agentshift.escopo"] = { v: 1, escopo: null, ultimo: {} };
        writeFileSync(join(casa, "shared.json"), JSON.stringify(sh));
      },
    });
    await j.fazer("layout.switch", { name: "agentshift-mod" });
    await ate(async () => (await j.status()).layout === "agentshift-mod", 10_000, "o layout agentshift-mod");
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
    vivos = JSON.parse((await nucleo.hc(["ls", "--json"])).stdout).terminals.map((t: any) => t.address);
  }, 120_000);
  afterAll(async () => {
    await j?.fechar();
    await nucleo?.parar();
    rmSync(raiz, { recursive: true, force: true });
  });

  it("o plugin traz a arte, as fontes e as licenças do escritório antigo e passa no check", async () => {
    const pasta = join(j.casa, "mods/agentshift-escritorio");
    for (const f of ["art/light/room.svg", "art/dark/room.svg", "art/light/people/0-wave.svg", "art/fx/say-needs.svg", "fonts/Nunito-Bold.ttf", "fonts/OFL.txt", "LICENSE-herdr-cozy-office"])
      expect(existsSync(join(pasta, f)), f).toBe(true);
    const r = await j.conferirMod(pasta);
    expect(r.stdout + r.stderr).toContain("check passed");
  });

  it("a sala no centro, tema claro: as dez pessoas com mesa, uma ilha por espaço (0, 1 e 2), sem erro; captura das placas e falas", async () => {
    await aparencia("light");
    await j.fazer("agentshift.topo.centro:escritorio");
    await ate(() => centro() === "escritorio", 5000, "o centro no escritório");
    await dorme(1500);
    await capturar("cena-1-centro-claro");
    await semErro();
    expect(Object.keys(mesas()).sort()).toEqual([...vivos].sort());
    expect(new Set(Object.values(mesas()).map((n) => Math.floor(n / 4)))).toEqual(new Set([0, 1, 2]));
  });

  it("tema escuro: a troca de aparência não dá erro na janela nem troca ninguém de mesa; captura da arte escura", async () => {
    const antes = mesas();
    await aparencia("dark");
    await capturar("cena-2-centro-escuro");
    await semErro();
    expect(mesas()).toEqual(antes);
  });

  it("a janela flutuante abre (só ela nos overlays) e segue sem erro nos dois tons; o × a fecha e o modo volta a centro", async () => {
    await j.clicarEm(829, 73); // o botão de modo (⇱), na faixa do escritório
    await ate(temOverlay, 5000, "a janela flutuante");
    await dorme(1500);
    expect((await j.status()).overlays).toEqual(["agentshift-escritorio"]);
    await capturar("cena-3-janela-escura");
    await aparencia("light");
    await capturar("cena-4-janela-clara");
    await semErro();
    await j.clicarEm(856, 279); // o × da janela (tamanho M, no meio da janela do app)
    await ate(async () => !(await temOverlay()), 5000, "a janela fechar");
    expect(JSON.parse(readFileSync(join(j.casa, "shared.json"), "utf8"))["agentshift-escritorio.modo"]).toBe("centro");
  });

  it("digitar uma busca que não acha ninguém não dá erro nem troca ninguém de mesa; captura da pílula", async () => {
    const antes = mesas();
    await j.fazer("agentshift.topo.centro:escritorio");
    await ate(() => centro() === "escritorio", 5000, "o centro no escritório");
    await dorme(800);
    await j.clicarEm(560, 700); // o chão da sala (foca o escritório)
    for (const letra of "zzz") await j.teclar(letra);
    await dorme(800);
    await capturar("cena-5-busca-vazia");
    expect(mesas()).toEqual(antes);
    await j.teclar("escape");
    await semErro();
  });

  it("vazia (todos os agentes fechados): o mapa de mesas esvazia e a janela fica sem erro; captura da sala cinza e da pílula", async () => {
    for (const t of vivos) await nucleo.hc(["kill", t, "--json"]);
    await ate(async () => JSON.parse((await nucleo.hc(["ls", "--json"])).stdout).terminals.length === 0, 15_000, "os agentes fecharem");
    await dorme(1500);
    // fechar o último terminal de um espaço pode devolver o centro ao main: a ação do topo alterna, então só se preciso
    if (centro() !== "escritorio") await j.fazer("agentshift.topo.centro:escritorio");
    await ate(() => centro() === "escritorio", 5000, "o centro no escritório");
    await dorme(1500);
    await capturar("cena-6-vazia");
    await semErro();
    expect(mesas()).toEqual({});
  });
});
