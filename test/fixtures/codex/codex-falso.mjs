#!/usr/bin/env node
// `codex` falso do diálogo de confiança da pasta (D77), sem rede nem custo. Imita o que foi medido no codex 0.173.0
// (pesquisa 6.12, tela em `confianca-0.173.0.txt` ao lado):
//   - pasta não confiada: a abertura ("Ask Codex to do anything") e, ~1 s depois, o diálogo, SEM informar estado nenhum
//     (nenhum OSC 7501: o `hc` o vê sem `status`, sem `reported`, `turn` 0);
//   - "› 1. Trust and continue" já marcada: Enter confia, grava a pasta em `$FALSO_DIR/confiadas` e o codex informa
//     `working` e, ~0,6 s depois, `idle` (o turno anda sozinho para 1, como no de verdade);
//   - seta para baixo marca "2. Back to Agent Command Center"; Enter nela, ou Esc, sai do diálogo sem confiar e fica sem
//     estado (a tela muda);
//   - pasta confiada (está em `$FALSO_DIR/confiadas`): sobe direto, `idle`.
//   - depois de confiar, mensagem colada + Enter é um turno: `working`, registro, `idle`.
// Cada passo vai para `$FALSO_LOG` (uma linha JSON por evento).
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

// O processo da frente se chama `codex`, como o de verdade (o mod olha o `foreground.name` do terminal).
process.title = "codex";
const LOG = process.env.FALSO_LOG;
const DIR = process.env.FALSO_DIR ?? "/nao";
const CONFIADAS = join(DIR, "confiadas");
const eu = process.env.HC_TERMINAL_ID;
const pasta = process.cwd();
const log = (o) => LOG && appendFileSync(LOG, JSON.stringify({ quem: eu, programa: "codex", t: Date.now(), ...o }) + "\n");
const osc = (s) => process.stdout.write(`\x1b]7501;state=${s}:app=codex\x1b\\`);
const limpar = () => process.stdout.write("\x1b[2J\x1b[H");
const tela = (s) => process.stdout.write(String(s).replace(/\r?\n/g, "\r\n"));
const MODELO = readFileSync(join(import.meta.dirname, "confianca-0.173.0.txt"), "utf8");

const confiada = () => existsSync(CONFIADAS) && readFileSync(CONFIADAS, "utf8").split("\n").includes(pasta);
// null: fora do diálogo; 1 ou 2: a opção marcada
let marcada = null;
let confiou = false;

function desenharDialogo() {
  limpar();
  let t = MODELO.split("<pasta>").join(pasta);
  if (marcada === 2) t = t.replace("› 1. Trust and continue", "  1. Trust and continue").replace("  2. Back to Agent Command Center", "› 2. Back to Agent Command Center");
  tela(t);
}
function abertura() {
  limpar();
  tela(`\n  >_ OpenAI Codex (falso)\n     ${pasta}\n\n› Ask Codex to do anything\n\n  ? for shortcuts`);
}
function sairDoDialogo(motivo) {
  marcada = null;
  limpar();
  tela("\n  Agent Command Center (falso)\n");
  log({ tipo: "confianca", resposta: "nao", motivo });
}
function confiar() {
  marcada = null;
  confiou = true;
  appendFileSync(CONFIADAS, `${pasta}\n`);
  log({ tipo: "confianca", resposta: "sim" });
  abertura();
  osc("working");
  setTimeout(() => osc("idle"), 600);
}

let buf = "";
let colado;
process.on("SIGHUP", () => process.exit(0));
process.on("SIGTERM", () => process.exit(0));
if (process.stdin.isTTY) process.stdin.setRawMode(true);
process.stdout.write("\x1b[?2004h");
process.stdin.setEncoding("utf8");
process.stdin.on("data", (d) => {
  buf += d;
  for (;;) {
    if (buf.startsWith("\x1b[200~")) {
      const f = buf.indexOf("\x1b[201~");
      if (f < 0) return;
      colado = (colado ?? "") + buf.slice(6, f);
      buf = buf.slice(f + 6);
      continue;
    }
    if (buf.startsWith("\x1b")) {
      const m = /^\x1b(\[[0-9;?]*[A-Za-z~]|O[A-Za-z]|.)?/.exec(buf);
      if (!m) return;
      buf = buf.slice(m[0].length);
      if (marcada && (m[0] === "\x1b[B" || m[0] === "\x1bOB")) (marcada = 2), desenharDialogo();
      else if (marcada && (m[0] === "\x1b[A" || m[0] === "\x1bOA")) (marcada = 1), desenharDialogo();
      else if (marcada && m[0] === "\x1b") sairDoDialogo("esc");
      continue;
    }
    if (!buf) return;
    const c = buf[0];
    buf = buf.slice(1);
    if (c === "\r" || c === "\n") {
      if (marcada) {
        if (colado) log({ tipo: "msg-no-dialogo", msg: colado });
        colado = undefined;
        if (marcada === 1) confiar();
        else sairDoDialogo("voltar");
        continue;
      }
      const msg = colado ?? "";
      colado = undefined;
      if (msg && confiou) {
        osc("working");
        log({ tipo: "turno", msg });
        setTimeout(() => osc("idle"), 200);
      } else if (msg) log({ tipo: "msg-sem-confianca", msg });
    } else if (c === "\x03") process.exit(130);
  }
});

abertura();
if (confiada()) {
  confiou = true;
  log({ tipo: "subiu", confiada: true });
  osc("idle");
} else {
  log({ tipo: "subiu", confiada: false });
  setTimeout(() => {
    marcada = 1;
    log({ tipo: "confianca", resposta: "pedida" });
    desenharDialogo();
  }, 1000);
}
