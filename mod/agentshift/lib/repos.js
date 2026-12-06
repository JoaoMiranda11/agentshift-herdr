// Repositórios git das pastas dos espaços, para a regra de pasta "por repositório". Módulo puro: quem roda o git e
// grava o cache é a ponte (`repos-do-mod.js`). O repositório é identificado pelo `comum` (git-common-dir), igual em
// todas as worktrees; o id é nosso e sobrevive a mover a pasta do repositório (reassociar).
import { chaveDaPasta } from "./pastas.js";

export { chaveDaPasta };

const VAZIO = () => ({ v: 1, repos: {}, pastas: {}, sugestoes: {} });
const ALFABETO = "abcdefghijklmnopqrstuvwxyz0123456789";

/** Gerador de id padrão (o módulo põe o `r-` na frente). Nos testes, injete o seu. */
export const gerarIdRepo = () => Array.from({ length: 8 }, () => ALFABETO[Math.floor(Math.random() * ALFABETO.length)]).join("");

const objeto = (x) => (x && typeof x === "object" && !Array.isArray(x) ? x : null);
const texto = (x) => typeof x === "string" && x !== "";


/**
 * Normaliza o que veio do `shared`: o que não tem forma de cache vira cache vazio, entradas ruins somem.
 * @returns {any}
 */
export function lerRepos(raw) {
  const r = objeto(raw);
  const c = VAZIO();
  if (!r) return c;
  for (const [id, x] of Object.entries(objeto(r.repos) ?? {})) {
    if (objeto(x) && texto(x.comum)) {
      c.repos[id] = { nome: String(x.nome ?? ""), comum: x.comum, maquina: x.maquina ?? null, raiz: String(x.raiz ?? "") };
    }
  }
  for (const [k, x] of Object.entries(objeto(r.pastas) ?? {})) {
    if (objeto(x) && x.nao === true) c.pastas[k] = { nao: true };
    else if (objeto(x) && texto(x.comum) && texto(x.topo)) c.pastas[k] = { comum: x.comum, topo: x.topo };
  }
  for (const [k, id] of Object.entries(objeto(r.sugestoes) ?? {})) {
    if (texto(id) && c.repos[id]) c.sugestoes[k] = id;
  }
  return c;
}

/** Os argumentos do git que a ponte roda (e o teste com git de verdade confere). */
export const argsRevParse = (caminho) => ["-C", caminho, "rev-parse", "--path-format=absolute", "--git-common-dir", "--show-toplevel"];
export const argsRaiz = (caminho) => ["-C", caminho, "rev-list", "--max-parents=0", "HEAD"];

/** Saída do `rev-parse` (comum, depois topo): duas linhas, senão null. */
export function lerRevParse(stdout) {
  if (typeof stdout !== "string") return null;
  const linhas = stdout.split("\n").map((l) => l.replace(/\r$/, "")).filter((l) => l.trim() !== "");
  if (linhas.length !== 2) return null;
  return { comum: linhas[0], topo: linhas[1] };
}

/** Primeira linha do `rev-list --max-parents=0` (repositório sem commit: ""). */
export const lerRaiz = (stdout) => (typeof stdout === "string" ? stdout.split("\n")[0].trim() : "");

export const nomeDoRepo = (comum) => {
  const sem = String(comum).replace(/\/+$/, "").replace(/\/\.git$/, "");
  return sem.slice(sem.lastIndexOf("/") + 1) || sem;
};

const achar = (cache, maquina, comum) =>
  Object.entries(cache.repos).find(([, r]) => r.comum === comum && (r.maquina ?? null) === (maquina ?? null));

export function repoDaPasta(cache, maquina, caminho) {
  const c = lerRepos(cache);
  const p = c.pastas[chaveDaPasta(maquina, caminho)];
  if (!p || p.nao) return null;
  const r = achar(c, maquina, p.comum);
  return r ? { id: r[0], topo: p.topo } : null;
}

export const faltaLer = (cache, maquina, caminho) => !(chaveDaPasta(maquina, caminho) in lerRepos(cache).pastas);

/**
 * Esquece a leitura de uma pasta ("Reler repositório"): a pasta que virou repositório depois (`git init`) ou que foi
 * lida com a máquina fora do ar fica "não é repositório" no cache até alguém reler. Os repositórios ficam.
 */
export function esquecerPasta(cache, maquina, caminho) {
  const c = lerRepos(cache);
  delete c.pastas[chaveDaPasta(maquina, caminho)];
  return c;
}

function idNovo(cache, gerarId) {
  for (let i = 0; i < 50; i++) {
    const id = `r-${gerarId()}`;
    if (!cache.repos[id]) return id;
  }
  throw new Error("não consegui gerar um id de repositório livre");
}

/** `existe(comum)` (síncrono: a ponte já olhou o disco) diz se um `comum` antigo ainda existe. */
export function registrar(cache, maquina, caminho, leitura, existe, gerarId) {
  const c = lerRepos(cache);
  const chave = chaveDaPasta(maquina, caminho);
  if (!leitura || !texto(leitura.comum) || !texto(leitura.topo)) {
    c.pastas[chave] = { nao: true };
    return c;
  }
  c.pastas[chave] = { comum: leitura.comum, topo: leitura.topo };
  if (achar(c, maquina, leitura.comum) || c.sugestoes[leitura.comum]) return c;
  const raiz = leitura.raiz ?? "";
  const antigo = raiz && Object.entries(c.repos).find(([, r]) => (r.maquina ?? null) === (maquina ?? null) && r.raiz === raiz && !existe(r.comum));
  if (antigo) {
    c.sugestoes[leitura.comum] = antigo[0];
    return c;
  }
  c.repos[idNovo(c, gerarId)] = { nome: nomeDoRepo(leitura.comum), comum: leitura.comum, maquina: maquina ?? null, raiz };
  return c;
}

/** Aceita a sugestão: o repositório antigo passa a apontar para o `comum` novo. */
export function reassociar(cache, comumNovo) {
  const c = lerRepos(cache);
  const id = c.sugestoes[comumNovo];
  if (!id) return c;
  c.repos[id] = { ...c.repos[id], comum: comumNovo, nome: nomeDoRepo(comumNovo) };
  delete c.sugestoes[comumNovo];
  return c;
}

/** Recusa a sugestão: o `comum` novo vira um repositório novo (mesma máquina e raiz do que foi sugerido). */
export function recusarSugestao(cache, comumNovo, gerarId) {
  const c = lerRepos(cache);
  const id = c.sugestoes[comumNovo];
  if (!id) return c;
  const { maquina, raiz } = c.repos[id];
  delete c.sugestoes[comumNovo];
  c.repos[idNovo(c, gerarId)] = { nome: nomeDoRepo(comumNovo), comum: comumNovo, maquina, raiz };
  return c;
}

/**
 * Leitor único de repositórios: fila sem repetição, um `executar` por vez. `executar(maquina, caminho)` devolve
 * `{ comum, topo, raiz } | null`; `existe(maquina, comum)` é assíncrono. Ao voltar, grava sobre o cache de agora
 * (`lerCache()`), não sobre o de quando pediu: outra escrita pode ter acontecido no meio.
 */
export function criarLeitorDeRepos({ executar, existe, lerCache, gravarCache, gerarId }) {
  let fila = [];
  let rodando = null;
  let geracao = 0;
  let emVoo = null;

  async function um({ maquina, caminho }, minha) {
    if (!faltaLer(lerCache(), maquina, caminho)) return;
    let leitura = null;
    try {
      leitura = (await executar(maquina, caminho)) ?? null;
    } catch {
      leitura = null; // pasta sem repositório (ou máquina fora): nunca exceção para fora
    }
    if (minha !== geracao) return;
    // Só consulta o disco quando há repositório antigo de mesma raiz que poderia ter sido movido.
    const vivos = new Map();
    if (leitura?.raiz) {
      for (const r of Object.values(lerRepos(lerCache()).repos)) {
        if ((r.maquina ?? null) !== (maquina ?? null) || r.raiz !== leitura.raiz || r.comum === leitura.comum) continue;
        try {
          vivos.set(r.comum, Boolean(await existe(maquina, r.comum)));
        } catch {
          vivos.set(r.comum, true); // sem resposta: não sugere mover
        }
      }
    }
    if (minha !== geracao) return;
    gravarCache(registrar(lerCache(), maquina, caminho, leitura, (comum) => vivos.get(comum) ?? true, gerarId));
  }

  async function andar() {
    while (fila.length) {
      const item = fila.shift();
      emVoo = item.chave;
      try {
        await um(item, geracao);
      } catch {
        // falha ao gravar: a pasta continua "faltando" e um próximo pedido tenta de novo
      }
      emVoo = null;
    }
    rodando = null;
  }

  return {
    pedir(maquina, caminho) {
      const chave = chaveDaPasta(maquina, caminho);
      if (!faltaLer(lerCache(), maquina, caminho)) return;
      if (fila.some((i) => i.chave === chave) || emVoo === chave) return;
      fila.push({ maquina, caminho, chave });
      if (!rodando) rodando = andar();
    },
    // Largar a fila e ignorar a leitura em voo (a vista saiu do ar ou o mod recarregou).
    descartar() {
      fila = [];
      geracao++;
    },
    ocupado: () => rodando !== null,
    /** Promessa que resolve quando a fila esvazia (para teste e para a ponte). */
    ocioso: () => rodando ?? Promise.resolve(),
  };
}
