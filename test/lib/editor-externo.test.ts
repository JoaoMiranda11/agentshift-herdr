import { describe, expect, it } from "vitest";
import {
  PERSONALIZADO, PROGRAMAS, analisarComando, comandoDoPrograma, detectarInstalados, escolherPadrao, lerConfig, montarAbertura,
  nomeDoPadrao, palavras, programaPermitido, testar,
} from "../../mod/jsmd-herdr/lib/editor-externo.js";

const alvo = { arquivo: "/r/a b.ts", linha: 7 };

describe("programas da lista", () => {
  it("cada um abre arquivo e arquivo:linha à sua maneira", () => {
    expect(comandoDoPrograma("code", alvo)).toEqual({ programa: "code", args: ["-g", "/r/a b.ts:7"] });
    expect(comandoDoPrograma("code", { arquivo: "/r/x" })).toEqual({ programa: "code", args: ["/r/x"] });
    expect(comandoDoPrograma("cursor", alvo).args).toEqual(["-g", "/r/a b.ts:7"]);
    expect(comandoDoPrograma("zed", alvo).args).toEqual(["/r/a b.ts:7"]);
    expect(comandoDoPrograma("subl", alvo).args).toEqual(["/r/a b.ts:7"]);
    expect(comandoDoPrograma("kate", alvo).args).toEqual(["-l", "7", "/r/a b.ts"]);
    expect(comandoDoPrograma("gedit", alvo).args).toEqual(["+7", "/r/a b.ts"]);
    expect(comandoDoPrograma("nao-existe", alvo).erro).toMatch(/desconhecido/);
  });
  it("a lista tem VS Code, Cursor, Zed e Sublime, sem repetir", () => {
    const bins = PROGRAMAS.map((p) => p.bin);
    for (const b of ["code", "cursor", "zed", "subl"]) expect(bins).toContain(b);
    expect(new Set(bins).size).toBe(bins.length);
  });
});

describe("comando personalizado", () => {
  it("palavras: aspas simples e duplas, sem shell", () => {
    expect(palavras(`code -r "a b" 'c d'`)).toEqual(["code", "-r", "a b", "c d"]);
    expect(palavras("")).toEqual([]);
    expect(palavras('x ""')).toEqual(["x", ""]);
    expect(palavras('x "aberta')).toBeNull();
  });
  it("{file} e {line} são trocados; sem {file}, o arquivo vai no fim (na forma do programa da lista)", () => {
    expect(analisarComando("zed --new {file}", alvo)).toEqual({ programa: "zed", args: ["--new", "/r/a b.ts"] });
    expect(analisarComando("code -r", alvo)).toEqual({ programa: "code", args: ["-r", "-g", "/r/a b.ts:7"] });
    expect(analisarComando("/opt/ed/bin/ed +{line} {file}", alvo)).toEqual({ programa: "/opt/ed/bin/ed", args: ["+7", "/r/a b.ts"] });
    expect(analisarComando("/opt/ed/bin/ed", alvo)).toEqual({ programa: "/opt/ed/bin/ed", args: ["/r/a b.ts"] });
    expect(analisarComando("/opt/zed", alvo).args).toEqual(["/r/a b.ts:7"]);
  });
  it("só programa da lista ou caminho absoluto; nada de shell, relativo ou ..", () => {
    for (const ruim of ["rm -rf {file}", "vim {file}", "./ed {file}", "bin/ed {file}", "/opt/../bin/ed {file}", "sh -c x", "  "]) {
      expect(analisarComando(ruim, alvo).erro, ruim).toBeTruthy();
    }
    expect(analisarComando("code {file}; rm x", alvo).args).toEqual(["/r/a b.ts;", "rm", "x"]); // sem shell: só palavras
    expect(analisarComando('code "{file}', alvo).erro).toMatch(/aspa/);
    expect(programaPermitido("code")).toBe(true);
    expect(programaPermitido("/usr/bin/x")).toBe(true);
    expect(programaPermitido("bash")).toBe(false);
  });
});

describe("padrão e abertura", () => {
  it("lerConfig tolera lixo", () => {
    expect(lerConfig(undefined)).toEqual({ v: 1, padrao: null, comando: "" });
    expect(lerConfig({ padrao: "vim", comando: 3 })).toEqual({ v: 1, padrao: null, comando: "" });
    expect(lerConfig({ padrao: "zed", comando: " code -r " })).toEqual({ v: 1, padrao: "zed", comando: "code -r" });
    expect(lerConfig({ padrao: "personalizado" }).padrao).toBe(PERSONALIZADO);
  });
  it("nomeDoPadrao: nome do programa; automático = null", () => {
    expect(nomeDoPadrao(lerConfig({ padrao: "zed" }))).toBe("Zed");
    expect(nomeDoPadrao(lerConfig(null))).toBeNull();
    expect(nomeDoPadrao(lerConfig({ padrao: "personalizado", comando: "code" }))).toBe("o comando personalizado");
  });
  it("automático escolhe o primeiro da lista que está instalado; configurado vence", () => {
    expect(escolherPadrao(lerConfig(null), ["zed", "subl"])).toBe("zed");
    expect(escolherPadrao(lerConfig(null), [])).toBeNull();
    expect(escolherPadrao(lerConfig({ padrao: "subl" }), [])).toBe("subl");
    expect(escolherPadrao(lerConfig({ padrao: "personalizado" }), ["code"])).toBeNull();
  });
  it("a falta do programa vira mensagem, não exceção", () => {
    expect(montarAbertura(lerConfig(null), "padrao", [], alvo).erro).toMatch(/Nenhum editor/);
    expect(montarAbertura(lerConfig({ padrao: "zed" }), "zed", ["code"], alvo).erro).toMatch(/Zed.*não está instalado/);
    expect(montarAbertura(lerConfig({ padrao: "zed" }), "padrao", undefined, alvo)).toEqual({ programa: "zed", args: ["/r/a b.ts:7"] });
    expect(montarAbertura(lerConfig({ padrao: "personalizado", comando: "vim {file}" }), "padrao", [], alvo).erro).toMatch(/lista/);
  });
});

describe("detectar e testar", () => {
  const rodar = (instalados: string[]) => async (cmd: string, args: string[]) => {
    if (cmd === "sh") return { code: instalados.includes(args.at(-1)!) ? 0 : 1 };
    if (cmd === "test") return { code: args[1] === "/opt/ed" ? 0 : 1 };
    throw new Error("inesperado");
  };
  it("um exec por programa, só o nome da lista como argumento posicional", async () => {
    const vistos: string[][] = [];
    const exec = async (c: string, a: string[]) => (vistos.push([c, ...a]), { code: a.at(-1) === "zed" ? 0 : 1 });
    expect(await detectarInstalados(exec)).toEqual(["zed"]);
    expect(vistos).toHaveLength(PROGRAMAS.length);
    for (const v of vistos) expect(v.slice(0, 3)).toEqual(["sh", "-c", 'command -v "$1" >/dev/null 2>&1']);
  });
  it("exec que falha conta como não instalado", async () => {
    expect(await detectarInstalados(async () => { throw new Error("x"); })).toEqual([]);
  });
  it("testar: padrão da lista, automático e personalizado (absoluto)", async () => {
    expect((await testar(lerConfig({ padrao: "zed" }), rodar(["zed"]))).ok).toBe(true);
    expect((await testar(lerConfig({ padrao: "zed" }), rodar([]))).ok).toBe(false);
    expect((await testar(lerConfig(null), rodar([]))).texto).toMatch(/Nenhum editor/);
    expect((await testar(lerConfig(null), rodar(["subl"]))).texto).toMatch(/Sublime/);
    expect((await testar(lerConfig({ padrao: "personalizado", comando: "/opt/ed {file}" }), rodar([]))).ok).toBe(true);
    expect((await testar(lerConfig({ padrao: "personalizado", comando: "/opt/outro" }), rodar([]))).ok).toBe(false);
    expect((await testar(lerConfig({ padrao: "personalizado", comando: "bash" }), rodar([]))).ok).toBe(false);
  });
});
