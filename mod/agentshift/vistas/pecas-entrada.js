// Peças comuns da Entrada e da captura: a ponte com os arquivos (readTextFile/writeTextFile), os destinos possíveis de um
// item (pastas e "Fora de pasta") e o nome para pessoa de cada um.
import { readTextFile } from "herdr";
import { gravarCriandoPasta } from "../lib/gravar-do-mod.js";

/** A casca do herdr para `lib/entrada.js`: a primeira gravação cria a pasta se o herdr recusar por ela faltar. */
export const ioDaEntrada = {
  ler: (caminho) => readTextFile(caminho),
  gravar: (caminho, texto, esperado) => gravarCriandoPasta(caminho, texto, esperado),
};

/** Os destinos de um item: cada pasta e, por fim, "fora de pasta" (id null). */
export const destinos = (c) => [...c.estado.pastas.map((p) => ({ id: p.id, nome: p.nome, cor: p.cor })), { id: null, nome: "Fora de pasta", cor: null }];

/** Onde a captura cai por padrão: a pasta do escopo; em "Todas", a do espaço à frente; sem espaço, fora de pasta. */
export function destinoPadrao(c) {
  if (c.escopo) return c.escopo;
  return c.ativo ? c.pastaDe(c.ativo) ?? null : null;
}

export const nomeDoDestino = (c, id) => destinos(c).find((d) => d.id === id)?.nome ?? "Fora de pasta";
