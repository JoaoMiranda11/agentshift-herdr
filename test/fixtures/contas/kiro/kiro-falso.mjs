#!/usr/bin/env node
// Um `kiro-cli acp` falso para os testes do `plugins/kiro/uso.mjs`: responde `initialize` e `_kiro/account/getUsage` com a
// amostra gravada. `KIRO_FALSO=mudo`: nunca responde; `invalida`: responde a amostra inválida; `recusa`: erro no
// getUsage; `127`: sai com 127 sem responder (um embrulho que não acha o kiro de verdade, ou o falso da bancada); `126`:
// sai com 126 (achou, mas não pôde rodar).
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";

const modo = process.env.KIRO_FALSO ?? "ok";
const amostra = new URL(modo === "invalida" ? "./getUsage-invalida.json" : "./getUsage.json", import.meta.url);
if (process.argv[2] !== "acp") process.exit(2);
if (modo === "127") process.exit(127);
if (modo === "126") process.exit(126);
const linhas = createInterface({ input: process.stdin });
linhas.on("line", (l) => {
  if (modo === "mudo") return;
  const msg = JSON.parse(l);
  const responder = (o) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: msg.id, ...o }) + "\n");
  process.stdout.write('{"jsonrpc":"2.0","method":"aviso/qualquer","params":{}}\n');
  if (msg.method === "initialize") responder({ result: { protocolVersion: 1 } });
  else if (msg.method === "_kiro/account/getUsage")
    responder(modo === "recusa" ? { error: { code: -32000, message: "não autenticado" } } : { result: JSON.parse(readFileSync(amostra, "utf8")) });
});
