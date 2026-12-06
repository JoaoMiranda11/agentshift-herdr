// Ajustes da primeira conferência (2026-12-05) na janela isolada: o cabeçalho da barra com o logo jsmd e as setas, o
// menu do `+` do escopo (Nova pasta / Novo espaço), as setas no topo só com a barra escondida, a marca de "trabalhando"
// girando e o ícone da DeepSeek na vista Contas. AS_CAPTURAS=<pasta> guarda as capturas lá.
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { instalar, instalarPlugins } from "../../instalar.ts";
import { abrirJanela, temBancadaDeJanela, type Janela } from "./app.ts";
import { lerPng } from "./png.ts";
import { nucleoIsolado, type NucleoIsolado } from "./nucleo.ts";

const dorme = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
/** Um agente falso pelo caminho absoluto do sh: título e estado pelo OSC, e fica parado. */
const falso = (titulo: string, estado: string) => [
  "/bin/sh", "-c", `printf '\\033]2;%s\\007\\033]7501;state=%s:app=claude-code\\007' "$1" "$2"; exec sleep 600`, "falso", titulo, estado,
];
/** O `+` ao lado de "Todas as pastas" (barra de 240 px depois da borda de 5 px). */
const CRIAR = { x: 220, y: 66 };
/** A seta de voltar no cabeçalho da barra, logo depois do logo. */
const VOLTAR = { x: 63, y: 20 };

describe.skipIf(!temBancadaDeJanela())("ajustes de 2026-12-05 na janela isolada", () => {
  let nucleo: NucleoIsolado;
  let j: Janela;
  const raiz = mkdtempSync(join(process.env.XDG_RUNTIME_DIR || tmpdir(), "as-aj-"));
  const capturas = process.env.AS_CAPTURAS || join(raiz, "capturas");
  mkdirSync(capturas, { recursive: true });
  const capturar = (nome: string) => j.captura(join(capturas, `${nome}.png`));
  const overlays = async () => (await j.status()).overlays.length;
  const semErro = async () => expect((await j.status()).errors).toEqual([]);

  beforeAll(async () => {
    nucleo = await nucleoIsolado({});
    j = await abrirJanela({ nucleo, preparar: (casa) => {
      instalar({ casa });
      instalarPlugins({ casa, nomes: ["codex", "deepseek"] }); // o Codex tem ícone do herdr-app; a DeepSeek, o do plugin
    } });
    await j.fazer("layout.switch", { name: "agentshift-mod" });
    for (let i = 0; i < 100 && (await j.status()).layout !== "agentshift-mod"; i++) await dorme(100);
    mkdirSync(join(raiz, "loja"));
    await j.fazer("space.new", { name: "loja", folder: join(raiz, "loja"), argv: falso("Carrinho", "working") });
    await j.fazer("tab.new", { focus: false, argv: falso("Frete", "working") });
    await dorme(2500);
  }, 90_000);
  afterAll(async () => {
    await j?.fechar();
    await nucleo?.parar();
    rmSync(raiz, { recursive: true, force: true });
  });

  it("o cabeçalho da barra e o topo desenham sem erro; a marca de trabalhando gira (duas capturas diferem só nela)", async () => {
    const a = await capturar("ajustes-barra-e-topo");
    await dorme(300);
    const b = await capturar("ajustes-barra-e-topo-2");
    await semErro();
    // O giro: a faixa das abas no topo muda entre as duas capturas (a marca dentro da pílula); o cabeçalho da barra não.
    const [pa, pb] = [lerPng(a), lerPng(b)];
    const difere = (x0: number, y0: number, x1: number, y1: number) => {
      let n = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (pa.pixel(x, y).join() !== pb.pixel(x, y).join()) n++;
      return n;
    };
    expect(difere(250, 6, 900, 38)).toBeGreaterThan(0);
    expect(difere(5, 0, 245, 44)).toBe(0);
  });

  it("a seta de voltar do cabeçalho da barra pede ao topo, que volta ao terminal anterior", async () => {
    await j.fazer("agent.select", { index: 2 });
    await dorme(600);
    const segundo = (await j.status()).agent;
    await j.fazer("agent.select", { index: 1 });
    await dorme(600);
    const primeiro = (await j.status()).agent;
    expect(primeiro).not.toBe(segundo);
    await j.clicarEm(VOLTAR.x, VOLTAR.y);
    await expect.poll(async () => (await j.status()).agent, { timeout: 5000 }).toBe(segundo);
    await capturar("ajustes-depois-de-voltar");
    await semErro();
  });

  it("o + ao lado de Todas as pastas abre o menu Criar", async () => {
    await j.clicarEm(CRIAR.x, CRIAR.y);
    await expect.poll(overlays).toBe(1);
    await dorme(500);
    await capturar("ajustes-menu-criar");
    await semErro();
    await j.teclar("escape");
    await expect.poll(overlays).toBe(0);
  });

  it("com a barra escondida, voltar e avançar aparecem no topo, ao lado do botão da barra; com ela à mostra, não", async () => {
    const visivel = lerPng(await capturar("ajustes-barra-visivel"));
    await j.fazer("layout.hide", { id: "sidebar" });
    await dorme(800);
    const escondida = lerPng(await capturar("ajustes-barra-escondida"));
    await semErro();
    await j.fazer("layout.show", { id: "sidebar" });
    await dorme(500);
    // Na linha y=12 do topo, o primeiro desenho depois do começo do topo é o monograma do espaço (o botão da barra e as
    // setas não chegam tão alto). À mostra, o topo começa em 245 e o monograma vem logo depois do botão da barra; com a
    // barra escondida, o topo começa em 5 e as setas (2 × 26 px e o vão) empurram o monograma uns 60 px.
    const primeiroDesenho = (im: ReturnType<typeof lerPng>, x0: number) => {
      const fundo = im.pixel(x0, 12).join();
      for (let x = x0; x < 700; x++) if (im.pixel(x, 12).join() !== fundo) return x;
      return -1;
    };
    const deslocamento = (primeiroDesenho(escondida, 8) - 5) - (primeiroDesenho(visivel, 250) - 245);
    expect(deslocamento).toBeGreaterThanOrEqual(50);
    expect(deslocamento).toBeLessThanOrEqual(70);
    // e onde as setas ficam (depois do botão da barra), há desenho: os dois chevrons
    let desenho = 0;
    const fundo = escondida.pixel(50, 40).join();
    for (let y = 10; y < 32; y++) for (let x = 50; x < 100; x++) if (escondida.pixel(x, y).join() !== fundo) desenho++;
    expect(desenho).toBeGreaterThan(20);
  });

  it("a vista Contas mostra o ícone da DeepSeek (a baleia azul da LobeHub, não o monograma cheio)", async () => {
    await j.fazer("agentshift.topo.janela:contas");
    await dorme(2500);
    const c = lerPng(await capturar("ajustes-contas"));
    await semErro();
    // A linha da DeepSeek é a terceira (Claude, Codex, DeepSeek); o ícone de 16 px fica em x 918–934. A baleia tem o
    // azul #4D6BFE em parte da caixa; um monograma seria um quadrado cheio (quase toda a caixa da mesma cor).
    let azul = 0;
    let total = 0;
    for (let y = 199; y < 218; y++) for (let x = 916; x < 936; x++) {
      total++;
      const [r, g, b] = c.pixel(x, y);
      if (Math.abs(r - 77) < 40 && Math.abs(g - 107) < 40 && Math.abs(b - 254) < 40) azul++;
    }
    expect(azul).toBeGreaterThan(30);
    expect(azul / total).toBeLessThan(0.5);
  });
});
