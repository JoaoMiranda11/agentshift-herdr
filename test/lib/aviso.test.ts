import { describe, expect, it } from "vitest";
import { argsDoNotifySend, comoAvisar } from "../../mod/agentshift/lib/aviso.js";

describe("comoAvisar", () => {
  it("sem janela, ativa ou minimizada-ativa: na janela", () => {
    expect(comoAvisar(null)).toBe("janela");
    expect(comoAvisar(undefined)).toBe("janela");
    expect(comoAvisar({ active: true })).toBe("janela");
  });
  it("janela inativa: pelo sistema", () => {
    expect(comoAvisar({ active: false })).toBe("sistema");
  });
  it("janela minimizada (inativa): pelo sistema", () => {
    expect(comoAvisar({ active: false, minimized: true })).toBe("sistema");
  });
});

describe("argsDoNotifySend", () => {
  it("mapeia o nível para a urgência", () => {
    const urg = (level?: string) => argsDoNotifySend({ title: "t", body: "b", level })[1];
    expect(urg("error")).toBe("--urgency=critical");
    expect(urg("warning")).toBe("--urgency=normal");
    expect(urg("info")).toBe("--urgency=low");
    expect(urg("success")).toBe("--urgency=low");
    expect(urg(undefined)).toBe("--urgency=low");
  });
  it("monta os argumentos com corpo", () => {
    expect(argsDoNotifySend({ title: "Oi", body: "texto", level: "error" })).toEqual([
      "--app-name=AgentShift", "--urgency=critical", "Oi", "texto",
    ]);
  });
  it("sem corpo, omite o argumento", () => {
    expect(argsDoNotifySend({ title: "Oi", level: "info" })).toEqual(["--app-name=AgentShift", "--urgency=low", "Oi"]);
    expect(argsDoNotifySend({ title: "Oi", body: "", level: "info" })).toHaveLength(3);
  });
  it("corta título e corpo em 200 letras", () => {
    const r = argsDoNotifySend({ title: "a".repeat(250), body: "b".repeat(200), level: "info" });
    expect(r[2]).toHaveLength(200);
    expect(r[3]).toHaveLength(200);
    expect(argsDoNotifySend({ title: "x", body: "c".repeat(201) })[3]).toHaveLength(200);
  });
});
