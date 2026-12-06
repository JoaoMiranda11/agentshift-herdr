// Cópia de mod/agentshift/lib/despertador.js (um mod não importa arquivo de outro; test/copias.test.ts confere).
// Acorda a vista de fora de uma chamada da plataforma. O `cx` de uma chamada (`init`, `render`, um tratador, um
// disparo de timer) só vale durante ela: guardado e usado depois (num aviso de vigia, num `.then`), a janela lança
// "cx is no longer valid" e o erro só sai no log do app (medido na M3). O `cx` de uma tarefa de `cx.spawn` vale
// enquanto ela vive: o despertador é uma tarefa longa, armada no `init`, que dorme numa promessa e, a cada
// `acordar(fn?)`, roda os `fn(cx)` pedidos e um `cx.notify()` com o `cx` DELA (`rodar(fn)`: só o `fn(cx)`, sem
// pedir desenho; serve para começar um `cx.spawn` de fora de uma chamada).
// Uso na vista: `this.despertador = criarDespertador()`, `this.despertador.armar(cx)` no `init` (fora do
// `checking()`), `this.despertador.acordar()` onde não há `cx` (vigia, `.then`), `this.despertador.soltar()` no `close`.
export function criarDespertador() {
  let fila = []; // os { fn, desenhar } pedidos desde a última volta
  let acordarTarefa = null; // resolve a espera da tarefa
  let tarefa = null;
  let solto = false;

  const despertar = () => {
    const ok = acordarTarefa;
    acordarTarefa = null;
    ok?.();
  };

  const pedir = (fn, desenhar) => {
    if (!tarefa || solto) return false;
    fila.push({ fn, desenhar });
    despertar();
    return true;
  };

  return {
    get armado() {
      return tarefa !== null && !solto;
    },
    /** Arma a tarefa longa com o `cx` do `init` (ou de um tratador); uma vez só. */
    armar(cx) {
      if (tarefa || solto) return;
      tarefa = cx.spawn(async (cx) => {
        while (!solto) {
          if (fila.length === 0) await new Promise((ok) => (acordarTarefa = ok));
          if (solto) return;
          const pedidos = fila;
          fila = [];
          for (const { fn } of pedidos) {
            try {
              fn?.(cx);
            } catch (e) {
              console.log(`despertador: um pedido falhou (o despertador segue): ${e}`); // vai ao log do app
            }
          }
          if (pedidos.some((p) => p.desenhar)) cx.notify();
        }
      });
    },
    /**
     * Pede um desenho (e, com `fn`, roda `fn(cx)` antes, com o `cx` da tarefa). Sem a tarefa armada (no
     * `herdr-app check`, ou depois de `soltar`), não faz nada e devolve false.
     */
    acordar(fn) {
      return pedir(fn, true);
    },
    /** Roda `fn(cx)` com o `cx` da tarefa, sem pedir desenho. Sem a tarefa armada, devolve false. */
    rodar(fn) {
      return pedir(fn, false);
    },
    /** Encerra a tarefa (no `close`). */
    soltar() {
      if (solto) return;
      solto = true;
      fila = [];
      despertar();
      try {
        tarefa?.cancel();
      } catch {
        /* já acabou */
      }
    },
  };
}
