// Leitura periódica que nasce no render: o herdr-app não roda o render de vista escondida, mas deixa os timers
// correndo. O timer só marca "venceu"; quem lê é o render, então escondida não lê nada.
// Uso na vista: `this.p = criarPeriodico({ intervaloMs, ler })`, `this.p.armar(cx)` no init e `this.p.noRender(cx)`
// no começo do render. `noRender(cx, repetir)`: com `repetir` false (a janela do sistema inativa), a leitura que só o
// timer pediu espera; a primeira e a de evento (`invalidar`) saem sempre.
export function criarPeriodico({ intervaloMs, ler, prazoMs = 30_000, agora = Date.now }) {
  if (!(intervaloMs >= 1000)) throw new Error(`intervaloMs deve ser >= 1000 (recebido ${intervaloMs})`);
  let venceu = true; // nunca leu: a primeira render lê
  let soPeloTempo = false; // o que venceu foi só o timer (nenhum evento pediu a leitura)
  let geracao = 0; // sobe a cada invalidar() e a cada início de leitura
  let emCurso = 0; // a geração da leitura que está voando (0: nenhuma)
  let comecouEm = 0;
  const p = {
    valor: undefined,
    erro: undefined,
    lendo: false,
    lidoEm: undefined,
    // O timer da vista. O intervalo vem de quem criou e já passou pelo piso de 1 s lá em cima: por isso a varredura
    // aceita este `timer.every` sem número à vista.
    armar(cx) {
      return cx.timer.every(intervaloMs, (cx) => p.tique(cx));
    },
    /**
     * Leitura pendurada (um processo que não volta, ou a chamada que uma recarga do herdr-app largou) não pode travar a
     * vista para sempre: passou do prazo, é abandonada e a próxima leitura sai; se um dia responder, a geração a
     * descarta. Visto no timer e no desenho (vista sem timer de leitura, como a Épicos, depende do desenho).
     */
    largarSePassou() {
      if (!p.lendo || agora() - comecouEm <= prazoMs) return false;
      geracao++;
      emCurso = 0;
      p.lendo = false;
      p.erro = new Error(`a leitura passou do prazo de ${Math.round(prazoMs / 1000)} s`);
      venceu = true; // tenta de novo
      soPeloTempo = false;
      return true;
    },
    tique(cx) {
      p.largarSePassou();
      if (!venceu) soPeloTempo = true;
      venceu = true;
      cx.notify(); // escondida, o pedido de desenho não custa nada: o render só roda quando ela aparece
    },
    invalidar() {
      venceu = true;
      soPeloTempo = false;
      geracao++; // a leitura em curso (se houver) fica velha
    },
    noRender(cx, repetir = true) {
      p.largarSePassou();
      if (!venceu || p.lendo) return;
      if (soPeloTempo && !repetir) return; // a repetição espera; vencida continua, e lê quando puder
      venceu = false;
      soPeloTempo = false;
      p.lendo = true;
      comecouEm = agora();
      const minha = ++geracao;
      emCurso = minha;
      cx.spawn(async (cx) => {
        let valor, erro;
        try {
          valor = await ler();
        } catch (e) {
          erro = e ?? new Error("falha na leitura");
        }
        // Só a leitura que está voando libera a vez: uma abandonada que responde tarde não mexe em nada.
        if (emCurso === minha) {
          emCurso = 0;
          p.lendo = false;
        }
        if (minha === geracao) {
          if (erro === undefined) {
            p.valor = valor;
            p.erro = undefined;
          } else {
            p.erro = erro; // o valor antigo fica
          }
          p.lidoEm = agora();
        }
        // descartada ou não, pede render: se invalidaram, ele começa a leitura nova
        cx.notify();
      });
    },
  };
  return p;
}
