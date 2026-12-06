// Um `cx` falso para rodar `init`, tratadores e tarefas de um mod no Vitest. O tempo é virtual: `cx.timer.every/after`
// e `cx.sleep` não usam timer de verdade, e `avancar(ms)` dispara o que venceu, em ordem. As tarefas de `cx.spawn`
// correm de verdade (promessas); `assentar()` deixa o teste esperar o que elas e as chamadas do calço do herdr
// (exec, leituras...) ainda estão fazendo. Uma tarefa em laço (`for (;;) await nextCommand()`) nunca termina: por
// isso `assentar` espera a poeira baixar, não o fim das tarefas.
//
// Vida do `cx` (como o herdr-app, medido na M3): o `cx` de uma chamada (`init`, `render`, um tratador, um disparo de
// timer) só vale durante ela; guardado e usado depois, lança "cx is no longer valid". O de uma tarefa de `cx.spawn`
// vale enquanto ela vive. O objeto que `novoCx` devolve é o DONO: guarda as contagens e o relógio e serve de `cx`
// sempre válido para o teste. Quem chama o mod (`montar`, os tratadores do calço do gpui-kit, os timers) passa a ele
// uma cópia por chamada (`emChamada`), que morre quando a chamada volta.
import { atividade } from "./atividade.js";

export const CX_INVALIDO = "cx is no longer valid: it was captured during an earlier call";

const DONOS = new WeakSet();

const ehPromessa = (r) => r != null && typeof r.then === "function";

/**
 * Roda `f` com uma cópia do `cx` que só vale durante a chamada (com `assincrona`, até a promessa que `f` devolve
 * acabar: é o caso do timer, da tarefa e do `close`, que recebem um contexto assíncrono). Se `cx` não é um dono (um
 * objeto montado à mão pelo teste, ou nada), roda `f(cx)` como está.
 */
export function emChamada(cx, tipo, f, { assincrona = false } = {}) {
  if (!DONOS.has(cx)) return f(cx);
  const { cx: copia, encerrar } = cx.abrirChamada(tipo);
  let r;
  try {
    r = f(copia);
  } catch (e) {
    encerrar();
    throw e;
  }
  if (assincrona && ehPromessa(r)) r.then(encerrar, encerrar);
  else encerrar();
  return r;
}

/** Embrulha um tratador `(…, cx) => …`: o último argumento, se for um dono, vira uma cópia que vale só na chamada. */
export function tratador(fn, tipo = "evento") {
  return (...a) => (DONOS.has(a.at(-1)) ? emChamada(a.at(-1), tipo, (c) => fn(...a.slice(0, -1), c)) : fn(...a));
}

export function novoCx() {
  /** @type {{id:number, tipo:"every"|"after", ms:number, f:Function, proximo:number, cancelado:boolean, disparos:number, tarefa:{cancel():void, is_done():boolean}}[]} */
  const timers = [];
  const erros = [];
  // O mesmo erro pode chegar duas vezes (o `cx` vencido registra e a tarefa que não pegou o repassa).
  const registrarErro = (e) => void (erros.includes(e) || erros.push(e));
  let agora = 0;
  /** Quantas cópias por chamada já morreram (o teste pode conferir que o calço está estrito). */
  let encerradas = 0;

  const novoTimer = (tipo, ms, f) => {
    const t = { id: timers.length, tipo, ms, f, proximo: agora + ms, cancelado: false, disparos: 0 };
    t.tarefa = { cancel: () => ((t.cancelado = true), undefined), is_done: () => t.cancelado || (t.tipo === "after" && t.disparos > 0) };
    timers.push(t);
    atividade.marcar();
    return t;
  };

  // Dispara o timer com uma cópia do `cx` (assíncrona: vale até a promessa do tratador acabar).
  const dispararTimer = (t) => {
    try {
      const r = emChamada(cx, "timer", (c) => t.f(c), { assincrona: true });
      if (ehPromessa(r)) r.then(undefined, registrarErro);
    } catch (e) {
      registrarErro(e);
    }
  };

  const lancar = (f) => {
    let cancelada = false;
    let pronta = false;
    atividade.marcar();
    // Roda no próximo microtask, como a tarefa do app; o erro vai para `cx.erros` (não vira rejeição solta). O `cx`
    // da tarefa vale até ela acabar.
    Promise.resolve()
      .then(() => (cancelada ? undefined : emChamada(cx, "tarefa", (c) => f(c), { assincrona: true })))
      .catch(registrarErro)
      .finally(() => ((pronta = true), atividade.marcar()));
    return { cancel: () => ((cancelada = true), undefined), is_done: () => pronta || cancelada };
  };

  const focusHandle = (desenhando) => {
    if (desenhando) throw new Error("cx.focus_handle() cannot run during render; create it in init() or in an event handler");
    return { focus() {}, is_focused: () => false };
  };
  const bindKeys = (desenhando, lista) => {
    if (desenhando) throw new Error("cx.bind_keys() is illegal from render");
    cx.ligacoes.push([...lista]);
    return lista.length;
  };

  const cx = {
    /** Quantas vezes `cx.notify()` foi chamado. */
    notificacoes: 0,
    /** Notificações ainda sem render (quem monta decide se roda `render`; `consumirNotificacoes` zera). */
    pendentes: 0,
    /** Todo timer criado (também os cancelados), na ordem: `{tipo, ms, disparos, cancelado}`. */
    timers,
    /** Erros das tarefas de `spawn` e dos timers; `assentar` lança o primeiro. */
    erros,
    urls: [],
    areaDeTransferencia: undefined,
    open_url(url) {
      cx.urls.push(url);
    },
    write_to_clipboard(texto) {
      cx.areaDeTransferencia = String(texto);
    },
    read_from_clipboard() {
      return cx.areaDeTransferencia;
    },
    /** Dorme no relógio virtual: resolve quando `avancar` passa de `ms`. */
    sleep(ms = 0) {
      return new Promise((ok) => novoTimer("after", ms, () => ok(undefined)));
    },
    notify() {
      cx.notificacoes++;
      cx.pendentes++;
      atividade.marcar();
    },
    consumirNotificacoes() {
      const n = cx.pendentes;
      cx.pendentes = 0;
      return n;
    },
    spawn(f) {
      return lancar(f);
    },
    timer: {
      every: (ms, f) => novoTimer("every", ms, f).tarefa,
      after: (ms, f) => novoTimer("after", ms, f).tarefa,
    },
    /** Verdadeiro enquanto o `render` roda (quem monta marca). Como na plataforma, `focus_handle` aí lança. */
    desenhando: false,
    focus_handle() {
      return focusHandle(cx.desenhando);
    },
    stop_propagation() {},
    propagate() {},
    /** Cada lista passada a `bind_keys`, em ordem. Como na plataforma, `bind_keys` no `render` lança. */
    ligacoes: [],
    bind_keys(lista) {
      return bindKeys(cx.desenhando, lista);
    },

    /** Quantas cópias por chamada já morreram. */
    get encerradas() {
      return encerradas;
    },
    /**
     * Uma cópia do `cx` para uma chamada (`tipo`: init, render, evento, timer, tarefa, close). Ela fala com este
     * dono (contagens, relógio, timers) e lança `CX_INVALIDO` depois de `encerrar()`.
     */
    abrirChamada(tipo) {
      let valido = true;
      const desenhando = tipo === "render";
      const conferir = (nome) => {
        if (valido) return;
        // Na janela o erro só sai no log do app; aqui ele vai também para `erros`, para `assentar` lançar mesmo
        // quando quem chamou engoliu (o alocador de vigias, por exemplo, protege um dono do outro).
        const e = new Error(`${CX_INVALIDO} (${tipo}, usado em cx.${nome}). Correção: use o cx que a chamada recebe; o que espera um await vai numa tarefa (cx.spawn); para acordar a vista de fora, lib/despertador.js`);
        registrarErro(e);
        throw e;
      };
      const copia = {
        notify() {
          conferir("notify");
          cx.notify();
        },
        spawn(f) {
          conferir("spawn");
          return lancar(f);
        },
        sleep(ms) {
          conferir("sleep");
          return cx.sleep(ms);
        },
        timer: {
          every: (ms, f) => (conferir("timer.every"), novoTimer("every", ms, f).tarefa),
          after: (ms, f) => (conferir("timer.after"), novoTimer("after", ms, f).tarefa),
        },
        focus_handle() {
          conferir("focus_handle");
          return focusHandle(desenhando || cx.desenhando);
        },
        bind_keys(lista) {
          conferir("bind_keys");
          return bindKeys(desenhando || cx.desenhando, lista);
        },
        stop_propagation() {
          conferir("stop_propagation");
        },
        propagate() {
          conferir("propagate");
        },
        open_url(url) {
          conferir("open_url");
          cx.open_url(url);
        },
        write_to_clipboard(texto) {
          conferir("write_to_clipboard");
          cx.write_to_clipboard(texto);
        },
        read_from_clipboard() {
          conferir("read_from_clipboard");
          return cx.read_from_clipboard();
        },
      };
      return {
        cx: copia,
        encerrar() {
          if (!valido) return;
          valido = false;
          encerradas++;
        },
      };
    },

    /** O relógio virtual, em ms desde o começo. */
    get agora() {
      return agora;
    },
    /**
     * Anda `ms` no relógio e dispara os timers vencidos, em ordem de vencimento (empate: ordem de criação). Um
     * `every` volta a vencer `ms` depois do disparo. `aposCada()` roda depois de cada disparo.
     */
    avancar(ms, aposCada) {
      const alvo = agora + ms;
      for (let guarda = 0; guarda < 100_000; guarda++) {
        const t = timers.filter((x) => !x.cancelado && x.proximo <= alvo).sort((a, b) => a.proximo - b.proximo || a.id - b.id)[0];
        if (!t) break;
        agora = Math.max(agora, t.proximo);
        t.disparos++;
        if (t.tipo === "every") t.proximo = agora + Math.max(t.ms, 1);
        else t.cancelado = true;
        dispararTimer(t);
        aposCada?.(t);
      }
      agora = alvo;
    },
    /** Dispara o timer `i` de uma vez, sem mexer no relógio (como o antigo `disparar`). */
    disparar(i = 0) {
      const t = timers[i];
      if (!t || t.cancelado) return;
      t.disparos++;
      if (t.tipo === "after") t.cancelado = true;
      emChamada(cx, "timer", (c) => t.f(c), { assincrona: true });
    },
    /** Cancela todos os timers (o mod fechou). */
    cancelarTimers() {
      for (const t of timers) t.cancelado = true;
    },
    /**
     * Deixa as tarefas e as chamadas do calço andarem até a poeira baixar (nada novo em `rodadas` voltas seguidas do laço
     * de eventos) e lança o primeiro erro de tarefa. Esperas reais (um processo de verdade) pedem `await` próprio.
     */
    async assentar(rodadas = 3) {
      let calmas = 0;
      while (calmas < rodadas) {
        const antes = atividade.contador;
        await new Promise((ok) => setImmediate(ok));
        calmas = atividade.contador === antes && atividade.voando === 0 ? calmas + 1 : 0;
      }
      if (erros.length) throw erros.shift();
    },
  };
  DONOS.add(cx);
  return cx;
}
