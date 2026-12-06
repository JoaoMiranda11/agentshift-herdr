// Cópia de mod/agentshift/lib/presenca.js (um mod não importa arquivo de outro).
// Sabe se a vista está à mostra sem a plataforma dizer: cópia escondida (coluna oculta, aba inativa, janela
// minimizada) segue viva e com os timers correndo, não recebe `close()`, mas o `render` dela não roda. Cada batida
// do timer pede um desenho; duas batidas seguidas sem desenho no meio provam que ela sumiu.
// Serve para soltar o que só faz sentido à mostra, como a vigia de pasta: `aoEsconder` solta, `aoVoltar` realoca.
// Uso na vista: `armar(cx)` no init e `noRender()` no começo do render. O primeiro render já conta como volta.
// 30 s: cada batida redesenha a janela inteira (o render de um mod redesenha tudo). Com 5 s, a janela Git à mostra no
// painel custava 12 desenhos por minuto parada e a CPU passava da nativa (linha de base da refeitura da M1). A volta é
// percebida na hora (o render roda ao reaparecer); só soltar a vigia de quem sumiu leva até um minuto.
export function criarPresenca({ intervaloMs = 30_000, aoVoltar, aoEsconder }) {
  if (!(intervaloMs >= 1000)) throw new Error(`intervaloMs deve ser >= 1000 (recebido ${intervaloMs})`);
  let aMostra = false;
  let desenhou = false;
  // Quem escuta não pode derrubar o render nem o timer da vista.
  const avisar = (f) => {
    try {
      f?.();
    } catch {
      /* fica para a vista mostrar o próprio erro */
    }
  };
  const p = {
    get aMostra() {
      return aMostra;
    },
    // Único timer deste módulo; o intervalo já passou pelo piso de 1 s lá em cima.
    armar(cx) {
      return cx.timer.every(intervaloMs, (cx) => p.bater(cx));
    },
    bater(cx) {
      if (aMostra && !desenhou) {
        aMostra = false;
        avisar(aoEsconder);
      }
      desenhou = false;
      cx.notify(); // escondida, o pedido não custa nada: o render só roda quando ela aparece
    },
    noRender() {
      desenhou = true;
      if (aMostra) return;
      aMostra = true;
      avisar(aoVoltar);
    },
  };
  return p;
}
