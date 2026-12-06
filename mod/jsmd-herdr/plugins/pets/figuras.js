// Adaptado de Herdr Pets, store.js:11–18, 41–67 e runs.js:2–16 (Giulio Capecchi, MIT, d5ab359; LICENCA-MIT).
// Uma imagem por aparência. A silhueta pontilhada usa o mesmo contorno e recebe a cor do tema ao desenhar.
import { gradeDoOvo, gradeDoPet } from "./arte.js";
import { PASTA } from "./colecao.js";

export function caminhoDaFigura(p, silhueta) {
  const nome = !p ? "ovo" : silhueta ? "sombra-" + p.especie : [p.especie, p.raridade, p.olhos, p.chapeu ?? "sem", p.shiny ? "shiny" : "comum"].join("-");
  return PASTA + "/sprites/v1-" + nome + ".svg";
}

export function desenharSvg(p, silhueta = false) {
  const grade = p ? gradeDoPet(p) : gradeDoOvo();
  const retangulos = [];
  for (const [y, linha] of grade.entries()) {
    for (let x = 0; x < linha.length;) {
      const cor = linha[x];
      if (!cor || (silhueta && (x + y) % 2)) { x++; continue; }
      let largura = 1;
      while (!silhueta && linha[x + largura] === cor) largura++;
      const opacidade = cor.length === 9 ? ' fill-opacity="' + (parseInt(cor.slice(7), 16) / 255).toFixed(3) + '"' : "";
      retangulos.push(`<rect x="${x}" y="${y}" width="${largura}" height="1" fill="${cor.slice(0, 7)}"${opacidade}/>`);
      x += largura;
    }
  }
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="192" height="192" shape-rendering="crispEdges">' + retangulos.join("") + "</svg>";
}

export async function garantirFigura(caminho, p, silhueta, ler, gravar) {
  const inteira = s => s?.startsWith("<svg") && s.includes("<rect") && s.endsWith("</svg>");
  const antes = await ler(caminho);
  if (inteira(antes)) return;
  try { await gravar(caminho, desenharSvg(p, silhueta), antes); }
  catch (erro) { if (!inteira(await ler(caminho))) throw erro; }
}
