// Cópia de mod/agentshift/lib/guardados.js (um mod não importa arquivo de outro; test/copias.test.ts confere que não diverge).
// Espaços que sumiram do herdr sem "Fechar o espaço" explícito: o mod os mantém na barra até reabrir ou remover.
// Puro: compara o desenho anterior desta cópia com os espaços de agora; nunca usa `shared` daqui.

const txt = (v) => typeof v === "string" && v !== "";

/** Um registro gravado em `agentshift.pastas.guardados`. */
export function normalizarGuardado(g) {
  if (!g || typeof g.chave !== "string" || !g.chave) return null;
  return {
    chave: g.chave,
    nome: String(g.nome ?? "").trim().slice(0, 80) || "Espaço",
    pasta: txt(g.pasta) ? g.pasta : null,
    maquina: txt(g.maquina) ? g.maquina : null,
    pastaId: g.pastaId === null || txt(g.pastaId) ? g.pastaId : null,
  };
}

/** Lê o array gravado; sem duplicar pela `chave`. */
export function lerGuardados(raw) {
  const vistos = new Set();
  const guardados = [];
  for (const g of Array.isArray(raw) ? raw : []) {
    const n = normalizarGuardado(g);
    if (!n || vistos.has(n.chave)) continue;
    vistos.add(n.chave);
    guardados.push(n);
  }
  return guardados;
}

/** O que guardar de um espaço vivo para o próximo desenho (`info` = { chave, pasta, caminho }). */
export function snapshotDoEspaco(s, info) {
  if (!s || !info?.chave) return null;
  return {
    chave: info.chave,
    nome: s.name ?? "",
    pasta: s.folder ?? info.caminho ?? null,
    maquina: s.machine ?? null,
    pastaId: info.pasta ?? null,
  };
}

const igual = (a, b) => a.length === b.length && a.every((g, i) => g.chave === b[i].chave
  && g.nome === b[i].nome && g.pasta === b[i].pasta && g.maquina === b[i].maquina && g.pastaId === b[i].pastaId);

/**
 * Atualiza `guardados`: tira quem voltou vivo; quem estava no desenho anterior e sumiu (e não foi fechado de propósito)
 * entra na lista.
 * @param {ReturnType<lerGuardados>} guardados
 * @param {ReturnType<snapshotDoEspaco>[]} anterior snapshots do desenho anterior desta cópia
 * @param {Set<string>} chavesVivas chaves com espaço no herdr agora
 * @param {Set<string>} fechadosExplicitos chaves marcadas antes de `space.close` confirmado
 */
export function reconciliarGuardados(guardados, anterior, chavesVivas, fechadosExplicitos) {
  let saida = guardados.filter((g) => !chavesVivas.has(g.chave));
  const tem = new Set(saida.map((g) => g.chave));
  for (const ant of anterior) {
    if (!ant?.chave || chavesVivas.has(ant.chave) || fechadosExplicitos.has(ant.chave) || tem.has(ant.chave)) continue;
    const n = normalizarGuardado(ant);
    if (n) {
      saida.push(n);
      tem.add(n.chave);
    }
  }
  return igual(saida, guardados) ? guardados : saida;
}

/** Remove um espaço guardado da barra (não mexe no herdr). */
export function removerGuardado(estadoPastas, chave) {
  const guardados = (estadoPastas.guardados ?? []).filter((g) => g.chave !== chave);
  if (guardados.length === (estadoPastas.guardados ?? []).length) return estadoPastas;
  return { ...estadoPastas, guardados };
}