// Adaptado de Herdr Pets, roll.js:13–46 e collection.js:20–101 (Giulio Capecchi, MIT, d5ab359; LICENCA-MIT).
// O endereço e a criação do terminal identificam o encontro nas cópias da barra. A coleção é gravada antes do elenco.
import { DADOS } from "../../lib/caminhos.js";
import { ATRIBUTOS, CHAPEUS, ESPECIES, OLHOS, RARIDADES } from "./arte.js";

export const PASTA = DADOS + "/pets";
const NOMES = ["Biscoito", "Pixel", "Tofu", "Mochi", "Pimenta", "Faísca", "Cometa", "Ferrugem", "Sálvia", "Abóbora", "Mirtilo", "Pingo", "Pistache", "Caramelo", "Alecrim", "Brasa"];
const escolher = (lista, sorte) => lista[Math.floor(sorte() * lista.length)];

export function sortearEncontro(agente, id, nome, em, sorte = Math.random) {
  const especie = escolher(ESPECIES, sorte);
  let peso = sorte() * 100;
  const raridade = RARIDADES.find(r => (peso -= r.weight) < 0);
  const shiny = sorte() < 1 / 50;
  const destaque = Math.floor(sorte() * ATRIBUTOS.length);
  const teto = Math.min(100, raridade.floor + 40 + Math.floor(sorte() * (61 - raridade.floor)));
  const atributos = ATRIBUTOS.map((_, i) => i === destaque ? teto : raridade.floor + Math.floor(sorte() * (teto - raridade.floor)));
  return {
    id, endereco: agente.address, agente: nome, espaco: agente.space_name ?? "", em,
    nome: escolher(NOMES, sorte), especie: especie.id, raridade: raridade.id, shiny, atributos,
    olhos: escolher(Object.keys(OLHOS), sorte), chapeu: raridade.stars > 1 ? escolher(Object.keys(CHAPEUS), sorte) : null,
  };
}

export function encontroValido(p) {
  return Boolean(p && [p.nome, p.endereco, p.id].every(s => typeof s === "string" && s.length > 0)
    && typeof p.agente === "string" && typeof p.espaco === "string" && Number.isFinite(p.em) && Number.isFinite(new Date(p.em).getTime())
    && ESPECIES.some(s => s.id === p.especie) && RARIDADES.some(r => r.id === p.raridade)
    && Object.hasOwn(OLHOS, p.olhos) && (p.chapeu === null || Object.hasOwn(CHAPEUS, p.chapeu))
    && typeof p.shiny === "boolean" && Array.isArray(p.atributos) && p.atributos.length === ATRIBUTOS.length
    && p.atributos.every(n => Number.isInteger(n) && n >= 0 && n <= 100));
}

export function lerColecao(texto) {
  if (texto === null) return [];
  let dados;
  try { dados = JSON.parse(texto); }
  catch { throw new Error("a coleção contém JSON inválido"); }
  if (dados?.v !== 1 || !Array.isArray(dados.encontros) || !dados.encontros.every(encontroValido))
    throw new Error("formato ou encontro inválido na coleção");
  return dados.encontros;
}

export async function registrarNascimento(ler, gravar, novo) {
  let antes = await ler();
  for (;;) {
    const encontros = lerColecao(antes);
    const existente = encontros.findLast(p => mesmaSessao(p, novo.endereco, novo.id));
    if (existente) return existente;
    const texto = JSON.stringify({ v: 1, encontros: [...encontros, novo] });
    // O QuickJS não oferece TextEncoder e readTextFile lê até 1 MiB.
    if (encodeURIComponent(texto).replace(/%[0-9A-F]{2}/g, "_").length > 1048576)
      throw new Error("a coleção excederia o limite de leitura de 1 MiB");
    try {
      await gravar(texto, antes);
      return novo;
    } catch (erro) {
      const atual = await ler();
      if (atual === antes) throw erro;
      antes = atual;
    }
  }
}

export function elencoComNascimento(elenco, encontro, agentes, terminais, maquinas) {
  const vivos = new Set([...agentes.map(a => a.address), ...terminais.filter(t => t.state !== "finished").map(t => t.address)]);
  const prontas = new Set(maquinas.filter(m => m.layout === "ready").map(m => m.name ?? ""));
  const manter = ([endereco]) => {
    const maquina = endereco.includes("/") ? endereco.split("/")[0] : "";
    return vivos.has(endereco) || !terminais.length || !prontas.has(maquina);
  };
  return { ...Object.fromEntries(Object.entries(elenco).filter(manter)), [encontro.endereco]: encontro };
}

export const idDaSessao = (endereco, terminal = null) => JSON.stringify([endereco, terminal?.created_ms ?? null]);
// Algumas versões ainda não entregam created_ms na primeira cena. O endereço vale até haver duas criações conhecidas.
export function mesmaSessao(p, endereco, id) {
  if (p?.endereco !== endereco) return false;
  const semCriacao = idDaSessao(endereco);
  return p.id === id || p.id === semCriacao || id === semCriacao;
}

export function acaoDoOvo(etapa, status) {
  if (etapa === "pronto") return "nascer";
  if (etapa === undefined && status === "working") return "armar";
  return "aguardar";
}

export function reunirEncontros(historico, elenco) {
  for (const p of Object.values(elenco)) if (encontroValido(p)) historico.set(p.id, p);
  const porEspecie = new Map();
  let shiny = 0;
  for (const pet of historico.values()) {
    if (!porEspecie.has(pet.especie)) porEspecie.set(pet.especie, []);
    porEspecie.get(pet.especie).push(pet);
    if (pet.shiny) shiny++;
  }
  for (const lista of porEspecie.values()) lista.sort((a, b) => b.em - a.em);
  return { porEspecie, total: historico.size, shiny };
}

export function melhorEncontro(encontros) {
  const estrelas = p => RARIDADES.find(r => r.id === p.raridade).stars;
  return encontros.reduce((melhor, p) => estrelas(p) > estrelas(melhor) || (estrelas(p) === estrelas(melhor) && p.shiny && !melhor.shiny) ? p : melhor);
}
