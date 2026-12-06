#!/usr/bin/env node
// O uso do Codex (plugin `codex`): a última linha com `rate_limits` de cada uma das 12 sessões mais novas
// (`$CODEX_HOME/sessions` ou `~/.codex/sessions`), lendo só os últimos 512 KiB de cada (os arquivos passam do 1 MiB que
// o `readTextFile` aceita). Uma linha por sessão. Roda pelo `sh` limpo do núcleo (`lib/contas/comando.js`).
//
//   node uso.mjs <ms>
//
// Porte de `lerLimiteDoCodex` de `daemon/src/provedores.ts` (`main`). Só Node, sem dependência.
import { closeSync, openSync, readSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const CAUDA = 512 * 1024;
const ARQUIVOS = 12;

function cauda(arquivo, bytes) {
  const fd = openSync(arquivo, "r");
  try {
    const tam = statSync(arquivo).size;
    const n = Math.min(bytes, tam);
    const buf = Buffer.alloc(n);
    readSync(fd, buf, 0, n, tam - n);
    return buf.toString("utf8");
  } finally {
    closeSync(fd);
  }
}

/** Os .jsonl das sessões, mais novos primeiro (desce AAAA/MM/DD do mais novo; depois ordena por mtime). */
function sessoesMaisNovas(pasta, quantas) {
  const filhos = (p) => {
    try {
      return readdirSync(p, { withFileTypes: true });
    } catch {
      return [];
    }
  };
  const achados = [];
  const descer = (p, nivel) => {
    if (achados.length >= quantas) return;
    const fs = filhos(p).sort((a, b) => b.name.localeCompare(a.name));
    if (nivel === 3) {
      for (const f of fs) {
        if (!f.isFile() || !f.name.endsWith(".jsonl")) continue;
        try {
          achados.push({ caminho: join(p, f.name), mtime: statSync(join(p, f.name)).mtimeMs });
        } catch {
          // sumiu: segue
        }
      }
      return;
    }
    for (const f of fs) if (f.isDirectory()) descer(join(p, f.name), nivel + 1);
  };
  descer(pasta, 0);
  return achados.sort((a, b) => b.mtime - a.mtime).slice(0, quantas).map((x) => x.caminho);
}

function codex() {
  const pasta = join(process.env.CODEX_HOME || join(homedir(), ".codex"), "sessions");
  const saida = [];
  for (const arquivo of sessoesMaisNovas(pasta, ARQUIVOS)) {
    let texto;
    try {
      texto = cauda(arquivo, CAUDA);
    } catch {
      continue;
    }
    const linhas = texto.split("\n");
    // A última linha com o limite da conta: um `rate_limits` de outro limite (ex.: "premium") ou cortado não serve,
    // e a busca segue para trás, como no daemon. Quem lê os números é `uso.js`, ao lado.
    for (let i = linhas.length - 1; i >= 0; i--) {
      if (!linhas[i].includes('"rate_limits"')) continue;
      let rl;
      try {
        rl = JSON.parse(linhas[i])?.payload?.rate_limits;
      } catch {
        continue;
      }
      if (!rl || typeof rl !== "object" || (rl.limit_id != null && rl.limit_id !== "codex") || (!rl.primary && !rl.secondary)) continue;
      saida.push(linhas[i].trim());
      break;
    }
  }
  if (saida.length) process.stdout.write(saida.join("\n") + "\n");
}

codex();
