// As versões fixas de versoes.env são as da M0: o herdr-app instalado e o core baixado têm de ser exatamente elas.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { binDoNucleo } from "./bancada/nucleo.ts";

const ARQUIVO = new URL("../versoes.env", import.meta.url);
const versoes = Object.fromEntries(
  readFileSync(ARQUIVO, "utf8")
    .split("\n")
    .filter((l) => /^\w+=/.test(l))
    .map((l) => l.split("=") as [string, string]),
);

describe("versões fixas", () => {
  it("herdr-app --version é o HERDR_APP", () => {
    const achada = execFileSync("herdr-app", ["--version"], { encoding: "utf8" }).trim().replace(/^herdr-app\s+/, "");
    expect(achada, `herdr-app instalado é ${achada}, mas ${ARQUIVO.pathname} fixa HERDR_APP=${versoes.HERDR_APP}`).toBe(versoes.HERDR_APP);
  });
  it("o herdr-core do scripts/core.sh é o HERDR_CORE", () => {
    const bin = binDoNucleo();
    const achada = execFileSync(bin, ["--version"], { encoding: "utf8" }).trim().replace(/^\S+\s+/, "");
    expect(achada, `o core em ${bin} é ${achada}, mas ${ARQUIVO.pathname} fixa HERDR_CORE=${versoes.HERDR_CORE}`).toBe(versoes.HERDR_CORE);
  });
});
