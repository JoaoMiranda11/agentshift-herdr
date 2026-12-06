// M1 na janela isolada (display virtual, core isolado): a casa nasce com perfis da H2f no shared (a migração é
// ensaiada numa cópia), o keys.json com a seção do jsmd-herdr, e as teclas são apertadas de verdade (XTEST) com o
// foco no terminal. Um agente falso (OSC 7501) bloqueia para provar a fila, o ctrl-space e o aviso pelo sistema.
// AS_CAPTURAS=<pasta> guarda as capturas lá.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { instalar, instalarPlugins } from "../../instalar.ts";
import { mesclarTeclas, TECLAS } from "../../mod/jsmd-herdr/lib/teclas.js";
import { abrirJanela, temBancadaDeJanela, type Janela } from "./app.ts";
import { nucleoIsolado, type NucleoIsolado } from "./nucleo.ts";
import { lerPng, maiorFaixaLisa } from "./png.ts";

const dorme = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const ate = async (f: () => Promise<boolean>, ms = 10_000, oQue = "a condição") => {
  const limite = Date.now() + ms;
  while (!(await f())) {
    if (Date.now() > limite) throw new Error(`${oQue} não chegou a tempo`);
    await dorme(100);
  }
};

describe.skipIf(!temBancadaDeJanela())("M1 na janela isolada", () => {
  let nucleo: NucleoIsolado;
  let j: Janela;
  const raiz = mkdtempSync(join(process.env.XDG_RUNTIME_DIR || tmpdir(), "as-m1-"));
  const pasta = (n: string) => (mkdirSync(join(raiz, n), { recursive: true }), join(raiz, n));
  const [projA, projB, outros, agente] = ["proj-a", "proj-b", "outros", "agente"].map(pasta);
  const capturas = process.env.AS_CAPTURAS || join(raiz, "capturas");
  mkdirSync(capturas, { recursive: true });

  const espacos = async () => (await j.ls()).spaces as any[];
  const ativo = async () => (await espacos()).find((s) => s.active)?.name ?? null;
  const esperarAtivo = (nome: string) => ate(async () => (await ativo()) === nome, 5000, `o espaço "${nome}" à frente`);
  const capturar = (nome: string) => j.captura(join(capturas, `${nome}.png`));

  beforeAll(async () => {
    nucleo = await nucleoIsolado();
    j = await abrirJanela({
      nucleo,
      preparar: (casa) => {
        instalar({ casa });
        // O layout de uso diário tem a janela Portas e o editor, que são plugins desde a MP-b (o check é o da casa nova;
        // o de verdade roda nos testes do gerenciador).
        instalarPlugins({ casa, nomes: ["portas", "editor"] });
        writeFileSync(join(casa, "keys.json"), mesclarTeclas(null, TECLAS).texto);
        const compartilhado = JSON.parse(readFileSync(join(casa, "shared.json"), "utf8"));
        compartilhado["as-perfis"] = {
          perfis: [
            { id: "projetos", nome: "Projetos", tipo: "grupo", maquina: null, espacos: [JSON.stringify([null, projA])] },
            { id: "local", nome: "Local", tipo: "maquina", maquina: null, espacos: [] },
          ],
          ativo: "projetos",
          ultimo: {},
        };
        writeFileSync(join(casa, "shared.json"), JSON.stringify(compartilhado));
      },
    });
    await j.fazer("layout.switch", { name: "jsmd-herdr-mod" });
    await ate(async () => (await j.status()).layout === "jsmd-herdr-mod", 10_000, "o layout jsmd-herdr-mod");
    for (const [nome, folder] of [["a", projA], ["b", projB], ["c", outros]]) await j.fazer("space.new", { name: nome, folder });
    await esperarAtivo("c");
  });
  afterAll(async () => {
    await j?.fechar();
    await nucleo?.parar();
    rmSync(raiz, { recursive: true, force: true });
  });

  it("sem erro, e as teclas andam na ordem desenhada com o foco no terminal", async () => {
    expect((await j.status()).errors).toEqual([]);
    // "c" nasceu com foco e mora em "Local" (regra de máquina migrada): o escopo seguiu para lá
    await j.teclar("ctrl-alt-a"); // Todas: Projetos (a), depois Local (b, c)
    await j.teclar("alt-1");
    await esperarAtivo("a");
    await j.teclar("alt-3");
    await esperarAtivo("c");
    await j.teclar("ctrl-alt-up");
    await esperarAtivo("b");
    await j.teclar("ctrl-alt-down");
    await esperarAtivo("c");
    await capturar("m1-todas");
  });

  it("o escopo migrado só tem o espaço do grupo; trocar de escopo leva ao espaço dele", async () => {
    await j.teclar("ctrl-alt-a");
    await j.teclar("ctrl-alt-s"); // Todas → Projetos (a primeira pasta, migrada do perfil "projetos")
    await esperarAtivo("a");
    await j.teclar("alt-2"); // Projetos só tem "a": nada acontece
    await dorme(500);
    expect(await ativo()).toBe("a");
    await capturar("m1-escopo-projetos");
    await j.teclar("ctrl-alt-s"); // Projetos → Local: o primeiro dela
    await esperarAtivo("b");
  });

  it("com a barra escondida as teclas continuam valendo", async () => {
    await j.fazer("layout.toggle", { id: "sidebar" });
    await j.teclar("ctrl-alt-a");
    await j.teclar("alt-1");
    await esperarAtivo("a");
    await j.teclar("alt-2");
    await esperarAtivo("b");
    await j.fazer("layout.toggle", { id: "sidebar" });
    expect((await j.status()).errors).toEqual([]);
  });

  it("a visão geral troca com os terminais pela tecla", async () => {
    await j.teclar("ctrl-alt-g");
    await dorme(500);
    expect((await j.status()).errors).toEqual([]);
    await capturar("m1-geral");
    // larga (sem o painel da direita): por estado vira o quadro de quatro raias (ajustes de 2026-12-05)
    await j.fazer("layout.toggle", { id: "painel" });
    await dorme(500);
    expect((await j.status()).errors).toEqual([]);
    await capturar("m1-geral-quadro");
    await j.fazer("layout.toggle", { id: "painel" });
    await dorme(300);
    await j.teclar("ctrl-alt-g");
    await dorme(300);
  });

  it("o diálogo da pasta e o menu do espaço abrem pelo clique", async () => {
    await j.teclar("ctrl-alt-a");
    await dorme(300);
    await j.clicarEm(167, 102); // o ⋯ da primeira pasta (Projetos), com a fila vazia
    await ate(async () => (await j.status()).overlays.length > 0, 5000, "o diálogo da pasta");
    await capturar("m1-dialogo-pasta");
    await j.teclar("escape");
    await ate(async () => (await j.status()).overlays.length === 0, 5000, "o diálogo fechar");
    await j.clicarEm(60, 133, 3); // botão direito no espaço "a"
    await ate(async () => (await j.status()).overlays.length > 0, 5000, "o menu do espaço");
    await capturar("m1-menu-espaco");
    await j.teclar("escape");
    await ate(async () => (await j.status()).overlays.length === 0, 5000, "o menu fechar");
  });

  it("as configurações abrem pela tecla e cada janela do painel desenha", async () => {
    await j.teclar("ctrl-comma");
    await ate(async () => (await j.status()).overlays.length > 0, 5000, "as configurações");
    await capturar("m1-configuracoes");
    await j.teclar("escape");
    await ate(async () => (await j.status()).overlays.length === 0, 5000, "as configurações fecharem");
    for (const janela of ["branches", "worktrees", "arquivos", "contas", "portas", "git"]) {
      await j.fazer("layout.select", { stack: "janelas", child: janela });
      await dorme(600);
      await capturar(`m1-painel-${janela}`);
    }
    expect((await j.status()).errors).toEqual([]);
  });

  it("o + do topo abre o menu de nova aba; um arquivo abre no editor", async () => {
    // O + é o último botão da cápsula de abas, e a cápsula muda de lugar com o que vem antes dela (‹ ›, "pasta ›
    // espaço", nomes). Na linha do meio do topo, a faixa lisa mais longa é o vão entre a cápsula e as ferramentas: o
    // + fica logo antes dela (borda 1 + margem 3 + metade do botão de 26).
    const img = lerPng(await capturar("m1-antes-do-mais"));
    const vao = maiorFaixaLisa(img, 20, 260);
    expect(vao.fim - vao.inicio).toBeGreaterThan(100);
    await j.clicarEm(vao.inicio - 17, 20);
    await ate(async () => (await j.status()).overlays.length > 0, 5000, "o menu +");
    await capturar("m1-menu-novo");
    await j.teclar("escape");
    await ate(async () => (await j.status()).overlays.length === 0, 5000, "o menu fechar");
    writeFileSync(join(projB, "LEIAME.md"), "# Projeto B\n\nUma linha.\n- item\n");
    await j.fazer("tab.new", { mod: "jsmd-herdr-editor", props: { id: "ed-bancada", caminho: join(projB, "LEIAME.md") } });
    await dorme(1200);
    await capturar("m1-editor");
    expect((await j.status()).errors).toEqual([]);
    await j.fazer("tab.close");
  });

  it("agente que bloqueia entra na fila, avisa pelo sistema (janela inativa no Xvfb) e o ctrl-space leva a ele", async () => {
    const antes = j.avisosDoSistema().length;
    const osc = (estado: string) => `printf '\\033]7501;state=${estado}:app=claude-code\\033\\\\'`;
    await j.fazer("space.new", { name: "agente", folder: agente, argv: ["sh", "-c", `${osc("working")}; sleep 3; ${osc("blocked:kind=permission")}; sleep 600`] });
    await j.teclar("ctrl-alt-a");
    await j.teclar("alt-1");
    await esperarAtivo("a");
    await ate(async () => j.avisosDoSistema().length > antes, 15_000, "o aviso pelo sistema");
    const aviso = j.avisosDoSistema().at(-1)!;
    expect(aviso).toContain("--app-name=jsmd-herdr");
    expect(aviso.some((a) => /needs you/i.test(a))).toBe(true);
    await capturar("m1-precisa");
    await j.teclar("ctrl-space");
    await esperarAtivo("agente");
    expect((await j.status()).errors).toEqual([]);
  });
});
