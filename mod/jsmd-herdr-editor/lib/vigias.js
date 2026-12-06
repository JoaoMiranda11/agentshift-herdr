// Cópia de mod/jsmd-herdr/lib/vigias.js (um mod não importa arquivo de outro): o alocador vive no módulo, então
// cada mod tem o seu. O do editor tem teto 4 (plano 4.1: 16 do jsmd-herdr + 4 deste = 20).
// Divide as vigias de pasta (watchFolder) entre as vistas. Cada pasta vigiada gasta uma instância de inotify, e o
// Linux dá 128 por usuário para todos os programas juntos (medido na M0: com o resto da máquina usando 52, o
// herdr-app recusou vigias bem antes do teto dele, de 64). O teto nosso é baixo de propósito; passou dele, ou a
// plataforma recusou, o dono cai para o modo manual. Quem aloca pode passar `aoCair`: a vigia que cai DEPOIS da alocação
// (rejeição, lote vazio que ninguém pediu, rearme que falha) avisa na hora, e a vista desenha o modo manual sem esperar a
// batida da presença (30 s, pesquisa 7.5). O aviso chega fora de uma chamada da plataforma: acorde pelo despertador.
export function criarAlocador({ vigiar, teto = 4 }) {
  const pastas = new Map(); // pasta -> { donos: Map<dono, Set<{aoMudar, aoCair}>>, vigia, falhou }
  const ouvintes = (reg) => [...reg.donos.values()].flatMap((s) => [...s].map((e) => e.aoMudar));
  const caiu = (reg) => {
    reg.falhou = true;
    for (const e of [...reg.donos.values()].flatMap((s) => [...s])) {
      try { e.aoCair?.(); } catch { /* um dono com defeito não atrapalha os outros */ }
    }
  };

  function armar(pasta, reg) {
    let vigia;
    try {
      vigia = vigiar(pasta);
    } catch {
      return false;
    }
    reg.vigia = vigia;
    Promise.resolve(vigia).then(
      (caminhos) => {
        if (reg.vigia !== vigia || pastas.get(pasta) !== reg) return; // cancelada ou trocada
        reg.vigia = null;
        if (!caminhos || caminhos.length === 0) {
          // Acabou sem ninguém pedir (o nosso cancel já saiu ali em cima). Rearmar às cegas pode virar laço:
          // a pasta passa a manual e a vaga volta.
          pastas.delete(pasta);
          caiu(reg);
          return;
        }
        for (const f of ouvintes(reg)) {
          try { f(caminhos); } catch { /* um dono com defeito não atrapalha os outros */ }
        }
        if (pastas.get(pasta) === reg && reg.donos.size > 0 && !armar(pasta, reg)) {
          // sem como rearmar: melhor dizer "manual" do que fingir que ainda vigia
          pastas.delete(pasta);
          caiu(reg);
        }
      },
      () => {
        // árvore grande demais: a pasta sai da conta e os handles passam a dizer "manual"
        if (reg.vigia !== vigia) return;
        if (pastas.get(pasta) === reg) pastas.delete(pasta);
        reg.vigia = null;
        caiu(reg);
      },
    );
    return true;
  }

  function descartar(pasta, reg) {
    pastas.delete(pasta);
    const v = reg.vigia;
    reg.vigia = null;
    if (v && typeof v.cancel === "function") {
      try { v.cancel(); } catch { /* já morreu */ }
    }
  }

  return {
    alocar(dono, pasta, aoMudar, aoCair) {
      const entrada = { aoMudar, aoCair }; // uma por alocação: a mesma função alocada duas vezes são dois handles
      let reg = pastas.get(pasta);
      if (!reg) {
        if (pastas.size >= teto) return { modo: "manual", soltar() {} };
        reg = { donos: new Map(), vigia: null, falhou: false };
        reg.donos.set(dono, new Set([entrada]));
        pastas.set(pasta, reg);
        if (!armar(pasta, reg)) {
          pastas.delete(pasta);
          return { modo: "manual", soltar() {} };
        }
      } else {
        const set = reg.donos.get(dono) ?? new Set();
        set.add(entrada);
        reg.donos.set(dono, set);
      }
      const registro = reg;
      return {
        get modo() { return registro.falhou ? "manual" : "vigia"; }, // a rejeição chega depois
        soltar() {
          const set = registro.donos.get(dono);
          if (!set || !set.delete(entrada)) return;
          if (set.size === 0) registro.donos.delete(dono);
          if (registro.donos.size === 0 && pastas.get(pasta) === registro) descartar(pasta, registro);
        },
      };
    },
    soltarDe(dono) {
      for (const [pasta, reg] of [...pastas]) {
        if (reg.donos.delete(dono) && reg.donos.size === 0) descartar(pasta, reg);
      }
    },
    contagem() {
      const donos = new Set();
      for (const reg of pastas.values()) for (const d of reg.donos.keys()) donos.add(d);
      return { pastas: pastas.size, donos: donos.size };
    },
    pendentes() {
      let n = 0;
      for (const reg of pastas.values()) if (reg.vigia) n++;
      return n;
    },
  };
}
