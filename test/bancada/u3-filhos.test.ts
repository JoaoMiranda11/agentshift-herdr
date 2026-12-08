// Chats filhos de verdade na janela isolada: o pai num espaço e três filhos abertos por `hc run --bg --parent` (um que
// espera, um de relato pelo rótulo, um que não é agente). Mede o que o calço não mede: o filho em segundo plano não vem
// em `agents()` (pesquisa 6.17) e mesmo assim aparece sob o pai e em Notificações; promover pelo botão dá uma aba ao
// filho no espaço do pai (rótulos `herdr.space`/`herdr.tab`, HERDR-115) e o botão direito na linha dele, já promovida,
// o devolve (`terminal.park`). AS_CAPTURAS guarda as capturas. As coordenadas saem delas (janela sem gerenciador);
// AS_U3=<json> troca sem editar o teste.
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { instalar } from "../../instalar.ts";
import { abrirJanela, temBancadaDeJanela, type Janela } from "./app.ts";
import { nucleoIsolado, type NucleoIsolado } from "./nucleo.ts";

const fixtures = join(import.meta.dirname, "../fixtures/u0");
const P = { promoverX: 209, filhoY: 188, promovidoX: 110, promovidoY: 239, voltarX: 183, voltarY: 295, ...JSON.parse(process.env.AS_U3 ?? "{}") };

const preparar = (casa: string) => {
  instalar({ casa });
  const sonda = join(casa, "mods/sonda-u0");
  mkdirSync(sonda);
  writeFileSync(join(sonda, "mod.json"), JSON.stringify({ place: "none", title: "Sonda" }));
  copyFileSync(join(fixtures, "sonda.js"), join(sonda, "main.js"));
  for (const lib of ["publicar.js", "igual.js"]) copyFileSync(join(casa, "mods/jsmd-herdr/lib", lib), join(sonda, lib));
  const layout = join(casa, "layouts/jsmd-herdr-mod.json");
  const arvore = JSON.parse(readFileSync(layout, "utf8"));
  arvore.children.push({ id: "sonda-u0", type: "block", size: { px: 1 }, content: { mod: "sonda-u0" } });
  writeFileSync(layout, JSON.stringify(arvore));
};

const guardado = (j: Janela) => JSON.parse(readFileSync(join(j.casa, "shared.json"), "utf8"));
const falso = (titulo: string, estado: string) => [
  "sh", "-c", `printf '\\033]2;%s\\007' "$1"; printf '\\033]7501;state=%s:app=claude-code\\007' "$2"; exec sleep 600`, "falso", titulo, estado,
];
const dorme = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

it.skipIf(!temBancadaDeJanela())("filhos sob o pai, o que espera em Notificações; promover dá aba e voltar a devolve", async () => {
  const raiz = mkdtempSync(join(process.env.XDG_RUNTIME_DIR || tmpdir(), "as-u3-"));
  const capturas = process.env.AS_CAPTURAS || join(raiz, "capturas");
  mkdirSync(capturas, { recursive: true });
  let nucleo: NucleoIsolado | undefined;
  let j: Janela | undefined;
  try {
    const pasta = join(raiz, "loja");
    mkdirSync(pasta);
    nucleo = await nucleoIsolado({});
    j = await abrirJanela({ nucleo, preparar });
    await j.fazer("layout.switch", { name: "jsmd-herdr-mod" });
    await expect.poll(async () => (await j!.status()).layout, { timeout: 10_000 }).toBe("jsmd-herdr-mod");
    await j.fazer("space.new", { name: "loja", folder: pasta, argv: falso("[U3-P] Pai", "working") });
    const titulos = () => (guardado(j!)["u0.titulos"] ?? []).map((a: any) => a.agente);
    await expect.poll(titulos, { timeout: 15_000 }).toContain("[U3-P] Pai");
    const pai = (guardado(j)["u0.titulos"] as any[]).find((a) => a.agente === "[U3-P] Pai").terminal;
    const filho = async (nome: string, argv: string[], ...extra: string[]) =>
      JSON.parse((await nucleo!.hc(["run", "--bg", "--json", "--parent", pai, "--name", nome, "--cwd", pasta, ...extra, "--", ...argv])).stdout).address;
    const sub = await filho("sub-um", falso("[U3-S] Sub", "blocked:kind=permission"));
    await filho("relato-um", falso("[U3-R] Relato", "working"), "--label", "jsmd-herdr.papel=relato");
    await filho("mudo", ["sleep", "600"]);

    // o que espera entra em Notificações, no espaço do pai e sem painel (o clique espia)
    await expect.poll(() => guardado(j!)["jsmd-herdr.fila"]?.itens, { timeout: 10_000 })
      .toMatchObject([{ terminal: sub, tipo: "bloqueio", fundo: true }]);
    await dorme(800);
    await j.captura(join(capturas, "u3-filhos.png"));
    expect((await j.status()).errors).toEqual([]);

    // promover pelo botão da linha (aparece com o ponteiro em cima): o filho ganha uma aba
    await j.clicarEm(P.promoverX, P.filhoY);
    await expect.poll(() => guardado(j!)["jsmd-herdr.filhos"], { timeout: 5000 }).toMatchObject({ promovidos: [sub], comPainelNosso: [sub] });
    const abas = async () => ((await j!.ls()).spaces ?? []).find((s: any) => s.name === "loja")?.tabs ?? [];
    const temAba = async () => (await abas()).some((a: any) => a.terminals?.some((x: any) => x.terminal === sub));
    await expect.poll(temAba, { timeout: 10_000 }).toBe(true);
    await dorme(800);
    await j.captura(join(capturas, "u3-promovido.png"));
    expect((await j.status()).errors).toEqual([]);

    // o botão direito na linha do promovido abre o menu; "Voltar a chat filho" devolve ao segundo plano, sob o pai
    await j.clicarEm(P.promovidoX, P.promovidoY, 3);
    await dorme(900);
    await j.captura(join(capturas, "u3-menu-voltar.png"));
    await j.clicarEm(P.voltarX, P.voltarY);
    await expect.poll(() => guardado(j!)["jsmd-herdr.filhos"], { timeout: 5000 }).toMatchObject({ promovidos: [], comPainelNosso: [] });
    await expect.poll(temAba, { timeout: 10_000 }).toBe(false);
    await dorme(800);
    await j.captura(join(capturas, "u3-voltou.png"));
    expect((await j.status()).errors).toEqual([]);
  } finally {
    await j?.fechar();
    await nucleo?.parar();
    rmSync(raiz, { recursive: true, force: true });
  }
}, 120_000);
