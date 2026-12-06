// Prova, na janela de verdade (display virtual, core isolado), que a vista relê sozinha quando a vigia de pasta avisa.
// O aviso da vigia chega fora de qualquer chamada da plataforma: o `cx` guardado de uma chamada anterior já morreu ali
// ("cx is no longer valid", só no log do app). A vista acorda pelo despertador (lib/despertador.js), que usa o `cx` de
// uma tarefa viva. Medido aqui: o `cx` do `init` guardado ainda funciona no aviso (é um contexto assíncrono), mas o do
// `render` não (a leitora do Git guardava o do render: o aviso quebrava e o painel não relia). Aqui: num repositório
// descartável, um arquivo nasce por fora e as janelas Git e Arquivos o mostram sem clique nenhum; o log do app não tem
// o erro. AS_CAPTURAS=<pasta> guarda as capturas.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { instalar } from "../../instalar.ts";
import { abrirJanela, temBancadaDeJanela, type Janela } from "./app.ts";
import { nucleoIsolado, type NucleoIsolado } from "./nucleo.ts";
import { lerPng, type Imagem } from "./png.ts";

const dorme = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const CX_VENCIDO = /no longer valid/;
const PRAZO_MS = 3000;

/** Uma assinatura dos pixels de um retângulo (para saber se a vista redesenhou com outra coisa ali). */
function assinatura(img: Imagem, x0: number, y0: number, x1: number, y1: number): string {
  let h = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const [r, g, b] = img.pixel(x, y);
      h = (Math.imul(h, 31) + r * 65536 + g * 256 + b) | 0;
    }
  }
  return String(h);
}

describe.skipIf(!temBancadaDeJanela())("vigia de pasta na janela isolada: a vista relê sem clique", () => {
  let nucleo: NucleoIsolado;
  let j: Janela;
  const raiz = mkdtempSync(join(process.env.XDG_RUNTIME_DIR || tmpdir(), "as-vigia-"));
  const pasta = join(raiz, "projeto");
  mkdirSync(pasta, { recursive: true });
  execFileSync("git", ["init", "-q", "-b", "main", pasta]);
  writeFileSync(join(pasta, "LEIAME.md"), "# projeto\n");
  execFileSync("git", ["-C", pasta, "add", "."]);
  execFileSync("git", ["-C", pasta, "-c", "user.email=t@x", "-c", "user.name=t", "commit", "-qm", "início"]);
  const capturas = process.env.AS_CAPTURAS || join(raiz, "capturas");
  mkdirSync(capturas, { recursive: true });
  const capturar = async (nome: string) => lerPng(await j.captura(join(capturas, `${nome}.png`)));
  const errosDeCx = () => j.log().split("\n").filter((l) => CX_VENCIDO.test(l));

  /**
   * Mostra a janela `janela` do painel, confere que a lista dela está parada, faz um arquivo nascer na pasta por fora
   * e espera a lista redesenhar, sem clique nem tecla.
   */
  async function nasceEAparece(janela: string, arquivo: string) {
    await j.fazer("layout.select", { stack: "janelas", child: janela });
    await dorme(1500); // o primeiro desenho aloca a vigia e lê
    const antes = await capturar(`vigia-${janela}-antes`);
    // A lista da janela (painel da direita, abaixo do cabeçalho).
    const area = [Math.round(antes.largura * 0.72), 130, antes.largura - 30, 330] as const;
    const assinaturaAntes = assinatura(antes, ...area);
    await dorme(1000);
    expect(assinatura(await capturar(`vigia-${janela}-parada`), ...area), "a lista mudou sozinha, sem o arquivo").toBe(assinaturaAntes);

    // Prazo curto de propósito: com o `cx` vencido o aviso quebra calado (o alocador engole o erro do dono) e a lista
    // só reaparecia certa quando outra coisa redesenhava a cópia, ~8 s depois (medido com a leitora antiga).
    writeFileSync(join(pasta, arquivo), "oi\n");
    const inicio = Date.now();
    let mudou = false;
    while (!mudou && Date.now() - inicio < PRAZO_MS) {
      await dorme(200);
      mudou = assinatura(await capturar(`vigia-${janela}-depois`), ...area) !== assinaturaAntes;
    }
    expect(errosDeCx(), "o log do app tem 'cx is no longer valid'").toEqual([]);
    expect(mudou, `a janela ${janela} não redesenhou em ${PRAZO_MS} ms depois de o arquivo nascer`).toBe(true);
    expect((await j.status()).errors).toEqual([]);
  }

  beforeAll(async () => {
    nucleo = await nucleoIsolado();
    j = await abrirJanela({ nucleo, preparar: (casa) => void instalar({ casa }) });
    await j.fazer("layout.switch", { name: "agentshift-mod" });
    for (let i = 0; i < 100 && (await j.status()).layout !== "agentshift-mod"; i++) await dorme(100);
    await j.fazer("space.new", { name: "projeto", folder: pasta });
  });
  afterAll(async () => {
    await j?.fechar();
    await nucleo?.parar();
    if (!process.env.AS_MANTER) rmSync(raiz, { recursive: true, force: true });
  });

  it("um arquivo criado por fora aparece na janela Git sem clique (a leitora acorda pelo despertador)", async () => {
    expect(errosDeCx()).toEqual([]);
    await nasceEAparece("git", "nasceu-no-git.txt");
  });

  it("e na janela Arquivos também", async () => {
    await nasceEAparece("arquivos", "nasceu-nos-arquivos.txt");
  });
});
