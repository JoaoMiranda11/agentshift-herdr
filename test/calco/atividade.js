// Contador compartilhado entre o `cx` e o calço do herdr: `assentar` só dá a poeira por baixa quando nada novo foi
// iniciado e nenhuma chamada do herdr (exec, leitura...) ainda voa.
export const atividade = {
  contador: 0,
  voando: 0,
  marcar() {
    atividade.contador++;
  },
  /** Envolve uma chamada assíncrona do calço: conta enquanto ela não volta. */
  async voo(f) {
    atividade.voando++;
    atividade.marcar();
    try {
      return await f();
    } finally {
      atividade.voando--;
      atividade.marcar();
    }
  },
};
