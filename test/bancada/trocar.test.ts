// Ctrl+Tab e voltar/avançar na janela isolada, com teclas de verdade (XTEST): três agentes falsos (OSC 7501), dois
// numa aba cada do espaço "a" e um no espaço "b". O foco passa por eles; o ctrl-tab abre o seletor com o anterior
// escolhido; o alt-left e o alt-right andam pelo histórico de foco. AS_CAPTURAS=<pasta> guarda `m2-trocar.png`.
//
// MEDIDO aqui (X11 do Xvfb, 2026-12-02): soltar o Ctrl não chega à vista do diálogo (nem `on_modifiers_changed` nem
// `on_key_up`; o `on_key_up` de tecla comum chega). O seletor fica aberto até Enter, clique ou Esc, e o ctrl-tab de
// novo chega ao `topo` (a tecla do layout ganha do `on_key_down` do diálogo), que anda no seletor aberto. O Tab cru é
// do GPUI (passa o foco adiante e o diálogo perde o teclado): o seletor liga Tab e Shift+Tab no próprio contexto.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { instalar } from "../../instalar.ts";
import { mesclarTeclas, TECLAS } from "../../mod/jsmd-herdr/lib/teclas.js";
import { abrirJanela, temBancadaDeJanela, type Janela } from "./app.ts";
import { nucleoIsolado, type NucleoIsolado } from "./nucleo.ts";

const dorme = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const ate = async (f: () => Promise<boolean>, ms = 10_000, oQue = "a condição") => {
  const limite = Date.now() + ms;
  while (!(await f())) {
    if (Date.now() > limite) throw new Error(`${oQue} não chegou a tempo`);
    await dorme(100);
  }
};

describe.skipIf(!temBancadaDeJanela())("Ctrl+Tab e voltar/avançar na janela isolada", () => {
  let nucleo: NucleoIsolado;
  let j: Janela;
  const raiz = mkdtempSync(join(process.env.XDG_RUNTIME_DIR || tmpdir(), "as-trocar-"));
  const capturas = process.env.AS_CAPTURAS || join(raiz, "capturas");
  mkdirSync(capturas, { recursive: true });

  const agente = async () => (await j.status()).agent as string | null;
  const overlays = async () => ((await j.status()).overlays ?? []) as unknown[];
  const esperarAgente = (t: string) => ate(async () => (await agente()) === t, 5000, `o foco em ${t}`);
  const esperarOverlays = (n: number, oQue: string) => ate(async () => (await overlays()).length === n, 5000, oQue);

  beforeAll(async () => {
    nucleo = await nucleoIsolado();
    j = await abrirJanela({
      nucleo,
      preparar: (casa) => {
        instalar({ casa });
        writeFileSync(join(casa, "keys.json"), mesclarTeclas(null, TECLAS).texto);
      },
    });
    await j.fazer("layout.switch", { name: "jsmd-herdr-mod" });
    await ate(async () => (await j.status()).layout === "jsmd-herdr-mod", 10_000, "o layout jsmd-herdr-mod");
    const falso = (n: string) => ["sh", "-c", `printf '\\033]7501;state=idle:app=claude-code\\033\\\\'; echo ${n}; sleep 600`];
    await j.fazer("space.new", { name: "a", folder: raiz, argv: falso("um") }); // t1
    await j.fazer("tab.new", { argv: falso("dois") }); // t2
    await j.fazer("space.new", { name: "b", folder: raiz, argv: falso("tres") }); // t3
    await esperarAgente("t3");
  });
  afterAll(async () => {
    await j?.fechar();
    await nucleo?.parar();
    rmSync(raiz, { recursive: true, force: true });
  });

  it("ctrl-tab abre o seletor no agente anterior; Enter vai a ele", async () => {
    for (const t of ["t1", "t2"]) {
      await j.fazer("agent.focus", { terminal: t });
      await esperarAgente(t);
      await dorme(300); // o topo redesenha e publica o histórico
    }
    // segura o Ctrl como quem escolhe e solta: o soltar não chega ao diálogo (medido), ele continua aberto
    await j.teclarSegurando("ctrl-tab", 800);
    await esperarOverlays(1, "o seletor");
    await dorme(500);
    expect(await overlays()).toHaveLength(1);
    expect(await agente()).toBe("t2");
    await j.captura(join(capturas, "m2-trocar.png"));
    await j.teclar("enter");
    await esperarOverlays(0, "o seletor fechar");
    await esperarAgente("t1");
    expect((await j.status()).errors).toEqual([]);
  });

  it("com o seletor aberto, ctrl-tab e Tab andam e Esc cancela", async () => {
    await dorme(300);
    await j.teclar("ctrl-tab"); // [t1, t2, t3]: t2 escolhido
    await esperarOverlays(1, "o seletor");
    await dorme(300);
    await j.teclar("ctrl-tab"); // t3
    await dorme(300);
    await j.teclar("tab"); // volta ao t1 (com volta)
    await dorme(300);
    await j.teclar("tab"); // t2
    await dorme(300);
    expect(await overlays()).toHaveLength(1); // o Tab não tirou o teclado do diálogo
    await j.teclar("escape");
    await esperarOverlays(0, "o Esc fechar");
    expect(await agente()).toBe("t1");
    await j.teclar("ctrl-tab");
    await esperarOverlays(1, "o seletor de novo");
    await dorme(300);
    await j.teclar("shift-tab"); // t1, onde já está
    await dorme(300);
    await j.teclar("shift-tab"); // t3
    await dorme(300);
    await j.teclar("enter");
    await esperarAgente("t3");
  });

  it("clicar fora fecha o seletor, e o ctrl-tab seguinte abre outro", async () => {
    await dorme(300);
    await j.teclar("ctrl-tab");
    await esperarOverlays(1, "o seletor");
    await j.clicarEm(600, 760);
    await esperarOverlays(0, "o clique fora fechar");
    await j.teclar("ctrl-tab");
    await esperarOverlays(1, "um seletor novo");
    await j.teclar("escape");
    await esperarOverlays(0, "o Esc fechar");
  });

  it("alt-left volta pelos terminais que tiveram o foco e alt-right avança", async () => {
    // histórico agora: t3, t1, t2
    await j.teclar("alt-left");
    await esperarAgente("t1");
    await j.teclar("alt-left");
    await esperarAgente("t2");
    await j.teclar("alt-right");
    await esperarAgente("t1");
    await j.teclar("alt-right");
    await esperarAgente("t3");
    expect((await j.status()).errors).toEqual([]);
  });
});
