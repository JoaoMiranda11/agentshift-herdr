#!/usr/bin/env node
// `claude` falso da M3 (bancada do gestor), sem rede nem custo. Roda num terminal do core isolado e segue as
// ORIENTAÇÕES que o mod gravou, lendo-as do arquivo como o de verdade faria: se o texto estiver errado (caminho, comando,
// limite), o falso falha junto. O papel sai dos rótulos do próprio terminal (`hc get $HC_TERMINAL_ID`):
//   - `jsmd-herdr.papel=gestor`: espera a primeira mensagem (caminho das orientações + id do épico), reconcilia, lista
//     os tickets "a fazer" e os delega respeitando o limite de simultâneos e o teto de uso: worktree nova por ticket,
//     `iniciar` ANTES de lançar, `hc run --bg` com os rótulos, `hc wait` da subida, `hc send` só com ids, `hc wait
//     --children any`, `hc get` (turn > 0), relato por arquivo e `mover --estado pronto`. Ticket com "sobrevive" no título
//     é lançado com `--outlive-parent`. Com a regra de dependência nas orientações (M7), só lança ticket cujas
//     dependências (`depende`) estão em pronto e sem `dependePendente`, e relê a lista a cada ticket que termina.
//   - com `jsmd-herdr.ticket`: o trabalhador. Lê as orientações dele e o ticket (`ver`), trava enquanto existir
//     `$FALSO_DIR/travar` se o título tiver "trava" ou "sobrevive" (e enquanto existir `$FALSO_DIR/travar-<ticket>`),
//     escreve um arquivo e commita na worktree, grava o relato, `relatar`, avisa o gestor (`hc send`) e sai.
//   - `jsmd-herdr.papel=planejador` (M7): espera a primeira mensagem (caminho das orientações dele + id do épico), lê as
//     orientações, lê as instruções pelo `listar` e faz `$FALSO_PROPOSTAS` (padrão 3) propostas pelo `proposta-nova`, uma
//     por linha "- " das instruções (ou "Parte n"), a descrição num arquivo da pasta que as orientações dão; a 2ª depende
//     da 1ª e a 3ª das duas. Fica vivo (o chat segue aberto): uma mensagem depois disso só vai ao log.
//   - `-p ... /usage` (o `uso.mjs claude`): responde o /usage com `$FALSO_USO`% de 5 h (padrão 14).
//   - diálogo de confiança da pasta (pesquisa 2.3 e 6.9): o gestor que sobe com `$FALSO_DIR/pedir-confianca` existindo
//     informa `blocked` (kind permission, msg "trust this folder") e espera a pessoa: seta para baixo e Enter
//     (`hc keys <t> down enter`) confia e ele fica `idle`, sem turno; Enter direto é "No, exit" e ele sai. Mensagem
//     colada antes disso não é aceita (fica registrada como `msg-no-dialogo`).
// Cada passo vai para `$FALSO_LOG` (uma linha JSON por evento), que o teste lê.
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const argv = process.argv.slice(2);
if (argv.includes("-p")) {
  const uso = Number(process.env.FALSO_USO ?? 14);
  process.stdout.write(JSON.stringify({ type: "result", is_error: false, result: `Current session: ${uso}% used · resets 11:00pm (UTC)\nCurrent week (all models): 30% used · resets Dec 9, 5:59am (UTC)` }));
  process.exit(0);
}

const LOG = process.env.FALSO_LOG;
const eu = process.env.HC_TERMINAL_ID;
const log = (o) => LOG && appendFileSync(LOG, JSON.stringify({ quem: eu, t: Date.now(), ...o }) + "\n");
const osc = (s, { kind, msg } = {}) =>
  process.stdout.write(`\x1b]7501;${[`state=${s}`, ...(kind ? [`kind=${kind}`] : []), "app=claude-code", ...(msg ? [`msg=${Buffer.from(msg).toString("base64")}`] : [])].join(":")}\x1b\\`);
const tela = (s) => process.stdout.write(String(s).replace(/\n/g, "\r\n") + "\r\n");
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const hc = (args) => execFileSync("hc", args, { encoding: "utf8" });
const hcJson = (args) => JSON.parse(hc([...args, "--json"]));
const rotulos = () => hcJson(["get", eu]).labels ?? {};
// Como as orientações mandam: a lista toda e a do épico (`hc ls --json` não traz rótulos; o filtro por rótulo funciona).
const terminaisParaReconciliar = (epico) => ["--terminais", hc(["ls", "--json"]), "--terminais-do-epico", hc(["ls", "--json", "--label", `jsmd-herdr.epico=${epico}`])];

function comandoDeTickets(texto, sub) {
  const m = new RegExp("`(\\S+) (\\S+tickets\\.mjs) " + sub + " --casa (\\S+)").exec(texto);
  if (!m) throw new Error(`as orientações não trazem o comando ${sub}`);
  return (args) => {
    let saida;
    try {
      saida = execFileSync(m[1], [m[2], ...args, "--casa", m[3]], { encoding: "utf8" });
    } catch (e) {
      saida = String(e.stdout ?? "");
    }
    return JSON.parse(saida.trim().split("\n").at(-1));
  };
}

// --- gestor ------------------------------------------------------------------------------------------------------

async function gestor(msg) {
  const epico = /gestor do épico "([A-Za-z0-9_.-]+)"/.exec(msg)?.[1];
  const caminho = /(\/\S+\/gestor\.md)/.exec(msg)?.[1];
  log({ tipo: "gestor-msg", msg, epico, caminho });
  if (!epico || !caminho) return; // não é a primeira mensagem (um aviso de trabalhador, por exemplo)
  const texto = readFileSync(caminho, "utf8").split("<id-do-epico>").join(epico);
  const tickets = comandoDeTickets(texto, "listar");
  const limite = Number(/No máximo (\d+) trabalhadores/.exec(texto)?.[1] ?? 1);
  const argvs = [...texto.matchAll(/Argv: `([^`]+)`/g)].map((m) => m[1]);
  const trabalhador = /Leia (\S+\/trabalhador\.md)/.exec(texto)?.[1];
  const usoCmd = /antes de cada lançamento rode `([^`]+)`/.exec(texto)?.[1];
  const teto = Number(/acima de (\d+)%/.exec(texto)?.[1] ?? 100);
  const relatos = /(\/\S+\/relatos)\//.exec(texto)?.[1];
  const worktreeNova = /worktree nova/i.test(texto);
  log({ tipo: "orientacoes", epico, limite, argvs, teto, worktreeNova, trabalhador, relatos, usoCmd });

  const respeitaDependencias = /Não lance ticket com dependência fora de `pronto`/.test(texto);
  const rec = tickets(["reconciliar", "--epico", epico, ...terminaisParaReconciliar(epico)]);
  log({ tipo: "reconciliou", rec });
  const lista = tickets(["listar", "--epico", epico]);
  log({ tipo: "instrucoes-do-epico", instrucoes: lista.epicos?.[0]?.instrucoes ?? null, respeitaDependencias });
  const lancados = new Set(); // cada ticket uma vez por gestor
  const esperando = new Set(); // os que já foram anotados como esperando dependência
  /** Os "a fazer" que podem andar agora (pela regra de dependência das orientações), relidos do programa. */
  const proximos = (l = tickets(["listar", "--epico", epico])) => {
    const todos = l.epicos?.[0]?.tickets ?? [];
    const estado = new Map(todos.map((t) => [t.id, t.estado]));
    return todos.filter((t) => {
      if (t.estado !== "a-fazer" || lancados.has(t.id)) return false;
      const livre = (t.depende ?? []).every((d) => estado.get(d) === "pronto") && !(t.dependePendente ?? []).length;
      if (!respeitaDependencias || livre) return true;
      if (!esperando.has(t.id)) log({ tipo: "espera-dependencia", ticket: t.id, depende: t.depende, dependePendente: t.dependePendente });
      esperando.add(t.id);
      return false;
    });
  };
  let pendentes = proximos(lista);
  let pausado = false;
  const rodando = new Map();
  const cwd = process.cwd();
  const argvDoTrabalhador = argvs[0].split(" ");

  while (pendentes.length || rodando.size) {
    while (rodando.size < limite && pendentes.length) {
      const uso = JSON.parse(execFileSync("sh", ["-c", usoCmd], { encoding: "utf8" }).trim());
      log({ tipo: "uso", uso });
      if (!uso.ok || uso.cincoHoras > teto) {
        log({ tipo: "pausa", uso });
        pendentes.length = 0;
        pausado = true;
        break;
      }
      const t = pendentes.shift();
      lancados.add(t.id);
      const exec = `x-${Math.random().toString(36).slice(2, 8)}`;
      const nome = `w-${t.id}-${exec}`.toLowerCase().replace(/[^a-z0-9_-]/g, "-").slice(0, 32);
      const pasta = worktreeNova ? `${cwd}-wt-${t.id}-${exec}` : cwd;
      const branch = `jsmd-herdr/${t.id}-${exec}`;
      if (worktreeNova) execFileSync("git", ["-C", cwd, "worktree", "add", "-q", pasta, "-b", branch]);
      const ini = tickets(["iniciar", "--epico", epico, "--ticket", t.id, "--execucao", exec, "--terminal", nome, ...(worktreeNova ? ["--worktree", pasta, "--branch", branch] : [])]);
      if (!ini.ok) {
        log({ tipo: "iniciar-recusado", ticket: t.id, ini });
        continue;
      }
      const sobrevive = /sobrevive/.test(t.titulo);
      hc(["run", "--bg", "--name", nome, "--label", `jsmd-herdr.epico=${epico}`, "--label", `jsmd-herdr.ticket=${t.id}`, "--label", `jsmd-herdr.execucao=${exec}`,
        ...(sobrevive ? ["--outlive-parent"] : []), "--cwd", pasta, "--", ...argvDoTrabalhador]);
      hc(["wait", nome, "--timeout", "20"]);
      hc(["send", nome, `Ticket ${t.id} do épico ${epico}, execução ${exec}. Leia ${trabalhador}. Gestor: ${eu}`]);
      rodando.set(nome, { ticket: t.id, exec });
      log({ tipo: "lancou", ticket: t.id, exec, nome, sobrevive });
    }
    if (!rodando.size) {
      if (pausado) break;
      pendentes = proximos();
      if (!pendentes.length) break;
      continue;
    }
    hc(["wait", "--children", "any", "--timeout", "20"]);
    for (const [nome, r] of [...rodando]) {
      let g;
      try {
        g = hcJson(["get", nome]);
      } catch {
        g = { state: "finished" };
      }
      const status = typeof g.status === "string" ? g.status : g.status?.state;
      const terminou = g.state === "finished" || (g.turn >= 1 && (status === "idle" || status === "done"));
      if (!terminou) continue;
      rodando.delete(nome);
      const relato = `${relatos}/${epico}/${r.ticket}-${r.exec}.md`;
      if (existsSync(relato)) {
        const mv = tickets(["mover", "--epico", epico, "--ticket", r.ticket, "--estado", "pronto", "--execucao", r.exec]);
        log({ tipo: "pronto", ticket: r.ticket, exec: r.exec, ok: mv.ok });
      } else {
        const rec2 = tickets(["reconciliar", "--epico", epico, ...terminaisParaReconciliar(epico)]);
        log({ tipo: "sem-relato", ticket: r.ticket, rec: rec2 });
      }
    }
    if (!pausado) pendentes = proximos();
  }
  log({ tipo: "gestor-fim", epico });
}

// --- planejador (M7) ------------------------------------------------------------------------------------------------

let planejou = false;
async function planejador(msg) {
  const epico = /planejador do épico "([A-Za-z0-9_.-]+)"/.exec(msg)?.[1];
  const caminho = /(\/\S+\/planejador\.md)/.exec(msg)?.[1];
  if (planejou || !epico || !caminho) return log({ tipo: "planejador-conversa", msg });
  log({ tipo: "planejador-msg", msg, epico, caminho });
  planejou = true;
  const texto = readFileSync(caminho, "utf8").split("<id-do-epico>").join(epico);
  const listar = comandoDeTickets(texto, "listar");
  const propor = comandoDeTickets(texto, "proposta-nova");
  const rascunhos = /--descricao-arquivo (\S+)\/<n>\.md/.exec(texto)?.[1];
  const regras = { semHc: /Não use o `hc`/.test(texto), semArquivo: /Não crie, edite nem apague arquivo/.test(texto), semFilho: /não abre filho/.test(texto) };
  const instrucoes = listar(["listar", "--epico", epico]).epicos?.[0]?.instrucoes ?? "";
  log({ tipo: "planejador-leu", epico, caminho, instrucoes, rascunhos, regras });
  execFileSync("mkdir", ["-p", rascunhos]);
  const titulos = instrucoes.split("\n").filter((l) => l.startsWith("- ")).map((l) => l.slice(2).trim());
  const n = Number(process.env.FALSO_PROPOSTAS ?? 3);
  const ids = [];
  for (let i = 0; i < n; i++) {
    const titulo = titulos[i] ?? `Parte ${i + 1}`;
    const arq = join(rascunhos, `${i + 1}.md`);
    writeFileSync(arq, `${titulo}: faça só isto, no repositório em ${process.cwd()}.\n\nPronto quando: ${titulo.toLowerCase()} funciona e tem teste.\n`);
    const depende = ids.slice(0, Math.min(i, 2));
    const r = propor(["proposta-nova", "--epico", epico, "--titulo", titulo, "--descricao-arquivo", arq, ...(depende.length ? ["--depende", depende.join(",")] : [])]);
    ids.push(r.proposta?.id);
    log({ tipo: "proposta", epico, ok: r.ok, id: r.proposta?.id, titulo, depende, erro: r.erro });
  }
  tela(`propus ${ids.join(", ")}; aprove ou descarte cada uma na janela Épicos`);
  log({ tipo: "planejador-fim", epico, ids });
}

// --- trabalhador --------------------------------------------------------------------------------------------------

async function trabalhadorFaz(msg) {
  const m = /Ticket (\S+) do épico (\S+), execução (\S+)\. Leia (\S+)\. Gestor: ([A-Za-z0-9/_-]+)/.exec(msg);
  if (!m) return log({ tipo: "msg-estranha", msg });
  const [, ticket, epico, exec, ori, pai] = m;
  const texto = readFileSync(ori, "utf8").split("<id-do-epico>").join(epico).split("<id-do-ticket>").join(ticket).split("<execucao>").join(exec);
  const tickets = comandoDeTickets(texto, "ver");
  const visto = tickets(["ver", "--epico", epico, "--ticket", ticket]);
  log({ tipo: "inicio", ticket, exec, titulo: visto.ticket?.titulo });
  if (/trava|sobrevive/.test(visto.ticket?.titulo ?? "")) {
    while (existsSync(join(process.env.FALSO_DIR ?? "/nao", "travar"))) await dormir(200);
  }
  // M7: `$FALSO_DIR/travar-<ticket>` segura só esse ticket (o título fica limpo para a captura).
  while (existsSync(join(process.env.FALSO_DIR ?? "/nao", `travar-${ticket}`))) await dormir(200);
  writeFileSync(join(process.cwd(), `${ticket}.txt`), `${visto.ticket?.descricao ?? ""}\n`);
  try {
    execFileSync("git", ["add", `${ticket}.txt`]);
    execFileSync("git", ["-c", "user.email=falso@x", "-c", "user.name=falso", "commit", "-qm", `${ticket}: feito`]);
  } catch {
    // sem git: só o arquivo
  }
  const rascunho = /--arquivo (\S+\.rascunho)/.exec(texto)?.[1];
  execFileSync("mkdir", ["-p", rascunho.slice(0, rascunho.lastIndexOf("/"))]);
  writeFileSync(rascunho, `# ${ticket}\n\nFeito em ${process.cwd()}.\n`);
  const rel = comandoDeTickets(texto, "relatar")(["relatar", "--epico", epico, "--ticket", ticket, "--execucao", exec, "--arquivo", rascunho]);
  hc(["send", pai, `${ticket} ${exec}: relato registrado`]);
  log({ tipo: "fim", ticket, exec, relatou: rel.ok });
}

// --- entrada: colagem + Enter (o `hc send`) ----------------------------------------------------------------------

let papel = null;
let fila = Promise.resolve();
async function turno(msg) {
  osc("working");
  try {
    papel ??= ["gestor", "planejador"].includes(rotulos()["jsmd-herdr.papel"]) ? rotulos()["jsmd-herdr.papel"] : "trabalhador";
    if (papel === "gestor") await gestor(msg);
    else if (papel === "planejador") await planejador(msg);
    else await trabalhadorFaz(msg);
  } catch (e) {
    log({ tipo: "erro", erro: String(e?.stack ?? e) });
    tela(`erro: ${e?.message ?? e}`);
  }
  osc("idle");
  if (papel === "trabalhador") {
    await dormir(300);
    process.exit(0);
  }
}

let buf = "";
let colado;
// O diálogo de confiança: null fora dele; "aberto" (a opção marcada é "No, exit"); "sim" depois da seta para baixo.
let confianca = null;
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
      const m = /^\x1b(\[[0-9;?]*[A-Za-z~]|O[A-Za-z]|.)/.exec(buf);
      if (!m) return;
      buf = buf.slice(m[0].length);
      if (confianca && (m[0] === "\x1b[B" || m[0] === "\x1bOB")) confianca = "sim";
      if (confianca && (m[0] === "\x1b[A" || m[0] === "\x1bOA")) confianca = "aberto";
      continue;
    }
    if (!buf) return;
    const c = buf[0];
    buf = buf.slice(1);
    if (confianca && (c === "\r" || c === "\n")) {
      if (colado) log({ tipo: "msg-no-dialogo", msg: colado });
      colado = undefined;
      if (confianca === "aberto") {
        log({ tipo: "confianca", resposta: "nao" });
        process.exit(1);
      }
      confianca = null;
      log({ tipo: "confianca", resposta: "sim" });
      tela("pasta confiada");
      osc("idle");
      continue;
    }
    if (c === "\r" || c === "\n") {
      const msg = colado ?? "";
      colado = undefined;
      if (msg) fila = fila.then(() => turno(msg));
    } else if (c === "\x03") process.exit(130);
  }
});
tela(`claude falso (M3) · ${argv.join(" ")}`);
if (existsSync(join(process.env.FALSO_DIR ?? "/nao", "pedir-confianca")) && rotulos()["jsmd-herdr.papel"] === "gestor") {
  confianca = "aberto";
  log({ tipo: "confianca", resposta: "pedida" });
  tela("Do you trust the files in this folder?\n> 1. No, exit\n  2. Yes, I trust this folder");
  osc("blocked", { kind: "permission", msg: "trust this folder" });
} else osc("idle");
