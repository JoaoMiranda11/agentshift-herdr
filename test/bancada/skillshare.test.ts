// M5 na janela isolada: o painel oficial do skillshare instalado e removido pelos cliques do gerenciador, pela lista
// permitida. Sem rede: a cópia do AgentShift de onde a casa foi instalada (a "cópia local", D84) é a deste repositório
// com a entrada do skillshare apontando para um repositório git nu local com os mesmos arquivos (a fixture do commit
// fixado): o hash de cada arquivo e o encaixe são os de verdade. O CLI skillshare roda com HOME e XDG descartáveis, e o
// `curl` da janela é um falso que sai com 7 (o painel consulta o GitHub; o herdr-app, as releases dele).
// AS_CAPTURAS=<pasta> guarda as capturas lá.
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FONTE, LISTA_PERMITIDA, instalar } from "../../instalar.ts";
import { faltaDoCartao, linhaDoCartao, procedenciaDoCartao } from "../../mod/agentshift/lib/gerenciador.js";
import { abrirJanela, execsEntre, temBancadaDeJanela, type Janela } from "./app.ts";
import { nucleoIsolado, type NucleoIsolado } from "./nucleo.ts";

const dorme = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const ate = async (f: () => Promise<boolean> | boolean, ms = 10_000, oQue = "a condição") => {
  const limite = Date.now() + ms;
  while (!(await f())) {
    if (Date.now() > limite) throw new Error(`${oQue} não chegou a tempo`);
    await dorme(100);
  }
};
/** O botão do skillshare nas ferramentas do topo (janela de 1280 px: visão geral, painel, ele, Plugins, Configurações). */
const BOTAO = { x: 1198, y: 21 };
const FIXTURE = fileURLToPath(new URL("../fixtures/skillshare-mod", import.meta.url));
const ENTRADA = LISTA_PERMITIDA.find((t) => t.id === "skillshare")!;
const ENV_GIT = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" };
const git = (dir: string, ...args: string[]) => execFileSync("git", ["-C", dir, ...args], { encoding: "utf8", env: ENV_GIT }).trim();
const TEM_STRACE = (() => {
  try {
    execFileSync("sh", ["-c", "command -v strace"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();
const SKILLSHARE = (() => {
  try {
    return execFileSync("sh", ["-c", "command -v skillshare"], { encoding: "utf8" }).trim();
  } catch {
    return "";
  }
})();

describe.skipIf(!temBancadaDeJanela())("o painel do skillshare pelo gerenciador, na janela isolada", () => {
  let nucleo: NucleoIsolado;
  let j: Janela;
  const raiz = mkdtempSync(join(process.env.XDG_RUNTIME_DIR || tmpdir(), "as-ss-"));
  const capturas = process.env.AS_CAPTURAS || join(raiz, "capturas");
  mkdirSync(capturas, { recursive: true });
  const capturar = (nome: string) => j.captura(join(capturas, `${nome}.png`));
  // A medida da pesquisa 6.19 (strace -f de execve no herdr-app): quantos processos a janela lança em cada intervalo.
  const execve = join(raiz, "execve.log");
  const semErro = async () => expect((await j.status()).errors).toEqual([]);
  const textoDoLayout = () => readFileSync(join(j.casa, "layouts/agentshift-mod.json"), "utf8");
  const registroP = () => JSON.parse(readFileSync(join(j.casa, "data/agentshift-mod/plugins.json"), "utf8"));
  const temOverlay = async () => (await j.status()).overlays.length > 0;
  /**
   * O nó skillshare-panel está escondido? Os cliques ficam em `layouts/.state/agentshift-mod.json` (`nodes.<id>.hidden`,
   * pesquisa 6.15.3); sem clique, vale o `hidden` do arquivo do layout.
   */
  const painelEscondido = (): boolean | null => {
    try {
      const h = JSON.parse(readFileSync(join(j.casa, "layouts/.state/agentshift-mod.json"), "utf8"))?.nodes?.["skillshare-panel"]?.hidden;
      if (typeof h === "boolean") return h;
    } catch {
      // sem clique ainda
    }
    const achar = (n: any): any => (n?.id === "skillshare-panel" ? n : (n?.children ?? []).map(achar).find(Boolean));
    const no = achar(JSON.parse(textoDoLayout()));
    return no ? Boolean(no.hidden) : null;
  };
  /** Rola o corpo do diálogo para baixo (roda do mouse: o botão 5 do X), fora da lista de arquivos, que rola sozinha. */
  const rolarODialogo = async (vezes = 12) => {
    for (let i = 0; i < vezes; i++) await (j.clicarEm as (x: number, y: number, b: number) => Promise<void>)(735, 200, 5);
    await dorme(400);
  };
  let layoutAntes = "";
  const copia = join(raiz, "agentshift");
  const nu = join(raiz, "skillshare.git");
  let commitLocal = "";
  let xdgDaBancada = "";

  beforeAll(async () => {
    // o "remoto": a subpasta do commit fixado num repositório nu local
    const trabalho = join(raiz, "remoto-trabalho");
    cpSync(FIXTURE, join(trabalho, ENTRADA.subpasta), { recursive: true });
    git(trabalho, "init", "-q");
    git(trabalho, "add", "-A");
    git(trabalho, "commit", "-qm", "v0.37.1");
    const commit = git(trabalho, "rev-parse", "HEAD");
    commitLocal = commit;
    execFileSync("git", ["clone", "-q", "--bare", trabalho, nu], { env: ENV_GIT });
    // a cópia local do AgentShift: este repositório, com só o repositório e o commit da entrada trocados
    for (const f of ["mod", "layouts", "instalar.ts", "package.json"]) cpSync(join(FONTE, f), join(copia, f), { recursive: true });
    const inst = readFileSync(join(copia, "instalar.ts"), "utf8");
    const trocado = inst.replace(`repositorio: "${ENTRADA.repositorio}"`, `repositorio: "${nu}"`).replace(`commit: "${ENTRADA.commit}"`, `commit: "${commit}"`);
    expect(trocado).not.toBe(inst);
    writeFileSync(join(copia, "instalar.ts"), trocado);
    git(copia, "init", "-q");
    git(copia, "add", "-A");
    git(copia, "commit", "-qm", "cópia local");

    nucleo = await nucleoIsolado();
    // O XDG da bancada (a janela herda o do core isolado): o skillshare init, o painel e a listagem do gerenciador
    // olham a mesma pasta descartável, nunca o ~/.config da pessoa.
    xdgDaBancada = nucleo.env.XDG_CONFIG_HOME;
    expect(xdgDaBancada).toMatch(/\/as-hc-[^/]+\/config$/);
    j = await abrirJanela({
      nucleo,
      ...(TEM_STRACE ? { strace: execve } : {}),
      preparar: (casa) => {
        instalar({ casa, fonte: copia });
        // Sem rede: o painel consulta o GitHub pela release mais nova com o `curl` (pesquisa 6.19.3); aqui ele "não conecta"
        // (sai com 7, como o curl sem rede). O painel acha o curl pelo PATH depois das pastas dele, então este vem antes.
        writeFileSync(join(casa, "bin-falso", "curl"), `#!/bin/sh\necho "$*" >> '${join(casa, "curl.log")}'\nexit 7\n`);
        chmodSync(join(casa, "bin-falso", "curl"), 0o755);
        // o CLI do skillshare procura os agentes no PATH (medido: grok e pi rodaram): aqui eles "não estão instalados"
        for (const programa of ["grok", "pi", "gemini", "opencode", "cursor-agent", "copilot", "qwen", "goose", "amp", "droid"]) {
          writeFileSync(join(casa, "bin-falso", programa), "#!/bin/sh\nexit 127\n");
          chmodSync(join(casa, "bin-falso", programa), 0o755);
        }
        // o CLI do skillshare com HOME e XDG descartáveis (nada das skills de quem roda o teste)
        if (SKILLSHARE) {
          const home = join(casa, "home");
          mkdirSync(join(home, ".local/bin"), { recursive: true });
          symlinkSync(SKILLSHARE, join(home, ".local/bin/skillshare"));
          execFileSync(SKILLSHARE, ["init", "--no-copy", "--no-git", "--no-skill", "--no-targets"], { env: { ...nucleo.env, HOME: home, XDG_CONFIG_HOME: xdgDaBancada }, cwd: home, encoding: "utf8", timeout: 60_000 });
        }
      },
    });
    await j.fazer("layout.switch", { name: "agentshift-mod" });
    await ate(async () => (await j.status()).layout === "agentshift-mod", 10_000, "o layout agentshift-mod");
    await j.fazer("space.new", { name: "loja", folder: raiz });
    await dorme(800);
    layoutAntes = textoDoLayout();
  }, 120_000);
  afterAll(async () => {
    await j?.fechar();
    await nucleo?.parar();
    rmSync(raiz, { recursive: true, force: true });
  });

  it("sem o plugin: nem botão, nem coluna, nem mod na casa", async () => {
    expect(layoutAntes).not.toContain("skillshare");
    expect(existsSync(join(j.casa, "mods/skillshare"))).toBe(false);
    await expect(j.fazer("layout.show", { id: "skillshare-panel" })).rejects.toThrow();
    await capturar("m5-sem-plugin");
    await semErro();
  });

  it("o gerenciador mostra o painel de terceiros com repositório ✓ permitido, commit e hash", async () => {
    await j.fazer("agentshift.topo.config:plugins");
    await ate(temOverlay, 5000, "as configurações");
    await dorme(2500);
    await j.clicarEm(529, 306); // o campo de busca (a origem ocupa sempre duas linhas: não depende do caminho da cópia)
    for (const letra of "skillshare") await j.teclar(letra);
    await dorme(500);
    await capturar("m5-gerenciador-item");
    // O texto do cartão: a listagem que a vista pede ao instalador da cópia local, passada pelas mesmas funções que a vista
    // usa para desenhar o cartão (a captura não dá para ler daqui).
    const listagem = JSON.parse(execFileSync(process.execPath, [join(copia, "instalar.ts"), "--casa", j.casa, "--listar-plugins", "--json"], { encoding: "utf8", env: { ...process.env, ...nucleo.env, HERDR_APP_HOME: j.casa, HOME: join(j.casa, "home"), XDG_CONFIG_HOME: xdgDaBancada, SKILLSHARE_CONFIG: "" } }).trim().split("\n").pop()!);
    const item = listagem.disponiveis.find((p: any) => p.id === "skillshare");
    expect(item).toMatchObject({ nome: "Painel do skillshare", forma: "terceiro", instalado: false });
    expect(procedenciaDoCartao(item)?.texto).toBe(`Repositório: ${nu} ✓ permitido`);
    expect(linhaDoCartao(item, listagem)).toBe(`commit ${commitLocal.slice(0, 7)} · 26 arquivos · hash sha256:${ENTRADA.hash.slice(0, 12)}`);
    expect(faltaDoCartao(item)).toBe(SKILLSHARE ? null : expect.stringContaining("skillshare"));
  });

  it("Instalar… mostra o plano (busca no commit fixado e confere os hashes) antes de gravar; nada muda na casa", async () => {
    await j.clicarEm(1012, 432); // Instalar… no cartão do skillshare, o único da lista filtrada
    await dorme(4000);
    await capturar("m5-gerenciador-plano");
    expect(registroP().plugins.skillshare).toBeUndefined();
    expect(textoDoLayout()).toBe(layoutAntes);
  });

  it("Confirmar instala: o check de verdade passa, o botão entra nas ferramentas do topo (o índice) e a coluna entra escondida", async () => {
    await rolarODialogo();
    await capturar("m5-gerenciador-plano-fim");
    await j.clicarEm(992, 677); // Confirmar e instalar, no fim do diálogo rolado
    await ate(() => Boolean(registroP().plugins.skillshare) && textoDoLayout().includes("skillshare-panel"), 30_000, "o skillshare instalado");
    await dorme(2500);
    await semErro();
    expect(readFileSync(join(j.casa, "mods/agentshift/plugins/indice.js"), "utf8")).toContain('export const MODS = ["skillshare"];');
    expect(readFileSync(join(j.casa, "mods/agentshift/plugins/indice.js"), "utf8")).toContain('"icone":"mods/skillshare/mark.svg"');
    expect(textoDoLayout()).not.toMatch(/topo-linha|skillshare-toggle/); // o botão deles à esquerda saiu (ajustes de 2026-12-05)
    expect(j.log()).not.toMatch(/did not load|no mod folder/);
    await capturar("m5-gerenciador-resultado");
    await j.teclar("escape");
    await ate(async () => !(await temOverlay()), 5000, "as configurações fecharem");
    await dorme(800);
    await capturar("m5-instalado-escondido");
    await semErro();
  }, 90_000);

  it("o nosso botão nas ferramentas (ao lado de Plugins) abre e fecha o painel deles (o nó skillshare-panel), sem erro", async () => {
    expect(painelEscondido()).toBe(true);
    await j.clicarEm(BOTAO.x, BOTAO.y); // o botão do skillshare nas ferramentas do topo, antes de Plugins
    await ate(() => painelEscondido() === false, 5000, "o painel à mostra");
    await dorme(SKILLSHARE ? 12_000 : 4000); // a primeira leitura do CLI
    await capturar("ajustes-skillshare-aberto");
    await semErro();
    // a consulta da release (na primeira batida de 20 s à mostra) passa pelo curl falso, sem rede, e o painel segue sem erro
    await ate(() => /github\.com\/runkids\/skillshare/.test(existsSync(join(j.casa, "curl.log")) ? readFileSync(join(j.casa, "curl.log"), "utf8") : ""), 30_000, "a consulta da release pelo curl falso");
    await semErro();
    await j.clicarEm(BOTAO.x, BOTAO.y);
    await ate(() => painelEscondido() === true, 5000, "o painel escondido de novo");
    await dorme(1000);
    await capturar("ajustes-skillshare-fechado");
    await semErro();
    // a ação genérica do núcleo (a tecla ou a paleta): topo.lado:<coluna>
    await j.fazer("agentshift.topo.lado:skillshare-panel");
    await ate(() => painelEscondido() === false, 5000, "o painel à mostra pela ação");
    await j.fazer("agentshift.topo.lado:skillshare-panel");
    await ate(() => painelEscondido() === true, 5000, "o painel escondido pela ação");
    await semErro();
  }, 90_000);

  it.skipIf(!TEM_STRACE)("escondido pelo nosso botão, o painel deles não lança processo (strace, como na 6.19); à mostra, lê", async () => {
    const janela = async (ms: number) => {
      const de = Date.now();
      await dorme(ms);
      return execsEntre(execve, de, Date.now());
    };
    expect(painelEscondido()).toBe(true);
    await dorme(3000); // o que a última leitura deixou em voo acaba
    const antes = await janela(45_000);
    await j.clicarEm(BOTAO.x, BOTAO.y);
    await ate(() => painelEscondido() === false, 5000, "o painel à mostra");
    const mostrado = await janela(45_000);
    await j.clicarEm(BOTAO.x, BOTAO.y);
    await ate(() => painelEscondido() === true, 5000, "o painel escondido");
    await dorme(3000);
    const depois = await janela(60_000);
    const resumo = (l: string[]) => Object.entries(l.reduce((a: Record<string, number>, p) => ((a[p] = (a[p] ?? 0) + 1), a), {})).map(([p, n]) => `${n} ${p}`).join(", ");
    // a medida vai a um arquivo ao lado das capturas (o relator do vitest não mostra o console de teste que passa)
    writeFileSync(join(capturas, "medida-6.26.txt"), `escondido antes 45 s: ${antes.length} (${resumo(antes)}); à mostra 45 s: ${mostrado.length} (${resumo(mostrado)}); escondido depois 60 s: ${depois.length} (${resumo(depois)})\n`);
    expect(antes).toEqual([]);
    expect(depois).toEqual([]);
    expect(mostrado.length).toBeGreaterThan(0);
    if (SKILLSHARE) expect(mostrado).toContain("skillshare");
    await semErro();
  }, 200_000);

  it("Remover… pelo gerenciador: o layout volta byte a byte, o mod sai da casa e nada dá erro", async () => {
    await j.fazer("agentshift.topo.config:plugins");
    await ate(temOverlay, 5000, "as configurações");
    await dorme(2500);
    await capturar("m5-gerenciador-instalado");
    await j.clicarEm(1007, 471); // Remover… no cartão do skillshare, o primeiro (Instalados), abaixo da faixa "instalado"
    await dorme(2500);
    await capturar("m5-gerenciador-plano-remover");
    await rolarODialogo();
    await capturar("m5-gerenciador-plano-remover-fim");
    await j.clicarEm(992, 677); // Confirmar remoção, no fim do diálogo rolado
    await ate(() => !registroP().plugins.skillshare && !textoDoLayout().includes("skillshare"), 30_000, "o skillshare removido");
    await dorme(2500);
    await semErro();
    expect(textoDoLayout()).toBe(layoutAntes);
    expect(existsSync(join(j.casa, "mods/skillshare"))).toBe(false);
    await j.teclar("escape");
    await ate(async () => !(await temOverlay()), 5000, "as configurações fecharem");
    await dorme(800);
    await capturar("m5-removido");
    await semErro();
  }, 90_000);
});
