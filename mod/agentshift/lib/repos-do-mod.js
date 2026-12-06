// O leitor de repositórios do mod, ligado ao git de verdade (via exec do herdr, na máquina do espaço) e ao
// cache `agentshift.repos`. Um leitor por dado, compartilhado por todas as cópias do mod.
import { exec, readTextFile, shared } from "herdr";
import { publicar } from "./publicar.js";
import { argsRaiz, argsRevParse, criarLeitorDeRepos, gerarIdRepo, lerRaiz, lerRevParse } from "./repos.js";

const CHAVE = "agentshift.repos";
const PRAZO_MS = 10_000;

async function executar(maquina, caminho) {
  const opcoes = { on: maquina ?? null, timeout: PRAZO_MS };
  const r = await exec("git", argsRevParse(caminho), opcoes);
  if (r.code !== 0) return null;
  const lido = lerRevParse(r.stdout);
  if (!lido) return null;
  // Repositório sem commit não tem raiz: fica registrado com raiz "" (não sugere reassociação).
  const raiz = await exec("git", argsRaiz(caminho), opcoes).then((x) => (x.code === 0 ? lerRaiz(x.stdout) : ""), () => "");
  return { ...lido, raiz };
}


export const leitorDeRepos = criarLeitorDeRepos({
  executar,
  existe: async (maquina, comum) => (await readTextFile(`${comum}/HEAD`, { on: maquina ?? null })) !== null,
  lerCache: () => shared(CHAVE),
  gravarCache: (cache) => publicar(CHAVE, cache),
  gerarId: gerarIdRepo,
});
