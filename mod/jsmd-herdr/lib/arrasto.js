// A regra do arrasto na barra e no topo: o que acontece ao soltar sobre um alvo. Puro: a vista passa o que sabe da cena
// e aplica o efeito devolvido.
//
// Alvos (texto nos ids da vista): `pasta:<id>`, `fora`, `espaco:<id>`, `agente:<endereço>`, `aba:<id>` e `janela:<id>`
// (a faixa do painel). `lerAlvo` desfaz.
import { reordenar } from "./ordem.js";

/** Distância mínima do clique para contar como arrasto (tremor não reordena). */
export const LIMIAR_ARRASTO = 4;

export function lerAlvo(texto) {
  const t = String(texto ?? "");
  if (t === "fora") return { tipo: "fora" };
  const i = t.indexOf(":");
  const tipo = i < 0 ? t : t.slice(0, i);
  const id = i < 0 ? "" : t.slice(i + 1);
  if ((tipo === "pasta" || tipo === "espaco" || tipo === "agente" || tipo === "aba" || tipo === "janela") && id) return { tipo, id };
  return null;
}

/** Marca `arrasto` como movendo quando o ponteiro passou do limiar. */
export function passouLimiar(arrasto, evento) {
  if (!arrasto || arrasto.movendo) return Boolean(arrasto?.movendo);
  const o = arrasto.origem;
  if (!o) return false;
  const x = evento?.position?.x ?? o.x;
  const y = evento?.position?.y ?? o.y;
  if (Math.hypot(x - o.x, y - o.y) >= LIMIAR_ARRASTO) arrasto.movendo = true;
  return arrasto.movendo;
}

/**
 * O efeito de soltar `arrasto` em `alvo`, ou null. `cena` para espaço/pasta:
 * - `pastas`: as pastas na ordem desenhada (`[{ id }]`);
 * - `espaco(id)`: `{ chave, pasta, maquina, index }` do espaço, ou null.
 * Para agente: `agente(endereco)` → `{ espaco, indice }`; `agentesNoEspaco(espaco)` → endereço[] na ordem desenhada.
 * Para aba: `aba(id)` → `{ index }` (a posição na fila de abas, a partir de 1).
 * Para janela do painel: `janelas` → id[] na ordem desenhada.
 * Efeitos: `{ acao: "moverPasta", id, indice }`, `{ acao: "atribuir", chave, pasta }` (pasta null = fora de pasta,
 * que vence as regras), `{ acao: "moverEspaco", id, index }` (o `space.move` do herdr, índice a partir de 1),
 * `{ acao: "moverAgente", espaco, chave, ordem }` (a lista inteira do espaço, já na ordem nova) e
 * `{ acao: "moverParaEspaco", terminal, espaco }` (o chat vai para outro espaço, `moverParaEspaco` da cola),
 * `{ acao: "moverAba", id, index }` (o `tab.move` do herdr) e `{ acao: "moverJanela", ordem }` (a faixa inteira, já na
 * ordem nova). Null quando soltar ali não faz nada: por isso serve
 * também para decidir o realce do alvo.
 */
export function efeitoDoArrasto(arrasto, alvo, cena) {
  if (!arrasto || !alvo) return null;
  if (arrasto.tipo === "pasta") {
    if (alvo.tipo !== "pasta" || alvo.id === arrasto.id) return null;
    const indice = cena.pastas.findIndex((p) => p.id === alvo.id);
    return indice < 0 ? null : { acao: "moverPasta", id: arrasto.id, indice };
  }
  if (arrasto.tipo === "agente") {
    const de = cena.agente?.(arrasto.id);
    if (!de) return null;
    // Sobre um espaço, ou sobre um agente de outro espaço: o chat muda de espaço (HERDR-115, decisões 8 e 10).
    if (alvo.tipo === "espaco") return mudarDeEspaco(arrasto.id, de.espaco, alvo.id, cena);
    if (alvo.tipo !== "agente" || alvo.id === arrasto.id) return null;
    const para = cena.agente?.(alvo.id);
    if (!para) return null;
    if (de.espaco !== para.espaco) return mudarDeEspaco(arrasto.id, de.espaco, para.espaco, cena);
    const lista = cena.agentesNoEspaco?.(de.espaco);
    if (!lista) return null;
    const ordem = reordenar(lista, arrasto.id, alvo.id);
    return ordem ? { acao: "moverAgente", espaco: de.espaco, chave: de.chave, ordem } : null;
  }
  if (arrasto.tipo === "janela") {
    if (alvo.tipo !== "janela" || !Array.isArray(cena.janelas)) return null;
    const ordem = reordenar(cena.janelas, arrasto.id, alvo.id);
    return ordem ? { acao: "moverJanela", ordem } : null;
  }
  if (arrasto.tipo === "aba") {
    if (alvo.tipo !== "aba" || alvo.id === arrasto.id) return null;
    const de = cena.aba?.(arrasto.id);
    const para = cena.aba?.(alvo.id);
    if (!de || !para) return null;
    // as fixadas ficam à esquerda: arrastar só reordena dentro do grupo (fixada com fixada, normal com normal)
    if (Boolean(de.fixada) !== Boolean(para.fixada)) return null;
    return { acao: "moverAba", id: arrasto.id, index: para.index };
  }
  if (arrasto.tipo !== "espaco") return null;
  const de = cena.espaco(arrasto.id);
  if (!de) return null;
  if (alvo.tipo === "fora") return de.pasta === null && de.por === "arrasto" ? null : { acao: "atribuir", chave: de.chave, pasta: null };
  if (alvo.tipo === "pasta") return de.pasta === alvo.id ? null : { acao: "atribuir", chave: de.chave, pasta: alvo.id };
  if (alvo.tipo !== "espaco") return null;
  const para = cena.espaco(alvo.id);
  if (!para || alvo.id === arrasto.id) return null;
  if (para.pasta !== de.pasta) return { acao: "atribuir", chave: de.chave, pasta: para.pasta };
  // Como no herdr: um espaço só muda de lugar entre os da mesma máquina.
  if ((para.maquina ?? null) !== (de.maquina ?? null)) return null;
  return { acao: "moverEspaco", id: arrasto.id, index: para.index };
}

/**
 * O chat `terminal` do espaço `de` para o `para`: só entre espaços desta máquina (os rótulos usam o id local; espaço de
 * outra máquina fica de fora, spec `espaco-do-chat`). Null quando não muda nada ou o espaço não é conhecido.
 */
function mudarDeEspaco(terminal, de, para, cena) {
  if (!para || para === de || typeof cena.espaco !== "function") return null;
  const destino = cena.espaco(para);
  if (!destino || destino.maquina || cena.espaco(de)?.maquina) return null;
  return { acao: "moverParaEspaco", terminal, espaco: para };
}

/**
 * O que a vista realça enquanto o arrasto está sobre `alvo` (null: soltar ali não faz nada):
 * - `{ tipo: "linha", alvo, lado: "antes" | "depois" }`: linha de 2 px (horizontal na barra, vertical nas abas).
 * - `{ tipo: "pasta", pasta }`: pasta que recebe o espaço (null: fora de pasta).
 * - `{ tipo: "espaco", espaco }`: espaço que recebe o chat arrastado.
 */
export function realceDoArrasto(arrasto, alvo, cena) {
  const e = efeitoDoArrasto(arrasto, alvo, cena);
  if (!e) return null;
  if (e.acao === "atribuir") return { tipo: "pasta", pasta: e.pasta };
  if (e.acao === "moverParaEspaco") return { tipo: "espaco", espaco: e.espaco };
  if (e.acao === "moverEspaco") {
    const de = cena.espaco(arrasto.id);
    const para = cena.espaco(alvo.id);
    return { tipo: "linha", alvo: `espaco:${alvo.id}`, lado: de.index < para.index ? "depois" : "antes" };
  }
  if (e.acao === "moverPasta") {
    const de = cena.pastas.findIndex((p) => p.id === arrasto.id);
    return { tipo: "linha", alvo: `pasta:${alvo.id}`, lado: de < e.indice ? "depois" : "antes" };
  }
  if (e.acao === "moverAgente") {
    const de = cena.agente(arrasto.id);
    const para = cena.agente(alvo.id);
    return { tipo: "linha", alvo: `agente:${alvo.id}`, lado: de.indice < para.indice ? "depois" : "antes" };
  }
  if (e.acao === "moverJanela") {
    const de = cena.janelas.indexOf(arrasto.id);
    const para = cena.janelas.indexOf(alvo.id);
    return { tipo: "linha", alvo: `janela:${alvo.id}`, lado: de < para ? "depois" : "antes" };
  }
  if (e.acao === "moverAba") {
    const de = cena.aba(arrasto.id);
    const para = cena.aba(alvo.id);
    return { tipo: "linha", alvo: `aba:${alvo.id}`, lado: de.index < para.index ? "depois" : "antes" };
  }
  return null;
}
