// Leitura mínima das capturas do `herdr-app shot` (PNG de 8 bits, RGB ou RGBA, sem entrelaçamento), para os testes de
// bancada acharem coisas na tela sem coordenada fixa. Só o zlib do Node, sem pacote.
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";

export type Imagem = { largura: number; altura: number; pixel(x: number, y: number): [number, number, number] };

export function lerPng(caminho: string): Imagem {
  const d = readFileSync(caminho);
  if (d.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") throw new Error(`${caminho} não é PNG`);
  let pos = 8;
  let largura = 0, altura = 0, tipo = 0;
  const dados: Buffer[] = [];
  while (pos < d.length) {
    const n = d.readUInt32BE(pos);
    const nome = d.toString("latin1", pos + 4, pos + 8);
    const corpo = d.subarray(pos + 8, pos + 8 + n);
    if (nome === "IHDR") {
      largura = corpo.readUInt32BE(0);
      altura = corpo.readUInt32BE(4);
      const bits = corpo[8];
      tipo = corpo[9];
      if (bits !== 8 || (tipo !== 2 && tipo !== 6) || corpo[12] !== 0) throw new Error(`PNG não suportado (bits ${bits}, tipo ${tipo})`);
    } else if (nome === "IDAT") dados.push(corpo);
    else if (nome === "IEND") break;
    pos += 12 + n;
  }
  const bpp = tipo === 6 ? 4 : 3;
  const linha = largura * bpp;
  const cru = inflateSync(Buffer.concat(dados));
  const px = Buffer.alloc(linha * altura);
  for (let y = 0; y < altura; y++) {
    const filtro = cru[y * (linha + 1)];
    const ent = cru.subarray(y * (linha + 1) + 1, (y + 1) * (linha + 1));
    const sai = px.subarray(y * linha, (y + 1) * linha);
    const cima = y > 0 ? px.subarray((y - 1) * linha, y * linha) : Buffer.alloc(linha);
    for (let i = 0; i < linha; i++) {
      const a = i >= bpp ? sai[i - bpp] : 0;
      const b = cima[i];
      const c = i >= bpp ? cima[i - bpp] : 0;
      let v = ent[i];
      if (filtro === 1) v += a;
      else if (filtro === 2) v += b;
      else if (filtro === 3) v += (a + b) >> 1;
      else if (filtro === 4) {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      sai[i] = v & 0xff;
    }
  }
  return {
    largura,
    altura,
    pixel: (x, y) => {
      const i = y * linha + x * bpp;
      return [px[i], px[i + 1], px[i + 2]];
    },
  };
}

/** A sequência mais longa de pixels da mesma cor na linha `y`, entre `de` e `ate` (exclusive): `{ inicio, fim }`. */
export function maiorFaixaLisa(img: Imagem, y: number, de = 0, ate = img.largura): { inicio: number; fim: number } {
  let melhor = { inicio: de, fim: de };
  let inicio = de;
  const igual = (p: number[], q: number[]) => p[0] === q[0] && p[1] === q[1] && p[2] === q[2];
  for (let x = de + 1; x <= ate; x++) {
    if (x < ate && igual(img.pixel(x, y), img.pixel(inicio, y))) continue;
    if (x - inicio > melhor.fim - melhor.inicio) melhor = { inicio, fim: x };
    inicio = x;
  }
  return melhor;
}
