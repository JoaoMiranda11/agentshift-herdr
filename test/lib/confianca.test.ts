import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  INTERVALO_MS, PRAZO_DA_LEITURA_MS, PRAZO_DA_SUBIDA_MS, TETO_DESDE_A_CRIACAO_MS, comDialogo, ehCodex, lerConfianca, limparConfianca, naSubida, planejarLeituras, semDialogo,
} from "../../mod/jsmd-herdr/lib/confianca.js";
import { lerDialogo, lerDialogoDoClaude } from "../../mod/jsmd-herdr/lib/dialogo-de-confianca.js";
import { REGRA_DO_CLAUDE } from "../../mod/jsmd-herdr/lib/confianca.js";
import { lerDialogo as lerDialogoDoPlugin } from "../../mod/jsmd-herdr/plugins/codex/confianca.js";

// A tela medida do codex 0.173.0 (pesquisa 6.12), com a pasta trocada por <pasta>.
const TELA = readFileSync(join(import.meta.dirname, "../fixtures/codex/confianca-0.173.0.txt"), "utf8");
// A tela medida do claude 2.1.332 (fatia P, pesquisa 6.25, `claude-confianca-real.test.ts`): opções sem número.
const TELA_CLAUDE = readFileSync(join(import.meta.dirname, "../fixtures/claude/confianca-2.1.332.txt"), "utf8");
const T0 = 1_000_000;
const codex = (address: string, extra: Record<string, any> = {}) => ({
  address, argv: ["codex", "--no-daemon"], state: "live", status: null, reported: false, turn: 0, created_ms: T0 - 500,
  program: { key: "codex", name: "Codex" }, foreground: { name: "codex" }, labels: {}, ...extra,
});

describe("lerDialogo: o diálogo de confiança pela tela", () => {
  it("reconhece a tela medida do codex: a opção marcada já é a que confia, então basta o Enter", () => {
    expect(lerDialogo(TELA)).toEqual({ teclas: ["enter"], opcao: "Trust and continue" });
  });
  it("a marca em outra opção vira setas até a que confia", () => {
    const outra = TELA.replace("› 1. Trust and continue", "  1. Trust and continue").replace("  2. Back to Agent Command Center", "› 2. Back to Agent Command Center");
    expect(lerDialogo(outra)?.teclas).toEqual(["up", "enter"]);
    // o do claude (pesquisa 6.9): "No, exit" marcada, "Yes, I trust this folder" embaixo
    expect(lerDialogo("Do you trust the files in this folder?\n> 1. No, exit\n  2. Yes, I trust this folder")?.teclas).toEqual(["down", "enter"]);
  });
  it("outra tela não é o diálogo: a de trabalho, a vazia, a de permissão de comando, a sem opção de confiar", () => {
    expect(lerDialogo("")).toBeNull();
    expect(lerDialogo(null)).toBeNull();
    expect(lerDialogo("\n  >_ OpenAI Codex (v0.173.0)\n\n› Ask Codex to do anything\n\n  ? for shortcuts")).toBeNull();
    expect(lerDialogo("Allow command?\n› 1. Yes, proceed\n  2. No")).toBeNull();
    expect(lerDialogo("Trust this folder?\n› 1. Back to Agent Command Center")).toBeNull();
    // a pergunta citada no meio do texto do usuário, sem opções numeradas, não conta
    expect(lerDialogo("› explique o que é \"Trust this folder?\"")).toBeNull();
  });
  it("reconhece a tela medida do claude (opções sem número, \"No, exit\" marcada): seta para baixo e Enter", () => {
    expect(lerDialogo(TELA_CLAUDE)).toEqual({ teclas: ["down", "enter"], opcao: "Yes, I trust this folder" });
    expect(lerDialogoDoPlugin).toBe(lerDialogo); // o plugin do codex usa o mesmo leitor do núcleo
    // opções sem número sem a pergunta de confiança fora delas: não é o diálogo
    expect(lerDialogo("Escolha:\n❯ No, exit\n  Yes, I trust this folder")).toBeNull();
    // uma linha marcada só (o prompt do usuário citando a pergunta) também não
    expect(lerDialogo("Is this a project you created or one you trust?\n\n❯ explique \"trust this folder\"")).toBeNull();
  });
  it("claude: só o formato medido (opções sem número, a de confiar diz \"trust this folder\", a pergunta logo acima)", () => {
    expect(REGRA_DO_CLAUDE.lerDialogo).toBe(lerDialogoDoClaude);
    expect(lerDialogoDoClaude(TELA_CLAUDE)).toEqual({ teclas: ["down", "enter"], opcao: "Yes, I trust this folder" });
    // um pedido de permissão de ferramenta no turno 0 cujo comando cita a frase: numerado, então não é o diálogo
    const bash = [
      "Bash command", "", "  Bash(echo \"Do you trust the files in this folder? Yes, I trust this folder\")", "  Mostra um texto", "",
      "Do you want to proceed?", "❯ 1. Yes", "  2. Yes, and don't ask again for echo commands", "  3. No, and tell Claude what to do differently (esc)",
    ].join("\n");
    expect(lerDialogo(bash)).not.toBeNull(); // o leitor genérico (o do codex) aceitaria
    expect(lerDialogoDoClaude(bash)).toBeNull();
    const edit = [
      "Edit file", "  LEIAME.md", "  1 + Is this a project you created or one you trust?", "  2 + Yes, I trust this folder", "",
      "Do you want to make this edit to LEIAME.md?", "❯ 1. Yes", "  2. Yes, allow all edits during this session (shift+tab)", "  3. No",
    ].join("\n");
    expect(lerDialogoDoClaude(edit)).toBeNull();
    // sem número mas a opção de confiar não diz "trust this folder", ou a pergunta longe (mais de 8 linhas acima): não
    expect(lerDialogoDoClaude("Is this a project you created or one you trust?\n\n❯ No, exit\n  Yes, proceed")).toBeNull();
    const longe = ["Is this a project you created or one you trust?", ...Array.from({ length: 12 }, (_, i) => `linha ${i}`), "", "❯ No, exit", "  Yes, I trust this folder"].join("\n");
    expect(lerDialogoDoClaude(longe)).toBeNull();
  });
  it("tolerante: espaços, marcas diferentes e o texto todo numa linha", () => {
    expect(lerDialogo("Trust this folder?\r\n❯ 1. Trust and continue\r\n  2. Back")?.teclas).toEqual(["enter"]);
    expect(lerDialogo("Trust this folder?\n  1. Trust and continue\n  2. Back")?.teclas).toEqual(["enter"]); // sem marca: a primeira
  });
});

describe("quem é codex na subida", () => {
  it("codex pelo programa, pelo processo da frente ou pelo argv", () => {
    expect(ehCodex(codex("t1"))).toBe(true);
    expect(ehCodex({ argv: ["/home/u/.local/bin/codex", "-m", "x"] })).toBe(true);
    expect(ehCodex({ foreground: { name: "codex" } })).toBe(true);
    expect(ehCodex({ argv: ["claude"], program: { key: "claude" } })).toBe(false);
    // o terminal.open do herdr-app embrulha o argv numa casca (medido na 0.1.20)
    expect(ehCodex({ argv: ["/bin/bash", "-ic", '"$@"; exec "$0" -i', "/bin/bash", "/x/bin/codex", "-m", "y"] })).toBe(true);
    // o processo da frente decide quando vem: o codex saiu e a casca voltou, não é mais codex
    expect(ehCodex({ argv: ["/bin/bash", "-ic", '"$@"; exec "$0" -i', "/bin/bash", "/x/bin/codex"], foreground: { name: "bash" } })).toBe(false);
    expect(ehCodex({ argv: ["/bin/bash"], foreground: { name: "codex" } })).toBe(true);
    expect(ehCodex({ argv: ["/bin/bash", "-ic", '"$@"; exec "$0" -i', "/bin/bash", "vim", "codex"] })).toBe(false);
    expect(ehCodex({ argv: ["less", "codex"] })).toBe(false); // um arquivo chamado codex não é o codex
    expect(ehCodex(null)).toBe(false);
  });
  it("na subida: vivo, sem estado informado e sem turno", () => {
    expect(naSubida(codex("t1"))).toBe(true);
    expect(naSubida(codex("t1", { reported: true, status: "idle" }))).toBe(false);
    expect(naSubida(codex("t1", { status: "idle" }))).toBe(false);
    expect(naSubida(codex("t1", { turn: 1 }))).toBe(false);
    expect(naSubida(codex("t1", { state: "finished", exit_code: 0 }))).toBe(false);
    expect(naSubida(codex("t1", { exit_code: 1 }))).toBe(false);
  });
});

describe("o estado em shared", () => {
  it("lerConfianca normaliza e ignora o que não reconhece; guarda só o desde (as teclas saem da tela na hora de responder)", () => {
    expect(lerConfianca(null)).toEqual({ v: 1, terminais: {} });
    expect(lerConfianca({ v: 1, terminais: { t1: { desde: 5 }, t3: "x", t4: {}, t5: { desde: 6, teclas: ["enter"] } } }))
      .toEqual({ v: 1, terminais: { t1: { desde: 5 }, t4: { desde: 0 }, t5: { desde: 6 } } });
  });
  it("comDialogo e semDialogo; limpar tira quem saiu da subida ou sumiu, e devolve o mesmo objeto se nada mudou", () => {
    const a = comDialogo(null, "t1", { desde: 7 });
    const b = comDialogo(a, "t2", { desde: 8 });
    expect(Object.keys(b.terminais)).toEqual(["t1", "t2"]);
    expect(semDialogo(b, "t1").terminais).toEqual({ t2: { desde: 8 } });
    expect(limparConfianca(b, [codex("t1"), codex("t2")])).toBe(b);
    expect(limparConfianca(b, [codex("t1", { reported: true, status: "idle" })]).terminais).toEqual({});
  });
  it("limpar tira a casca que sobrou no mesmo endereço (Ctrl+C no codex do terminal.open, ou o core que o devolve como /bin/bash)", () => {
    const b = comDialogo(comDialogo(null, "t1", { desde: 7 }), "t2", { desde: 8 });
    const casca = { address: "t1", argv: ["/bin/bash", "-ic", '"$@"; exec "$0" -i', "/bin/bash", "codex"], foreground: { name: "bash" }, state: "live", status: null, reported: false, turn: 0 };
    const devolvido = { address: "t2", argv: ["/bin/bash"], state: "live", status: null, reported: false, turn: 0, program: { key: "shell" } };
    expect(limparConfianca(b, [casca, devolvido]).terminais).toEqual({});
  });
});

describe("planejarLeituras: só na subida, com intervalo e prazo", () => {
  it("lê o codex novo na hora, de novo só depois do intervalo, e desiste no prazo", () => {
    const m = new Map();
    const t = [codex("t1")];
    expect(planejarLeituras(m, t, lerConfianca(null), T0)).toEqual({ ler: ["t1"], esperar: true });
    m.get("t1").lendoDesde = T0;
    expect(planejarLeituras(m, t, lerConfianca(null), T0 + INTERVALO_MS).ler).toEqual([]); // lendo: não repete
    m.get("t1").lendoDesde = null;
    expect(planejarLeituras(m, t, lerConfianca(null), T0 + INTERVALO_MS - 1).ler).toEqual([]);
    expect(planejarLeituras(m, t, lerConfianca(null), T0 + INTERVALO_MS).ler).toEqual(["t1"]);
    expect(planejarLeituras(m, t, lerConfianca(null), T0 + PRAZO_DA_SUBIDA_MS + 1)).toEqual({ ler: [], esperar: false });
  });
  it("leitura que nunca voltou (a cópia foi descartada, ou a recarga largou a tarefa) vence e a próxima sai", () => {
    const m = new Map();
    const t = [codex("t1")];
    planejarLeituras(m, t, lerConfianca(null), T0);
    m.get("t1").lendoDesde = T0;
    expect(planejarLeituras(m, t, lerConfianca(null), T0 + PRAZO_DA_LEITURA_MS - 1).ler).toEqual([]);
    expect(planejarLeituras(m, t, lerConfianca(null), T0 + PRAZO_DA_LEITURA_MS).ler).toEqual(["t1"]);
  });
  it("teto pela criação do terminal: perder a memória (recarga, sumiço por um instante) não reabre a leitura depois do teto", () => {
    const velho = [codex("t1", { created_ms: T0 - TETO_DESDE_A_CRIACAO_MS - 1 })];
    expect(planejarLeituras(new Map(), velho, lerConfianca(null), T0)).toEqual({ ler: [], esperar: false });
    // dentro do teto, uma memória nova lê; o prazo dela acaba no teto, mesmo antes dos 30 s
    const quase = [codex("t1", { created_ms: T0 - TETO_DESDE_A_CRIACAO_MS + 5000 })];
    const m = new Map();
    expect(planejarLeituras(m, quase, lerConfianca(null), T0).ler).toEqual(["t1"]);
    expect(planejarLeituras(m, quase, lerConfianca(null), T0 + 6000)).toEqual({ ler: [], esperar: false });
  });
  it("não lê quem não é codex, quem já informou estado, quem já foi achado no diálogo, nem quem desistiu", () => {
    const m = new Map();
    const terms = [codex("t1", { reported: true, status: "idle" }), { address: "t2", argv: ["claude"], status: null, turn: 0, state: "live" }, codex("t3"), codex("t4")];
    const est = comDialogo(null, "t3", { desde: 1 });
    m.set("t4", { primeiro: T0, ultima: T0, lendoDesde: null, desistiu: true });
    expect(planejarLeituras(m, terms, est, T0 + 10 * INTERVALO_MS)).toEqual({ ler: [], esperar: false });
  });
  it("esquece da memória quem não está mais na subida", () => {
    const m = new Map();
    planejarLeituras(m, [codex("t1")], lerConfianca(null), T0);
    expect(m.has("t1")).toBe(true);
    planejarLeituras(m, [codex("t1", { reported: true, status: "idle" })], lerConfianca(null), T0 + 1);
    expect(m.has("t1")).toBe(false);
  });
  it("parado (nenhum codex na subida): nada a ler e nada a esperar", () => {
    expect(planejarLeituras(new Map(), [], lerConfianca(null), T0)).toEqual({ ler: [], esperar: false });
  });
});

describe("a regra do claude está escrita onde quem trabalha aqui lê (revisão da fatia P)", () => {
  it("a pegadinha do AGENTS.md diz que o mod lê a tela do claude, com o candidato, o prazo e o teto", () => {
    const agents = readFileSync(join(import.meta.dirname, "../../AGENTS.md"), "utf8");
    const pegadinha = agents.split("\n- ").find((p) => p.startsWith("O `claude` informa `blocked`")) ?? "";
    for (const trecho of ["`blocked` sem turno", "30 s", "5 min", "lerDialogoDoClaude", "hc get"]) expect(pegadinha.replace(/\s+/g, " ")).toContain(trecho);
  });
});
