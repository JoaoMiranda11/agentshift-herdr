// O `herdr-app check` do editor numa casa isolada (o check não precisa de janela nem de core: menos de 1 s).
// Pulado sem o herdr-app na máquina.
import { execFile, execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { instalar, instalarPlugins } from "../../instalar.ts";

const temHerdrApp = (() => {
  try {
    execFileSync("sh", ["-c", "command -v herdr-app"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();

describe.skipIf(!temHerdrApp)("herdr-app check do agentshift-editor", () => {
  const casa = mkdtempSync(join(process.env.XDG_RUNTIME_DIR || tmpdir(), "as-casa-ed-"));
  afterAll(() => rmSync(casa, { recursive: true, force: true }));

  it("passa na casa isolada, instalado pelo instalador (o editor é plugin desde a MP-b)", async () => {
    instalar({ casa });
    instalarPlugins({ casa, nomes: ["editor"] });
    const env: Record<string, string> = {};
    for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !/^(WAYLAND_DISPLAY|WAYLAND_SOCKET|DISPLAY|XAUTHORITY|DBUS_SESSION_BUS_ADDRESS)$/.test(k)) env[k] = v;
    Object.assign(env, { HERDR_APP_HOME: casa, HERDR_TELEMETRY: "0" });
    const r = await new Promise<{ code: number; saida: string }>((ok) =>
      execFile("herdr-app", ["check", join(casa, "mods", "agentshift-editor")], { env, timeout: 30_000, encoding: "utf8" }, (e, stdout, stderr) =>
        ok({ code: e ? (typeof e.code === "number" ? e.code : 1) : 0, saida: stdout + stderr })),
    );
    expect(r.saida).toContain("check passed");
    expect(r.code).toBe(0);
  });
});
