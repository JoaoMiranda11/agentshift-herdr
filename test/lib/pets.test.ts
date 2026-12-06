import { expect, it } from "vitest";
import { acaoDoOvo, sortearEncontro, encontroValido, lerColecao, registrarNascimento } from "../../mod/agentshift/plugins/pets/colecao.js";
import { ESPECIES, RARIDADES } from "../../mod/agentshift/plugins/pets/arte.js";
import { desenharSvg } from "../../mod/agentshift/plugins/pets/figuras.js";

const agente = { address: "t1", title: "Revisão", space_name: "Loja" };
it("sorteia 18 espécies e cinco atributos válidos, com raridade e shiny independentes", () => {
  for (const [i, esp] of ESPECIES.entries()) {
    const numeros = [i / 18 + 0.001, 0.99, 0];
    const pet = sortearEncontro(agente, "sessao", "Revisão", 1000, () => numeros.shift() ?? 0.5);
    expect(pet).toMatchObject({ especie: esp.id, raridade: "legendary", shiny: true, agente: "Revisão", espaco: "Loja" });
    expect(encontroValido(pet)).toBe(true);
    expect(pet.atributos).toHaveLength(5);
    expect(desenharSvg(pet)).toContain("<rect");
    expect(desenharSvg(pet)).not.toContain("undefined");
  }
  expect(ESPECIES).toHaveLength(18);
  expect(RARIDADES).toHaveLength(5);
});

it("duas cópias chocando a mesma sessão usam o mesmo encontro ao disputar a gravação", async () => {
  let arquivo: string | null = null;
  let gravacoes = 0;
  const ler = async () => arquivo;
  const gravar = async (texto: string, esperado: string | null) => {
    if (esperado !== arquivo) throw Error("stale snapshot");
    arquivo = texto;
    gravacoes++;
  };
  const encontro = (n: number) => sortearEncontro(agente, "sessao", "Revisão", 1000, () => n);
  const [a, b] = await Promise.all([registrarNascimento(ler, gravar, encontro(0)), registrarNascimento(ler, gravar, encontro(0.8))]);
  expect(a).toEqual(b);
  expect(lerColecao(arquivo)).toEqual([a]);
  expect(gravacoes).toBe(1);
});

it.each(["{", "null", "{}", '{"v":2,"encontros":[]}', '{"v":1,"encontros":[{}]}'])("preserva uma coleção ilegível (%s)", async (texto) => {
  await expect(registrarNascimento(async () => texto, async () => { throw Error("tentou gravar"); },
    sortearEncontro(agente, "sessao", "Revisão", 1000))).rejects.toThrow(/coleção/i);
});

it("só a primeira observação de trabalho arma o ovo e só o vencido pede nascimento", () => {
  expect(acaoDoOvo(undefined, "idle")).toBe("aguardar");
  expect(acaoDoOvo(undefined, "blocked")).toBe("aguardar");
  expect(acaoDoOvo(undefined, "working")).toBe("armar");
  expect(acaoDoOvo("esperando", "working")).toBe("aguardar");
  expect(acaoDoOvo("pronto", "idle")).toBe("nascer");
  expect(acaoDoOvo("gravando", "working")).toBe("aguardar");
  expect(acaoDoOvo("erro", "working")).toBe("aguardar");
});
