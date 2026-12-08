// O gerenciador de plugins (MP-b, B5): as contas e os textos da vista `config-plugins`, sem a plataforma. A vista só
// desenha e chama a ponte (`lib/plugins-do-mod.js`); nenhuma regra de instalação mora aqui nem lá: quem lista, planeja,
// instala e remove é o instalador (`instalar.ts`).
import { DADOS } from "./caminhos.js";

/** A chave do `shared` com o resultado da última instalação ou remoção: sobrevive à recarga do mod (E1 MP-b). */
export const CHAVE_DO_ULTIMO = "jsmd-herdr.plugins.ultimo";
/** Por quanto tempo a faixa do resultado aparece depois da operação. */
export const VALIDADE_DO_ULTIMO_MS = 15 * 60_000;

export const commitCurto = (c) => (typeof c === "string" && c ? c.slice(0, 7) : null);
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

/**
 * A origem (D84) em duas linhas fixas, o caminho da cópia local numa e o commit na outra. A vista desenha cada uma numa
 * linha só (cortada, com o texto inteiro na dica): a altura não depende do tamanho do caminho (quebrando ou não, ele
 * mudava de lugar os botões de baixo).
 */
export function linhasDaOrigem(origem) {
  if (!origem?.caminho) return null;
  const c = commitCurto(origem.commit);
  return [`Origem: cópia local ${origem.caminho}`, `${c ? `commit ${c}` : "sem git: commit desconhecido"}${origem.alterada ? ", com mudanças fora do commit" : ""}`];
}

/** O que a forma diz para quem lê, e a dica do chip. */
export const FORMAS = {
  embutido: { rotulo: "embutido", dica: "Fica em plugins/ dentro do jsmd-herdr; instalar ou remover recarrega o mod (~100 ms)" },
  plugin: { rotulo: "pasta própria", dica: "Fica na pasta dele em mods/, ao lado do jsmd-herdr, e troca estado com ele por shared" },
  terceiro: { rotulo: "de terceiros", dica: "Vem de um repositório público da lista permitida, com commit e hash fixos" },
};

/** O chip do estado de um instalado: igual à cópia local, com atualização, ou alterado na casa. */
export const ESTADOS = {
  atualizado: { rotulo: "instalado", cor: "ansi2", dica: "Instalado, igual à cópia local" },
  atualizacao: { rotulo: "atualização", cor: "ansi4", dica: "A cópia local tem uma versão diferente: Atualizar… mostra o que muda" },
  alterado: { rotulo: "alterado", cor: "ansi3", dica: "Algum arquivo instalado foi mudado na casa: o instalador não o sobrescreve" },
  pendente: { rotulo: "não terminou", cor: "ansi3", dica: "No registro, mas fora do layout ou do índice: Concluir instalação grava os dois" },
};

/** Os itens da lista, já filtrados (`busca` no nome e na descrição; `filtro`: todos, instalados ou disponiveis). */
export function itensDaLista(listagem, { busca = "", filtro = "todos" } = {}) {
  const termo = String(busca ?? "").trim().toLowerCase();
  const todos = Array.isArray(listagem?.disponiveis) ? listagem.disponiveis : [];
  const casa = (p) => !termo || `${p.nome} ${p.descricao ?? ""} ${p.id}`.toLowerCase().includes(termo);
  const instalados = todos.filter((p) => p.instalado && casa(p));
  const disponiveis = todos.filter((p) => !p.instalado && casa(p));
  return {
    instalados: filtro === "disponiveis" ? [] : instalados,
    disponiveis: filtro === "instalados" ? [] : disponiveis,
    nenhumInstalado: !todos.some((p) => p.instalado),
    buscaVazia: Boolean(termo) && !instalados.length && !disponiveis.length,
  };
}

/**
 * A linha de baixo do cartão: o commit da origem, o número de arquivos (o `plugin.json` não tem versão) e, de
 * terceiros, o hash fixado.
 */
export function linhaDoCartao(p, listagem) {
  const commit = p.terceiro ? commitCurto(p.terceiro.commit) : commitCurto(listagem?.origem?.commit);
  const hash = p.terceiro?.hash ? [`hash sha256:${String(p.terceiro.hash).slice(0, 12)}`] : [];
  return [commit ? `commit ${commit}` : "commit desconhecido", plural(p.nArquivos ?? 0, "arquivo", "arquivos"), ...hash].join(" · ");
}

/**
 * A procedência no cartão de um plugin de terceiros (E1 B5): o repositório da lista permitida (o hash curto vai na linha
 * do commit; o inteiro, na dica). Null para os nossos (a origem deles é a linha da cópia local, no alto da seção).
 */
export function procedenciaDoCartao(p) {
  const t = p?.terceiro;
  if (!t?.repositorio) return null;
  return {
    texto: `Repositório: ${t.repositorio} ✓ permitido`,
    dica: `Só da lista permitida do instalador, no commit ${t.commit} e com o hash sha256:${t.hash} (cada arquivo é conferido antes de gravar)`,
  };
}

/**
 * O aviso do que falta para o plugin funcionar (um programa de fora que o plugin de terceiros roda, ou a configuração
 * que ele pede e ainda não existe: o `init` dele nunca rodou), ou null.
 */
export function faltaDoCartao(p) {
  const faltam = Array.isArray(p?.faltam) ? p.faltam : [];
  const semConfig = Array.isArray(p?.semConfig) ? p.semConfig : [];
  if (!faltam.length && semConfig.length) {
    const dicas = semConfig.map((nome) => (Array.isArray(p.requer) ? p.requer.find((r) => r?.programa === nome)?.config?.dica : null)).filter(Boolean);
    return `O programa ${semConfig.join(", ")} está instalado, mas sem configuração${dicas.length ? `: ${dicas.join("; ")}` : ""}.`;
  }
  if (!faltam.length) return null;
  const dicas = faltam.map((nome) => (Array.isArray(p.requer) ? p.requer.find((r) => r?.programa === nome)?.dica : null)).filter(Boolean);
  return `Precisa do programa ${faltam.join(", ")}, que não foi achado${dicas.length ? `: ${dicas.join("; ")}` : ""}.`;
}

/**
 * As ações do cartão: instalar; ou, instalado, concluir (no registro mas fora do índice ou do layout: uma instalação
 * que caiu entre as fases), atualizar (com atualização) e remover.
 */
export function acoesDoItem(p) {
  if (!p.instalado) return ["instalar"];
  if (p.pendente) return ["concluir", "remover"];
  return p.estado === "atualizacao" ? ["atualizar", "remover"] : ["remover"];
}

/** Os textos da tela de confirmação de um plano. */
export function textosDoPlano(plano) {
  const nome = (plano?.plugins ?? []).map((p) => p.nome).join(", ") || (plano?.ids ?? []).join(", ");
  const remover = plano?.acao === "remover";
  const atualizar = !remover && (plano?.arquivos ?? []).some((a) => a.marca === "~" || a.marca === "=") && !(plano?.arquivos ?? []).some((a) => a.marca === "+");
  const lista = (plano?.arquivos ?? []).filter((a) => a.marca !== "=");
  return {
    titulo: remover ? `Confirmar remoção: ${nome}` : atualizar ? `Confirmar atualização: ${nome}` : `Confirmar instalação: ${nome}`,
    subtitulo: `Arquivos que serão ${remover ? "apagados" : "gravados"} (${lista.length})`,
    botao: remover ? "Confirmar remoção" : atualizar ? "Confirmar e atualizar" : "Confirmar e instalar",
    dicaDoBotao: remover ? "Apagar somente os arquivos listados deste plugin" : "Gravar os arquivos listados, conferidos pelo instalador",
    aviso: remover
      ? `Apenas os arquivos registrados como deste plugin serão apagados. Suas configurações em ${DADOS}/ são preservadas.`
      : "Plugins rodam com os mesmos poderes do jsmd-herdr (executar programas, ler arquivos e usar a rede). Só confirme se confia neste plugin.",
    arquivos: lista,
    remover,
  };
}

/** A procedência do plano: a cópia local (os nossos) ou o repositório permitido com commit e hash (terceiros). */
export function procedencia(plugin) {
  const o = plugin?.origem;
  const forma = plugin?.forma === "embutido" ? `embutido em plugins/${plugin.id}/` : `plugin de pasta própria em mods/${plugin?.mod ?? plugin?.id}/`;
  if (o?.tipo === "terceiro") return [`Repositório: ${o.repositorio} ✓ permitido`, `Commit: ${o.commit}`, `Hash: sha256:${o.hash}`, `Forma: ${forma}`];
  return [...(linhasDaOrigem(o) ?? ["Origem: cópia local"]), `Forma: ${forma}`];
}

/** O que dizer de cada falha da ponte (`{ ok: false, codigo, erro }`). */
export function motivoDaFalha(r, casa) {
  const reinstalar = `node instalar.ts --casa ${casa}`;
  switch (r?.codigo) {
    case "sem-node":
      return `Node não encontrado para rodar o instalador. Instale o Node 24 ou mais novo e reinstale o jsmd-herdr da cópia local (${reinstalar}).`;
    case "sem-origem":
      return `Esta casa não sabe de onde o jsmd-herdr veio (falta o registro dos plugins). Na cópia local do repositório, rode ${reinstalar}.`;
    case "origem-sumiu":
      return `A cópia local do jsmd-herdr (${r.caminho}) não existe mais. Faça git clone do repositório de novo e, na cópia nova, rode ${reinstalar}.`;
    case "plano":
      return "A cópia local mudou desde o plano: a lista abaixo é a nova. Confira e confirme de novo.";
    default:
      return String(r?.erro ?? "o instalador não respondeu").trim();
  }
}

/**
 * A faixa do resultado depois da recarga: o que o `shared` diz que foi feito, conferido na lista atual. Null se não há
 * resultado recente.
 */
export function faixaDoUltimo(ultimo, listagem, agora) {
  if (!ultimo || typeof ultimo !== "object" || !Array.isArray(ultimo.ids)) return null;
  if (typeof ultimo.em === "number" && agora - ultimo.em > VALIDADE_DO_ULTIMO_MS) return null;
  const nome = (Array.isArray(ultimo.nomes) && ultimo.nomes.length ? ultimo.nomes : ultimo.ids).join(", ");
  const plural2 = ultimo.ids.length > 1;
  if (ultimo.estado === "falhou") return { tipo: "erro", texto: `${ultimo.acao === "remover" ? "A remoção" : "A instalação"} de ${nome} falhou: ${ultimo.erro ?? "veja a lista"}` };
  if (!listagem) return null;
  // Instalado de verdade: no registro, no índice e no layout (`pendente` é o que caiu entre as fases) e, depois de
  // atualizar, igual à cópia local.
  const prontos = new Set((listagem.disponiveis ?? []).filter((p) => p.instalado && !p.pendente && !(ultimo.acao === "atualizar" && p.estado === "atualizacao")).map((p) => p.id));
  const noRegistro = new Set((listagem.disponiveis ?? []).filter((p) => p.instalado).map((p) => p.id));
  const ok = ultimo.acao === "remover" ? ultimo.ids.every((id) => !noRegistro.has(id)) : ultimo.ids.every((id) => prontos.has(id));
  if (!ok) return { tipo: "aviso", texto: `${ultimo.acao === "remover" ? "A remoção" : "A instalação"} de ${nome} não terminou: confira a lista e tente de novo.` };
  const verbo = ultimo.acao === "remover" ? (plural2 ? "removidos" : "removido") : ultimo.acao === "atualizar" ? (plural2 ? "atualizados" : "atualizado") : (plural2 ? "instalados" : "instalado");
  return { tipo: "ok", texto: `Plugin${plural2 ? "s" : ""} ${nome} ${verbo}.` };
}
