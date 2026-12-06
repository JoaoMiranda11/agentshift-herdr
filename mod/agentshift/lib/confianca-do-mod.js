// A ponte do diálogo de confiança lido pela tela (D77; o codex, pelo plugin dele, e o claude, pela regra do núcleo, que
// informa `blocked` nele: fatia P): liga `lib/confianca.js` ao `hc` e ao
// `shared`. Sem plugin com confiança, `vigiarConfianca` volta na primeira linha: nenhuma leitura, nenhum timer. O `topo` chama
// `vigiarConfianca(cx)` no `render` (o sinal de "à mostra"): só então a tela de um codex na subida é lida, no máximo a
// cada `INTERVALO_MS` por terminal e até `PRAZO_DA_SUBIDA_MS`. Achado o diálogo, para de ler: quem tira o item é o
// estado que o codex informa depois de confiar (o `terminals()` muda e o desenho limpa). Escondido, nada lê: o timer
// de espera só pede desenho, e o render de cópia escondida não roda.
import { checking, hc, shared, terminals } from "herdr";
import { CHAVE, candidato, comDialogo, lerConfianca, limparConfianca, planejarLeituras, programaDoTerminal, programasLidos, regraDe, semDialogo } from "./confianca.js";
import { publicar } from "./publicar.js";

/** Uma memória para o mod todo (todas as cópias): quem já foi lido, quando, quem está lendo e quem desistiu. */
const memoria = new Map();
/**
 * O `timer.after` já pedido: de que cópia (`dono`) e até quando vale (ms). Prazo e dono, não booleano: a cópia que o
 * armou pode ser descartada antes de ele disparar (troca de layout, recarga); outra cópia, ou o mesmo dono passado o
 * prazo, arma outro.
 */
/** @type {{ dono: unknown, ate: number }} */
let esperando = { dono: null, ate: 0 };
/** O desenho seguinte, enquanto há codex na subida (ms): o mesmo `INTERVALO_MS` entre leituras de `confianca.js`. */
const ESPERA_MS = 2_000;

/**
 * A tela do terminal (`hc read --json`): `{ texto }`, ou `{ erro }` quando o `hc` falhou (o que não quer dizer que o
 * diálogo saiu). Só para o codex na subida (D77).
 * @returns {Promise<{ texto: string } | { erro: string }>}
 */
export async function lerTela(terminal) {
  try {
    const r = await hc(["read", terminal, "--json"]);
    if (r?.code !== 0) return { erro: `o hc não leu a tela (${String(r?.stderr || r?.stdout || r?.code).trim().slice(0, 160)})` };
    const j = JSON.parse(String(r.stdout).trim());
    const texto = typeof j?.text === "string" ? j.text : typeof j?.screen === "string" ? j.screen : null;
    return texto === null ? { erro: "o hc não devolveu a tela" } : { texto };
  } catch (e) {
    return { erro: `o hc não leu a tela (${e?.message ?? e})` };
  }
}

/** O diálogo na tela, pela regra do plugin do programa que o terminal roda; null sem regra ou sem diálogo. */
export function lerDialogoDe(t, texto) {
  const regra = regraDe(programaDoTerminal(t, programasLidos()));
  return regra ? regra.lerDialogo(texto) : null;
}

/** O terminal, agora, no `terminals()` do herdr. */
const terminalAgora = (endereco) => (terminals() ?? []).find((x) => x?.address === endereco);

const agoraDe = (t, agora) => (Number.isFinite(t?.created_ms) ? Math.min(t.created_ms, agora) : agora);

/** O estado em `shared`, normalizado. */
export const lerConfiancaDoMod = () => lerConfianca(shared(CHAVE));

/**
 * No `render` do `topo`: limpa quem saiu do diálogo, lê a tela de quem está na subida (codex sem estado) e, se ainda
 * há o que olhar, pede outro desenho daqui a `ESPERA_MS`. Parado (nenhum codex na subida), não faz nada. `dono`: a
 * cópia que chama (o `topo`), para saber de quem é a espera pedida.
 * @param {any} cx @param {{ agora?: number, dono?: unknown }} [opcoes]
 */
export function vigiarConfianca(cx, { agora = Date.now(), dono = null } = {}) {
  if (checking() || !programasLidos().length) return;
  const terms = terminals() ?? [];
  const antes = lerConfiancaDoMod();
  const limpo = limparConfianca(antes, terms);
  if (limpo !== antes) publicar(CHAVE, limpo);
  const { ler, esperar } = planejarLeituras(memoria, terms, limpo, agora);
  for (const terminal of ler) {
    const m = memoria.get(terminal);
    m.lendoDesde = agora;
    cx.spawn(async (cx) => {
      const tela = await lerTela(terminal);
      m.lendoDesde = null;
      const t = terminalAgora(terminal);
      if ("texto" in tela && lerDialogoDe(t, tela.texto) && candidato(t)) {
        publicar(CHAVE, comDialogo(shared(CHAVE), terminal, { desde: agoraDe(t, Date.now()) }));
      }
      cx.notify();
    });
  }
  if (esperar && (esperando.dono !== dono || agora >= esperando.ate)) {
    const meu = { dono, ate: agora + ESPERA_MS + 1000 }; // o disparo cabe com folga; passou disso, a cópia sumiu
    esperando = meu;
    cx.timer.after(ESPERA_MS, (cx) => {
      if (esperando === meu) esperando = { dono: null, ate: 0 };
      cx.notify(); // escondida, não custa nada: o render só roda quando ela aparece
    });
  }
}

/**
 * Responde "confiar" (o clique na fila). Só aperta se, agora, o terminal ainda é um codex na subida (`terminals()`) e a
 * tela, relida na hora, ainda mostra o diálogo (a pessoa pode ter respondido no terminal); aperta as teclas que a tela
 * diz. Saiu do diálogo: tira o item, nenhuma tecla. O `hc` falhou ao ler: o item fica, nenhuma tecla.
 * `{ ok: true }` ou `{ ok: false, erro }`.
 */
export async function confiar(terminal) {
  const sair = (erro) => {
    publicar(CHAVE, semDialogo(shared(CHAVE), terminal));
    const m = memoria.get(terminal);
    if (m) m.desistiu = true;
    return { ok: false, erro };
  };
  if (!candidato(terminalAgora(terminal))) return sair("o programa já saiu do diálogo de confiança");
  const tela = await lerTela(terminal);
  if ("erro" in tela) return { ok: false, erro: tela.erro };
  const dialogo = lerDialogoDe(terminalAgora(terminal), tela.texto);
  if (!dialogo) return sair("o diálogo de confiança não está mais na tela");
  if (!candidato(terminalAgora(terminal))) return sair("o programa já saiu do diálogo de confiança");
  // Programa que informa estado no diálogo (o claude): o core confirma, na hora, que o bloqueio é o da confiança da
  // pasta (`kind: "permission"`, `msg` com "trust"). Um pedido de permissão de ferramenta também é `permission`, e o
  // Enter ali aprovaria a ferramenta (revisão da fatia P).
  if (regraDe(programaDoTerminal(terminalAgora(terminal), programasLidos()))?.estado) {
    const g = await hc(["get", terminal, "--json"]).catch(() => null);
    let st = null;
    try { st = JSON.parse(String(g?.stdout ?? "").trim())?.status ?? null; } catch { st = null; }
    if (g?.code !== 0 || st?.kind !== "permission" || !/trust/i.test(String(st?.msg ?? ""))) {
      return { ok: false, erro: "o core não confirma que o bloqueio é o da confiança da pasta: veja o terminal" };
    }
  }
  const r = await hc(["keys", terminal, ...dialogo.teclas, "--json"]).catch((e) => ({ code: 127, stdout: "", stderr: String(e?.message ?? e) }));
  return r.code === 0 ? { ok: true } : { ok: false, erro: String(r.stderr || r.stdout || `hc keys saiu com ${r.code}`).trim().slice(0, 200) };
}

/** Só para os testes: esquece o que foi lido. */
export function zerarConfianca() {
  memoria.clear();
  esperando = { dono: null, ate: 0 };
}
