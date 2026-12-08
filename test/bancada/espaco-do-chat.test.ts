// Medição do portão da spec `docs/specs/espaco-do-chat` (HERDR-115): a janela adota pelo rótulo um terminal que nasceu
// em segundo plano (`hc run --bg`, sem painel) quando ele ganha `herdr.space`/`herdr.tab` DEPOIS de nascer, com o foco
// em outro espaço? E um que já tem painel, depois do `terminal.park`? Só mede e registra (AS_MEDIR_LOG=<arquivo> grava o
// que viu); as asserções são o mínimo para o teste falhar se a medição não rodou.
import { appendFileSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { instalar } from "../../instalar.ts";
import { abrirJanela, temBancadaDeJanela, type Janela } from "./app.ts";
import { nucleoIsolado, type NucleoIsolado } from "./nucleo.ts";

const dorme = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const ate = async (f: () => Promise<boolean> | boolean, ms: number) => {
  const limite = Date.now() + ms;
  while (Date.now() < limite) {
    if (await f()) return true;
    await dorme(250);
  }
  return false;
};

it.skipIf(!temBancadaDeJanela())("espaço do chat: rótulo herdr.space/herdr.tab depois do nascimento", { timeout: 180_000 }, async () => {
  const raiz = mkdtempSync(join(process.env.XDG_RUNTIME_DIR || tmpdir(), "as-ec-"));
  const capturas = process.env.AS_CAPTURAS || join(raiz, "capturas");
  mkdirSync(capturas, { recursive: true });
  const nota = (o: unknown) => {
    const linha = JSON.stringify(o);
    console.log(linha);
    if (process.env.AS_MEDIR_LOG) appendFileSync(process.env.AS_MEDIR_LOG, linha + "\n");
  };
  let nucleo: NucleoIsolado | undefined;
  let j: Janela | undefined;
  try {
    const pa = join(raiz, "a");
    const pb = join(raiz, "b");
    mkdirSync(pa);
    mkdirSync(pb);
    nucleo = await nucleoIsolado({});
    j = await abrirJanela({ nucleo, preparar: (casa) => { instalar({ casa }); } });
    await j.fazer("space.new", { name: "A", folder: pa });
    await j.fazer("space.new", { name: "B", folder: pb });
    const ls = () => j!.ls();
    const espaco = async (nome: string) => (await ls()).spaces.find((s: any) => s.name === nome);
    const A = await espaco("A");
    const B = await espaco("B");
    expect(A?.id).toBeTruthy();
    expect(B?.id).toBeTruthy();
    await j.fazer("space.select", { id: B.id });
    await ate(async () => (await j!.status()).space === B.id, 5000);
    nota({ passo: "inicio", A: A.id, B: B.id, status: await j.status() });

    // 1. Nasce em segundo plano, sem painel; depois ganha os rótulos de A com o foco em B.
    const r = await nucleo.hc(["run", "--bg", "--json", "--name", "medido", "--cwd", pa, "--", "sh", "-c", "exec sleep 600"]);
    nota({ passo: "run", code: r.code, out: r.stdout.trim(), err: r.stderr.trim() });
    const t = JSON.parse(r.stdout).address as string;
    await dorme(1500);
    const ondeEsta = async () => {
      const l = await ls();
      for (const s of l.spaces) for (const tab of s.tabs ?? []) if ((tab.terminals ?? []).some((x: any) => x.terminal === t)) return { espaco: s.name, aba: tab.id, nomeDaAba: tab.name ?? null };
      return null;
    };
    nota({ passo: "antes-do-rotulo", onde: await ondeEsta() });
    const novaAba = `tbec${Date.now().toString(36)}`;
    const lb = await nucleo.hc(["label", t, `herdr.space=${A.id}`, `herdr.tab=${novaAba}`]);
    nota({ passo: "label-A", code: lb.code, out: lb.stdout.trim(), err: lb.stderr.trim(), aba: novaAba });
    const adotou = await ate(async () => (await ondeEsta())?.espaco === "A", 15_000);
    const st1 = await j.status();
    const get1 = JSON.parse((await nucleo.hc(["get", t, "--json"])).stdout);
    nota({ passo: "depois-do-rotulo", adotou, onde: await ondeEsta(), foco: { space: st1.space, tab: st1.tab }, focoFicouEmB: st1.space === B.id, keep: get1.keep ?? null, labels: get1.labels, errors: st1.errors });
    await j.captura(join(capturas, "ec-1-rotulo.png"));

    // 2. Com painel: park e rótulo de B (o foco continua em B; depois testa com o foco em A).
    await j.fazer("space.select", { id: A.id });
    await ate(async () => (await j!.status()).space === A.id, 5000);
    if (adotou) {
      const pk = await j.fazer("terminal.park", { terminal: t }).catch((e) => `erro: ${e.message}`);
      await dorme(1500);
      nota({ passo: "park", saida: pk, onde: await ondeEsta() });
    }
    const outraAba = `tbec${(Date.now() + 1).toString(36)}`;
    const lb2 = await nucleo.hc(["label", t, `herdr.space=${B.id}`, `herdr.tab=${outraAba}`]);
    nota({ passo: "label-B", code: lb2.code, err: lb2.stderr.trim() });
    const moveu = await ate(async () => (await ondeEsta())?.espaco === "B", 15_000);
    const st2 = await j.status();
    nota({ passo: "depois-do-park-e-rotulo", moveu, onde: await ondeEsta(), focoFicouEmA: st2.space === A.id, errors: st2.errors });

    // 3. Trocar o rótulo SEM park, com painel: move ou duplica?
    const terceira = `tbec${(Date.now() + 2).toString(36)}`;
    await nucleo.hc(["label", t, `herdr.space=${A.id}`, `herdr.tab=${terceira}`]);
    const semPark = await ate(async () => (await ondeEsta())?.espaco === "A", 10_000);
    const vezes = (await ls()).spaces.flatMap((s: any) => (s.tabs ?? []).flatMap((tab: any) => (tab.terminals ?? []).filter((x: any) => x.terminal === t).map(() => s.name)));
    nota({ passo: "rotulo-sem-park", moveu: semPark, ondeAparece: vezes });
    await j.captura(join(capturas, "ec-3-sem-park.png"));

    // 4. Park e rótulo em seguida, sem esperar o park terminar (`pending: true`): corre?
    await j.fazer("terminal.park", { terminal: t });
    const quarta = `tbec${(Date.now() + 3).toString(36)}`;
    await nucleo.hc(["label", t, `herdr.space=${A.id}`, `herdr.tab=${quarta}`]);
    const imediato = await ate(async () => (await ondeEsta())?.espaco === "A", 10_000);
    nota({ passo: "park-e-rotulo-imediato", moveu: imediato, onde: await ondeEsta() });

    // 5. O nome da aba adotada: tab.rename pelo id que o mod deu.
    if (imediato) {
      await j.fazer("tab.rename", { id: quarta, name: "medido" }).catch((e) => nota({ passo: "rename-erro", e: e.message }));
      await dorme(800);
      nota({ passo: "rename", onde: await ondeEsta() });
    }
    nota({ passo: "log", erros: j.log().split("\n").filter((l) => /error|erro|warn/i.test(l)).slice(-20) });
    expect(r.code).toBe(0);
  } finally {
    await j?.fechar();
    await nucleo?.parar();
    if (!process.env.AS_MANTER) rmSync(raiz, { recursive: true, force: true });
  }
});
