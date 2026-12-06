// Monta a vista de um mod com os calços: cria a instância, chama `init` e deixa o teste andar o relógio e olhar a
// árvore. `aMostra` diz se a cópia está à vista: uma cópia escondida NÃO recebe `render` depois de `cx.notify()`
// e é desenhada na hora em que reaparece (medido no app de verdade); `render()` direto sempre funciona, para o teste
// olhar o que quiser. Para o mod, painel oculto, aba inativa e janela minimizada são iguais; só a janela
// minimizada muda o `window().visible`.
// O `cx` exposto é o dono (contagens, relógio); `init`, cada `render`, os tratadores e os timers recebem cada um a sua
// cópia, que morre quando a chamada volta (cx.js). Guardar o `cx` e usar depois quebra aqui como na janela.
import { definirJanela, definirProps } from "./herdr.js";
import { emChamada, novoCx } from "./cx.js";

export type Montada = {
  vista: any;
  cx: ReturnType<typeof novoCx>;
  /** Roda `render` agora e devolve a árvore. */
  render(): any;
  /** Árvore do último `render` (inclusive os automáticos); undefined antes do primeiro. */
  ultimo(): any;
  /** Quantos `render` já rodaram (diretos e automáticos). */
  renders(): number;
  /** Anda o relógio, dispara os timers e deixa as tarefas assentarem; com `aMostra`, renderiza se houve `cx.notify()`. */
  avancar(ms: number): Promise<void>;
  /** Deixa as tarefas assentarem (sem andar o relógio); com `aMostra`, renderiza se houve `cx.notify()`. */
  assentar(): Promise<void>;
  /** Esconde a cópia. Só "janela" (minimizada) põe `window().visible` em false; o padrão é "painel". */
  esconder(como?: Esconderijo): void;
  /** A cópia reaparece: a plataforma desenha na hora, com ou sem `cx.notify()` pendente. */
  mostrar(): void;
  fechar(): Promise<void>;
};

export type Esconderijo = "painel" | "aba" | "janela";

export function montar(Vista: new () => any, { props = {}, aMostra = true }: { props?: unknown; aMostra?: boolean } = {}): Montada {
  definirProps(props);
  definirJanela({ visible: true, active: true });
  const cx = novoCx();
  const vista = new Vista();
  let mostrando = aMostra;
  let arvore: any;
  let n = 0;

  const render = () => {
    n++;
    cx.desenhando = true;
    try {
      arvore = emChamada(cx, "render", (c: any) => vista.render(c));
    } finally {
      cx.desenhando = false;
    }
    return arvore;
  };
  // A cópia à vista renderiza quando houve `cx.notify()`; a escondida acumula as notificações sem renderizar.
  const seguirNotificacoes = () => {
    if (mostrando && cx.pendentes > 0) {
      cx.consumirNotificacoes();
      render();
    }
  };

  emChamada(cx, "init", (c: any) => vista.init(props, c));

  return {
    vista,
    cx,
    render,
    ultimo: () => arvore,
    renders: () => n,
    async avancar(ms) {
      cx.avancar(ms, seguirNotificacoes);
      await cx.assentar();
      seguirNotificacoes();
    },
    async assentar() {
      await cx.assentar();
      seguirNotificacoes();
    },
    esconder(como = "painel") {
      mostrando = false;
      if (como === "janela") definirJanela({ visible: false, active: false });
    },
    mostrar() {
      mostrando = true;
      definirJanela({ visible: true, active: true });
      cx.consumirNotificacoes();
      render();
    },
    async fechar() {
      await emChamada(cx, "close", (c: any) => vista.close?.(c), { assincrona: true });
      cx.cancelarTimers();
    },
  };
}
