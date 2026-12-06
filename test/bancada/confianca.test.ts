// O codex parado no diálogo de confiança da pasta (D77), com o codex FALSO (`test/fixtures/codex/codex-falso.mjs`, no
// PATH do core como `codex`), que imita a tela e os estados medidos no de verdade (pesquisa 6.12).
// 1. Só o core isolado: o falso se comporta como o medido (sem estado no diálogo, a tela reconhecida, Enter confia,
//    `working` → `idle` com o turno andando sozinho para 1, e um turno depois disso).
// 2. A janela isolada: o mod acha o diálogo pela tela, o item aparece em "Precisa de você" com "Confiar", e o clique
//    responde; o trabalhador em segundo plano (o do gestor) aparece com o ticket e o épico, e o teste, no papel do
//    gestor, responde pelo `hc keys` como as orientações mandam. AS_CAPTURAS=<pasta> guarda as capturas.
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { instalar, instalarPlugins } from "../../instalar.ts";
import { lerDialogo } from "../../mod/agentshift/plugins/codex/confianca.js";
import { mesclarTeclas, TECLAS } from "../../mod/agentshift/lib/teclas.js";
import { abrirJanela, temBancadaDeJanela, type Janela } from "./app.ts";
import { nucleoIsolado, type NucleoIsolado } from "./nucleo.ts";

const FALSO = join(import.meta.dirname, "../fixtures/codex/codex-falso.mjs");
const dorme = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const ate = async (f: () => Promise<boolean> | boolean, ms = 20_000, oQue = "a condição") => {
  const limite = Date.now() + ms;
  while (!(await f())) {
    if (Date.now() > limite) throw new Error(`${oQue} não chegou a tempo`);
    await dorme(200);
  }
};
const palavra = (st: any) => (typeof st === "string" ? st : st?.state ?? null);

function bancada(nome: string) {
  const raiz = mkdtempSync(join(process.env.XDG_RUNTIME_DIR || tmpdir(), `as-${nome}-`));
  const bin = join(raiz, "bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "codex"), `#!/bin/sh\nexec node ${FALSO} "$@"\n`);
  chmodSync(join(bin, "codex"), 0o755);
  const LOG = join(raiz, "falso.log");
  const eventos = () => (existsSync(LOG) ? readFileSync(LOG, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
  const pasta = (n: string) => {
    const p = join(raiz, n);
    mkdirSync(p, { recursive: true });
    execFileSync("git", ["init", "-q", "-b", "main", p]);
    return p;
  };
  return { raiz, bin, LOG, eventos, pasta };
}

describe("o codex falso imita o medido (só o core isolado)", () => {
  let nucleo: NucleoIsolado;
  const b = bancada("cxf");
  beforeAll(async () => {
    nucleo = await nucleoIsolado({ antesNoPath: [b.bin], extra: { FALSO_LOG: b.LOG, FALSO_DIR: b.raiz } });
  });
  afterAll(async () => {
    await nucleo?.parar();
    rmSync(b.raiz, { recursive: true, force: true });
  });

  it("sem estado no diálogo, a tela reconhecida, Enter confia, working → idle com turno 1, e um turno depois", async () => {
    const wt = b.pasta("wt");
    const get = async () => JSON.parse((await nucleo.hc(["get", "cx", "--json"])).stdout);
    await nucleo.hc(["run", "--bg", "--json", "--name", "cx", "--cwd", wt, "--", "codex", "--no-daemon"]);
    await ate(() => b.eventos().some((e) => e.tipo === "confianca" && e.resposta === "pedida"), 10_000, "o diálogo");
    const tela = JSON.parse((await nucleo.hc(["read", "cx", "--json"])).stdout).text;
    expect(lerDialogo(tela)).toEqual({ teclas: ["enter"], opcao: "Trust and continue" });
    const g = await get();
    expect({ status: g.status, reported: g.reported, turn: g.turn }).toEqual({ status: null, reported: false, turn: 0 });
    const w = JSON.parse((await nucleo.hc(["wait", "cx", "--json", "--timeout", "2"])).stdout);
    expect(w.reason).toBe("timeout");
    await nucleo.hc(["keys", "cx", "enter"]);
    await ate(async () => palavra((await get()).status) === "idle", 10_000, "o idle depois de confiar");
    expect((await get()).turn).toBe(1);
    const s = JSON.parse((await nucleo.hc(["send", "cx", "faça", "--json"])).stdout);
    await ate(async () => (await get()).turn > s.turn && palavra((await get()).status) === "idle", 10_000, "o turno");
    expect(b.eventos().filter((e) => e.tipo === "turno").map((e) => e.msg)).toEqual(["faça"]);
    expect(readFileSync(join(b.raiz, "confiadas"), "utf8")).toContain(wt);
  });
});

describe.skipIf(!temBancadaDeJanela())("o codex no diálogo de confiança na janela isolada", () => {
  let nucleo: NucleoIsolado;
  let j: Janela;
  const b = bancada("cxj");
  const capturas = process.env.AS_CAPTURAS || join(b.raiz, "capturas");
  const loja = b.pasta("loja");
  /** O que o mod publicou em `shared`, pelo arquivo da casa (o app grava a cada mudança). */
  const compartilhado = (chave: string) => {
    try {
      return JSON.parse(readFileSync(join(j.casa, "shared.json"), "utf8"))[chave];
    } catch {
      return undefined;
    }
  };
  const get = async (t: string) => JSON.parse((await nucleo.hc(["get", t, "--json"])).stdout);
  const pedidas = () => b.eventos().filter((e) => e.tipo === "confianca" && e.resposta === "pedida").length;
  const confiadas = () => b.eventos().filter((e) => e.tipo === "confianca" && e.resposta === "sim").length;

  beforeAll(async () => {
    mkdirSync(capturas, { recursive: true });
    nucleo = await nucleoIsolado({ antesNoPath: [b.bin], extra: { FALSO_LOG: b.LOG, FALSO_DIR: b.raiz } });
    j = await abrirJanela({
      nucleo,
      preparar: (casa) => {
        instalar({ casa });
        instalarPlugins({ casa, nomes: ["codex"] }); // o codex e a confiança dele vêm do plugin (D79)
        writeFileSync(join(casa, "keys.json"), mesclarTeclas(null, TECLAS).texto);
        const sh = JSON.parse(readFileSync(join(casa, "shared.json"), "utf8"));
        sh["agentshift.pastas"] = { v: 1, atribuicoes: {}, pastas: [{ id: "p-loja", nome: "Loja", cor: "ansi2", dobrada: false, regras: [{ tipo: "caminho", caminho: b.raiz, maquina: null }] }] };
        sh["agentshift.escopo"] = { v: 1, escopo: null, ultimo: {} };
        writeFileSync(join(casa, "shared.json"), JSON.stringify(sh));
      },
    });
    await j.fazer("layout.switch", { name: "agentshift-mod" });
    await ate(async () => (await j.status()).layout === "agentshift-mod", 10_000, "o layout agentshift-mod");
    await j.fazer("space.new", { name: "loja", folder: loja });
    await dorme(800);
  });
  afterAll(async () => {
    await j?.fechar();
    await nucleo?.parar();
    if (!process.env.AS_MANTER) rmSync(b.raiz, { recursive: true, force: true });
  });

  it("num espaço: o item aparece com Confiar; o clique confia, o codex informa estado e o item some", async () => {
    // pelo caminho inteiro: o `codex` do PATH da janela é o da bancada que sai 127 (app.ts, para a vista Contas)
    await j.fazer("terminal.open", { argv: [join(b.bin, "codex")], folder: loja, name: "codex" });
    await ate(() => pedidas() === 1, 10_000, "o diálogo do codex");
    await ate(() => Object.keys(compartilhado("agentshift.confianca")?.terminais ?? {}).length === 1, 15_000, "o mod achar o diálogo");
    const [terminal] = Object.keys(compartilhado("agentshift.confianca").terminais);
    await ate(() => (compartilhado("agentshift.fila")?.itens ?? []).some((i: any) => i.terminal === terminal && i.tipo === "confianca"), 5000, "o item na fila");
    await dorme(800);
    await j.captura(join(capturas, "confianca-fila.png"));
    expect((await j.status()).errors).toEqual([]);
    // o "Confiar" (coordenadas da captura: a barra à esquerda, "Notificações" colada no rodapé desde a U1)
    await j.clicarEm(Number(process.env.AS_X ?? 169), Number(process.env.AS_Y ?? 799));
    await ate(() => confiadas() === 1, 10_000, "o Enter do Confiar chegar ao codex");
    await ate(async () => palavra((await get(terminal)).status) === "idle", 10_000, "o codex informar estado");
    await ate(() => !(compartilhado("agentshift.fila")?.itens ?? []).some((i: any) => i.terminal === terminal), 10_000, "o item sair da fila");
    expect(compartilhado("agentshift.confianca").terminais).toEqual({});
    await dorme(800);
    await j.captura(join(capturas, "confianca-depois.png"));
    expect(b.eventos().some((e) => e.tipo === "msg-no-dialogo")).toBe(false);
    expect(j.log()).not.toMatch(/error in (click|render)/i);
  });

  it("trabalhador em segundo plano (o do gestor): aparece com o ticket e o épico; o teste, no papel do gestor, lê a tela e responde pelo hc keys", async () => {
    const wt = b.pasta("loja-wt-t1");
    await nucleo.hc(["run", "--bg", "--json", "--name", "w-t1-x-abc", "--label", "agentshift.epico=login", "--label", "agentshift.ticket=t1", "--label", "agentshift.pasta=p-loja", "--cwd", wt, "--", "codex", "--no-daemon"]);
    await ate(() => pedidas() === 2, 10_000, "o diálogo do trabalhador");
    await ate(() => (compartilhado("agentshift.fila")?.itens ?? []).some((i: any) => i.tipo === "confianca" && i.espaco === null), 15_000, "o item do trabalhador na fila");
    // sem espaço, o item leva a pasta do épico (o rótulo): com a pasta em foco ele aparece nela (fatia P)
    expect((compartilhado("agentshift.fila")?.itens ?? []).find((i: any) => i.tipo === "confianca")?.pasta).toBe("p-loja");
    await dorme(800);
    await j.captura(join(capturas, "confianca-segundo-plano.png"));
    // o teste faz o que as orientações mandam o gestor fazer (o gestor de verdade não roda aqui): lê a tela uma vez e
    // aperta a tecla que ela pede
    const tela = JSON.parse((await nucleo.hc(["read", "w-t1-x-abc", "--json"])).stdout).text;
    const d = lerDialogo(tela);
    expect(d?.teclas).toEqual(["enter"]);
    await nucleo.hc(["keys", "w-t1-x-abc", ...d!.teclas]);
    await ate(() => confiadas() === 2, 10_000, "o Enter do gestor");
    await ate(() => !(compartilhado("agentshift.fila")?.itens ?? []).some((i: any) => i.tipo === "confianca"), 10_000, "o item sair da fila");
    expect((await j.status()).errors).toEqual([]);
  });

  it("claude no diálogo (um falso que mostra a tela gravada do de verdade e informa `blocked`): o item é \"confiar na pasta?\", não \"espera você\"", async () => {
    // a tela de `test/fixtures/claude/confianca-2.1.332.txt` (medida, `claude-confianca-real.test.ts`) e o estado que o
    // claude informa nela; o laço mantém o próprio script na frente (é ele o `claude` que o herdr vê)
    const tela = join(import.meta.dirname, "../fixtures/claude/confianca-2.1.332.txt");
    const claude = join(b.bin, "claude");
    writeFileSync(claude, `#!/bin/sh\ncat '${tela}'\nprintf '\\033]7501;state=blocked:kind=permission:app=claude-code\\007'\nwhile :; do sleep 1; done\n`);
    chmodSync(claude, 0o755);
    await j.fazer("terminal.open", { argv: [claude], folder: loja, name: "claude" });
    await ate(() => (compartilhado("agentshift.fila")?.itens ?? []).some((i: any) => i.tipo === "confianca" && i.espaco), 20_000, "o claude como confiança na fila");
    await dorme(800);
    await j.captura(join(capturas, "confianca-claude.png"));
    expect((await j.status()).errors).toEqual([]);
    // sai sem confiar (o falso não lê tecla): o terminal fecha e o item sai da fila
    const item = (compartilhado("agentshift.fila")?.itens ?? []).find((i: any) => i.tipo === "confianca" && i.espaco);
    await nucleo.hc(["kill", item.terminal, "--json"]);
    await ate(() => Object.keys(compartilhado("agentshift.confianca")?.terminais ?? {}).length === 0, 10_000, "a confiança do claude sair");
  });

  it("codex numa pasta já confiada sobe direto: nada na fila", async () => {
    await nucleo.hc(["run", "--bg", "--json", "--name", "cx-ok", "--cwd", loja, "--", "codex"]);
    await ate(async () => palavra((await get("cx-ok")).status) === "idle", 10_000, "o idle do codex confiado");
    await dorme(3000);
    expect(compartilhado("agentshift.confianca")?.terminais ?? {}).toEqual({});
    expect((compartilhado("agentshift.fila")?.itens ?? []).filter((i: any) => i.tipo === "confianca")).toEqual([]);
  });
});
