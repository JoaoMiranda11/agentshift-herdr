// Vista `portas` do plugin Portas (painel direito; plugin com vista, D81 revisado): resumo de CPU e memória e, por
// espaço, as portas que escutam e o consumo dos terminais. Importa a cena e as peças do núcleo, como qualquer vista
// (a exceção do AGENTS.md para plugin com vista). Clique numa porta abre `http://localhost:<porta>` no navegador; clique no espaço vai a ele. Nunca mata
// processo. A leitura (ps, ss ou lsof) é do `periodico`: a primeira ao aparecer; a repetição só à mostra e com a janela
// ativa, uma por vez.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { checking, exec, readTextFile, run, spaces, terminals, theme, window } from "herdr";
import { janelaAtiva } from "../../lib/janela.js";
import { criarPeriodico } from "../../lib/periodico.js";
import { fmtCpu, fmtMem, lerMaquina, nivelCpu, nivelMem, plural, urlDa, varrer } from "./portas.js";
import { cena } from "../../vistas/estado.js";
import { icone, monograma, segurar, translucida } from "../../vistas/ui.js";

const INTERVALO_MS = 4000;

export class Portas {
  init(_props, cx) {
    this.maquina = null;
    this.p = criarPeriodico({ intervaloMs: INTERVALO_MS, ler: () => this.ler() });
    if (checking()) return;
    this.p.armar(cx);
  }

  async ler() {
    const plataforma = window()?.platform;
    this.maquina ??= await lerMaquina(readTextFile, plataforma);
    return varrer({ exec, plataforma, terminais: terminals(), espacos: spaces(), cores: this.maquina.nucleos });
  }

  render(cx) {
    // Aparecer é evento: a primeira leitura sai mesmo com a janela inativa (senão fica "Medindo…" até alguém focar).
    // A repetição de 4 s só corre com a janela ativa.
    if (!checking()) this.p.noRender(cx, janelaAtiva(window()));
    const t = theme();
    const c = cena();
    const d = this.p.valor;
    const memoria = this.maquina?.memoria ?? 0;
    const mono = (el, tamanho) => el.text_size(tamanho).font_family("Geist Mono");
    const cor = (nivel, base) => [base, t.working, t.blocked][nivel];

    const secao = (nome, resumo) => h_flex().h(26).flex_none().mt(8).px(12).gap(6).items_center().text_color(t.muted)
      .child(div().text_size(11).font_weight(700).child(nome))
      .child(div().flex_1())
      .when(Boolean(resumo), (el) => el.child(mono(div(), 10).child(resumo)));
    const frase = (txt) => div().px(16).py(6).text_size(12).text_color(t.muted).child(txt);

    const porta = (p) => {
      const url = urlDa(p);
      return h_flex().id(`porta-${p.pid}-${p.porta}`).h(28).flex_none().mx(6).pl(16).pr(8).gap(8).items_center().rounded(6)
        .tooltip(url ? `Abrir ${url} no navegador` : `Escuta só em ${p.host}: não dá para abrir daqui`)
        .when(Boolean(url), (el) => el.cursor_pointer().hover((h) => h.bg(t.hover)).on_mouse_down("left", segurar).on_click((_e, x) => x.open_url(url)))
        .child(mono(div().w(48).flex_none().font_weight(700).text_color(t.foreground), 12).child(String(p.porta)))
        .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.muted).child(p.nome))
        .child(mono(div().flex_none().max_w(110).truncate().text_color(t.muted), 10).child(p.host))
        .when(Boolean(url), (el) => el.child(svg(icone("link")).size(11).flex_none().text_color(t.muted)));
    };

    const numeros = (cpu, rss) => [
      mono(div().w(44).flex_none().text_right().text_color(cor(nivelCpu(cpu ?? 0), t.foreground)), 11).child(cpu === null ? "—" : fmtCpu(cpu)),
      mono(div().w(58).flex_none().text_right().text_color(cor(nivelMem(rss ?? 0, memoria), t.foreground)), 11).child(rss === null ? "—" : fmtMem(rss)),
    ];
    const recurso = (id, ico, nome, sub, cpu, rss, aoClicar, dica) => h_flex().id(id).h(36).flex_none().mx(6).px(8).gap(8).items_center().rounded(6)
      .when(Boolean(aoClicar), (el) => el.cursor_pointer().hover((h) => h.bg(t.hover)).tooltip(dica).on_mouse_down("left", segurar).on_click(aoClicar))
      .child(ico)
      .child(v_flex().flex_1().min_w(0).gap(1)
        .child(div().truncate().text_size(12.5).text_color(t.foreground).child(nome))
        .child(div().truncate().text_size(11).text_color(t.muted).child(sub)))
      .children(numeros(cpu, rss));

    const p = d?.portas;
    const r = d?.recursos;
    const nPortas = p ? p.espacos.reduce((n, g) => n + g.portas.length, 0) : 0;
    const grupos = new Map((r?.espacos ?? []).map((g) => [g.id, { ...g, portas: [] }]));
    for (const g of p?.espacos ?? []) {
      if (!grupos.has(g.id)) grupos.set(g.id, { ...g, cpu: null, rss: null, terminais: 0 });
      grupos.get(g.id).portas = g.portas;
    }
    const metrica = (nome, valor) => v_flex().flex_1().min_w(0).gap(4).p(10).rounded(8).bg(t.raised)
      .child(div().text_size(11).text_color(t.muted).child(nome))
      .child(mono(div().text_color(t.foreground), 18).child(valor));
    const ico = (g) => monograma(t, g.nome, t[c.info.get(g.id)?.pasta?.cor] ?? null, 20);
    const avisos = d?.avisos ?? [];

    return v_flex().id("portas").size_full().min_h(0).bg(t.chrome).overflow_hidden()
      .child(v_flex().id("resumo").flex_none().px(12).pt(10).gap(6).pb(8)
        .child(div().text_size(11).text_color(t.muted).child("Herdr e seus terminais"))
        .child(h_flex().gap(8)
          .child(metrica("CPU média", r ? fmtCpu(r.total.cpu) : "—"))
          .child(metrica("Memória", r ? fmtMem(r.total.rss) : "—")))
        .child(div().text_size(11).text_color(t.muted)
          .child(`${p ? plural(nPortas, "porta", "portas") : d ? "Portas indisponíveis" : "Medindo…"}${memoria ? ` · ${fmtMem(memoria)} de RAM na máquina` : ""}`)))
      .child(v_flex().id("lista-portas").flex_1().min_h(0).overflow_y_scrollbar().pb(8)
        .children(avisos.map((a, i) => div().id(`aviso-${i}`).mx(12).my(2).px(10).py(6).rounded(6).bg(translucida(t.blocked, "26", t.raised)).text_size(12).text_color(t.foreground).child(a)))
        .when(Boolean(this.p.erro), (el) => el.child(div().id("erro-leitura").mx(12).my(2).px(10).py(6).rounded(6).bg(translucida(t.blocked, "26", t.raised)).text_size(12).text_color(t.foreground)
          .child(`A leitura falhou: ${this.p.erro?.message ?? this.p.erro}`)))
        .child(secao("Espaços", "CPU · Memória"))
        .when(!d && !this.p.erro, (el) => el.child(frase("Medindo…")))
        .when(Boolean(d) && !r && !avisos.length, (el) => el.child(frase("Sem medida de recursos neste sistema")))
        .children([...grupos.values()].map((g) => v_flex().id(`projeto-${g.id}`).flex_none().mb(6)
          .child(recurso(`recurso-${g.id}`, ico(g), g.nome,
            g.cpu === null ? "Sem medida de recursos" : [g.maior ? `${g.maior.nome} ${fmtMem(g.maior.rss)}` : null, plural(g.terminais, "terminal", "terminais")].filter(Boolean).join(" · "),
            g.cpu, g.rss, g.id === "fora" ? null : () => run("space.select", { id: g.id }), `Ir ao espaço ${g.nome}`))
          .children(g.portas.map(porta))))
        .when(Boolean(p) && !p.espacos.length, (el) => el.child(frase("Nenhuma porta aberta pelos seus terminais")))
        .when(Boolean(r), (el) => el.child(recurso("recurso-herdr", div().size(20).flex_none(), "Herdr", "a janela e os núcleos", r.herdr.cpu, r.herdr.rss, null)))
        .when(Boolean(p?.fora), (el) => el.child(div().id("portas-fora").px(16).py(4).text_size(11).text_color(t.muted)
          .child(`${plural(p.fora, "porta", "portas")} de fora do herdr`)))
        .child(div().px(14).pt(6).text_size(10.5).text_color(t.dim)
          .child(`CPU: parte de ${plural(this.maquina?.nucleos ?? 1, "núcleo", "núcleos")}, média desde o início de cada processo. Atualiza a cada 4 s com a janela ativa.`)));
  }
}
