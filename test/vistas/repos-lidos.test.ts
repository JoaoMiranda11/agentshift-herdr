import { beforeEach, describe, expect, it } from "vitest";
import { cena, pedirRepos } from "../../mod/jsmd-herdr/vistas/estado.js";
import { contagem, fx, zerar } from "../calco/herdr.js";
import { espaco } from "./cena.ts";

const gitDe = () => fx.chamadas.exec.length;

beforeEach(() => {
  zerar();
  fx.espacos = [espaco("s1", "api", { active: true, folder: "/w/api" })];
  fx.responder = (_cmd: string, args: string[]) => (args.includes("--git-common-dir") || args.includes("rev-parse") ? { code: 0, stdout: "/w/api/.git\n", stderr: "" } : { code: 0, stdout: "", stderr: "" });
});

describe("repositórios sempre lidos", () => {
  it("sem regra por repositório, a cena já calcula o repo e o git é pedido uma vez por pasta nova", async () => {
    expect(cena().info.get("s1").repo).toBeNull(); // nada lido ainda
    expect(gitDe()).toBe(0);
    pedirRepos(cena());
    await new Promise((ok) => setTimeout(ok, 20));
    const depois = gitDe();
    expect(depois).toBeGreaterThan(0);
    // lido e em cache: parado, nenhuma leitura nova
    for (let i = 0; i < 3; i++) pedirRepos(cena());
    await new Promise((ok) => setTimeout(ok, 20));
    expect(gitDe()).toBe(depois);
    expect(contagem("exec")).toBe(depois);
  });

  it("espaço novo com pasta nova pede a leitura; o antigo não", async () => {
    pedirRepos(cena());
    await new Promise((ok) => setTimeout(ok, 20));
    const antes = gitDe();
    const apiAntes = fx.chamadas.exec.filter((c: any) => JSON.stringify(c).includes("/w/api")).length;
    fx.espacos = [...fx.espacos, espaco("s2", "site", { folder: "/w/site" })];
    pedirRepos(cena());
    await new Promise((ok) => setTimeout(ok, 20));
    expect(gitDe()).toBeGreaterThan(antes);
    const chamadasSite = fx.chamadas.exec.filter((c: any) => JSON.stringify(c).includes("/w/site"));
    expect(chamadasSite.length).toBeGreaterThan(0);
    expect(fx.chamadas.exec.filter((c: any) => JSON.stringify(c).includes("/w/api")).length).toBe(apiAntes);
  });
});
