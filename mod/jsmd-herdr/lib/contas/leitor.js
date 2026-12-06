// O leitor único das contas, compartilhado por todas as cópias da vista: uma fila sem repetição (pedir um provedor
// que já está na fila ou em voo não lê de novo), um de cada vez, e o resultado em memória do módulo. `descartar()`
// larga a fila e a leitura em voo: se ela responder depois, a resposta é ignorada. Módulo puro: as fontes vêm por
// parâmetro.

/**
 * `fontes`: { [id]: () => Promise<{ leitura?, aviso?, esperas? }> }, ou uma função que as devolve (lidas a cada pedido).
 * `agora()`: relógio (ms).
 */
export function criarLeitorDeContas({ fontes: dadas, agora = () => Date.now() }) {
  const fontesAgora = () => (typeof dadas === "function" ? dadas() : dadas);
  let estado = new Map(); // id -> { leitura?, aviso?, esperas?, lidoEm }
  let fila = [];
  let emVoo = null;
  let desde = 0;
  let laco = 0; // muda a cada descarte: o laço antigo sai sem mexer em nada
  let rodando = false;
  let pedidos = []; // { faltam: Set, aoMudar, ok }

  const avisar = (id) => {
    for (const p of pedidos) {
      p.faltam.delete(id);
      try {
        p.aoMudar?.(id);
      } catch {
        /* quem escuta não derruba o leitor */
      }
    }
    const prontos = pedidos.filter((p) => !p.faltam.size);
    pedidos = pedidos.filter((p) => p.faltam.size);
    for (const p of prontos) p.ok();
  };

  async function andar(meu) {
    while (fila.length && meu === laco) {
      const id = fila.shift();
      emVoo = id;
      desde = agora();
      let r;
      try {
        r = await fontesAgora()[id]();
      } catch (e) {
        r = { aviso: { tipo: "erro", texto: `falhou: ${String(e?.message ?? e).slice(0, 120)}` } };
      }
      if (meu !== laco) return; // descartada: chegou atrasada
      const novo = r && typeof r === "object" ? r : {};
      const antes = estado.get(id);
      // Uma leitura que falhou não apaga a última boa: a vista mostra a boa com o aviso ao lado.
      estado.set(id, { ...novo, ...(!novo.leitura && antes?.leitura ? { leitura: antes.leitura } : {}), lidoEm: agora() });
      emVoo = null;
      avisar(id);
    }
    if (meu === laco) {
      emVoo = null;
      rodando = false;
    }
  }

  return {
    /**
     * Pede a leitura de `ids` (os sem fonte são ignorados). `aoMudar(id)` roda a cada provedor lido. A promessa
     * resolve quando todos os pedidos foram lidos (ou descartados).
     */
    pedir(ids, aoMudar) {
      const fontes = fontesAgora();
      const validos = [...new Set(ids)].filter((id) => typeof fontes[id] === "function");
      for (const id of validos) if (id !== emVoo && !fila.includes(id)) fila.push(id);
      const promessa = validos.length ? new Promise((ok) => pedidos.push({ faltam: new Set(validos), aoMudar, ok })) : Promise.resolve();
      if (!rodando && fila.length) {
        rodando = true;
        void andar(laco);
      }
      return promessa;
    },
    /** Larga a fila e ignora a leitura em voo; quem esperava é liberado. */
    descartar() {
      laco++;
      fila = [];
      emVoo = null;
      rodando = false;
      const soltos = pedidos;
      pedidos = [];
      for (const p of soltos) p.ok();
    },
    ver: (id) => estado.get(id),
    lendo: (id) => emVoo === id || fila.includes(id),
    ocupado: () => rodando,
    /** Há quanto tempo a leitura em voo começou (0: nenhuma). */
    ocupadoHa: () => (emVoo ? agora() - desde : 0),
    /** A hora da leitura mais recente (de qualquer provedor), ou undefined. */
    ultimaLeitura() {
      let m;
      for (const v of estado.values()) if (!m || v.lidoEm > m) m = v.lidoEm;
      return m;
    },
    /** Para teste: esquece tudo. */
    zerar() {
      this.descartar();
      estado = new Map();
    },
  };
}
