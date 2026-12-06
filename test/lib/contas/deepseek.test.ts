// O saldo da DeepSeek (decisão do usuário de 2026-12-04, no lugar do "fica fora" do D72): o parser da saída do `sh`
// que chama o `curl` (marcas do script + corpo + código HTTP), o caminho do arquivo da chave e o dinheiro na moeda que
// a API devolver. As amostras (test/fixtures/contas/deepseek) seguem o formato da documentação oficial
// (https://api-docs.deepseek.com/api/get-user-balance), com valores inventados.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { arquivoPadraoDaChave as padraoGeral, caminhoDaChave as caminhoGeral, formatarSaldo, permissaoAberta, validarCaminhoDaChave } from "../../../mod/agentshift/lib/contas/chave.js";
import { ARQUIVO_DA_CHAVE, argvDoSaldo, lerSaidaDaDeepseek } from "../../../mod/agentshift/plugins/deepseek/saldo.js";

// O arquivo da chave é do núcleo (`lib/contas/chave.js`), com o nome que o plugin da DeepSeek dá.
const arquivoPadraoDaChave = (casaDoApp: string) => padraoGeral(casaDoApp, ARQUIVO_DA_CHAVE);
const caminhoDaChave = (configurado: unknown, casaDoApp: string, casa: string) => caminhoGeral(configurado, casaDoApp, casa, ARQUIVO_DA_CHAVE);

const amostra = (rel: string) => readFileSync(new URL(`../../fixtures/contas/deepseek/${rel}`, import.meta.url), "utf8");
const AGORA = Date.parse("2026-12-04T12:00:00Z");
/** A saída do script como o `sh` a imprime: a marca do modo, o corpo e o código HTTP do `-w`. */
const saida = (corpo: string, http = 200, modo = "600") => `agentshift-deepseek modo ${modo}\n${corpo}\nagentshift-http ${http}\n`;

describe("DeepSeek: a resposta do /user/balance", () => {
  it("válida: o saldo na moeda da conta, com o concedido e o recarregado; sem aviso de permissão a 0600", () => {
    const r = lerSaidaDaDeepseek(saida(amostra("saldo.json")), AGORA);
    expect(r.aviso).toBeUndefined();
    expect(r.permissao).toBeUndefined();
    expect(r.leitura).toEqual({ saldos: [{ moeda: "CNY", total: 110, concedido: 10, recarregado: 100 }], disponivel: true, lidoEm: AGORA });
  });

  it("tolerante: duas moedas, item sem moeda ou com total que não é número some, campo novo é ignorado; is_available falso passa", () => {
    const r = lerSaidaDaDeepseek(saida(amostra("saldo-duas-moedas-sem-saldo.json")), AGORA);
    expect(r.leitura?.saldos).toEqual([
      { moeda: "USD", total: 0, concedido: 0, recarregado: 0 },
      { moeda: "CNY", total: 0.37, concedido: 0.37, recarregado: 0 },
    ]);
    expect(r.leitura?.disponivel).toBe(false);
  });

  it("inválida: lista que não é lista, JSON torto e corpo vazio viram aviso, nunca exceção", () => {
    expect(lerSaidaDaDeepseek(saida(amostra("saldo-invalido.json")), AGORA)).toEqual({ aviso: { tipo: "sem-dado", texto: "a DeepSeek não trouxe saldo" } });
    expect(lerSaidaDaDeepseek(saida("{lixo"), AGORA).aviso).toEqual({ tipo: "erro", texto: "a DeepSeek respondeu algo que não é JSON" });
    expect(lerSaidaDaDeepseek(saida(""), AGORA).aviso?.tipo).toBe("erro");
    expect(lerSaidaDaDeepseek("", AGORA).aviso).toEqual({ tipo: "erro", texto: "o script do saldo não respondeu" });
    expect(lerSaidaDaDeepseek(undefined as any, AGORA).aviso?.tipo).toBe("erro");
    expect(lerSaidaDaDeepseek("agentshift-deepseek modo 600\n{}", AGORA).aviso?.tipo).toBe("erro"); // sem o código HTTP
  });

  it("recusa e falhas HTTP dizem o código, e nunca repetem o corpo (a DeepSeek devolve parte da chave nele)", () => {
    const r = lerSaidaDaDeepseek(saida(amostra("recusada.json"), 401), AGORA);
    expect(r.aviso).toEqual({ tipo: "erro", texto: "a DeepSeek recusou a chave (401): confira o arquivo da chave" });
    expect(JSON.stringify(r)).not.toMatch(/fals|api key|Authentication/);
    expect(lerSaidaDaDeepseek(saida("{}", 429), AGORA).aviso?.texto).toBe("muitas consultas à DeepSeek (429): tente mais tarde");
    expect(lerSaidaDaDeepseek(saida("<html>", 503), AGORA).aviso?.texto).toBe("a DeepSeek está fora do ar (503)");
    expect(lerSaidaDaDeepseek(saida("{}", 302), AGORA).aviso?.texto).toBe("a DeepSeek respondeu 302");
  });

  it("o curl que falha diz por quê (rede, conexão, tempo, TLS), sem a saída de erro dele", () => {
    const curl = (n: number) => lerSaidaDaDeepseek(`agentshift-deepseek modo 600\nagentshift-curl ${n}\n`, AGORA).aviso;
    expect(curl(6)).toEqual({ tipo: "erro", texto: "sem rede: não achou api.deepseek.com" });
    expect(curl(7)?.texto).toBe("não conectou à api.deepseek.com");
    expect(curl(28)).toEqual({ tipo: "tempo", texto: "a DeepSeek não respondeu a tempo" });
    expect(curl(60)?.texto).toBe("falha de TLS com a api.deepseek.com (60)");
    expect(curl(3)?.texto).toBe("o curl saiu com 3");
  });

  it("antes do curl: sem arquivo, arquivo ilegível, chave vazia ou com espaço, e sem curl", () => {
    expect(lerSaidaDaDeepseek("agentshift-deepseek sem-arquivo\n", AGORA)).toEqual({ aviso: { tipo: "sem-chave", texto: "sem chave da DeepSeek" } });
    expect(lerSaidaDaDeepseek("agentshift-deepseek ilegivel 200\n", AGORA).aviso).toEqual({ tipo: "erro", texto: "o arquivo da chave não pode ser lido (permissão 200)" });
    expect(lerSaidaDaDeepseek("agentshift-deepseek chave-invalida 600\n", AGORA).aviso).toEqual({ tipo: "erro", texto: "o arquivo da chave precisa ter só a chave, numa linha" });
    expect(lerSaidaDaDeepseek("agentshift-deepseek sem-curl 600\n", AGORA).aviso).toEqual({ tipo: "ausente", texto: "curl não encontrado: instale o curl para ver o saldo" });
  });

  it("permissão: mais aberta que 0600 avisa junto (com o saldo ou com o erro); 0400 e 0600 não", () => {
    expect(lerSaidaDaDeepseek(saida(amostra("saldo.json"), 200, "644"), AGORA)).toMatchObject({ leitura: { disponivel: true }, permissao: "644" });
    expect(lerSaidaDaDeepseek("agentshift-deepseek chave-invalida 660\n", AGORA).permissao).toBe("660");
    expect(lerSaidaDaDeepseek(saida(amostra("saldo.json"), 200, "400"), AGORA).permissao).toBeUndefined();
    expect([permissaoAberta("600"), permissaoAberta("400"), permissaoAberta("700"), permissaoAberta("640"), permissaoAberta("604"), permissaoAberta("?")]).toEqual([false, false, false, true, true, false]);
  });
});

describe("DeepSeek: o arquivo da chave", () => {
  it("padrão na casa do herdr-app (data/agentshift-mod); configurado vale, com ~/ expandido", () => {
    expect(arquivoPadraoDaChave("/app/")).toBe("/app/data/agentshift-mod/deepseek.key");
    expect(caminhoDaChave(undefined, "/app", "/casa")).toBe("/app/data/agentshift-mod/deepseek.key");
    expect(caminhoDaChave("~/.chaves/ds", "/app", "/casa")).toBe("/casa/.chaves/ds");
    expect(caminhoDaChave("/etc/ds.key", "/app", "/casa")).toBe("/etc/ds.key");
  });

  it("validar o que a pessoa digitou: vazio volta ao padrão; relativo e com quebra de linha são recusados", () => {
    expect(validarCaminhoDaChave("  ")).toEqual({ caminho: undefined, erro: null });
    expect(validarCaminhoDaChave(" ~/x.key ")).toEqual({ caminho: "~/x.key", erro: null });
    expect(validarCaminhoDaChave("/a b/x.key")).toEqual({ caminho: "/a b/x.key", erro: null });
    expect(validarCaminhoDaChave("x.key").erro).toMatch(/absoluto/);
    expect(validarCaminhoDaChave("/a\nb").erro).toMatch(/absoluto/);
    expect(validarCaminhoDaChave(3 as any).erro).toMatch(/absoluto/);
  });

  it("o argv leva o caminho do arquivo, nunca a chave; o script lê a chave por dentro e a passa ao curl pela entrada", () => {
    const argv = argvDoSaldo("/app/data/agentshift-mod/deepseek.key");
    expect(argv.slice(0, 2)).toEqual(["sh", "-c"]);
    expect(argv.slice(3)).toEqual(["sh", "/app/data/agentshift-mod/deepseek.key", "15"]);
    const script = argv[2];
    expect(script).toContain("-H @-"); // o cabeçalho vem da entrada padrão
    expect(script).toContain("https://api.deepseek.com/user/balance");
    expect(script).not.toMatch(/Bearer \$k"? *https|curl[^\n]*\$k/); // a chave nunca vira argumento do curl
  });
});

describe("DeepSeek: o dinheiro", () => {
  it("na moeda que a API devolveu, com duas casas e vírgula", () => {
    expect(formatarSaldo(110, "CNY")).toBe("110,00 CNY");
    expect(formatarSaldo(0.375, "USD")).toBe("0,38 USD");
    expect(formatarSaldo(1234.5, "CNY")).toBe("1234,50 CNY");
  });
});
